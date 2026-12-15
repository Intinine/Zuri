package io.github.itisnotkeshav.zuri.core.providers

import io.github.itisnotkeshav.zuri.core.LightMode
import io.github.itisnotkeshav.zuri.core.LightProtocol
import io.github.itisnotkeshav.zuri.core.Rgb
import io.github.itisnotkeshav.zuri.core.SmartLight
import io.github.itisnotkeshav.zuri.core.hsbToRgb
import io.github.itisnotkeshav.zuri.core.rgbToHsb
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.roundToInt

/** LIFX LAN protocol: little-endian binary over UDP 56700. Ported from `providers/lifx.rs`. */
class LifxProvider : LightProvider {
    override val protocol = LightProtocol.LIFX

    override suspend fun discover(timeoutMs: Long): List<SmartLight> = coroutineScope {
        val replies = Net.udpCollect(Net.broadcastTargets(), PORT, header(2, 0, tagged = true), timeoutMs)
        replies.map { it.first }.distinct().map { ip -> async { query(ip) } }.awaitAll().filterNotNull()
    }

    override suspend fun query(ip: String): SmartLight? {
        val resp = Net.udpRequestReply(ip, PORT, header(101, 0, tagged = false), 1000) ?: return null
        return parseState(resp, ip)
    }

    private suspend fun send(ip: String, packet: ByteArray) = Net.udpRequestReply(ip, PORT, packet, 800) != null

    override suspend fun setPower(ip: String, on: Boolean) = send(ip, setPowerPacket(on, 300))

    override suspend fun setBrightness(ip: String, percent: Int): Boolean {
        val light = query(ip) ?: return false
        val bri = (percent / 100.0 * 65535.0).coerceIn(0.0, 65535.0).toInt()
        val hsb = rgbToHsb(light.color)
        return send(ip, setColorPacket((hsb.hue / 360.0 * 65535.0).toInt(), (hsb.saturation * 65535.0).toInt(), bri, light.colorTemperature, 300))
    }

    override suspend fun setTemperature(ip: String, kelvin: Int) = send(ip, setColorPacket(0, 0, 65535, kelvin.coerceIn(2000, 9000), 300))

    override suspend fun setRgb(ip: String, rgb: Rgb): Boolean {
        val hsb = rgbToHsb(rgb)
        return send(ip, setColorPacket((hsb.hue / 360.0 * 65535.0).toInt(), (hsb.saturation * 65535.0).toInt(), (hsb.brightness * 65535.0).toInt(), 3500, 300))
    }

    override suspend fun setScene(ip: String, sceneId: Int, speed: Int?) = true
    override suspend fun setSpeed(ip: String, speed: Int) = true

    override suspend fun pulse(ip: String): Boolean {
        val off = Net.udpRequestReply(ip, PORT, setPowerPacket(false, 150), 500)
        delay(250)
        val on = Net.udpRequestReply(ip, PORT, setPowerPacket(true, 150), 500)
        return off != null && on != null
    }

    override suspend fun reboot(ip: String) = false

    companion object {
        const val PORT = 56700

        fun header(type: Int, payloadLen: Int, tagged: Boolean, ackRequired: Boolean = false): ByteArray {
            val b = ByteBuffer.allocate(36).order(ByteOrder.LITTLE_ENDIAN)
            b.putShort(0, (36 + payloadLen).toShort())
            b.putShort(2, (if (tagged) 0x3400 else 0x1400).toShort())
            b.putInt(4, 12345) // source
            if (ackRequired) b.put(22, 0x02) // ack_required = 1
            b.put(23, 1) // sequence
            b.putShort(32, type.toShort())
            return b.array()
        }

        fun setPowerPacket(on: Boolean, durationMs: Int): ByteArray {
            val b = ByteBuffer.allocate(42).order(ByteOrder.LITTLE_ENDIAN)
            b.put(header(117, 6, false, ackRequired = true))
            b.putShort((if (on) 65535 else 0).toShort())
            b.putInt(durationMs)
            return b.array()
        }

        fun setColorPacket(hue: Int, sat: Int, bri: Int, kelvin: Int, durationMs: Int): ByteArray {
            val b = ByteBuffer.allocate(49).order(ByteOrder.LITTLE_ENDIAN)
            b.put(header(102, 13, false, ackRequired = true))
            b.put(0) // reserved
            b.putShort(hue.toShort())
            b.putShort(sat.toShort())
            b.putShort(bri.toShort())
            b.putShort(kelvin.toShort())
            b.putInt(durationMs)
            return b.array()
        }

        fun parseState(resp: ByteArray, ip: String): SmartLight? {
            if (resp.size < 80) return null
            val b = ByteBuffer.wrap(resp).order(ByteOrder.LITTLE_ENDIAN)
            fun u16(at: Int) = b.getShort(at).toInt() and 0xFFFF
            if (u16(32) != 107) return null
            val mac = (8 until 14).joinToString(":") { "%02x".format(resp[it].toInt() and 0xFF) }
            val hue = u16(36)
            val sat = u16(38)
            val bri = u16(40)
            val kelvin = u16(42)
            val power = u16(46)
            val label = String(resp, 48, 32, Charsets.UTF_8).trimEnd('\u0000').trim()
            return SmartLight(
                protocol = LightProtocol.LIFX,
                ipAddress = ip,
                macAddress = mac,
                moduleName = "LIFX Smart Light",
                customName = label.ifEmpty { "LIFX Light" },
                isOnline = true,
                isOn = power > 0,
                brightness = (bri / 65535.0 * 100.0).roundToInt().coerceIn(1, 100),
                colorTemperature = kelvin.coerceIn(2000, 9000),
                color = hsbToRgb(hue / 65535.0 * 360.0, sat / 65535.0, bri / 65535.0),
                currentMode = if (sat > 1000) LightMode.Color else LightMode.Temperature,
            )
        }
    }
}
