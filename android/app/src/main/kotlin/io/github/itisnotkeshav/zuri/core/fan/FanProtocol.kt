package io.github.itisnotkeshav.zuri.core.fan

import io.github.itisnotkeshav.zuri.core.providers.parseObject
import io.github.itisnotkeshav.zuri.core.providers.str

/*
 * Atomberg's local UDP protocol, ported from limelight-atomberg `protocol.rs`.
 *
 * Fans announce themselves on UDP 5625 about once a second with a plain-text beacon
 * (`<mac>_<series>`, or `<mac><series>` on older firmware). After every change they also send
 * a state packet on 5625: hex-encoded JSON whose `state_string` starts with a packed bit field.
 * Commands are plain JSON sent to the fan's IP on UDP 5600. No cloud account, no key.
 */

const val FAN_LISTEN_PORT = 5625
const val FAN_COMMAND_PORT = 5600

/** Timer command values `0..4` mean off, 1, 2, 3 and 6 hours. */
val TIMER_HOURS = intArrayOf(0, 1, 2, 3, 6)

enum class FanLightMode(val wire: String) { Warm("warm"), Cool("cool"), Daylight("daylight") }

/** What a fan last reported about itself. */
data class FanState(
    val power: Boolean = false,
    /** `1..6` while running. */
    val speed: Int = 0,
    val sleep: Boolean = false,
    /** The fan's light, or its indicator LED on models without one. */
    val led: Boolean = false,
    val timerHours: Int = 0,
    val timerElapsedMins: Int = 0,
    val brightness: Int = 0,
    val lightMode: FanLightMode? = null,
) {
    /** Reflects a command we just sent, until the fan's own state packet arrives. */
    fun apply(cmd: FanCommand): FanState = when (cmd) {
        is FanCommand.Power -> copy(power = cmd.on)
        is FanCommand.Speed -> copy(speed = cmd.speed, power = true)
        is FanCommand.Sleep -> copy(sleep = cmd.on)
        is FanCommand.Led -> copy(led = cmd.on)
        is FanCommand.Timer -> copy(timerHours = TIMER_HOURS[cmd.index], timerElapsedMins = 0)
        is FanCommand.Brightness -> copy(brightness = cmd.percent)
        is FanCommand.LightMode -> copy(lightMode = cmd.mode)
    }

    companion object {
        /** Decodes the packed first field of `state_string`, per Atomberg's developer docs. */
        fun fromBits(v: Long): FanState {
            val cool = v and 0x08L != 0L
            val warm = v and 0x8000L != 0L
            return FanState(
                power = v and 0x10L != 0L,
                speed = (v and 0x07L).toInt(),
                sleep = v and 0x80L != 0L,
                led = v and 0x20L != 0L,
                timerHours = ((v and 0x0F_0000L) shr 16).toInt(),
                timerElapsedMins = (((v and 0xFF00_0000L) shr 24) * 4).toInt(),
                brightness = ((v and 0x7F00L) shr 8).toInt(),
                lightMode = when {
                    cool && warm -> FanLightMode.Daylight
                    cool -> FanLightMode.Cool
                    warm -> FanLightMode.Warm
                    else -> null
                },
            )
        }
    }
}

/** A command for one fan. Values are checked before anything is sent. */
sealed interface FanCommand {
    data class Power(val on: Boolean) : FanCommand
    /** `1..6` */
    data class Speed(val speed: Int) : FanCommand
    data class Sleep(val on: Boolean) : FanCommand
    data class Led(val on: Boolean) : FanCommand
    /** `0..4`: off, 1 h, 2 h, 3 h, 6 h. */
    data class Timer(val index: Int) : FanCommand
    /** `10..100` percent. */
    data class Brightness(val percent: Int) : FanCommand
    data class LightMode(val mode: FanLightMode) : FanCommand

    fun validate(): String? = when (this) {
        is Speed -> if (speed !in 1..6) "Speed must be 1 to 6" else null
        is Timer -> if (index !in 0..4) "Timer must be 0 (off), 1, 2, 3 or 4 (6 hours)" else null
        is Brightness -> if (percent !in 10..100) "Brightness must be 10 to 100" else null
        else -> null
    }

    /** The JSON payload the fan expects on UDP 5600. */
    fun payload(): String = when (this) {
        is Power -> """{"power":$on}"""
        is Speed -> """{"speed":$speed}"""
        is Sleep -> """{"sleep":$on}"""
        is Led -> """{"led":$on}"""
        is Timer -> """{"timer":$index}"""
        is Brightness -> """{"brightness":$percent}"""
        is LightMode -> """{"light_mode":"${mode.wire}"}"""
    }
}

sealed interface FanPacket {
    val id: String
    data class Beacon(override val id: String, val series: String) : FanPacket
    data class State(override val id: String, val state: FanState) : FanPacket
}

object FanProtocol {
    fun parse(data: ByteArray): FanPacket? {
        var text = runCatching { data.decodeToString(throwOnInvalidSequence = true) }.getOrNull()?.trim() ?: return null
        // Proxied packets carry a "PROXY TCP4 <src> <dst> <sport> <dport>\r\n" prefix.
        if (text.startsWith("PROXY ")) {
            val nl = text.indexOf('\n')
            if (nl < 0) return null
            text = text.substring(nl + 1).trim()
        }
        return parseState(text) ?: parseBeacon(text)
    }

    private fun parseState(text: String): FanPacket? {
        val bytes = decodeHex(text) ?: return null
        val json = parseObject(bytes.decodeToString()) ?: return null
        val id = mac(json.str("device_id") ?: return null) ?: return null
        val first = (json.str("state_string") ?: return null).split(',').first().trim()
        val bits = first.toLongOrNull() ?: first.removePrefix("0x").toLongOrNull(16) ?: return null
        return FanPacket.State(id, FanState.fromBits(bits))
    }

    private fun parseBeacon(text: String): FanPacket? {
        val us = text.indexOf('_')
        val (id, series) = if (us >= 0) {
            text.substring(0, us) to text.substring(us + 1)
        } else {
            if (text.length < 12) return null
            text.substring(0, 12) to text.substring(12)
        }
        val s = series.filter { it.isLetterOrDigit() && it.code < 128 }.take(8).uppercase()
        return FanPacket.Beacon(mac(id) ?: return null, s)
    }

    /** A device id is the fan's MAC: exactly 12 hex digits. */
    private fun mac(raw: String): String? {
        val t = raw.trim()
        return if (t.length == 12 && t.all { it.isHex() }) t.lowercase() else null
    }

    private fun Char.isHex() = this in '0'..'9' || this in 'a'..'f' || this in 'A'..'F'

    private fun decodeHex(text: String): ByteArray? {
        if (text.length % 2 != 0 || !text.all { it.isHex() }) return null
        return ByteArray(text.length / 2) { text.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    }

    /** Series with a dimmable light, and those that also switch colour temperature. */
    fun hasDimmableLight(series: String) = series in setOf("I1", "I5", "M1", "S1", "S2")
    fun hasLightModes(series: String) = series in setOf("I1", "I5")
}
