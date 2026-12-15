package io.github.itisnotkeshav.zuri.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.animation.core.animateFloat
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogWindowProvider
import io.github.itisnotkeshav.zuri.core.ThemeId
import io.github.itisnotkeshav.zuri.ui.theme.Panel
import io.github.itisnotkeshav.zuri.ui.theme.Z
import kotlinx.coroutines.delay
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

/*
 * Controls drawn from the theme tokens. Each knows its theme's small habits (Revu's white thumb,
 * Swiss square knobs); screens just use them.
 */

private fun onColor(c: Color) = if (c.luminance() > 0.42f) Color(0xFF0B0B0F) else Color(0xFFF8F8F6)

@Composable
fun ZSwitch(checked: Boolean, onChange: ((Boolean) -> Unit)?, modifier: Modifier = Modifier) {
    val c = Z.c
    val t = Z.t
    val shape = Z.shapes.control
    val track by animateColorAsState(if (checked) c.accent else c.raised, label = "track")
    val x by animateDpAsState(if (checked) 20.dp else 0.dp, spring(dampingRatio = 0.62f, stiffness = Spring.StiffnessMedium), label = "x")
    val knob = when {
        checked -> c.onAccent
        t.id == ThemeId.Revu -> Color.White
        else -> c.ink
    }
    var m = modifier
        .size(48.dp, 28.dp)
        .clip(shape)
        .background(track)
        .semantics {
            role = Role.Switch
            stateDescription = if (checked) "On" else "Off"
        }
    if (!checked) m = m.border(Z.shapes.border, if (t.id == ThemeId.Revu) Color.Transparent else c.line, shape)
    if (onChange != null) m = m.clickable(role = Role.Switch) { onChange(!checked) }
    Box(m.padding(4.dp)) {
        var k = Modifier.offset(x = x).size(20.dp)
        if (t.id == ThemeId.Revu) k = k.shadow(2.dp, shape)
        Box(k.clip(shape).background(knob))
    }
}

enum class Tone { Primary, Secondary, Quiet, Danger }

@Composable
fun ZButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tone: Tone = Tone.Primary,
    icon: String? = null,
    enabled: Boolean = true,
) {
    val c = Z.c
    val shape = Z.shapes.control
    val (bg, fg) = when (tone) {
        Tone.Primary -> c.accent to c.onAccent
        Tone.Secondary -> Color.Transparent to c.ink
        Tone.Quiet -> c.raised to c.ink
        Tone.Danger -> Color.Transparent to c.danger
    }
    var m = modifier.heightIn(min = 46.dp).clip(shape).background(bg)
    if (tone == Tone.Secondary || tone == Tone.Danger) m = m.border(Z.shapes.border, if (tone == Tone.Danger) c.danger else c.line, shape)
    m = m.opener(shape, enabled, onClick).padding(horizontal = 18.dp, vertical = 12.dp)
    Row(m, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
        val a = if (enabled) 1f else 0.4f
        if (icon != null) {
            ZIcon(icon, fg.copy(alpha = a), size = 18.dp)
            Spacer(Modifier.width(8.dp))
        }
        Text(text, style = Z.type.button, color = fg.copy(alpha = a), maxLines = 1)
    }
}

@Composable
fun ZIconButton(
    icon: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tone: Tone = Tone.Quiet,
    size: Dp = 44.dp,
    rotate: Float = 0f,
    description: String = icon,
) {
    val c = Z.c
    val shape = Z.shapes.control
    val (bg, fg) = when (tone) {
        Tone.Primary -> c.accent to c.onAccent
        Tone.Secondary -> Color.Transparent to c.ink
        Tone.Quiet -> c.raised to c.ink
        Tone.Danger -> Color.Transparent to c.danger
    }
    var m = modifier
        .size(size)
        .clip(shape)
        .background(bg)
        .semantics {
            role = Role.Button
            contentDescription = description
        }
    if (tone == Tone.Secondary || tone == Tone.Danger) m = m.border(Z.shapes.border, if (tone == Tone.Danger) c.danger else c.line, shape)
    Box(m.opener(shape, onClick = onClick), contentAlignment = Alignment.Center) {
        ZIcon(icon, fg, Modifier.rotate(rotate), size = size * 0.45f)
    }
}

