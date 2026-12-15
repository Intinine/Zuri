package io.github.itisnotkeshav.zuri.core.providers

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.IOException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.SocketTimeoutException
import java.net.HttpURLConnection
import java.net.URL

/** Low-level LAN helpers shared by the drivers. All block on [Dispatchers.IO]. */
object Net {
    private const val SEND_ROUNDS = 3

    /** `255.255.255.255` plus each interface's directed IPv4 broadcast address. */
    fun broadcastTargets(): List<InetAddress> {
        val out = mutableListOf<InetAddress>(InetAddress.getByName("255.255.255.255"))
        runCatching {
            for (iface in NetworkInterface.getNetworkInterfaces()) {
                if (iface.isLoopback || !iface.isUp) continue
                for (a in iface.interfaceAddresses) {
                    val b = a.broadcast ?: continue
                    if (a.address is Inet4Address && b !in out) out += b
                }
            }
        }
        return out
    }

    /** True for an IPv4 literal like `192.168.1.40`. Hostnames are refused, so nothing is looked up. */
    fun isIpv4(raw: String): Boolean {
        val parts = raw.trim().split('.')
        return parts.size == 4 && parts.all { p -> p.isNotEmpty() && p.length <= 3 && p.all(Char::isDigit) && p.toInt() <= 255 }
    }

    private fun addr(ip: String): InetAddress? = if (isIpv4(ip)) InetAddress.getByName(ip.trim()) else null

    /** Sends one datagram and waits up to [timeoutMs] for one reply. */
    suspend fun udpRequestReply(ip: String, port: Int, payload: ByteArray, timeoutMs: Int): ByteArray? =
        withContext(Dispatchers.IO) {
            val target = addr(ip) ?: return@withContext null
            runCatching {
                DatagramSocket().use { s ->
                    s.soTimeout = timeoutMs
                    s.send(DatagramPacket(payload, payload.size, target, port))
                    val buf = ByteArray(4096)
                    val p = DatagramPacket(buf, buf.size)
                    s.receive(p)
                    buf.copyOf(p.length)
                }
            }.getOrNull()
        }

    /**
     * Sends [payload] to every target, three times over the first part of the window (Wi-Fi drops
     * broadcasts freely and bulbs in power save miss some), and collects `(sender ip, bytes)` replies
     * for [timeoutMs]. Repeated replies are kept; callers dedupe by device.
     * Throws when nothing could be sent, so "the network refused" isn't mistaken for "no lights".
     */
    suspend fun udpCollect(
        targets: List<InetAddress>,
        port: Int,
        payload: ByteArray,
        timeoutMs: Long,
    ): List<Pair<String, ByteArray>> = withContext(Dispatchers.IO) {
        val replies = mutableListOf<Pair<String, ByteArray>>()
        DatagramSocket(InetSocketAddress(0)).use { s ->
            s.broadcast = true
            val start = System.currentTimeMillis()
            val deadline = start + timeoutMs
            val gap = (timeoutMs / 5).coerceIn(1, 500)
            val buf = ByteArray(4096)
            var rounds = 0
            var sent = 0
            var refused: IOException? = null
            while (true) {
                val now = System.currentTimeMillis()
                if (now >= deadline) break
                if (rounds < SEND_ROUNDS && now >= start + rounds * gap) {
                    rounds++
                    for (t in targets) {
                        try {
                            s.send(DatagramPacket(payload, payload.size, t, port))
                            sent++
                        } catch (e: IOException) {
                            refused = e
                        }
                    }
                }
                val until = if (rounds < SEND_ROUNDS) minOf(deadline, start + rounds * gap) else deadline
                s.soTimeout = (until - System.currentTimeMillis()).toInt().coerceAtLeast(1)
                val p = DatagramPacket(buf, buf.size)
                try {
                    s.receive(p)
                } catch (_: SocketTimeoutException) {
                    continue
                }
                replies += p.address.hostAddress.orEmpty() to buf.copyOf(p.length)
            }
            if (sent == 0) refused?.let { throw it }
        }
        replies
    }

    /** One HTTP request to a device on the LAN. Returns the body for a 2xx answer. */
    suspend fun http(method: String, url: String, body: String? = null, timeoutMs: Int = 1200): String? =
        withContext(Dispatchers.IO) {
            runCatching {
                val c = URL(url).openConnection() as HttpURLConnection
                c.requestMethod = method
                c.connectTimeout = timeoutMs
                c.readTimeout = timeoutMs
                c.instanceFollowRedirects = false
                if (body != null) {
                    c.doOutput = true
                    c.setRequestProperty("Content-Type", "application/json")
                    c.outputStream.use { it.write(body.toByteArray()) }
                }
                try {
                    if (c.responseCode !in 200..299) null else c.inputStream.bufferedReader().use { it.readText() }
                } finally {
                    c.disconnect()
                }
            }.getOrNull()
        }
}

/** A service found by mDNS. The Android side implements [MdnsBrowser] with NsdManager. */
data class MdnsService(val name: String, val ip: String, val port: Int, val txt: Map<String, String>)

fun interface MdnsBrowser {
    /** Browses [type] (like `_googlecast._tcp`) for [timeoutMs] and returns what resolved. */
    suspend fun browse(type: String, timeoutMs: Long): List<MdnsService>
}
