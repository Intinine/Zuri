package io.github.itisnotkeshav.zuri.core.providers

import io.github.itisnotkeshav.zuri.core.LightMode
import io.github.itisnotkeshav.zuri.core.LightProtocol
import io.github.itisnotkeshav.zuri.core.Rgb
import io.github.itisnotkeshav.zuri.core.SmartLight
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.util.concurrent.atomic.AtomicLong

/** Yeelight: SSDP discovery on 239.255.255.250:1982, JSON-RPC over TCP 55443. Ported from `providers/yeelight.rs`. */
class YeelightProvider : LightProvider {
    override val protocol = LightProtocol.Yeelight
    private val nextId = AtomicLong(0)

    override suspend fun discover(timeoutMs: Long): List<SmartLight> {
        val msg = "M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1982\r\nMAN: \"ssdp:discover\"\r\nST: wifi_bulb\r\n\r\n".toByteArray()
        val replies = Net.udpCollect(listOf(InetAddress.getByName("239.255.255.250")), SSDP_PORT, msg, timeoutMs)
        val found = LinkedHashMap<String, SmartLight>()
        for ((ip, bytes) in replies) parseSsdp(bytes.decodeToString(), ip)?.let { found.putIfAbsent(it.ipAddress, it) }
        return found.values.toList()
    }

    override suspend fun query(ip: String): SmartLight? {
        val id = nextId.incrementAndGet()
        val cmd = """{"id":$id,"method":"get_prop","params":["power","bright","ct","rgb","name","model"]}""" + "\r\n"
        return parseGetProp(tcp(ip, cmd, 1200, id) ?: return null, ip)
    }

    private suspend fun rpc(ip: String, method: String, params: String): Boolean {
        val id = nextId.incrementAndGet()
        return tcp(ip, """{"id":$id,"method":"$method","params":$params}""" + "\r\n", 1000, id) != null
    }

    override suspend fun setPower(ip: String, on: Boolean): Boolean {
        val p = if (on) "on" else "off"
        val id = nextId.incrementAndGet()
        val reply = tcp(ip, """{"id":$id,"method":"set_power","params":["$p","smooth",500]}""" + "\r\n", 1000, id)
        return reply?.contains("\"result\":[\"ok\"]") == true
    }

    override suspend fun setBrightness(ip: String, percent: Int) = rpc(ip, "set_bright", "[${percent.coerceIn(1, 100)},\"smooth\",500]")
    override suspend fun setTemperature(ip: String, kelvin: Int) = rpc(ip, "set_ct_abx", "[${kelvin.coerceIn(1700, 6500)},\"smooth\",500]")
    override suspend fun setRgb(ip: String, rgb: Rgb) = rpc(ip, "set_rgb", "[${rgb.packed()},\"smooth\",500]")
    override suspend fun setScene(ip: String, sceneId: Int, speed: Int?) = rpc(ip, "set_scene", "[\"color\",16711680,100]")
    override suspend fun setSpeed(ip: String, speed: Int) = true
    override suspend fun pulse(ip: String) = rpc(ip, "start_cf", "[2,1,\"500,2,2700,10,500,2,2700,100\"]")
    override suspend fun reboot(ip: String) = false

    private suspend fun tcp(ip: String, command: String, timeoutMs: Int, expectedId: Long? = null): String? = withContext(Dispatchers.IO) {
        if (!Net.isIpv4(ip)) return@withContext null
        runCatching {
            Socket().use { s ->
                s.connect(InetSocketAddress(ip.trim(), PORT), timeoutMs)
                s.soTimeout = timeoutMs
                s.getOutputStream().write(command.toByteArray())
                val reader = BufferedReader(InputStreamReader(s.getInputStream()))
                readResponseLine(reader, expectedId)
            }
        }.getOrNull()
    }

    companion object {
        const val PORT = 55443
        const val SSDP_PORT = 1982

        /** Reads newline-delimited JSON lines, skipping unsolicited `props` notifications. */
        internal fun readResponseLine(reader: BufferedReader, expectedId: Long? = null): String? {
            repeat(16) {
                val line = reader.readLine()?.trim() ?: return null
                if (line.isEmpty()) return@repeat
                val obj = parseObject(line) ?: return@repeat
                if (obj["method"] != null && obj["result"] == null && obj["error"] == null) return@repeat
                val id = (obj["id"] as? JsonPrimitive)?.contentOrNull?.toLongOrNull()
                if (expectedId == null || id == expectedId) return line
            }
            return null
        }

        fun parseGetProp(resp: String, ip: String): SmartLight? {
            val arr = parseObject(resp)?.get("result") as? JsonArray ?: return null
            fun at(i: Int): String = (arr.getOrNull(i) as? JsonPrimitive)?.contentOrNull ?: ""
            var light = SmartLight(protocol = LightProtocol.Yeelight, ipAddress = ip, isOnline = true, moduleName = "Yeelight Smart Bulb")
            light = light.copy(isOn = at(0).equals("on", ignoreCase = true))
            at(1).toIntOrNull()?.let { light = light.copy(brightness = it.coerceIn(1, 100)) }
            at(2).toIntOrNull()?.let { light = light.copy(colorTemperature = it.coerceIn(2000, 6500)) }
            at(3).toLongOrNull()?.let {
                val c = Rgb.unpack(it)
                light = light.copy(color = c, currentMode = if (c != Rgb.BLACK) LightMode.Color else light.currentMode)
            }
            at(4).takeIf { it.isNotBlank() }?.let { light = light.copy(customName = it) }
            at(5).takeIf { it.isNotBlank() }?.let { light = light.copy(moduleName = "Yeelight $it") }
            return light
        }

        fun parseSsdp(packet: String, senderIp: String): SmartLight? {
            val h = HashMap<String, String>()
            for (line in packet.lines()) {
                val i = line.indexOf(':')
                if (i > 0) h[line.substring(0, i).trim().lowercase()] = line.substring(i + 1).trim()
            }
            if (h.isEmpty()) return null
            val ip = h["location"]?.takeIf { it.startsWith("yeelight://") }?.removePrefix("yeelight://")
                ?.substringBefore(':')?.takeIf { it.isNotEmpty() } ?: senderIp
            var light = SmartLight(protocol = LightProtocol.Yeelight, ipAddress = ip, isOnline = true, moduleName = "Yeelight Bulb")
            h["model"]?.let { light = light.copy(moduleName = "Yeelight $it") }
            h["id"]?.let { light = light.copy(macAddress = it) }
            h["name"]?.takeIf { it.isNotBlank() }?.let { light = light.copy(customName = it) }
            h["power"]?.let { light = light.copy(isOn = it.equals("on", ignoreCase = true)) }
            h["bright"]?.toIntOrNull()?.let { light = light.copy(brightness = it.coerceIn(1, 100)) }
            h["ct"]?.toIntOrNull()?.let { light = light.copy(colorTemperature = it.coerceIn(2000, 6500)) }
            h["rgb"]?.toLongOrNull()?.let { light = light.copy(color = Rgb.unpack(it)) }
            return light
        }
    }
}
