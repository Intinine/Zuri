package io.github.itisnotkeshav.zuri.net

import io.github.itisnotkeshav.zuri.core.fan.FAN_COMMAND_PORT
import io.github.itisnotkeshav.zuri.core.fan.FAN_LISTEN_PORT
import io.github.itisnotkeshav.zuri.core.fan.FanCommand
import io.github.itisnotkeshav.zuri.core.fan.FanPacket
import io.github.itisnotkeshav.zuri.core.fan.FanProtocol
import io.github.itisnotkeshav.zuri.core.fan.FanState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.SocketTimeoutException

/** An Atomberg fan heard on the LAN. Ported from limelight-atomberg `lib.rs`. */
data class Fan(
    /** The fan's MAC, 12 lowercase hex digits. */
    val id: String,
    val name: String,
    /** Atomberg's series code, like R1 or I1. Empty until a beacon names it. */
    val series: String,
    val ip: String,
    val online: Boolean,
    val dimmable: Boolean,
    val lightModes: Boolean,
    /** Null until the fan reports its state (it does after any change). */
    val state: FanState?,
)

/**
 * Listens on UDP 5625 for fan beacons and state packets. Commands go only to fans heard on that
 * port, at the address they were heard from. A fan is offline after 10 s without a packet and
 * forgotten after 10 min.
 */
class FanController(private val multicast: MulticastHold) {
    private val _fans = MutableStateFlow<List<Fan>>(emptyList())
    val fans: StateFlow<List<Fan>> = _fans.asStateFlow()
    private val _error = MutableStateFlow<String?>(null)
    val listenError: StateFlow<String?> = _error.asStateFlow()

    private val seen = HashMap<String, Long>()
    private val entries = LinkedHashMap<String, Fan>()
    private var startRefs = 0
    @Volatile private var thread: Thread? = null
    @Volatile private var socket: DatagramSocket? = null

    /** Starts listening (ref-counted so foreground UI and background automations don't collide). */
    @Synchronized
    fun start() {
        startRefs++
        if (thread != null) return
        val s = runCatching {
            DatagramSocket(null).apply {
                reuseAddress = true
                broadcast = true
                soTimeout = 1000
                bind(InetSocketAddress(FAN_LISTEN_PORT))
            }
        }.getOrElse {
            _error.value = "Can't listen for Atomberg fans on UDP port $FAN_LISTEN_PORT: ${it.message}"
            return
        }
        _error.value = null
        socket = s
        multicast.acquire()
        thread = Thread({ listen(s) }, "zuri-atomberg").apply { isDaemon = true; start() }
    }

    @Synchronized
    fun stop() {
        if (startRefs > 0) startRefs--
        if (startRefs > 0) return
        thread ?: return
        thread = null
        socket?.close()
        socket = null
        multicast.release()
    }

    private fun listen(s: DatagramSocket) {
        val buf = ByteArray(2048)
        while (thread != null && !s.isClosed) {
            var changed = false
            try {
                val p = DatagramPacket(buf, buf.size)
                s.receive(p)
                val from = p.address
                if (!demo && from is Inet4Address && (from.isSiteLocalAddress || from.isLinkLocalAddress)) {
                    FanProtocol.parse(buf.copyOf(p.length))?.let { changed = record(it, from.hostAddress!!) }
                }
            } catch (_: SocketTimeoutException) {
            } catch (_: Exception) {
                if (s.isClosed) break
            }
            if (demo) continue
            if (age() || changed) publish()
        }
    }

    @Synchronized
    private fun record(packet: FanPacket, ip: String): Boolean {
        val id = packet.id
        val before = entries[id]
        var fan = before ?: Fan(id, "Atomberg fan ${id.substring(8).uppercase()}", "", ip, true, false, false, null)
        seen[id] = System.currentTimeMillis()
        fan = fan.copy(ip = ip, online = true)
        fan = when (packet) {
            is FanPacket.Beacon -> if (packet.series.isEmpty()) fan else fan.copy(
                series = packet.series,
                dimmable = FanProtocol.hasDimmableLight(packet.series),
                lightModes = FanProtocol.hasLightModes(packet.series),
            )
            is FanPacket.State -> fan.copy(state = packet.state)
        }
        entries[id] = fan
        return fan != before
    }

    @Synchronized
    private fun age(): Boolean {
        val now = System.currentTimeMillis()
        var changed = false
        val it = entries.entries.iterator()
        while (it.hasNext()) {
            val (id, fan) = it.next()
            val since = now - (seen[id] ?: now)
            if (since > FORGET_AFTER_MS) {
                it.remove(); seen.remove(id); changed = true
            } else if (since > OFFLINE_AFTER_MS && fan.online) {
                entries[id] = fan.copy(online = false); changed = true
            }
        }
        return changed
    }

    @Synchronized
    private fun publish() {
        _fans.value = entries.values.sortedWith(compareBy({ it.name }, { it.id }))
    }

    /** Waits up to [timeoutMs] for [id] to be heard (a cold-started automation has heard nothing yet). */
    suspend fun awaitFan(id: String, timeoutMs: Long): Boolean =
        withTimeoutOrNull(timeoutMs) { fans.first { list -> list.any { it.id == id && it.online } } } != null

    /** Sends [cmd] to the fan [id]. Returns an error message, or null on success. */
    suspend fun send(id: String, cmd: FanCommand): String? {
        cmd.validate()?.let { return it }
        val fan = synchronized(this) { entries[id] } ?: return "That fan hasn't been seen on the network"
        if (!fan.online) return "${fan.name} is offline"
        val err = if (demo) null else withContext(Dispatchers.IO) {
            runCatching {
                DatagramSocket().use { s ->
                    val bytes = cmd.payload().toByteArray()
                    s.send(DatagramPacket(bytes, bytes.size, InetAddress.getByName(fan.ip), FAN_COMMAND_PORT))
                }
            }.exceptionOrNull()
        }
        if (err != null) return "Couldn't reach the fan: ${err.message}"
        synchronized(this) {
            entries[id]?.let { entries[id] = it.copy(state = (it.state ?: FanState()).apply(cmd)) }
        }
        publish()
        return null
    }

    /** Demo mode: show these fans; commands only change the shown state. */
    @Volatile private var demo = false

    @Synchronized
    fun showDemo(demo: List<Fan>?) {
        this.demo = demo != null
        entries.clear(); seen.clear()
        demo?.forEach { entries[it.id] = it; seen[it.id] = Long.MAX_VALUE / 2 }
        publish()
    }

    companion object {
        private const val OFFLINE_AFTER_MS = 10_000L
        private const val FORGET_AFTER_MS = 600_000L
    }
}
