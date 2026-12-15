package io.github.itisnotkeshav.zuri.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import io.github.itisnotkeshav.zuri.R
import io.github.itisnotkeshav.zuri.core.ThemeId
import kotlin.math.abs

/*
 * Three looks, one set of tokens. Screens read tokens and the theme-owned pieces in Look.kt;
 * they never ask which theme is on.
 *
 *  - Swiss  (crapped's Swiss skin): paper, Inter Tight on a 4-column grid, near-square corners, a violet
 *           bloom that takes the colour of the lights that are on.
 *  - Revu   (revu's dashboard, day): white sheets on a grey frame, Instrument Serif figures,
 *           Geist text, ink is the only interactive colour.
 *  - Poster (Crescent's Poster): every screen one loud flat colour, black type, Mona Sans heavy,
 *           2 dp black borders, pill controls; an open light paints the screen in its own hue.
 */

@Immutable
data class Palette(
    /** The screen behind everything. */
    val ground: Color,
    /** Cards and tiles. */
    val surface: Color,
    /** Fields, tracks, raised bits inside a card. */
    val raised: Color,
    val ink: Color,
    val ink2: Color,
    val ink3: Color,
    /** Hairlines and card borders. */
    val line: Color,
    /** The interactive colour: filled buttons, switches, slider fills. */
    val accent: Color,
    val onAccent: Color,
    val danger: Color,
    val positive: Color,
)

@Immutable
data class TypeSet(
    /** Screen headlines. */
    val display: TextStyle,
    /** Big numbers (brightness, times, counts). */
    val figure: TextStyle,
    val title: TextStyle,
    val body: TextStyle,
    val small: TextStyle,
    /** Section and field labels. */
    val label: TextStyle,
    /** IPs, MACs, firmware. */
    val mono: TextStyle,
    val button: TextStyle,
)

@Immutable
data class Shapes(
    val tile: Shape,
    val card: Shape,
    val control: Shape,
    val chip: Shape,
    val border: Dp,
)

@Immutable
data class ZuriTokens(
    val id: ThemeId,
    val colors: Palette,
    val type: TypeSet,
    val shapes: Shapes,
    /** Labels are set in capitals (Swiss). */
    val upperLabels: Boolean,
)

// ---------------------------------------------------------------- fonts

@OptIn(ExperimentalTextApi::class)
private fun variable(res: Int, weight: Int) =
    Font(res, FontWeight(weight), variationSettings = FontVariation.Settings(FontVariation.weight(weight)))

private fun family(res: Int, vararg weights: Int) = FontFamily(weights.map { variable(res, it) })

val InterTight = family(R.font.inter_tight, 400, 500, 560, 600, 640, 700)
val MonaSans = family(R.font.mona_sans, 460, 520, 620, 700, 800, 820, 850, 880)
val Geist = family(R.font.geist, 400, 500, 600, 700)
val GeistMono = family(R.font.geist_mono, 400, 500)
val InstrumentSerif = FontFamily(Font(R.font.instrument_serif, FontWeight.Normal))

private val tight = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.Both)

private fun ts(f: FontFamily, size: TextUnit, w: Int, track: Double = 0.0, lh: Double = 1.35) =
    TextStyle(fontFamily = f, fontSize = size, fontWeight = FontWeight(w), letterSpacing = track.em, lineHeight = (size.value * lh).sp)

// ---------------------------------------------------------------- Swiss

val SwissBloom = listOf(Color(0xFFC9BEFF), Color(0xFF5B3DF5), Color(0xFF140A52))

