package io.github.itisnotkeshav.zuri.core

import kotlinx.serialization.Serializable

/** The app's look. Each theme has one mode. */
@Serializable
enum class ThemeId(val label: String, val tagline: String) {
    Swiss("Swiss", "Grid, grotesk and a violet glow"),
    Revu("Revu", "Paper sheets and serif figures"),
    Poster("Poster", "Loud colour, huge type"),
}

fun defaultRooms() = listOf("Bedroom", "Kitchen", "Living Room", "Office")

/** Persistent settings. Ported from limelight-core `settings.rs`, minus the desktop window options. */
@Serializable
data class AppSettings(
    val theme: ThemeId = ThemeId.Swiss,
    /** Clamped to `5..60` seconds when used. */
    val autoRefreshIntervalSeconds: Int = 10,
    val notificationsEnabled: Boolean = true,
    val rooms: List<String> = defaultRooms(),
    /** Newest first, at most 8. */
    val customPresets: List<Rgb> = emptyList(),
    /** Show sample devices instead of real ones. */
    val demoMode: Boolean = false,
    val automations: List<Automation> = emptyList(),
    val groups: List<DeviceGroup> = emptyList(),
    /** Room of each fan that has one, by fan id (lights keep their room on the light). */
    val fanRooms: Map<String, String> = emptyMap(),
    /** Room of each Cast speaker or TV that has one, by Cast device id. */
    val castRooms: Map<String, String> = emptyMap(),
) {
    val refreshIntervalSecs: Long get() = autoRefreshIntervalSeconds.coerceIn(5, 60).toLong()

    /** Takes fans and Cast devices out of a room being deleted; they show under their kind again. */
    fun forgetRoom(room: String): AppSettings {
        val r = room.trim()
        return copy(
            fanRooms = fanRooms.filterValues { !it.trim().equals(r, ignoreCase = true) },
            castRooms = castRooms.filterValues { !it.trim().equals(r, ignoreCase = true) },
        )
    }
}
