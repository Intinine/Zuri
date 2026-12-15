package io.github.itisnotkeshav.zuri.cast

import io.github.itisnotkeshav.zuri.core.cast.CastDevice
import io.github.itisnotkeshav.zuri.core.cast.CastMessage
import io.github.itisnotkeshav.zuri.core.cast.DEFAULT_RECEIVER_APP
import io.github.itisnotkeshav.zuri.core.cast.MAX_FRAME_LEN
import io.github.itisnotkeshav.zuri.core.cast.NS_CONNECTION
import io.github.itisnotkeshav.zuri.core.cast.NS_HEARTBEAT
import io.github.itisnotkeshav.zuri.core.cast.NS_MEDIA
import io.github.itisnotkeshav.zuri.core.cast.NS_RECEIVER
import io.github.itisnotkeshav.zuri.core.cast.appSession
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.selects.onTimeout
import kotlinx.coroutines.selects.select
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import kotlinx.serialization.json.Json
import java.io.DataInputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.security.SecureRandom
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.X509TrustManager

/**
 * One Cast v2 session: launch the Default Media Receiver, load [url], keep the connection alive
 * until [stop] completes or the speaker ends it. Ported from limelight-cast `session.rs`.
 */
class CastSession(private val device: CastDevice) {
    private var requestId = 0L
    private lateinit var out: OutputStream

    private data class Msg(val m: CastMessage, val p: JsonObject)

    /** Throws [CastError] with a message for people. [onPlaying] runs once playback starts. */
    suspend fun run(url: String, stop: CompletableDeferred<Unit>, onPlaying: () -> Unit) = withContext(Dispatchers.IO) {
        val socket = connect()
        try {
            out = socket.outputStream
            val input = DataInputStream(socket.inputStream)
            coroutineScope {
                val inbox = Channel<Result<Msg>>(Channel.UNLIMITED)
                val reader = launch(Dispatchers.IO) {
                    while (true) {
                        val r = runCatching { readFrame(input) }
                        inbox.send(r)
                        if (r.isFailure) break
                    }
                }
                try {
                    session(inbox, url, stop, onPlaying)
                } finally {
                    // Close the socket before exiting coroutineScope so reader unblocks from readFrame().
                    runCatching { socket.close() }
                    reader.cancel()
                }
            }
        } finally {
            runCatching { socket.close() }
        }
    }

    private suspend fun session(inbox: Channel<Result<Msg>>, url: String, stop: CompletableDeferred<Unit>, onPlaying: () -> Unit) {
        send(RECEIVER, NS_CONNECTION, obj { put("type", "CONNECT") })
        val launchId = send(RECEIVER, NS_RECEIVER, obj { put("type", "LAUNCH"); put("appId", DEFAULT_RECEIVER_APP) })
        val (transport, sessionId) = waitFor(inbox) { msg, p ->
            if (msg.namespace != NS_RECEIVER) return@waitFor null
            if (p.type == "LAUNCH_ERROR" && p.reqId == launchId) return@waitFor Result.failure(CastError("${device.name} refused to start the player"))
            if (p.type == "RECEIVER_STATUS") appSession(p)?.let { Result.success(it) } else null
        }
        send(transport, NS_CONNECTION, obj { put("type", "CONNECT") })
        val loadId = send(transport, NS_MEDIA, obj {
            put("type", "LOAD")
            put("autoplay", true)
            putJsonObject("media") {
                put("contentId", url)
                put("contentType", "audio/wav")
                put("streamType", "LIVE")
                putJsonObject("metadata") { put("metadataType", 0); put("title", "Phone audio"); put("subtitle", "Zuri") }
            }
        })
        waitFor(inbox) { msg, p ->
            if (msg.namespace != NS_MEDIA) return@waitFor null
            when (p.type) {
                "LOAD_FAILED", "LOAD_CANCELLED", "INVALID_REQUEST" -> if (p.reqId == loadId) Result.failure(unreachable()) else null
                "MEDIA_STATUS" -> {
                    val statuses = (p["status"] as? kotlinx.serialization.json.JsonArray) ?: return@waitFor null
                    statuses.firstNotNullOfOrNull { s ->
                        val o = s as? JsonObject ?: return@firstNotNullOfOrNull null
                        when ((o["playerState"] as? JsonPrimitive)?.contentOrNull) {
                            "PLAYING", "BUFFERING" -> Result.success(Unit)
                            "IDLE" -> if ((o["idleReason"] as? JsonPrimitive)?.contentOrNull == "ERROR") Result.failure(unreachable()) else null
                            else -> null
                        }
                    }
                }
                else -> null
            }
        }
        onPlaying()

        var missedPongs = 0
        var nextBeat = System.currentTimeMillis() + 5000
        while (true) {
            val left = (nextBeat - System.currentTimeMillis()).coerceAtLeast(0)
            val event: Any? = select {
                stop.onAwait { STOP }
                inbox.onReceive { it }
                onTimeout(left) { BEAT }
            }
            when {
                event === STOP -> {
                    runCatching { send(RECEIVER, NS_RECEIVER, obj { put("type", "STOP"); put("sessionId", sessionId) }) }
                    return
                }
                event === BEAT -> {
                    if (missedPongs >= 3) throw CastError("Lost contact with ${device.name}")
                    missedPongs++
                    send(RECEIVER, NS_HEARTBEAT, obj { put("type", "PING") })
                    nextBeat = System.currentTimeMillis() + 5000
                }
                else -> {
                    @Suppress("UNCHECKED_CAST")
                    val result = event as Result<Msg>
                    val (msg, p) = result.getOrElse { throw CastError("Speaker closed the connection") }
                    missedPongs = 0
                    when {
                        msg.namespace == NS_HEARTBEAT && p.type == "PING" -> send(msg.source, NS_HEARTBEAT, obj { put("type", "PONG") })
                        msg.namespace == NS_CONNECTION && p.type == "CLOSE" && msg.source == transport -> throw CastError("${device.name} ended the cast")
                        msg.namespace == NS_RECEIVER && p.type == "RECEIVER_STATUS" && appSession(p)?.second != sessionId ->
                            throw CastError("${device.name} switched to another app")
                    }
                }
            }
        }
    }

