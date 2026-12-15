package io.github.itisnotkeshav.zuri.core

import kotlinx.serialization.Serializable

/** Supported local smart-lighting protocols. Ported from limelight-core `model.rs`. */
@Serializable
enum class LightProtocol(val displayName: String, val fullName: String, val badge: Rgb) {
    WiZ("WiZ", "WiZ Connected", Rgb(124, 77, 255)),
    Yeelight("Yeelight", "Yeelight", Rgb(255, 82, 82)),
    LIFX("LIFX", "LIFX", Rgb(0, 188, 212)),
    WLED("WLED", "WLED Lightstrip", Rgb(255, 152, 0)),
    PhilipsHue("Hue", "Philips Hue", Rgb(33, 150, 243));

    companion object {
        /** Discovery and probe order, as on the desktop. */
        val ALL = listOf(WiZ, Yeelight, WLED, LIFX, PhilipsHue)
    }
}

@Serializable
enum class LightMode { White, Temperature, Color, Scene }

@Serializable
enum class LightIconKind(val label: String, val description: String) {
    Bulb("Bulb", "Standard light bulb"),
    TableLamp("Table", "Table & bedside lamp"),
    FloorLamp("Floor", "Standing floor lamp"),
    CeilingLamp("Ceiling", "Ceiling pendant lamp"),
    DeskLamp("Desk", "Adjustable task desk lamp"),
    Chandelier("Chandelier", "Multi-light chandelier fixture"),
    WallSconce("Sconce", "Wall-mounted sconce"),
    LightStrip("Strip", "LED light strip / ribbon"),
    Spotlight("Spotlight", "Recessed ceiling downlight"),
    Candle("Candle", "Candle flame & mood lantern"),
    Nightlight("Night", "Nightlight / Bedside moon"),
    ScreenBar("Screen", "Monitor light bar / TV backlight");

    companion object {
        fun fromId(raw: String): LightIconKind =
            entries.firstOrNull { it.name.equals(raw.trim(), ignoreCase = true) } ?: Bulb
    }
}

const val DEFAULT_ROOM = "Bedroom"

/** One luminaire, discovered or added by IP. */
@Serializable
data class SmartLight(
    val protocol: LightProtocol = LightProtocol.WiZ,
    val ipAddress: String = "",
    val macAddress: String = "",
    val customName: String = "",
    val moduleName: String = "Smart Light",
    val firmwareVersion: String = "",
    val rssi: Int = 0,
    val isOnline: Boolean = true,
    val isOn: Boolean = false,
    /** `1..100` */
    val brightness: Int = 100,
    /** `2000..6500` K (up to 9000 for LIFX). */
    val colorTemperature: Int = 2700,
    val color: Rgb = Rgb.WHITE,
    val currentSceneId: Int = 0,
    /** `10..200` */
    val speed: Int = 100,
    val currentMode: LightMode = LightMode.White,
    val iconType: LightIconKind = LightIconKind.Bulb,
    val room: String = DEFAULT_ROOM,
) {
    val displayName: String
        get() = when {
            customName.isNotBlank() -> customName
            moduleName.isNotBlank() && moduleName != "Smart Light" && moduleName != "WiZ Smart Light" ->
                "$moduleName ($ipAddress)"
            else -> "${protocol.displayName} Light ($ipAddress)"
        }

    /** The room the light is shown under; lights without one belong to "Bedroom". */
    val roomName: String get() = room.trim().ifEmpty { DEFAULT_ROOM }

    val sceneName: String
        get() = if (currentSceneId == 0) "Custom" else WizScene.find(currentSceneId)?.name ?: "Scene $currentSceneId"

    val activeColor: Rgb
        get() = when (currentMode) {
            LightMode.Temperature, LightMode.White -> kelvinToRgb(colorTemperature)
            LightMode.Color -> color
            LightMode.Scene -> WizScene.find(currentSceneId)?.color ?: color
        }

    val statusSummary: String
        get() {
            if (!isOnline) return "Offline"
            if (!isOn) return "Off"
            val detail = when (currentMode) {
                LightMode.Color -> color.toHex()
                LightMode.Temperature, LightMode.White -> "${colorTemperature}K"
                LightMode.Scene -> sceneName
            }
            return "$brightness% · $detail"
        }

    /** The key groups and automations use: the MAC, or the IP when the MAC is unknown. */
    val key: String get() = macAddress.ifBlank { ipAddress }

    fun sameMac(otherMac: String): Boolean {
        val a = normalizedMac(macAddress)
        return a.isNotEmpty() && a == normalizedMac(otherMac)
    }

    fun hasKey(k: String): Boolean = sameMac(k) || ipAddress == k

    /** Merges fresh probe telemetry, keeping the user's name, icon and room. */
    fun withProbe(fresh: SmartLight): SmartLight = copy(
        protocol = fresh.protocol,
        ipAddress = fresh.ipAddress,
        macAddress = fresh.macAddress.ifEmpty { macAddress },
        moduleName = fresh.moduleName.ifEmpty { moduleName },
        firmwareVersion = fresh.firmwareVersion.ifEmpty { firmwareVersion },
        rssi = if (fresh.rssi != 0) fresh.rssi else rssi,
        isOnline = true,
        isOn = fresh.isOn,
        brightness = fresh.brightness,
        colorTemperature = fresh.colorTemperature,
        color = fresh.color,
        currentSceneId = fresh.currentSceneId,
        speed = fresh.speed,
        currentMode = fresh.currentMode,
    )

    companion object {
        fun normalizedMac(raw: String): String = raw.filter { it.isDigit() || it.lowercaseChar() in 'a'..'f' }.lowercase()
    }
}

/** What is saved for each light: identity and user choices, never live state. */
@Serializable
data class SavedDevice(
    val ipAddress: String = "",
    val macAddress: String = "",
    val customName: String = "",
    val moduleName: String = "",
    val protocol: LightProtocol = LightProtocol.WiZ,
    val iconType: LightIconKind = LightIconKind.Bulb,
    val room: String = "",
) {
    fun toLight() = SmartLight(
        protocol = protocol,
        ipAddress = ipAddress,
        macAddress = macAddress,
        customName = customName,
        moduleName = moduleName.ifBlank { "${protocol.displayName} Light" },
        iconType = iconType,
        room = room.ifBlank { DEFAULT_ROOM },
        isOnline = false,
    )

    companion object {
        fun of(l: SmartLight) = SavedDevice(l.ipAddress, l.macAddress, l.customName, l.moduleName, l.protocol, l.iconType, l.room)
    }
}
