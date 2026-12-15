package io.github.itisnotkeshav.zuri.core

import kotlinx.serialization.Serializable
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt

/** An sRGB colour, each channel `0..255`. Ported from limelight-core `color.rs`. */
@Serializable
data class Rgb(val r: Int, val g: Int, val b: Int) {
    fun toHex(): String = "#%02X%02X%02X".format(r, g, b)

    /** Packed `0xRRGGBB`, as Yeelight wants it. */
    fun packed(): Int = (r shl 16) or (g shl 8) or b

    companion object {
        val WHITE = Rgb(255, 255, 255)
        val BLACK = Rgb(0, 0, 0)

        fun of(r: Int, g: Int, b: Int) = Rgb(r.coerceIn(0, 255), g.coerceIn(0, 255), b.coerceIn(0, 255))

        fun unpack(v: Long) = Rgb(((v shr 16) and 0xFF).toInt(), ((v shr 8) and 0xFF).toInt(), (v and 0xFF).toInt())

        /** `#RRGGBB`, `RRGGBB` or `AARRGGBB`. */
        fun fromHex(hex: String): Rgb? {
            val t = hex.trim().removePrefix("#")
            val s = when (t.length) {
                6 -> t
                8 -> t.substring(2)
                else -> return null
            }
            val v = s.toLongOrNull(16) ?: return null
            return unpack(v)
        }
    }
}

data class ColorSwatch(val name: String, val rgb: Rgb)

val PRESET_SWATCHES = listOf(
    ColorSwatch("Ruby Red", Rgb(0xFF, 0x3B, 0x30)),
    ColorSwatch("Amber Orange", Rgb(0xFF, 0x95, 0x00)),
    ColorSwatch("Sun Yellow", Rgb(0xFF, 0xCC, 0x00)),
    ColorSwatch("Emerald Green", Rgb(0x34, 0xC7, 0x59)),
    ColorSwatch("Turquoise", Rgb(0x00, 0xC7, 0xBE)),
    ColorSwatch("Ocean Blue", Rgb(0x00, 0x7A, 0xFF)),
    ColorSwatch("Royal Indigo", Rgb(0x58, 0x56, 0xD6)),
    ColorSwatch("Vibrant Purple", Rgb(0xAF, 0x52, 0xDE)),
    ColorSwatch("Hot Pink", Rgb(0xFF, 0x2D, 0x55)),
    ColorSwatch("Candle Warm (2200K)", Rgb(0xFF, 0xE0, 0xB2)),
    ColorSwatch("Soft White (3000K)", Rgb(0xFF, 0xF9, 0xC4)),
    ColorSwatch("Daylight White (6500K)", Rgb(0xFF, 0xFF, 0xFF)),
)

val KELVIN_PRESETS = listOf(
    "Candle" to 2000,
    "Warm" to 2700,
    "Soft" to 3200,
    "Neutral" to 4000,
    "Daylight" to 5000,
    "Cool" to 6500,
)

/** Tanner Helland's blackbody approximation. */
fun kelvinToRgb(kelvin: Int): Rgb {
    val temp = kelvin.coerceIn(1000, 12000) / 100.0
    val red = if (temp <= 66.0) 255.0 else (329.698727446 * (temp - 60.0).pow(-0.1332047592)).coerceIn(0.0, 255.0)
    val green = if (temp <= 66.0) {
        (99.4708025861 * ln(temp) - 161.1195681661).coerceIn(0.0, 255.0)
    } else {
        (288.1221695283 * (temp - 60.0).pow(-0.0755148492)).coerceIn(0.0, 255.0)
    }
    val blue = when {
        temp >= 66.0 -> 255.0
        temp <= 19.0 -> 0.0
        else -> (138.5177312231 * ln(temp - 10.0) - 305.0447927307).coerceIn(0.0, 255.0)
    }
    return Rgb(red.toInt(), green.toInt(), blue.toInt())
}

/** Hue in degrees, saturation and brightness in `0..1`. */
data class Hsb(val hue: Double, val saturation: Double, val brightness: Double)

fun rgbToHsb(rgb: Rgb): Hsb {
    val rd = rgb.r / 255.0
    val gd = rgb.g / 255.0
    val bd = rgb.b / 255.0
    val mx = max(rd, max(gd, bd))
    val mn = min(rd, min(gd, bd))
    val delta = mx - mn
    var hue = 0.0
    if (delta > EPS) {
        hue = when {
            abs(mx - rd) < EPS -> 60.0 * (((gd - bd) / delta).mod(6.0))
            abs(mx - gd) < EPS -> 60.0 * (((bd - rd) / delta) + 2.0)
            else -> 60.0 * (((rd - gd) / delta) + 4.0)
        }
    }
    val sat = if (mx <= EPS) 0.0 else delta / mx
    return Hsb(hue, sat, mx)
}

fun hsbToRgb(hueDeg: Double, saturation: Double, brightness: Double): Rgb {
    val hue = hueDeg.mod(360.0)
    val sat = saturation.coerceIn(0.0, 1.0)
    val v = brightness.coerceIn(0.0, 1.0)
    val sector = floor(hue / 60.0).toInt() % 6
    val f = hue / 60.0 - floor(hue / 60.0)
    val vv = (v * 255.0).roundToInt()
    val p = (v * (1.0 - sat) * 255.0).roundToInt()
    val q = (v * (1.0 - f * sat) * 255.0).roundToInt()
    val t = (v * (1.0 - (1.0 - f) * sat) * 255.0).roundToInt()
    return when (sector) {
        0 -> Rgb(vv, t, p)
        1 -> Rgb(q, vv, p)
        2 -> Rgb(p, vv, t)
        3 -> Rgb(p, q, vv)
        4 -> Rgb(t, p, vv)
        else -> Rgb(vv, p, q)
    }
}

fun relativeLuminance(rgb: Rgb): Double {
    fun lin(c: Int): Double {
        val s = c / 255.0
        return if (s <= 0.03928) s / 12.92 else ((s + 0.055) / 1.055).pow(2.4)
    }
    return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b)
}

fun contrastRatio(a: Rgb, b: Rgb): Double {
    val la = relativeLuminance(a)
    val lb = relativeLuminance(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
}

/** [preferred] if it reads on [background], else whichever of near-black or white reads better. */
fun readableOn(background: Rgb, preferred: Rgb, minRatio: Double): Rgb {
    if (contrastRatio(background, preferred) >= minRatio) return preferred
    val dark = Rgb(24, 24, 28)
    return if (contrastRatio(background, dark) >= contrastRatio(background, Rgb.WHITE)) dark else Rgb.WHITE
}

fun blend(a: Rgb, b: Rgb, t: Float): Rgb {
    val k = t.coerceIn(0f, 1f)
    fun lerp(c0: Int, c1: Int) = (c0 + (c1 - c0) * k).roundToInt()
    return Rgb(lerp(a.r, b.r), lerp(a.g, b.g), lerp(a.b, b.b))
}

private const val EPS = 2.220446049250313e-16