    /** Reads until [pick] returns a result, answering heartbeats along the way. */
    private suspend fun <T> waitFor(inbox: Channel<Result<Msg>>, pick: (CastMessage, JsonObject) -> Result<T>?): T =
        withTimeoutOrNull(STEP_TIMEOUT_MS) {
            while (true) {
                val (msg, p) = inbox.receive().getOrElse { throw CastError("Speaker closed the connection") }
                if (msg.namespace == NS_HEARTBEAT && p.type == "PING") {
                    send(msg.source, NS_HEARTBEAT, obj { put("type", "PONG") })
                    continue
                }
                pick(msg, p)?.let { return@withTimeoutOrNull it.getOrThrow() }
            }
            @Suppress("UNREACHABLE_CODE")
            error("unreachable")
        } ?: throw CastError("Speaker stopped responding")

    private fun send(dest: String, ns: String, payload: JsonObject): Long {
        requestId++
        val body = if (ns != NS_CONNECTION && ns != NS_HEARTBEAT) {
            JsonObject(payload + ("requestId" to JsonPrimitive(requestId)))
        } else {
            payload
        }
        val frame = CastMessage(SENDER, dest, ns, body.toString()).encode()
        try {
            synchronized(this) { out.write(frame); out.flush() }
        } catch (e: Exception) {
            throw CastError("Cast connection lost: ${e.message}")
        }
        return requestId
    }

    private fun readFrame(input: DataInputStream): Msg {
        val len = input.readInt()
        if (len < 0 || len > MAX_FRAME_LEN) throw CastError("Speaker sent an oversized message")
        val body = ByteArray(len)
        input.readFully(body)
        val msg = CastMessage.decode(body) ?: throw CastError("Malformed message from speaker")
        val payload = runCatching { Json.parseToJsonElement(msg.payload).jsonObject }.getOrDefault(JsonObject(emptyMap()))
        return Msg(msg, payload)
    }

    /**
     * Cast receivers present self-signed device certificates, so the chain can't be checked
     * against public roots. This trust manager is used for this one socket only.
     */
    private fun connect(): SSLSocket {
        val trustDevice = object : X509TrustManager {
            override fun checkClientTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
            override fun checkServerTrusted(chain: Array<out X509Certificate>?, authType: String?) {}
            override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
        }
        val ctx = SSLContext.getInstance("TLS").apply { init(null, arrayOf(trustDevice), SecureRandom()) }
        val tcp = Socket()
        try {
            tcp.connect(InetSocketAddress(device.ip, device.port), STEP_TIMEOUT_MS.toInt())
        } catch (e: Exception) {
            runCatching { tcp.close() }
            throw CastError("Could not reach ${device.name}: ${e.message}")
        }
        return try {
            (ctx.socketFactory.createSocket(tcp, device.ip, device.port, true) as SSLSocket).apply { startHandshake() }
        } catch (e: Exception) {
            runCatching { tcp.close() }
            throw CastError("Secure connection to ${device.name} failed: ${e.message}")
        }
    }

    private fun unreachable() = CastError("${device.name} couldn’t reach this phone’s audio. Make sure both are on the same Wi-Fi, then try again.")

    private val JsonObject.type: String? get() = (this["type"] as? JsonPrimitive)?.contentOrNull
    private val JsonObject.reqId: Long? get() = (this["requestId"] as? JsonPrimitive)?.longOrNull
    private fun obj(build: kotlinx.serialization.json.JsonObjectBuilder.() -> Unit) = buildJsonObject(build)

    companion object {
        private const val SENDER = "sender-zuri"
        private const val RECEIVER = "receiver-0"
        private const val STEP_TIMEOUT_MS = 15_000L
        private val STOP = Any()
        private val BEAT = Any()
    }
}

class CastError(message: String) : Exception(message)
