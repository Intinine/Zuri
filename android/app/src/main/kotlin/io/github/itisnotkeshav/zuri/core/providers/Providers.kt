package io.github.itisnotkeshav.zuri.core.providers

import io.github.itisnotkeshav.zuri.core.LightProtocol
import io.github.itisnotkeshav.zuri.core.Rgb
import io.github.itisnotkeshav.zuri.core.SmartLight
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull

/** One local protocol driver. Ported from limelight-core `providers/mod.rs`. */
interface LightProvider {
    val protocol: LightProtocol
    suspend fun discover(timeoutMs: Long): List<SmartLight>
    suspend fun query(ip: String): SmartLight?
    suspend fun setPower(ip: String, on: Boolean): Boolean
    suspend fun setBrightness(ip: String, percent: Int): Boolean
    suspend fun setTemperature(ip: String, kelvin: Int): Boolean
    suspend fun setRgb(ip: String, rgb: Rgb): Boolean
    suspend fun setScene(ip: String, sceneId: Int, speed: Int?): Boolean
    suspend fun setSpeed(ip: String, speed: Int): Boolean
    suspend fun pulse(ip: String): Boolean
    suspend fun reboot(ip: String): Boolean
}

/** What a search found. [error] is set when some protocol couldn't search at all (no Wi-Fi, say). */
data class Discovery(val lights: List<SmartLight>, val error: String?)

/** All drivers behind one API. Ported from limelight-core `service.rs`. */
class LightService(val providers: Map<LightProtocol, LightProvider>) {
    constructor(mdns: MdnsBrowser) : this(
        mapOf(
            LightProtocol.WiZ to WizProvider(),
            LightProtocol.Yeelight to YeelightProvider(),
            LightProtocol.WLED to WledProvider(mdns),
            LightProtocol.LIFX to LifxProvider(),
            LightProtocol.PhilipsHue to HueProvider(mdns),
        ),
    )

    fun of(p: LightProtocol): LightProvider? = providers[p]

    /** Discovers across [protocols] at once and dedupes by IP. */
    suspend fun discover(protocols: List<LightProtocol> = LightProtocol.ALL, timeoutMs: Long): Discovery = coroutineScope {
        val all = protocols.mapNotNull { providers[it] }.map { p -> async { runCatching { p.discover(timeoutMs) } } }.awaitAll()
        val byIp = LinkedHashMap<String, SmartLight>()
        for (light in all.flatMap { it.getOrDefault(emptyList()) }) byIp.putIfAbsent(light.ipAddress.lowercase(), light)
        Discovery(byIp.values.sortedBy { it.ipAddress }, all.firstNotNullOfOrNull { it.exceptionOrNull()?.message })
    }

    /** Probes [ip] with [preferred] first, then (if [fallbackToAll]) every other protocol. */
    suspend fun probe(ip: String, preferred: LightProtocol?, fallbackToAll: Boolean): SmartLight? {
        if (preferred != null) {
            providers[preferred]?.query(ip)?.let { return it }
            if (!fallbackToAll) return null
        }
        for (p in LightProtocol.ALL) {
            if (p == preferred) continue
            providers[p]?.query(ip)?.let { return it }
        }
        return null
    }
}

internal val LenientJson = Json { ignoreUnknownKeys = true; isLenient = true }

internal fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
internal fun JsonObject.long(key: String): Long? = (this[key] as? JsonPrimitive)?.longOrNull
internal fun JsonObject.bool(key: String): Boolean? = (this[key] as? JsonPrimitive)?.booleanOrNull
internal fun JsonObject.obj(key: String): JsonObject? = this[key] as? JsonObject
internal fun parseObject(text: String): JsonObject? = runCatching { LenientJson.parseToJsonElement(text.trim()) as? JsonObject }.getOrNull()
internal fun JsonElement?.asLong(): Long? = (this as? JsonPrimitive)?.longOrNull
