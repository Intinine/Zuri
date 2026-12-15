package io.github.itisnotkeshav.zuri.ui.theme

import android.app.Activity
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.ImageShader
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import io.github.itisnotkeshav.zuri.core.ThemeId
import io.github.itisnotkeshav.zuri.ui.opener
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

/** The three top-level screens. Poster paints each in its own colour. */
enum class Section(val title: String, val poster: Color) {
    Devices("Devices", PosterYellow),
    Automations("Automations", PosterLime),
    Settings("Settings", PosterPaper),
}

// ---------------------------------------------------------------- grounds

/**
 * The screen ground. Swiss: paper with a bloom in [glow]'s colours, the 4-column grid and grain.
 * Revu: the grey frame. Poster: [section]'s flat colour, re-providing the palette for it.
 */
@Composable
fun Backdrop(section: Section, glow: List<Color>, content: @Composable BoxScope.() -> Unit) {
    val t = Z.t
    when (t.id) {
        ThemeId.Poster -> {
            val c by animateColorAsState(section.poster, tween(420), label = "screen")
            WithPalette(posterPalette(c)) {
                SystemBars(c)
                Box(Modifier.fillMaxSize().background(c), content = content)
            }
        }
        ThemeId.Swiss -> {
            SystemBars(t.colors.ground)
            Box(Modifier.fillMaxSize().background(t.colors.ground)) {
                SwissField(glow.ifEmpty { SwissBloom }, Modifier.fillMaxSize())
                content()
            }
        }
        ThemeId.Revu -> {
            SystemBars(t.colors.ground)
            Box(Modifier.fillMaxSize().background(t.colors.ground), content = content)
        }
    }
}

/**
 * A detail screen for something with a colour (a light, a fan). Poster paints the whole screen in
 * the colour made loud; Swiss blooms in it; Revu keeps its sheets.
 */
@Composable
fun Tinted(tint: Color?, parent: Section, content: @Composable BoxScope.() -> Unit) {
    val t = Z.t
    when (t.id) {
        ThemeId.Poster -> {
            val target = tint?.let(::loudColor) ?: parent.poster
            val c by animateColorAsState(target, tween(600), label = "tint")
            WithPalette(posterPalette(c)) {
                SystemBars(c)
                Box(Modifier.fillMaxSize().background(c), content = content)
            }
        }
        ThemeId.Swiss -> {
            val glow = tint?.let { listOf(lerp(it, Color.White, 0.55f), it, lerp(it, Color.Black, 0.6f)) } ?: SwissBloom
            Backdrop(parent, glow, content)
        }
        ThemeId.Revu -> Backdrop(parent, emptyList(), content)
    }
}

/** Status and navigation bar icons that read on [ground]. */
@Composable
fun SystemBars(ground: Color) {
    val view = LocalView.current
    if (view.isInEditMode) return
    val light = ground.luminance() > 0.4f
    DisposableEffect(view, light) {
        val bars = (view.context as? Activity)?.window?.let { WindowCompat.getInsetsController(it, view) }
        val before = bars?.isAppearanceLightStatusBars
        fun show(light: Boolean) {
            bars?.isAppearanceLightStatusBars = light
            bars?.isAppearanceLightNavigationBars = light
        }
        show(light)
        // A closing detail screen gives the bars back to the screen under it.
        onDispose { if (before != null) show(before) }
    }
}

