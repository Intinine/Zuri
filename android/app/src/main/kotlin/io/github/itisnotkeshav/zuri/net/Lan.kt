package io.github.itisnotkeshav.zuri.net

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import io.github.itisnotkeshav.zuri.core.providers.MdnsBrowser
import io.github.itisnotkeshav.zuri.core.providers.MdnsService
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import java.net.Inet4Address
import kotlin.coroutines.resume

/**
 * Wi-Fi drivers drop multicast and most broadcast packets unless an app holds a MulticastLock.
 * SSDP (Yeelight), mDNS (Hue, Cast) and Atomberg beacons all need it. Counted, so nested
 * holders (a scan during fan listening) share one lock.
 */
class MulticastHold(context: Context) {
    private val lock = (context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager)
        .createMulticastLock("zuri-lan").apply { setReferenceCounted(true) }

    fun acquire() = runCatching { lock.acquire() }
    fun release() = runCatching { if (lock.isHeld) lock.release() }

    suspend fun <T> during(block: suspend () -> T): T {
        acquire()
        try {
            return block()
        } finally {
            release()
        }
    }
}

/** mDNS browsing with Android's NsdManager. Resolves one service at a time, as older APIs need. */
class NsdBrowser(context: Context, private val multicast: MulticastHold) : MdnsBrowser {
    private val nsd = context.applicationContext.getSystemService(Context.NSD_SERVICE) as NsdManager
    private val resolveLock = Mutex()

    override suspend fun browse(type: String, timeoutMs: Long): List<MdnsService> = multicast.during {
        val found = Channel<NsdServiceInfo>(Channel.UNLIMITED)
        val listener = object : NsdManager.DiscoveryListener {
            override fun onServiceFound(info: NsdServiceInfo) { found.trySend(info) }
            override fun onServiceLost(info: NsdServiceInfo) {}
            override fun onDiscoveryStarted(serviceType: String) {}
            override fun onDiscoveryStopped(serviceType: String) {}
            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) { found.close() }
            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
        }
        val started = runCatching { nsd.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, listener) }.isSuccess
        val results = LinkedHashMap<String, MdnsService>()
        if (started) {
            try {
                val deadline = System.currentTimeMillis() + timeoutMs
                while (true) {
                    val left = deadline - System.currentTimeMillis()
                    if (left <= 0) break
                    val info = withTimeoutOrNull(left) { found.receiveCatching().getOrNull() } ?: break
                    if (info.serviceName in results) continue
                    resolve(info, left.coerceAtMost(2500))?.let { results[info.serviceName] = it }
                }
            } finally {
                runCatching { nsd.stopServiceDiscovery(listener) }
            }
        } else {
            delay(0)
        }
        results.values.toList()
    }

    @Suppress("DEPRECATION")
    private suspend fun resolve(info: NsdServiceInfo, timeoutMs: Long): MdnsService? = resolveLock.withLock {
        withTimeoutOrNull(timeoutMs) {
            suspendCancellableCoroutine { cont ->
                val resolveListener = object : NsdManager.ResolveListener {
                    override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {
                        if (cont.isActive) cont.resume(null)
                    }

                    override fun onServiceResolved(s: NsdServiceInfo) {
                        // From Android 14 a service lists all its addresses and `host` may be its IPv6 one.
                        val hosts = if (Build.VERSION.SDK_INT >= 34) s.hostAddresses else listOfNotNull(s.host)
                        val ip = hosts.firstOrNull { it is Inet4Address }?.hostAddress
                        val txt = s.attributes.mapValues { (_, v) -> v?.decodeToString() ?: "" }
                        if (cont.isActive) cont.resume(ip?.let { MdnsService(s.serviceName, it, s.port, txt) })
                    }
                }
                if (Build.VERSION.SDK_INT >= 34) {
                    cont.invokeOnCancellation { runCatching { nsd.stopServiceResolution(resolveListener) } }
                }
                runCatching {
                    nsd.resolveService(info, resolveListener)
                }.onFailure { if (cont.isActive) cont.resume(null) }
            }
        }
    }
}
