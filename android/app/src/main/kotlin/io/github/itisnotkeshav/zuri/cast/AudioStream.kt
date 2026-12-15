package io.github.itisnotkeshav.zuri.cast

import android.annotation.SuppressLint
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.projection.MediaProjection
import android.os.Build
import androidx.annotation.RequiresApi
import io.github.itisnotkeshav.zuri.core.cast.wavHeader
import java.io.OutputStream
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.SecureRandom
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit

/*
 * The phone side of a cast, ported from limelight-cast `stream.rs`: capture what the phone plays
 * (AudioPlaybackCapture, the Android counterpart of WASAPI loopback; never the microphone) and serve
 * it as an endless 16-bit WAV stream to the one speaker being cast to, on an unguessable path.
 */

private const val SAMPLE_RATE = 48_000
private const val CHANNELS = 2
private const val FRAME_MS = 20
/** Captured audio older than this is dropped so latency can't grow without bound. */
private const val MAX_BACKLOG_MS = 250
private const val FRAME_BYTES = SAMPLE_RATE / 1000 * FRAME_MS * CHANNELS * 2

/** Captures other apps' playback. Apps that opt out of capture (some DRM players) stay silent. */
@RequiresApi(Build.VERSION_CODES.Q)
class PlaybackCapture(projection: MediaProjection) {
    private val record: AudioRecord
    private val backlog = java.util.ArrayDeque<ByteArray>()
    @Volatile private var running = true
    private val thread: Thread

    init {
        val config = AudioPlaybackCaptureConfiguration.Builder(projection)
            .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
            .addMatchingUsage(AudioAttributes.USAGE_GAME)
            .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
            .build()
        val format = AudioFormat.Builder()
            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .setSampleRate(SAMPLE_RATE)
            .setChannelMask(AudioFormat.CHANNEL_IN_STEREO)
            .build()
        val min = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_STEREO, AudioFormat.ENCODING_PCM_16BIT)
        record = buildRecord(config, format, maxOf(min, FRAME_BYTES * 8))
        try {
            record.startRecording()
        } catch (t: Throwable) {
            runCatching { record.release() }
            throw t
        }
        thread = Thread({
            val buf = ByteArray(FRAME_BYTES)
            while (running) {
                val n = record.read(buf, 0, buf.size)
                if (n > 0) synchronized(backlog) {
                    backlog.addLast(buf.copyOf(n))
                    var bytes = backlog.sumOf { it.size }
                    while (bytes > FRAME_BYTES * (MAX_BACKLOG_MS / FRAME_MS + 1)) bytes -= backlog.removeFirst().size
                }
            }
        }, "zuri-capture").apply { start() }
    }

    @SuppressLint("MissingPermission")
    private fun buildRecord(config: AudioPlaybackCaptureConfiguration, format: AudioFormat, size: Int) =
        AudioRecord.Builder().setAudioPlaybackCaptureConfig(config).setAudioFormat(format).setBufferSizeInBytes(size).build()

    /** Exactly one 20 ms frame, padded with silence when nothing plays (a quiet stream would stall the speaker). */
    fun nextFrame(): ByteArray {
        val out = ByteArray(FRAME_BYTES)
        var filled = 0
        synchronized(backlog) {
            while (filled < FRAME_BYTES && backlog.isNotEmpty()) {
                val head = backlog.removeFirst()
                val take = minOf(head.size, FRAME_BYTES - filled)
                head.copyInto(out, filled, 0, take)
                filled += take
                if (take < head.size) backlog.addFirst(head.copyOfRange(take, head.size))
            }
        }
        return out
    }

    fun stop() {
        running = false
        runCatching { record.stop() }
        thread.join(1000)
        if (!thread.isAlive) runCatching { record.release() }
    }
}

/** Serves the capture to [peer] only. */
class StreamServer(private val nextFrame: () -> ByteArray, private val peer: String) {
    private val server: ServerSocket
    val url: String
    private val path: String
    private val clients = CopyOnWriteArrayList<LinkedBlockingQueue<ByteArray>>()
    private val activeSockets = CopyOnWriteArrayList<Socket>()
    @Volatile private var running = true

    init {
        val local = localIpTowards(peer) ?: throw CastError("This phone isn't on the speaker's network")
        server = ServerSocket().apply { bind(InetSocketAddress(local, 0)) }
        val token = ByteArray(16).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
        path = "/$token.wav"
        url = "http://${local.hostAddress}:${server.localPort}$path"
        Thread(::accept, "zuri-stream-accept").apply { isDaemon = true; start() }
        Thread(::pace, "zuri-stream-pace").apply { isDaemon = true; start() }
    }

    private fun accept() {
        while (running) {
            val sock = runCatching { server.accept() }.getOrNull() ?: break
            if (sock.inetAddress.hostAddress != peer) {
                sock.close() // anyone but the target speaker
                continue
            }
            Thread({ serve(sock) }, "zuri-stream-client").apply { isDaemon = true; start() }
        }
    }

    /** One frame every 20 ms, to every listener. */
    private fun pace() {
        var next = System.nanoTime()
        while (running) {
            val frame = nextFrame()
            for (q in clients) if (!q.offer(frame)) { q.clear(); q.offer(frame) }
            next += FRAME_MS * 1_000_000L
            val sleep = (next - System.nanoTime()) / 1_000_000L
            if (sleep > 0) Thread.sleep(sleep) else next = System.nanoTime()
        }
    }

    private fun serve(sock: Socket) {
        activeSockets += sock
        try {
            sock.use { s ->
                s.soTimeout = 5000
                val req = StringBuilder()
                val input = s.getInputStream()
                val buf = ByteArray(1024)
                while (!req.contains("\r\n\r\n")) {
                    val n = runCatching { input.read(buf) }.getOrDefault(-1)
                    if (n <= 0 || req.length > 8192) return
                    req.append(String(buf, 0, n, Charsets.ISO_8859_1))
                }
                val parts = req.lineSequence().first().split(' ')
                val method = parts.getOrElse(0) { "" }
                val target = parts.getOrElse(1) { "" }
                val out: OutputStream = s.getOutputStream()
                if (target != path || (method != "GET" && method != "HEAD")) {
                    out.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".toByteArray())
                    return
                }
                out.write("HTTP/1.1 200 OK\r\nContent-Type: audio/wav\r\nCache-Control: no-cache, no-store\r\nConnection: close\r\n\r\n".toByteArray())
                if (method == "HEAD") return
                s.tcpNoDelay = true
                out.write(wavHeader(SAMPLE_RATE, CHANNELS))
                val q = LinkedBlockingQueue<ByteArray>(64)
                clients += q
                try {
                    while (running) {
                        val frame = q.poll(1, TimeUnit.SECONDS) ?: continue
                        if (frame.isEmpty()) break
                        out.write(frame)
                    }
                } catch (_: Exception) {
                } finally {
                    clients -= q
                }
            }
        } finally {
            activeSockets -= sock
        }
    }

    fun close() {
        running = false
        runCatching { server.close() }
        for (q in clients) q.offer(ByteArray(0))
        for (s in activeSockets) runCatching { s.close() }
    }

    companion object {
        /** This phone's address on the interface that routes to [peer] (no packets are sent). */
        fun localIpTowards(peer: String): InetAddress? = runCatching {
            DatagramSocket().use { s ->
                s.connect(InetAddress.getByName(peer), 9)
                s.localAddress.takeIf { it is Inet4Address && !it.isAnyLocalAddress }
            }
        }.getOrNull()
    }
}