private fun grainBitmap(): ImageBitmap {
    val size = 96
    val r = Random(7)
    val px = IntArray(size * size) {
        val v = r.nextInt(256)
        val a = r.nextInt(18)
        (a shl 24) or (v shl 16) or (v shl 8) or v
    }
    return android.graphics.Bitmap.createBitmap(px, size, size, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap()
}

/** crapped's Swiss "glow" field: a soft drifting bloom on paper, a faint 4-column grid, fine grain. */
@Composable
fun SwissField(colors: List<Color>, modifier: Modifier = Modifier, strength: Float = 1f) {
    val grain = remember { ShaderBrush(ImageShader(grainBitmap(), TileMode.Repeated, TileMode.Repeated)) }
    val time by rememberInfiniteTransition(label = "bloom").animateFloat(
        0f, (2 * Math.PI).toFloat(),
        infiniteRepeatable(tween(28_000, easing = LinearEasing), RepeatMode.Restart), label = "t",
    )
    val ink = Z.c.ink
    Canvas(modifier) {
        val w = size.width
        val h = size.height
        // The bloom: one blob per colour, drifting slowly around the upper third.
        val n = colors.size.coerceAtMost(4)
        for (i in 0 until n) {
            val phase = time + i * 2.1f
            val cx = w * (0.5f + 0.22f * sin(phase * 0.9f + i))
            val cy = h * (0.30f + 0.08f * cos(phase + i * 1.3f) + 0.05f * i)
            val rad = w * (0.78f - 0.1f * i)
            val c = colors[i]
            drawCircle(
                Brush.radialGradient(
                    listOf(c.copy(alpha = 0.72f * strength), c.copy(alpha = 0.28f * strength), Color.Transparent),
                    center = Offset(cx, cy), radius = rad,
                ),
                radius = rad, center = Offset(cx, cy),
            )
        }
        // The header strip stays clean paper.
        drawRect(Brush.verticalGradient(listOf(Color(0xFFF6F6F3), Color(0x00F6F6F3)), 0f, h * 0.16f))
        // 4-column grid between 6 % and 94 %.
        for (k in 0..4) {
            val x = w * (0.06f + 0.22f * k)
            drawLine(ink.copy(alpha = 0.07f), Offset(x, 0f), Offset(x, h), strokeWidth = 1f)
        }
        drawRect(grain, blendMode = BlendMode.SrcOver)
    }
}

// ---------------------------------------------------------------- surfaces

/** A card. Swiss: hairline on translucent paper. Revu: a white sheet. Poster: 2 dp ink border. */
@Composable
fun Panel(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    fill: Color? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val t = Z.t
    val shape = t.shapes.card
    var m = modifier
    if (t.id == ThemeId.Revu) m = m.shadow(0.5.dp, shape, ambientColor = Color(0x14000000), spotColor = Color(0x14000000))
    m = m.clip(shape).background(fill ?: t.colors.surface).border(t.shapes.border, t.colors.line, shape)
    if (onClick != null) m = m.opener(shape, onClick = onClick)
    Column(m, content = content)
}

/** A section label: tracked capitals in Swiss, quiet sentence case elsewhere. */
@Composable
fun Label(text: String, modifier: Modifier = Modifier, color: Color = Z.c.ink2) {
    Text(if (Z.t.upperLabels) text.uppercase() else text, modifier, style = Z.type.label, color = color)
}

/**
 * A screen's headline with an optional count. Poster's section strip already names the top-level
 * screens, so there it shows only on detail screens ([always]).
 */
@Composable
fun Headline(text: String, count: Int? = null, always: Boolean = false, modifier: Modifier = Modifier, scale: Float = 1f) {
    if (Z.t.id == ThemeId.Poster && !always) return
    val base = Z.type.display
    val style = if (scale == 1f) base else base.copy(fontSize = base.fontSize * scale, lineHeight = base.lineHeight * scale)
    Row(modifier, verticalAlignment = Alignment.Top) {
        Text(text, Modifier.weight(1f, fill = false), style = style, color = Z.c.ink)
        if (count != null) Text(
            "$count",
            Modifier.padding(start = 6.dp, top = 2.dp),
            style = style.copy(fontSize = style.fontSize * 0.3f, lineHeight = style.fontSize * 0.36f, letterSpacing = 0.sp),
            color = Z.c.ink3,
        )
    }
}

// ---------------------------------------------------------------- navigation

/**
 * The frame around the three top-level screens. Swiss: an indexed column bar on the grid.
 * Revu: a floating segmented pill. Poster: no bar at all, a strip of huge section words on top.
 */
@Composable
fun NavFrame(
    current: Section,
    counts: Map<Section, Int>,
    onSelect: (Section) -> Unit,
    content: @Composable BoxScope.() -> Unit,
) {
    when (Z.t.id) {
        ThemeId.Poster -> Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.statusBars)) {
            SectionStrip(current, counts, onSelect)
            Box(Modifier.weight(1f).fillMaxWidth(), content = content)
        }
        ThemeId.Swiss -> Column(Modifier.fillMaxSize()) {
            Box(Modifier.weight(1f).fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars), content = content)
            SwissBar(current, onSelect)
        }
        ThemeId.Revu -> Box(Modifier.fillMaxSize()) {
            Box(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.statusBars), content = content)
            RevuTabs(current, onSelect, Modifier.align(Alignment.BottomCenter))
        }
    }
}