private val SwissTokens = ZuriTokens(
    id = ThemeId.Swiss,
    colors = Palette(
        ground = Color(0xFFF6F6F3),
        surface = Color(0xFFF6F6F3).copy(alpha = 0.78f),
        raised = Color(0x0D0B0B0F),
        ink = Color(0xFF0B0B0F),
        ink2 = Color(0x940B0B0F),
        ink3 = Color(0x6B0B0B0F),
        line = Color(0x240B0B0F),
        accent = Color(0xFF0B0B0F),
        onAccent = Color(0xFFF6F6F3),
        danger = Color(0xFFE8300F),
        positive = Color(0xFF0B8F78),
    ),
    type = TypeSet(
        display = ts(InterTight, 52.sp, 640, -0.05, 0.92).copy(lineHeightStyle = tight),
        figure = ts(InterTight, 56.sp, 600, -0.05, 0.95).copy(lineHeightStyle = tight),
        title = ts(InterTight, 19.sp, 600, -0.02, 1.15),
        body = ts(InterTight, 15.sp, 450, -0.005, 1.4),
        small = ts(InterTight, 13.sp, 450, 0.0, 1.35),
        label = ts(InterTight, 11.sp, 560, 0.08, 1.2),
        mono = ts(InterTight, 12.sp, 500, 0.02, 1.3),
        button = ts(InterTight, 14.sp, 600, -0.01, 1.0),
    ),
    shapes = Shapes(
        tile = RoundedCornerShape(6.dp),
        card = RoundedCornerShape(6.dp),
        control = RoundedCornerShape(4.dp),
        chip = RoundedCornerShape(4.dp),
        border = 1.dp,
    ),
    upperLabels = true,
)

// ---------------------------------------------------------------- Revu (day)

/** Revu's frame: the tinted ground around the white sheets. */
val RevuFrame = Color(0xFFF4F4F5)

private val RevuTokens = ZuriTokens(
    id = ThemeId.Revu,
    colors = Palette(
        ground = RevuFrame,
        surface = Color(0xFFFFFFFF),
        raised = Color(0xFFF1F1F3),
        ink = Color(0xFF111113),
        ink2 = Color(0xFF52525B),
        ink3 = Color(0xFF6B6B73),
        line = Color(0xFFE4E4E7),
        accent = Color(0xFF111113),
        onAccent = Color(0xFFFFFFFF),
        danger = Color(0xFFC4242A),
        positive = Color(0xFF1A7F4B),
    ),
    type = TypeSet(
        display = ts(InstrumentSerif, 40.sp, 400, -0.005, 1.05),
        figure = ts(InstrumentSerif, 52.sp, 400, -0.01, 1.0),
        title = ts(Geist, 16.sp, 600, -0.01, 1.3),
        body = ts(Geist, 14.sp, 400, 0.0, 1.5),
        small = ts(Geist, 13.sp, 400, 0.0, 1.45),
        label = ts(Geist, 12.sp, 500, 0.0, 1.33),
        mono = ts(GeistMono, 12.sp, 400, 0.0, 1.5),
        button = ts(Geist, 14.sp, 500, 0.0, 1.0),
    ),
    shapes = Shapes(
        tile = RoundedCornerShape(14.dp),
        card = RoundedCornerShape(16.dp),
        control = RoundedCornerShape(percent = 50),
        chip = RoundedCornerShape(10.dp),
        border = 1.dp,
    ),
    upperLabels = false,
)

// ---------------------------------------------------------------- Poster

val PosterInk = Color(0xFF0B0B0B)
val PosterPaper = Color(0xFFF4F2EC)
val PosterYellow = Color(0xFFFFD83A)
val PosterLime = Color(0xFFA6E35A)
val PosterOrange = Color(0xFFFF6A3D)
val PosterRed = Color(0xFFE8262B)

/** Poster's palette for a screen colour: surfaces derived from it, black inks at 100/72/50 %. */
fun posterPalette(screen: Color): Palette {
    val ink = if (screen.luminance() > 0.18f) PosterInk else Color(0xFFF6F4EE)
    return Palette(
        ground = screen,
        surface = lerp(screen, Color.White, 0.30f),
        raised = lerp(screen, Color.Black, 0.12f),
        ink = ink,
        ink2 = ink.copy(alpha = 0.72f),
        ink3 = ink.copy(alpha = 0.50f),
        line = ink,
        accent = ink,
        onAccent = screen,
        danger = Color(0xFFB0101E),
        positive = ink,
    )
}