@Composable
fun ZChip(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    dot: Color? = null,
    icon: String? = null,
) {
    val c = Z.c
    val shape = Z.shapes.chip
    val bg by animateColorAsState(if (selected) c.accent else Color.Transparent, label = "chip")
    val fg = if (selected) c.onAccent else c.ink
    Row(
        modifier
            .height(38.dp)
            .clip(shape)
            .background(bg)
            .border(Z.shapes.border, if (selected) c.accent else c.line, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (dot != null) {
            Box(Modifier.size(12.dp).clip(CircleShape).background(dot).border(1.dp, fg.copy(alpha = 0.25f), CircleShape))
            Spacer(Modifier.width(8.dp))
        }
        if (icon != null) {
            ZIcon(icon, fg, size = 16.dp)
            Spacer(Modifier.width(6.dp))
        }
        Text(text, style = Z.type.button.copy(fontSize = 13.sp), color = fg, maxLines = 1)
    }
}

/** A row of options, one picked. */
@Composable
fun Segmented(options: List<String>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val c = Z.c
    val t = Z.t
    val shape = Z.shapes.control
    Row(
        modifier.height(44.dp).clip(shape).background(c.raised).border(if (t.id == ThemeId.Poster) Z.shapes.border else 0.dp, c.line, shape).padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        options.forEachIndexed { i, label ->
            val on = i == selected
            val revu = t.id == ThemeId.Revu
            val bg = when {
                !on -> Color.Transparent
                revu -> c.surface
                else -> c.accent
            }
            val fg = when {
                !on -> c.ink2
                revu -> c.ink
                else -> c.onAccent
            }
            var m = Modifier.weight(1f).fillMaxSize()
            if (on && revu) m = m.shadow(1.dp, shape)
            Box(m.clip(shape).background(bg).clickable { onSelect(i) }, contentAlignment = Alignment.Center) {
                Text(label, style = Z.type.button.copy(fontSize = 13.sp), color = fg, maxLines = 1)
            }
        }
    }
}

/** Maps a touch at [x] across [width] onto `0..1`. */
private fun frac(x: Float, width: Int) = (x / width.coerceAtLeast(1)).coerceIn(0f, 1f)

/** Down, then drag: calls [onFraction] with the finger's position. */
private fun Modifier.scrub(onFraction: (Float) -> Unit, onEnd: () -> Unit = {}): Modifier = pointerInput(Unit) {
    awaitEachGesture {
        val down = awaitFirstDown()
        down.consume()
        onFraction(frac(down.position.x, size.width))
        var pointerId = down.id
        while (true) {
            val event = awaitPointerEvent()
            val change = event.changes.firstOrNull { it.id == pointerId }
                ?: event.changes.firstOrNull()
                ?: break
            pointerId = change.id
            if (!change.pressed) {
                change.consume()
                break
            }
            if (change.positionChanged()) {
                change.consume()
                onFraction(frac(change.position.x, size.width))
            }
        }
        onEnd()
    }
}

/**
 * The big level slab (brightness, speed): a block that fills from the left in [tint] with the
 * value written across it. The value text flips colour where the fill passes under it.
 */
@Composable
fun LevelSlider(
    value: Int,
    range: IntRange,
    onChange: (Int) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    tint: Color? = null,
    height: Dp = 76.dp,
    format: (Int) -> String = { "$it%" },
) {
    val c = Z.c
    val t = Z.t
    val fill = if (t.id == ThemeId.Poster || tint == null) c.accent else tint
    val onFill = if (fill == c.accent) c.onAccent else onColor(fill)
    val span = (range.last - range.first).coerceAtLeast(1)
    val f = ((value - range.first).toFloat() / span).coerceIn(0f, 1f)
    val change by rememberUpdatedState(onChange)
    val shape = Z.shapes.card
    @Composable
    fun Legend(color: Color) = Row(Modifier.fillMaxSize().padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(if (t.upperLabels) label.uppercase() else label, style = Z.type.label, color = color)
        Spacer(Modifier.weight(1f))
        Text(format(value), style = Z.type.figure.copy(fontSize = 34.sp), color = color)
    }
    Box(
        modifier
            .fillMaxWidth()
            .height(height)
            .clip(shape)
            .background(c.raised)
            .border(Z.shapes.border, c.line, shape)
            .semantics {
                contentDescription = label
                progressBarRangeInfo = ProgressBarRangeInfo(
                    current = value.toFloat(),
                    range = range.first.toFloat()..range.last.toFloat(),
                )
            }
            .scrub({ change(range.first + Math.round(it * span)) }),
    ) {
        Legend(c.ink)
        Box(
            Modifier.matchParentSize().drawWithContent {
                clipRect(right = size.width * f) { this@drawWithContent.drawContent() }
            },
        ) {
            Box(Modifier.fillMaxSize().background(fill))
            Legend(onFill)
        }
    }
}

/** A thin slider on a painted track (colour temperature, hue, scene speed). */
@Composable
fun TrackSlider(
    fraction: Float,
    onChange: (Float) -> Unit,
    modifier: Modifier = Modifier,
    brush: Brush? = null,
    knob: Color? = null,
) {
    val c = Z.c
    val change by rememberUpdatedState(onChange)
    val shape = Z.shapes.control
    val f = fraction.coerceIn(0f, 1f)
    BoxWithConstraints(
        modifier
            .fillMaxWidth()
            .height(40.dp)
            .semantics { progressBarRangeInfo = ProgressBarRangeInfo(f, 0f..1f) }
            .scrub({ change(it) }),
        contentAlignment = Alignment.CenterStart,
    ) {
        val w = maxWidth
        Box(
            Modifier.fillMaxWidth().height(14.dp).clip(shape)
                .background(brush ?: SolidColor(c.raised))
                .border(Z.shapes.border.coerceAtMost(1.5.dp), c.line, shape),
        ) {
            if (brush == null) Box(Modifier.fillMaxWidth(f).fillMaxSize().background(c.accent))
        }
        val k = 28.dp
        Box(
            Modifier.offset(x = (w - k) * f).size(k)
                .shadow(3.dp, shape)
                .clip(shape)
                .background(knob ?: c.surface.copy(alpha = 1f))
                .border(2.dp, c.ink, shape),
        )
    }
}

@Composable
fun ZField(
    value: String,
    onChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier,
    keyboard: KeyboardType = KeyboardType.Text,
    onDone: (() -> Unit)? = null,
) {
    val c = Z.c
    val shape = Z.shapes.control
    BasicTextField(
        value = value,
        onValueChange = onChange,
        singleLine = true,
        textStyle = Z.type.body.copy(color = c.ink),
        cursorBrush = SolidColor(c.ink),
        keyboardOptions = KeyboardOptions(keyboardType = keyboard, imeAction = if (onDone != null) ImeAction.Done else ImeAction.Default),
        keyboardActions = KeyboardActions(onDone = { onDone?.invoke() }),
        modifier = modifier,
        decorationBox = { inner ->
            Box(
                Modifier.fillMaxWidth().height(48.dp).clip(shape).background(c.raised)
                    .border(Z.shapes.border, c.line, shape).padding(horizontal = 16.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (value.isEmpty()) Text(placeholder, style = Z.type.body, color = c.ink3, maxLines = 1, overflow = TextOverflow.Ellipsis)
                inner()
            }
        },
    )
}

/** A centred dialog card. Show it inside a [Presence] so it can close as well as open. */
@Composable
fun ZDialog(title: String, onDismiss: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    val expansion = LocalExpansion.current ?: error("ZDialog needs a Presence")
    Dialog(onDismissRequest = onDismiss) {
        val window = (LocalView.current.parent as? DialogWindowProvider)?.window
        LaunchedEffect(window, expansion) {
            window?.setWindowAnimations(0) // ours replaces the system's
            snapshotFlow { expansion.value }.collect { window?.setDimAmount(0.6f * it) }
        }
        Panel(Modifier.fillMaxWidth().expandFromCentre(expansion), fill = Z.c.surface.copy(alpha = 1f).compositeOver(Z.c.ground)) {
            Column(Modifier.padding(22.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text(title, style = Z.type.title.copy(fontSize = 22.sp), color = Z.c.ink)
                content()
            }
        }
    }
}

/** Back button and actions above a detail screen. */
@Composable
fun DetailBar(onBack: () -> Unit, actions: @Composable RowScope.() -> Unit = {}) {
    Row(
        Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars).padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        ZIconButton("chevron", onBack, tone = Tone.Secondary, rotate = 90f)
        Spacer(Modifier.weight(1f))
        actions()
    }
}

/** A labelled row: title and detail on the left, a control on the right. */
@Composable
fun SettingRow(title: String, detail: String? = null, modifier: Modifier = Modifier, trailing: @Composable () -> Unit = {}) {
    Row(modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, style = Z.type.title.copy(fontSize = 16.sp), color = Z.c.ink)
            if (detail != null) Text(detail, style = Z.type.small, color = Z.c.ink2, modifier = Modifier.padding(top = 2.dp))
        }
        Spacer(Modifier.width(12.dp))
        trailing()
    }
}