/** Bottom padding a scrolling screen needs so its last item clears the navigation. */
val NavClearance get() = 120.dp

@Composable
private fun SectionStrip(current: Section, counts: Map<Section, Int>, onSelect: (Section) -> Unit) {
    val order = Section.entries
    val start = order.indexOf(current)
    val rotated = order.drop(start) + order.take(start)
    val style = Z.type.display.copy(fontSize = 46.sp)
    Row(
        Modifier
            .fillMaxWidth()
            .graphicsLayer(compositingStrategy = CompositingStrategy.Offscreen)
            .drawWithContent {
                drawContent()
                drawRect(
                    Brush.horizontalGradient(0.55f to Color.Black, 1f to Color.Transparent, startX = 0f, endX = size.width),
                    blendMode = BlendMode.DstIn,
                )
            }
            .horizontalScroll(rememberScrollState())
            .padding(start = 20.dp, top = 14.dp, bottom = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        for (s in rotated) {
            val active = s == current
            val ink = Z.c.ink.copy(alpha = if (active) 1f else 0.45f)
            Row(Modifier.clickable(remember { MutableInteractionSource() }, null) { onSelect(s) }, verticalAlignment = Alignment.Top) {
                Text(s.title, style = style, color = ink)
                val n = counts[s]
                if (active && n != null) Text(
                    "$n",
                    Modifier.padding(start = 4.dp, top = 4.dp),
                    style = style.copy(fontSize = 13.sp, lineHeight = 14.sp, letterSpacing = 0.sp, fontWeight = androidx.compose.ui.text.font.FontWeight(650)),
                    color = ink,
                )
            }
        }
    }
}

@Composable
private fun SwissBar(current: Section, onSelect: (Section) -> Unit) {
    val c = Z.c
    Column(
        Modifier
            .fillMaxWidth()
            .background(c.ground.copy(alpha = 0.92f))
            .windowInsetsPadding(WindowInsets.navigationBars),
    ) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(c.line))
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
            Section.entries.forEachIndexed { i, s ->
                val active = s == current
                Column(
                    Modifier
                        .weight(1f)
                        .clickable(remember { MutableInteractionSource() }, null) { onSelect(s) }
                        .padding(top = 0.dp, bottom = 14.dp),
                ) {
                    Box(Modifier.fillMaxWidth().height(2.dp).background(if (active) c.ink else Color.Transparent))
                    Spacer(Modifier.height(10.dp))
                    Text("%02d".format(i + 1), Modifier.padding(start = 4.dp), style = Z.type.label, color = if (active) c.ink else c.ink3)
                    Text(s.title, Modifier.padding(start = 4.dp, top = 2.dp), style = Z.type.title.copy(fontSize = 17.sp), color = if (active) c.ink else c.ink3)
                }
            }
        }
    }
}

@Composable
private fun RevuTabs(current: Section, onSelect: (Section) -> Unit, modifier: Modifier) {
    val c = Z.c
    Row(
        modifier
            .windowInsetsPadding(WindowInsets.navigationBars)
            .padding(bottom = 14.dp)
            .shadow(14.dp, RoundedCornerShape(50), ambientColor = Color(0x22000000), spotColor = Color(0x22000000))
            .clip(RoundedCornerShape(50))
            .background(Color.White)
            .border(1.dp, c.line, RoundedCornerShape(50))
            .padding(5.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        for (s in Section.entries) {
            val active = s == current
            val icon = when (s) {
                Section.Devices -> "Bulb"
                Section.Automations -> "timer"
                Section.Settings -> "sliders"
            }
            Row(
                Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (active) c.raised else Color.Transparent)
                    .clickable { onSelect(s) }
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                io.github.itisnotkeshav.zuri.ui.ZIcon(icon, if (active) c.ink else c.ink3, size = 18.dp)
                Spacer(Modifier.width(7.dp))
                Text(s.title, style = Z.type.button, color = if (active) c.ink else c.ink2)
            }
        }
    }
}

