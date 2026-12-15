package io.github.itisnotkeshav.zuri.ui

import android.animation.ValueAnimator
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.CornerBasedShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.composed
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.util.lerp
import kotlinx.coroutines.withContext

/*
 * Expand and open. A screen grows out of the thing that was pressed and shrinks back into it; a
 * dialog grows from the centre. With the system's "Remove animations" on, both only fade.
 */

private val Emphasized = CubicBezierEasing(0.2f, 0f, 0f, 1f)
private const val OPEN_MS = 420
private const val CLOSE_MS = 300
private const val FADE_MS = 160

/** "Remove animations" sets the duration scale to 0, which would skip the fade too. */
private object FullDuration : MotionDurationScale {
    override val scaleFactor = 1f
}

/** How far open something is, `0..1`, and whether it may move or only fade. */
class Expansion {
    private val progress = Animatable(0f)
    val value: Float get() = progress.value
    var reduced by mutableStateOf(!ValueAnimator.areAnimatorsEnabled())
        private set

    suspend fun animateTo(open: Boolean) {
        reduced = !ValueAnimator.areAnimatorsEnabled()
        val target = if (open) 1f else 0f
        if (reduced) withContext(FullDuration) { progress.animateTo(target, tween(FADE_MS)) }
        else progress.animateTo(target, tween(if (open) OPEN_MS else CLOSE_MS, easing = Emphasized))
    }
}

/** Where a press happened: the pressed element's bounds in the window and its corner radius. */
data class Origin(val bounds: Rect, val corner: Float)

/** The element being pressed right now, read by [Nav.go] while its click runs. */
class PressOrigin {
    var current: Origin? = null
}

val LocalPressOrigin = staticCompositionLocalOf { PressOrigin() }

/** [clickable] that also says where it is, so a screen it opens can grow out of it. */
fun Modifier.opener(shape: Shape, enabled: Boolean = true, onClick: () -> Unit): Modifier = composed {
    val press = LocalPressOrigin.current
    val density = LocalDensity.current
    val at = remember { arrayOfNulls<LayoutCoordinates>(1) }
    onPlaced { at[0] = it }.clickable(enabled = enabled) {
        press.current = at[0]?.takeIf { it.isAttached }?.let {
            val size = Size(it.size.width.toFloat(), it.size.height.toFloat())
            Origin(it.boundsInRoot(), (shape as? CornerBasedShape)?.topStart?.toPx(size, density) ?: 0f)
        }
        try {
            onClick()
        } finally {
            press.current = null
        }
    }
}

/** The top-left part of a layer, [height] tall, with rounded corners. */
private class Window(private val height: Float, private val corner: Float) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline =
        Outline.Rounded(RoundRect(0f, 0f, size.width, height, CornerRadius(corner)))
}

/** Draws a full-size screen as a window growing from [origin] (or from the centre) to the whole area. */
fun Modifier.expandFrom(e: Expansion, origin: Origin?): Modifier = graphicsLayer {
    val p = e.value
    if (e.reduced) {
        alpha = p
        return@graphicsLayer
    }
    if (p >= 1f || size.minDimension <= 0f) return@graphicsLayer
    val full = Rect(0f, 0f, size.width, size.height)
    val from = origin?.bounds?.takeIf { it.width > 0f && it.height > 0f } ?: full.deflateBy(0.2f)
    val now = lerp(from, full, p)
    val scale = now.width / size.width
    transformOrigin = TransformOrigin(0f, 0f)
    scaleX = scale
    scaleY = scale
    translationX = now.left
    translationY = now.top
    shape = Window(now.height / scale, lerp(origin?.corner ?: 0f, 0f, p) / scale)
    clip = true
    // The tile shows through at the very start, so it seems to turn into the screen.
    alpha = (p / 0.18f).coerceAtMost(1f)
}

private fun Rect.deflateBy(f: Float) = Rect(left + width * f, top + height * f, right - width * f, bottom - height * f)

/** The dialog counterpart of [expandFrom]: grows from its centre. */
fun Modifier.expandFromCentre(e: Expansion): Modifier = graphicsLayer {
    val p = e.value
    alpha = if (e.reduced) p else (p / 0.4f).coerceAtMost(1f)
    if (!e.reduced) {
        scaleX = lerp(0.6f, 1f, p)
        scaleY = scaleX
    }
}

val LocalExpansion = compositionLocalOf<Expansion?> { null }

/** Keeps [content] (a dialog) on screen until it has finished closing. */
@Composable
fun Presence(open: Boolean, content: @Composable () -> Unit) {
    val expansion = remember { Expansion() }
    var present by remember { mutableStateOf(open) }
    if (open) present = true
    LaunchedEffect(open) {
        expansion.animateTo(open)
        if (!open) present = false
    }
    if (present) CompositionLocalProvider(LocalExpansion provides expansion, content = content)
}
