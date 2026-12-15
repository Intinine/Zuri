package io.github.itisnotkeshav.zuri.core.providers

import io.github.itisnotkeshav.zuri.core.LightMode
import io.github.itisnotkeshav.zuri.core.LightProtocol
import io.github.itisnotkeshav.zuri.core.Rgb
import io.github.itisnotkeshav.zuri.core.SmartLight
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

/** WiZ Connected: JSON-RPC over UDP 38899. Ported from `providers/wiz.rs`. */
class WizProvider : LightProvider {
    override val protocol = LightProtocol.WiZ

    override suspend fun discover(timeoutMs: Long): List<SmartLight> = coroutineScope {
        val replies = Net.udpCollect(Net.broadcastTargets(), PORT, GET_PILOT, timeoutMs)
        val found = LinkedHashMap<String, SmartLight>()
        for ((ip, bytes) in replies) parsePilot(bytes.decodeToString(), ip)?.let { found.putIfAbsent(ip, it) }
        found.values.map { async { withSystemConfig(it) } }.awaitAll()
    }

    override suspend fun query(ip: String): SmartLight? {
        var reply: ByteArray? = null
        repeat(2) { if (reply == null) reply = Net.udpRequestReply(ip, PORT, GET_PILOT, 700) }
        val light = parsePilot(reply?.decodeToString() ?: return null, ip) ?: return null
        return withSystemConfig(light)
    }

    private fun pilot(params: Map<String, Any>) = buildJsonObject {
        put("method", "setPilot")
        putJsonObject("params") {
            for ((k, v) in params) when (v) {
                is Boolean -> put(k, v)
                is Int -> put(k, v)
            }
        }
    }.toString()

    private suspend fun send(ip: String, body: String) = Net.udpRequestReply(ip, PORT, body.toByteArray(), 800) != null

    override suspend fun setPower(ip: String, on: Boolean) = send(ip, pilot(mapOf("state" to on)))
    override suspend fun setBrightness(ip: String, percent: Int) = send(ip, pilot(mapOf("dimming" to percent.coerceIn(10, 100))))
    override suspend fun setTemperature(ip: String, kelvin: Int) = send(ip, pilot(mapOf("temp" to kelvin.coerceIn(2200, 6500))))
    override suspend fun setRgb(ip: String, rgb: Rgb) = send(ip, pilot(mapOf("r" to rgb.r, "g" to rgb.g, "b" to rgb.b)))
    override suspend fun setScene(ip: String, sceneId: Int, speed: Int?) =
        send(ip, pilot(buildMap { put("sceneId", sceneId); if (speed != null) put("speed", speed.coerceIn(10, 200)) }))
    override suspend fun setSpeed(ip: String, speed: Int) = send(ip, pilot(mapOf("speed" to speed.coerceIn(10, 200))))
    override suspend fun pulse(ip: String) = send(ip, """{"method":"pulse","params":{"delta":-50,"duration":800}}""")
    override suspend fun reboot(ip: String) = send(ip, """{"method":"reboot","params":{}}""")

    private suspend fun withSystemConfig(light: SmartLight): SmartLight {
        val reply = Net.udpRequestReply(light.ipAddress, PORT, GET_SYSTEM_CONFIG, 600) ?: return light
        val result = parseObject(reply.decodeToString())?.obj("result") ?: return light
        return light.copy(
            moduleName = result.str("moduleName") ?: light.moduleName,
            firmwareVersion = result.str("fwVersion") ?: light.firmwareVersion,
            macAddress = result.str("mac") ?: light.macAddress,
        )
    }

    companion object {
        const val PORT = 38899
        private val GET_PILOT = """{"method":"getPilot","params":{}}""".toByteArray()
        private val GET_SYSTEM_CONFIG = """{"method":"getSystemConfig","params":{}}""".toByteArray()

        fun parsePilot(json: String, ip: String): SmartLight? {
            val result = parseObject(json)?.obj("result") ?: return null
            var light = SmartLight(protocol = LightProtocol.WiZ, ipAddress = ip, isOnline = true, moduleName = "WiZ Smart Light")
            result.str("mac")?.let { light = light.copy(macAddress = it) }
            result.long("rssi")?.let { light = light.copy(rssi = it.toInt()) }
            result.bool("state")?.let { light = light.copy(isOn = it) }
            result.long("dimming")?.let { light = light.copy(brightness = it.toInt().coerceIn(1, 100)) }
            result.long("speed")?.let { light = light.copy(speed = it.toInt().coerceIn(10, 200)) }
            var hasScene = false
            result.long("sceneId")?.let {
                light = light.copy(currentSceneId = it.toInt())
                if (it > 0) {
                    light = light.copy(currentMode = LightMode.Scene)
                    hasScene = true
                }
            }
            var hasRgb = false
            val r = result.long("r")
            val g = result.long("g")
            val b = result.long("b")
            if (r != null && g != null && b != null) {
                light = light.copy(color = Rgb(r.toInt() and 0xFF, g.toInt() and 0xFF, b.toInt() and 0xFF))
                hasRgb = light.color != Rgb.BLACK
            }
            result.long("temp")?.let {
                light = light.copy(colorTemperature = it.toInt().coerceIn(2000, 6500))
                if (!hasScene && !hasRgb) light = light.copy(currentMode = LightMode.Temperature)
            }
            if (!hasScene && hasRgb && light.currentMode != LightMode.Temperature) light = light.copy(currentMode = LightMode.Color)
            return light
        }
    }
}