/** Revu's brand mark: the sun over the horizon, used beside the Revu headline. */
@Composable
fun RevuSun(modifier: Modifier = Modifier) {
    Box(modifier.size(28.dp).clip(RoundedCornerShape(7.dp)).background(Color(0xFF111113))) {
        Box(
            Modifier.align(Alignment.Center).offset(y = 3.dp).size(14.dp, 7.dp)
                .clip(RoundedCornerShape(topStart = 7.dp, topEnd = 7.dp)).background(Color(0xFFF4A979)),
        )
        Box(Modifier.align(Alignment.Center).offset(y = 7.dp).size(16.dp, 1.5.dp).background(Color(0xFFF4F4F5)))
    }
}

/** A coloured dot, Revu's restrained way of showing a light's colour. */
@Composable
fun Dot(color: Color, modifier: Modifier = Modifier, size: androidx.compose.ui.unit.Dp = 8.dp) {
    Box(modifier.size(size).clip(CircleShape).background(color))
}

// ---------------------------------------------------------------- tiles

/**
 * A device tile. [lit] is the light's colour while it is on. Swiss: a hairline cell with the
 * colour glowing in its corner. Revu: a white sheet, the colour kept to the icon. Poster: the
 * whole tile filled with the colour made loud.
 */
@Composable
fun Tile(
    lit: Color?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    val t = Z.t
    val shape = t.shapes.tile
    when (t.id) {
        ThemeId.Poster -> {
            val fill by animateColorAsState(lit?.let(::loudColor) ?: t.colors.surface, tween(300), label = "tile")
            val palette = if (lit != null) posterPalette(fill) else t.colors
            WithPalette(palette.copy(ground = fill)) {
                Column(
                    modifier.clip(shape).background(fill).border(t.shapes.border, PosterInk, shape).opener(shape, onClick = onClick),
                    content = content,
                )
            }
        }
        ThemeId.Swiss -> {
            val glow by animateColorAsState(lit ?: Color.Transparent, tween(300), label = "glow")
            Column(
                modifier
                    .clip(shape)
                    .background(t.colors.surface)
                    .drawBehind {
                        if (glow.alpha > 0f) drawRect(
                            Brush.radialGradient(listOf(glow.copy(alpha = 0.55f), glow.copy(alpha = 0f)), Offset(0f, 0f), size.width * 0.95f),
                        )
                    }
                    .border(t.shapes.border, t.colors.line, shape)
                    .opener(shape, onClick = onClick),
                content = content,
            )
        }
        ThemeId.Revu -> Column(
            modifier
                .shadow(0.5.dp, shape, ambientColor = Color(0x14000000), spotColor = Color(0x14000000))
                .clip(shape)
                .background(t.colors.surface)
                .border(t.shapes.border, t.colors.line, shape)
                .opener(shape, onClick = onClick),
            content = content,
        )
    }
}

/** A device's icon in its badge. Lit badges take the light's colour. */
@Composable
fun IconBadge(icon: String, lit: Color?, modifier: Modifier = Modifier, size: androidx.compose.ui.unit.Dp = 44.dp, rpm: Float = 0f) {
    val t = Z.t
    val c = t.colors
    val shape = when (t.id) {
        ThemeId.Swiss -> RoundedCornerShape(5.dp)
        ThemeId.Revu -> RoundedCornerShape(size * 0.3f)
        ThemeId.Poster -> CircleShape
    }
    val (bg, fg) = when {
        t.id == ThemeId.Poster -> (if (lit != null) c.ink else Color.Transparent) to (if (lit != null) c.ground else c.ink)
        lit == null -> c.raised to c.ink3
        t.id == ThemeId.Revu -> lit.copy(alpha = 0.28f) to c.ink
        else -> lit to (if (lit.luminance() > 0.5f) c.ink else Color.White)
    }
    var m = modifier.size(size).clip(shape).background(bg)
    if (t.id == ThemeId.Poster) m = m.border(t.shapes.border, c.ink, shape)
    Box(m, contentAlignment = Alignment.Center) {
        if (rpm > 0f) io.github.itisnotkeshav.zuri.ui.SpinningIcon(icon, rpm, fg, size * 0.56f)
        else io.github.itisnotkeshav.zuri.ui.ZIcon(icon, fg, size = size * 0.5f)
    }
}

