package io.github.itisnotkeshav.zuri.data

import io.github.itisnotkeshav.zuri.core.LightIconKind
import io.github.itisnotkeshav.zuri.core.LightMode
import io.github.itisnotkeshav.zuri.core.LightProtocol
import io.github.itisnotkeshav.zuri.core.Rgb
import io.github.itisnotkeshav.zuri.core.SmartLight
import io.github.itisnotkeshav.zuri.core.cast.CastDevice
import io.github.itisnotkeshav.zuri.core.cast.CastKind
import io.github.itisnotkeshav.zuri.core.fan.FanLightMode
import io.github.itisnotkeshav.zuri.core.fan.FanState
import io.github.itisnotkeshav.zuri.net.Fan

/** Sample devices for demo mode. The lights are the desktop's (`src-tauri/src/demo.rs`). */
object Demo {
    val lights = listOf(
        SmartLight(LightProtocol.WiZ, "192.168.1.42", "a8:bb:50:11:22:33", "Bedroom Lamp", "ESP01_SHRGB_03", "1.31.0", -48, true, true, 43, 2900, Rgb(253, 253, 131), 0, 100, LightMode.Temperature, LightIconKind.Bulb, "Bedroom"),
        SmartLight(LightProtocol.Yeelight, "192.168.1.64", "0x0000000018ea", "Bedside Orb", "Yeelight color4", "2.1.7", -61, true, true, 68, 2400, Rgb(255, 179, 79), 0, 90, LightMode.Temperature, LightIconKind.TableLamp, "Bedroom"),
        SmartLight(LightProtocol.LIFX, "192.168.1.71", "d0:73:d5:44:91:bc", "Corner Floor", "LIFX A19", "3.90", -55, true, false, 80, 4500, Rgb(175, 180, 255), 0, 100, LightMode.Color, LightIconKind.FloorLamp, "Bedroom"),
        SmartLight(LightProtocol.WLED, "192.168.1.58", "cc:50:e3:88:1a:09", "Desk Strip", "WLED Lightstrip", "0.14.4", -52, true, true, 72, 4000, Rgb(156, 255, 85), 0, 120, LightMode.Color, LightIconKind.LightStrip, "Bedroom"),
        SmartLight(LightProtocol.PhilipsHue, "192.168.1.2", "00:17:88:aa:bb:cc", "Island Pendant", "Philips Hue", "1965053040", -41, true, true, 90, 3400, Rgb(255, 211, 120), 0, 100, LightMode.White, LightIconKind.Chandelier, "Kitchen"),
        SmartLight(LightProtocol.WiZ, "192.168.1.89", "a8:bb:50:44:55:66", "Counter Lamp", "WiZ Tunable", "1.30.0", -50, true, true, 55, 3000, Rgb(255, 200, 140), 0, 100, LightMode.Temperature, LightIconKind.Bulb, "Kitchen"),
    )

    val fans = listOf(
        Fan("a1b2c3d4e5f6", "Bedroom fan", "I1", "192.168.1.120", true, dimmable = true, lightModes = true,
            state = FanState(power = true, speed = 3, led = true, brightness = 60, lightMode = FanLightMode.Warm, timerHours = 2, timerElapsedMins = 40)),
        Fan("0c8b95a1d2e3", "Study fan", "R1", "192.168.1.121", true, dimmable = false, lightModes = false,
            state = FanState(power = false, speed = 2)),
    )

    val fanRooms = mapOf("a1b2c3d4e5f6" to "Bedroom")

    val casts = listOf(
        CastDevice("demo-nest-audio", "Kitchen speaker", "Nest Audio", CastKind.Speaker, "192.168.1.30", 8009),
        CastDevice("demo-living-tv", "Living room TV", "Chromecast with Google TV", CastKind.Tv, "192.168.1.31", 8009),
        CastDevice("demo-everywhere", "Everywhere", "Google Cast Group", CastKind.Group, "192.168.1.30", 32187),
    )

    val castRooms = mapOf("demo-nest-audio" to "Kitchen")
}
