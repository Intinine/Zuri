package io.github.itisnotkeshav.zuri.core.providers

import io.github.itisnotkeshav.zuri.core.LightMode
import io.github.itisnotkeshav.zuri.core.LightProtocol
import io.github.itisnotkeshav.zuri.core.Rgb
import io.github.itisnotkeshav.zuri.core.SmartLight
import io.github.itisnotkeshav.zuri.core.kelvinToRgb
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlin.math.roundToInt

/** WLED: HTTP JSON API (`/json`, `/json/state`). Ported from `providers/wled.rs`. */
class WledProvider(private val mdns: MdnsBrowser) : LightProvider {
    override val protocol = LightProtocol.WLED

    /** WLED announces itself over mDNS. */
    override suspend fun discover(timeoutMs: Long): List<SmartLight> =
        mdns.browse("_wled._tcp", timeoutMs).map { it.ip }.distinct().mapNotNull { query(it) }

    override suspend fun query(ip: String): SmartLight? {
        if (!Net.isIpv4(ip)) return null
        val body = Net.http("GET", "http://${ip.trim()}/json") ?: return null
        return parse(parseObject(body) ?: return null, ip)
    }

    private suspend fun post(ip: String, json: String): Boolean =
        Net.isIpv4(ip) && Net.http("POST", "http://${ip.trim()}/json/state", json) != null

    override suspend fun setPower(ip: String, on: Boolean) = post(ip, """{"on":$on}""")
    override suspend fun setBrightness(ip: String, percent: Int) =
        post(ip, """{"bri":${(percent / 100.0 * 255.0).roundToInt().coerceIn(1, 255)}}""")
    override suspend fun setTemperature(ip: String, kelvin: Int) = setRgb(ip, kelvinToRgb(kelvin))
    override suspend fun setRgb(ip: String, rgb: Rgb) = post(ip, """{"seg":[{"col":[[${rgb.r},${rgb.g},${rgb.b}]]}]}""")
    override suspend fun setScene(ip: String, sceneId: Int, speed: Int?) =
        post(ip, """{"seg":[{"fx":${sceneId.coerceAtMost(117)},"sx":${speed ?: 128}}]}""")
    override suspend fun setSpeed(ip: String, speed: Int) = post(ip, """{"seg":[{"sx":$speed}]}""")
    override suspend fun pulse(ip: String) = post(ip, """{"seg":[{"fx":1,"sx":200}]}""")
    override suspend fun reboot(ip: String) = post(ip, """{"rb":true}""")

    companion object {
        fun parse(root: JsonObject, ip: String): SmartLight? {
            val info = root.obj("info") ?: return null
            val state = root.obj("state") ?: return null
            val bri = state.long("bri") ?: 255
            var color = Rgb.WHITE
            val primary = ((state["seg"] as? JsonArray)?.firstOrNull() as? JsonObject)
                ?.get("col")?.let { (it as? JsonArray)?.firstOrNull() as? JsonArray }
            if (primary != null && primary.size >= 3) {
                color = Rgb(
                    (primary[0].asLong() ?: 255).toInt(),
                    (primary[1].asLong() ?: 255).toInt(),
                    (primary[2].asLong() ?: 255).toInt(),
                )
            }
            return SmartLight(
                protocol = LightProtocol.WLED,
                ipAddress = ip,
                macAddress = info.str("mac") ?: "",
                customName = info.str("name") ?: "WLED Lightstrip",
                moduleName = "WLED Lightstrip Controller",
                firmwareVersion = info.str("ver") ?: "",
                isOnline = true,
                isOn = state.bool("on") ?: false,
                brightness = (bri / 255.0 * 100.0).roundToInt().coerceIn(1, 100),
                color = color,
                currentMode = LightMode.Color,
            )
        }
    }
}

/**
 * Philips Hue: finds bridges by local mDNS (`_hue._tcp`) and reads `/api/config`. Control needs
 * bridge pairing, which the desktop app hasn't built yet either, so every setter reports failure.
 * Ported from `providers/hue.rs`.
 */
class HueProvider(private val mdns: MdnsBrowser) : LightProvider {
    override val protocol = LightProtocol.PhilipsHue

    override suspend fun discover(timeoutMs: Long): List<SmartLight> =
        mdns.browse("_hue._tcp", timeoutMs).map { it.ip }.distinct().mapNotNull { query(it) }

    override suspend fun query(ip: String): SmartLight? {
        if (!Net.isIpv4(ip)) return null
        val body = Net.http("GET", "http://${ip.trim()}/api/config") ?: return null
        return parseConfig(parseObject(body) ?: return null, ip)
    }

    override suspend fun setPower(ip: String, on: Boolean) = false
    override suspend fun setBrightness(ip: String, percent: Int) = false
    override suspend fun setTemperature(ip: String, kelvin: Int) = false
    override suspend fun setRgb(ip: String, rgb: Rgb) = false
    override suspend fun setScene(ip: String, sceneId: Int, speed: Int?) = false
    override suspend fun setSpeed(ip: String, speed: Int) = false
    override suspend fun pulse(ip: String) = false
    override suspend fun reboot(ip: String) = false

    companion object {
        fun parseConfig(doc: JsonObject, ip: String): SmartLight? {
            val name = doc.str("name") ?: return null
            doc.str("modelid") ?: return null
            return SmartLight(
                protocol = LightProtocol.PhilipsHue,
                ipAddress = ip,
                macAddress = doc.str("mac") ?: "",
                customName = name,
                moduleName = "Philips Hue Bridge",
                firmwareVersion = doc.str("swversion") ?: "",
                isOnline = true,
                isOn = true,
                brightness = 100,
                currentMode = LightMode.White,
            )
        }
    }
}
