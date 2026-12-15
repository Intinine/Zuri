// Scene table generated from limelight-core `scenes.rs`: the 33 WiZ factory scenes.
package io.github.itisnotkeshav.zuri.core

enum class SceneCategory { Relax, White, Mood, Party, Routine }

data class WizScene(val id: Int, val name: String, val category: SceneCategory, val color: Rgb) {
    companion object {
        fun find(id: Int): WizScene? = ALL_SCENES.firstOrNull { it.id == id }
    }
}

val ALL_SCENES = listOf(
    WizScene(6, "Cozy", SceneCategory.Relax, Rgb(0xFF, 0xA7, 0x26)),
    WizScene(16, "Relax", SceneCategory.Relax, Rgb(0xFF, 0xCC, 0x80)),
    WizScene(29, "Candlelight", SceneCategory.Relax, Rgb(0xFF, 0x98, 0x00)),
    WizScene(5, "Fireplace", SceneCategory.Relax, Rgb(0xF4, 0x51, 0x1E)),
    WizScene(18, "TV Time", SceneCategory.Relax, Rgb(0x7E, 0x57, 0xC2)),
    WizScene(14, "Night Light", SceneCategory.Relax, Rgb(0x5C, 0x6B, 0xC0)),
    WizScene(11, "Warm White", SceneCategory.White, Rgb(0xFF, 0xE0, 0x82)),
    WizScene(30, "Golden White", SceneCategory.White, Rgb(0xFF, 0xD5, 0x4F)),
    WizScene(12, "Daylight", SceneCategory.White, Rgb(0xFF, 0xF9, 0xC4)),
    WizScene(13, "Cool White", SceneCategory.White, Rgb(0xE0, 0xF7, 0xFA)),
    WizScene(15, "Focus", SceneCategory.White, Rgb(0x80, 0xDE, 0xEA)),
    WizScene(17, "True Colors", SceneCategory.White, Rgb(0xFF, 0xFF, 0xFF)),
    WizScene(3, "Sunset", SceneCategory.Mood, Rgb(0xFF, 0x57, 0x22)),
    WizScene(1, "Ocean", SceneCategory.Mood, Rgb(0x02, 0x88, 0xD1)),
    WizScene(7, "Forest", SceneCategory.Mood, Rgb(0x2E, 0x7D, 0x32)),
    WizScene(23, "Deep Dive", SceneCategory.Mood, Rgb(0x15, 0x65, 0xC0)),
    WizScene(24, "Jungle", SceneCategory.Mood, Rgb(0x38, 0x8E, 0x3C)),
    WizScene(25, "Mojito", SceneCategory.Mood, Rgb(0x8B, 0xC3, 0x4A)),
    WizScene(20, "Spring", SceneCategory.Mood, Rgb(0x81, 0xC7, 0x84)),
    WizScene(21, "Summer", SceneCategory.Mood, Rgb(0xFF, 0xD5, 0x4F)),
    WizScene(22, "Fall", SceneCategory.Mood, Rgb(0xE6, 0x51, 0x00)),
    WizScene(19, "Plant Growth", SceneCategory.Mood, Rgb(0xAB, 0x47, 0xBC)),
    WizScene(2, "Romance", SceneCategory.Party, Rgb(0xE9, 0x1E, 0x63)),
    WizScene(4, "Party", SceneCategory.Party, Rgb(0x9C, 0x27, 0xB0)),
    WizScene(26, "Club", SceneCategory.Party, Rgb(0x67, 0x3A, 0xB7)),
    WizScene(8, "Pastel Colors", SceneCategory.Party, Rgb(0xF4, 0x8F, 0xB1)),
    WizScene(31, "Pulse", SceneCategory.Party, Rgb(0x00, 0xE6, 0x76)),
    WizScene(32, "Steampunk", SceneCategory.Party, Rgb(0x8D, 0x6E, 0x63)),
    WizScene(27, "Christmas", SceneCategory.Party, Rgb(0xD3, 0x2F, 0x2F)),
    WizScene(28, "Halloween", SceneCategory.Party, Rgb(0xFF, 0x6F, 0x00)),
    WizScene(33, "Diwali", SceneCategory.Party, Rgb(0xFF, 0xB3, 0x00)),
    WizScene(9, "Wake Up", SceneCategory.Routine, Rgb(0xFF, 0xE0, 0x82)),
    WizScene(10, "Bedtime", SceneCategory.Routine, Rgb(0x3F, 0x51, 0xB5)),
)
