package io.github.itisnotkeshav.zuri.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.itisnotkeshav.zuri.core.LightIconKind
import io.github.itisnotkeshav.zuri.core.cast.CastKind

private val cache = HashMap<Pair<String, Float>, ImageVector>()

/** The desktop's icon set (generated into IconPaths.kt), as Compose vectors. */
fun iconVector(name: String, stroke: Float = 2f): ImageVector = synchronized(cache) {
    cache.getOrPut(name to stroke) {
        val paths = ICON_PATHS[name] ?: ICON_PATHS.getValue("Bulb")
        ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).apply {
            for ((d, filled) in paths) {
                val nodes = PathParser().parsePathString(d).toNodes()
                if (filled) {
                    addPath(nodes, fill = SolidColor(Color.Black))
                } else {
                    addPath(
                        nodes,
                        stroke = SolidColor(Color.Black),
                        strokeLineWidth = stroke,
                        strokeLineCap = StrokeCap.Round,
                        strokeLineJoin = StrokeJoin.Round,
                    )
                }
            }
        }.build()
    }
}

@Composable
fun ZIcon(name: String, tint: Color, modifier: Modifier = Modifier, size: Dp = 20.dp, stroke: Float = 2f) {
    val v = remember(name, stroke) { iconVector(name, stroke) }
    Image(v, contentDescription = null, modifier = modifier.size(size), colorFilter = ColorFilter.tint(tint))
}

val LightIconKind.iconName: String get() = name

val CastKind.iconName: String
    get() = when (this) {
        CastKind.Speaker -> "speaker"
        CastKind.Tv -> "tv"
        CastKind.Group -> "speakers"
    }