/** The app's mark at the top of a section. Poster's section strip is its mark, so it shows none. */
@Composable
fun Brand(modifier: Modifier = Modifier) {
    val t = Z.t
    when (t.id) {
        ThemeId.Poster -> Spacer(modifier)
        ThemeId.Swiss -> Row(modifier, verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(10.dp).clip(RoundedCornerShape(2.dp)).background(t.colors.ink))
            Spacer(Modifier.width(8.dp))
            Text("ZURI", style = t.type.label.copy(fontSize = 12.sp), color = t.colors.ink)
            Text("  /  LOCAL LIGHT CONTROL", style = t.type.label, color = t.colors.ink3)
        }
        ThemeId.Revu -> Row(modifier, verticalAlignment = Alignment.CenterVertically) {
            RevuSun()
            Spacer(Modifier.width(10.dp))
            Text("Zuri", style = t.type.title.copy(fontSize = 17.sp), color = t.colors.ink)
        }
    }
}

/** A small preview of a theme for the theme picker; draws without touching the system bars. */
@Composable
fun ThemeSwatch(id: ThemeId, modifier: Modifier = Modifier) {
    ZuriTheme(id) {
        val t = Z.t
        val c = t.colors
        when (id) {
            ThemeId.Swiss -> Box(modifier.background(c.ground)) {
                SwissField(SwissBloom, Modifier.matchParentSize(), strength = 0.9f)
                Column(Modifier.padding(12.dp)) {
                    Text("ZURI", style = t.type.label.copy(fontSize = 8.sp), color = c.ink)
                    Spacer(Modifier.height(6.dp))
                    Text("Aa", style = t.type.display.copy(fontSize = 38.sp), color = c.ink)
                    Spacer(Modifier.weight(1f))
                    Box(Modifier.fillMaxWidth().height(28.dp).clip(RoundedCornerShape(4.dp)).background(c.surface).border(1.dp, c.line, RoundedCornerShape(4.dp)))
                }
            }
            ThemeId.Revu -> Box(modifier.background(c.ground).padding(8.dp)) {
                Column(
                    Modifier.fillMaxSize().clip(RoundedCornerShape(12.dp)).background(Color.White)
                        .border(1.dp, c.line, RoundedCornerShape(12.dp)).padding(10.dp),
                ) {
                    RevuSun(Modifier.size(18.dp))
                    Spacer(Modifier.height(6.dp))
                    Text("Aa", style = t.type.display.copy(fontSize = 38.sp), color = c.ink)
                    Spacer(Modifier.weight(1f))
                    Box(Modifier.width(54.dp).height(20.dp).clip(RoundedCornerShape(50)).background(c.ink))
                }
            }
            ThemeId.Poster -> Column(modifier.background(PosterYellow).padding(12.dp)) {
                Text("Aa", style = t.type.display.copy(fontSize = 42.sp), color = PosterInk)
                Spacer(Modifier.weight(1f))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(22.dp).clip(CircleShape).background(PosterLime).border(2.dp, PosterInk, CircleShape))
                    Box(Modifier.size(22.dp).clip(CircleShape).background(PosterOrange).border(2.dp, PosterInk, CircleShape))
                }
                Spacer(Modifier.height(6.dp))
                Box(Modifier.fillMaxWidth().height(22.dp).clip(RoundedCornerShape(50)).background(PosterInk))
            }
        }
    }
}