/** A hairline between rows inside a panel. */
@Composable
fun Rule(modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().height(if (Z.t.id == ThemeId.Poster) 1.5.dp else 1.dp).background(Z.c.line.copy(alpha = if (Z.t.id == ThemeId.Poster) 0.35f else 1f)))
}

/** A note in a muted box: for limits the person should know about. */
@Composable
fun Note(text: String, modifier: Modifier = Modifier, icon: String = "sparkles") {
    val c = Z.c
    Row(
        modifier.fillMaxWidth().clip(Z.shapes.tile).background(c.raised).padding(14.dp),
        verticalAlignment = Alignment.Top,
    ) {
        ZIcon(icon, c.ink2, size = 16.dp, modifier = Modifier.padding(top = 2.dp))
        Spacer(Modifier.width(10.dp))
        Text(text, style = Z.type.small, color = c.ink2)
    }
}

/** A button that repeats while held: time steppers. */
@Composable
fun RepeatButton(icon: String, onStep: () -> Unit, rotate: Float = 0f) {
    val step by rememberUpdatedState(onStep)
    val c = Z.c
    val shape = Z.shapes.control
    Box(
        Modifier.size(44.dp).clip(shape).border(Z.shapes.border, c.line, shape)
            .pointerInput(Unit) {
                coroutineScope {
                    awaitEachGesture {
                        awaitFirstDown()
                        step()
                        val job = launch {
                            delay(420)
                            while (true) { step(); delay(70) }
                        }
                        waitForUpOrCancellation()
                        job.cancel()
                    }
                }
            },
        contentAlignment = Alignment.Center,
    ) { ZIcon(icon, c.ink, Modifier.rotate(rotate), size = 20.dp) }
}

/** A spinning fan, faster at higher speeds. */
@Composable
fun SpinningIcon(name: String, rpm: Float, tint: Color, size: Dp) {
    val spin = androidx.compose.animation.core.rememberInfiniteTransition(label = "spin")
    val period = if (rpm <= 0f) 1 else (60_000f / rpm).toInt().coerceAtLeast(240)
    val deg by spin.animateFloat(
        0f, 360f,
        androidx.compose.animation.core.infiniteRepeatable(androidx.compose.animation.core.tween(period, easing = androidx.compose.animation.core.LinearEasing)),
        label = "deg",
    )
    ZIcon(name, tint, Modifier.rotate(if (rpm > 0f) deg else 0f), size = size)
}

/** Hue ramp for the colour slider. */
val HueBrush = Brush.horizontalGradient(
    listOf(Color(0xFFFF0000), Color(0xFFFFFF00), Color(0xFF00FF00), Color(0xFF00FFFF), Color(0xFF0000FF), Color(0xFFFF00FF), Color(0xFFFF0000)),
)
