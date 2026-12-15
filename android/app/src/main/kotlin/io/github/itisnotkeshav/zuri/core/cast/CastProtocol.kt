package io.github.itisnotkeshav.zuri.core.cast

import io.github.itisnotkeshav.zuri.core.providers.obj
import io.github.itisnotkeshav.zuri.core.providers.str
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import java.io.ByteArrayOutputStream

/*
 * Cast v2 framing, ported from limelight-cast `protocol.rs`: a 4-byte big-endian length then a
 * protobuf CastMessage. Only the six string-payload fields are used, so they're encoded by hand.
 */

const val NS_CONNECTION = "urn:x-cast:com.google.cast.tp.connection"
const val NS_HEARTBEAT = "urn:x-cast:com.google.cast.tp.heartbeat"
const val NS_RECEIVER = "urn:x-cast:com.google.cast.receiver"
const val NS_MEDIA = "urn:x-cast:com.google.cast.media"

/** Google's Default Media Receiver. */
const val DEFAULT_RECEIVER_APP = "CC1AD845"

/** Upper bound for one incoming frame; real status messages are a few KiB. */
const val MAX_FRAME_LEN = 64 * 1024

enum class CastKind {
    /** Audio only: Google Home, Nest Audio, Nest Mini, Cast speakers. */
    Speaker,
    /** Has a screen: Chromecast, Google TV, TVs with Cast, Nest Hub. */
    Tv,
    /** A speaker group made in the Google Home app. */
    Group;

    companion object {
        /** From the mDNS TXT records: `md` (model) and `ca` (capability bits, bit 0 = video out). */
        fun classify(model: String, capabilities: Long?): CastKind = when {
            model.equals("Google Cast Group", ignoreCase = true) -> Group
            capabilities != null && capabilities and 1L != 0L -> Tv
            else -> Speaker
        }
    }
}

data class CastDevice(val id: String, val name: String, val model: String, val kind: CastKind, val ip: String, val port: Int)

data class CastMessage(val source: String, val destination: String, val namespace: String, val payload: String) {
    /** Length-prefixed wire bytes. */
    fun encode(): ByteArray {
        val body = ByteArrayOutputStream()
        putVarintField(body, 1, 0) // protocol_version = CASTV2_1_0
        putStrField(body, 2, source)
        putStrField(body, 3, destination)
        putStrField(body, 4, namespace)
        putVarintField(body, 5, 0) // payload_type = STRING
        putStrField(body, 6, payload)
        val b = body.toByteArray()
        val out = ByteArray(4 + b.size)
        out[0] = (b.size ushr 24).toByte()
        out[1] = (b.size ushr 16).toByte()
        out[2] = (b.size ushr 8).toByte()
        out[3] = b.size.toByte()
        b.copyInto(out, 4)
        return out
    }

    companion object {
        /** Parses a frame body (without the length prefix). Unknown fields are skipped. */
        fun decode(buf: ByteArray): CastMessage? {
            var pos = 0
            fun varint(): Long? {
                var v = 0L
                var shift = 0
                while (shift < 64) {
                    if (pos >= buf.size) return null
                    val b = buf[pos++].toInt() and 0xFF
                    v = v or ((b and 0x7F).toLong() shl shift)
                    if (b and 0x80 == 0) return v
                    shift += 7
                }
                return null
            }
            var src = ""
            var dst = ""
            var ns = ""
            var payload = ""
            while (pos < buf.size) {
                val key = varint() ?: return null
                val field = (key ushr 3).toInt()
                when ((key and 7).toInt()) {
                    0 -> varint() ?: return null
                    2 -> {
                        val len = varint() ?: return null
                        if (len < 0 || len > buf.size - pos) return null
                        val text = String(buf, pos, len.toInt(), Charsets.UTF_8)
                        pos += len.toInt()
                        when (field) {
                            2 -> src = text
                            3 -> dst = text
                            4 -> ns = text
                            6 -> payload = text
                        }
                    }
                    5 -> { if (pos + 4 > buf.size) return null; pos += 4 }
                    1 -> { if (pos + 8 > buf.size) return null; pos += 8 }
                    else -> return null
                }
            }
            return CastMessage(src, dst, ns, payload)
        }

        private fun putVarint(out: ByteArrayOutputStream, value: Long) {
            var v = value
            while (v >= 0x80) {
                out.write(((v and 0x7F) or 0x80).toInt())
                v = v ushr 7
            }
            out.write(v.toInt())
        }

        private fun putVarintField(out: ByteArrayOutputStream, field: Int, v: Long) {
            putVarint(out, (field shl 3).toLong())
            putVarint(out, v)
        }

        private fun putStrField(out: ByteArrayOutputStream, field: Int, s: String) {
            val bytes = s.toByteArray(Charsets.UTF_8)
            putVarint(out, ((field shl 3) or 2).toLong())
            putVarint(out, bytes.size.toLong())
            out.write(bytes)
        }
    }
}

/** The Default Media Receiver's `(transportId, sessionId)` in a RECEIVER_STATUS payload. */
fun appSession(payload: JsonObject): Pair<String, String>? {
    val apps = payload.obj("status")?.get("applications") as? JsonArray ?: return null
    for (a in apps) {
        val app = a as? JsonObject ?: continue
        if (app.str("appId") != DEFAULT_RECEIVER_APP) continue
        val t = app.str("transportId") ?: continue
        val s = app.str("sessionId") ?: continue
        return t to s
    }
    return null
}

/** RIFF header for an open-ended 16-bit PCM stream. Ported from `stream.rs`. */
fun wavHeader(sampleRate: Int, channels: Int): ByteArray {
    val blockAlign = channels * 2
    val byteRate = sampleRate * blockAlign
    val b = java.nio.ByteBuffer.allocate(44).order(java.nio.ByteOrder.LITTLE_ENDIAN)
    b.put("RIFF".toByteArray()); b.putInt(-1)
    b.put("WAVEfmt ".toByteArray()); b.putInt(16)
    b.putShort(1); b.putShort(channels.toShort())
    b.putInt(sampleRate); b.putInt(byteRate)
    b.putShort(blockAlign.toShort()); b.putShort(16)
    b.put("data".toByteArray()); b.putInt(-1 - 36) // u32::MAX - 36, as on the desktop
    return b.array()
}