private val PosterTokens = ZuriTokens(
    id = ThemeId.Poster,
    colors = posterPalette(PosterYellow),
    type = TypeSet(
        display = ts(MonaSans, 52.sp, 850, -0.045, 0.95).copy(lineHeightStyle = tight),
        figure = ts(MonaSans, 60.sp, 880, -0.05, 0.9).copy(lineHeightStyle = tight),
        title = ts(MonaSans, 19.sp, 700, -0.02, 1.15),
        body = ts(MonaSans, 15.sp, 460, -0.005, 1.45),
        small = ts(MonaSans, 13.sp, 460, 0.0, 1.4),
        label = ts(MonaSans, 13.sp, 620, -0.01, 1.2),
        mono = ts(MonaSans, 12.sp, 520, 0.0, 1.3),
        button = ts(MonaSans, 15.sp, 700, -0.01, 1.0),
    ),
    shapes = Shapes(
        tile = RoundedCornerShape(18.dp),
        card = RoundedCornerShape(18.dp),
        control = RoundedCornerShape(percent = 50),
        chip = RoundedCornerShape(percent = 50),
        border = 2.dp,
    ),
    upperLabels = false,
)

fun tokensFor(id: ThemeId): ZuriTokens = when (id) {
    ThemeId.Swiss -> SwissTokens
    ThemeId.Revu -> RevuTokens
    ThemeId.Poster -> PosterTokens
}

/**
 * Poster's light screen: the light's hue made loud. Saturation 72–92 %, lightness 0.58 for yellows
 * and greens, 0.50 for blues and purples, else 0.53 (Crescent's now-playing formula).
 */
fun loudColor(c: Color): Color {
    val r = c.red; val g = c.green; val b = c.blue
    val max = maxOf(r, g, b); val min = minOf(r, g, b)
    val d = max - min
    if (d < 0.04f) return PosterPaper // white light: paper, not grey
    val hue = when (max) {
        r -> 60f * (((g - b) / d) % 6f)
        g -> 60f * (((b - r) / d) + 2f)
        else -> 60f * (((r - g) / d) + 4f)
    }.let { if (it < 0) it + 360f else it }
    val l = (max + min) / 2f
    val sat0 = if (l == 0f || l == 1f) 0f else d / (1f - abs(2f * l - 1f))
    val sat = (0.72f + 0.2f * sat0).coerceIn(0.72f, 0.92f)
    val light = when (hue) {
        in 40f..170f -> 0.58f
        in 190f..290f -> 0.50f
        else -> 0.53f
    }
    return Color.hsl(hue, sat, light)
}

val LocalZuri = staticCompositionLocalOf { SwissTokens }

object Z {
    val t: ZuriTokens @Composable get() = LocalZuri.current
    val c: Palette @Composable get() = LocalZuri.current.colors
    val type: TypeSet @Composable get() = LocalZuri.current.type
    val shapes: Shapes @Composable get() = LocalZuri.current.shapes
}

/** Re-provides the tokens with another palette (Poster's per-screen colours). */
@Composable
fun WithPalette(p: Palette, content: @Composable () -> Unit) {
    val t = LocalZuri.current
    CompositionLocalProvider(LocalZuri provides t.copy(colors = p), content = content)
}

@Composable
fun ZuriTheme(id: ThemeId, content: @Composable () -> Unit) {
    val t = tokensFor(id)
    CompositionLocalProvider(LocalZuri provides t) {
        MaterialTheme(
            colorScheme = lightColorScheme(
                primary = t.colors.accent,
                onPrimary = t.colors.onAccent,
                background = t.colors.ground,
                surface = t.colors.surface.compositeOver(t.colors.ground),
                onSurface = t.colors.ink,
                onBackground = t.colors.ink,
                outline = t.colors.line,
            ),
            content = content,
        )
    }
}
