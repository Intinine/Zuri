package io.github.itisnotkeshav.zuri.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/*
 * Time-of-day automations and user-made groups. Ported from limelight-core `automation.rs`
 * and `group.rs`: same shapes, same rules for what can be saved.
 */

const val MINUTES_PER_DAY = 24 * 60

/** Bits 0..6 are Monday..Sunday. */
const val EVERY_DAY = 0b111_1111
const val WEEKDAYS = 0b001_1111

/** Which lights a light action changes. */
@Serializable
sealed interface LightScope {
    @Serializable @SerialName("all")
    data object All : LightScope

    @Serializable @SerialName("room")
    data class Room(val value: String) : LightScope

    /** A light's key: its MAC, or its IP when the MAC is unknown. */
    @Serializable @SerialName("light")
    data class Light(val value: String) : LightScope
}

@Serializable
sealed interface AutomationAction {
    @Serializable @SerialName("lights")
    data class Lights(
        val scope: LightScope = LightScope.All,
        val power: Boolean = true,
        /** `1..100`; only when [power] is on. */
        val brightness: Int? = null,
        /** `2000..6500`; only when [power] is on. */
        val kelvin: Int? = null,
    ) : AutomationAction

    @Serializable @SerialName("fan")
    data class Fan(
        val id: String,
        val power: Boolean = true,
        /** `1..6`; only when [power] is on. */
        val speed: Int? = null,
    ) : AutomationAction

    /** Switch every light and fan in a group. */
    @Serializable @SerialName("group")
    data class Group(val groupId: String, val power: Boolean = true) : AutomationAction

    /** Cast this phone's audio to a speaker or TV. Needs a tap on Android (see the editor). */
    @Serializable @SerialName("castStart")
    data class CastStart(val deviceId: String) : AutomationAction

    @Serializable @SerialName("castStop")
    data object CastStop : AutomationAction
}

@Serializable
data class Automation(
    val id: String,
    val name: String,
    val enabled: Boolean = true,
    /** Local time, minutes after midnight. */
    val minuteOfDay: Int,
    /** Bit 0 is Monday, bit 6 Sunday. */
    val days: Int = EVERY_DAY,
    val actions: List<AutomationAction>,
) {
    /** True when the automation should run at [minute] on [weekday] (0 = Monday). */
    fun isDue(weekday: Int, minute: Int): Boolean =
        enabled && minuteOfDay == minute && (days and (1 shl weekday)) != 0

    /** Clamps every field so a stored automation is always runnable; errors for input that can't be repaired. */
    fun sanitized(): Result<Automation> {
        if (id.isBlank()) return Result.failure(IllegalArgumentException("Automation has no id"))
        if (minuteOfDay !in 0 until MINUTES_PER_DAY) return fail("Time must be between 00:00 and 23:59")
        val d = days and EVERY_DAY
        if (d == 0) return fail("Pick at least one day")
        if (actions.isEmpty()) return fail("Add at least one action")
        val clean = actions.map { a ->
            when (a) {
                is AutomationAction.Lights -> a.copy(
                    brightness = a.brightness?.coerceIn(1, 100),
                    kelvin = a.kelvin?.coerceIn(2000, 6500),
                )
                is AutomationAction.Fan -> a.copy(speed = a.speed?.coerceIn(1, 6))
                is AutomationAction.CastStart -> if (a.deviceId.isBlank()) return fail("Choose a speaker or TV to cast to") else a
                is AutomationAction.Group -> if (a.groupId.isBlank()) return fail("Choose a group") else a
                AutomationAction.CastStop -> a
            }
        }
        return Result.success(copy(name = name.trim().ifEmpty { "Automation" }, days = d, actions = clean))
    }

    val timeLabel: String get() = "%02d:%02d".format(minuteOfDay / 60, minuteOfDay % 60)
}

private fun fail(msg: String): Result<Automation> = Result.failure(IllegalArgumentException(msg))

/** A device a group points at. */
@Serializable
sealed interface DeviceRef {
    val id: String

    /** A light's MAC, or its IP when the MAC is unknown. */
    @Serializable @SerialName("light")
    data class Light(override val id: String) : DeviceRef

    /** An Atomberg fan's MAC. */
    @Serializable @SerialName("fan")
    data class Fan(override val id: String) : DeviceRef
}

/** Lights and fans switched together. Cast devices stay out: one cast plays at a time. */
@Serializable
data class DeviceGroup(val id: String, val name: String, val members: List<DeviceRef>) {
    fun sanitized(): Result<DeviceGroup> {
        if (id.isBlank()) return Result.failure(IllegalArgumentException("Group has no id"))
        val unique = members.distinct()
        if (unique.isEmpty()) return Result.failure(IllegalArgumentException("Pick at least one light or fan"))
        return Result.success(copy(name = name.trim().ifEmpty { "Group" }, members = unique))
    }

    val lightKeys: List<String> get() = members.filterIsInstance<DeviceRef.Light>().map { it.id }
    val fanIds: List<String> get() = members.filterIsInstance<DeviceRef.Fan>().map { it.id }
}
