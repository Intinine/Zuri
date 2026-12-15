package io.github.itisnotkeshav.zuri.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.unit.dp
import io.github.itisnotkeshav.zuri.core.ALL_SCENES
import io.github.itisnotkeshav.zuri.core.KELVIN_PRESETS
import io.github.itisnotkeshav.zuri.core.LightIconKind
import io.github.itisnotkeshav.zuri.core.LightMode
import io.github.itisnotkeshav.zuri.core.LightProtocol
import io.github.itisnotkeshav.zuri.core.PRESET_SWATCHES
import io.github.itisnotkeshav.zuri.core.Rgb
import io.github.itisnotkeshav.zuri.core.SmartLight
import io.github.itisnotkeshav.zuri.core.hsbToRgb
import io.github.itisnotkeshav.zuri.core.kelvinToRgb
import io.github.itisnotkeshav.zuri.core.rgbToHsb
import io.github.itisnotkeshav.zuri.data.UiState
import io.github.itisnotkeshav.zuri.ui.DetailBar
import io.github.itisnotkeshav.zuri.ui.HueBrush
import io.github.itisnotkeshav.zuri.ui.LevelSlider
import io.github.itisnotkeshav.zuri.ui.LocalEnv
import io.github.itisnotkeshav.zuri.ui.Presence
import io.github.itisnotkeshav.zuri.ui.Note
import io.github.itisnotkeshav.zuri.ui.Rule
import io.github.itisnotkeshav.zuri.ui.Segmented
import io.github.itisnotkeshav.zuri.ui.Tone
import io.github.itisnotkeshav.zuri.ui.TrackSlider
import io.github.itisnotkeshav.zuri.ui.ZButton
import io.github.itisnotkeshav.zuri.ui.ZChip
import io.github.itisnotkeshav.zuri.ui.ZDialog
import io.github.itisnotkeshav.zuri.ui.ZField
import io.github.itisnotkeshav.zuri.ui.ZIcon
import io.github.itisnotkeshav.zuri.ui.ZIconButton
import io.github.itisnotkeshav.zuri.ui.ZSwitch
import io.github.itisnotkeshav.zuri.ui.iconName
import io.github.itisnotkeshav.zuri.ui.theme.Headline
import io.github.itisnotkeshav.zuri.ui.theme.IconBadge
import io.github.itisnotkeshav.zuri.ui.theme.Panel
import io.github.itisnotkeshav.zuri.ui.theme.Section
import io.github.itisnotkeshav.zuri.ui.theme.Tinted
import io.github.itisnotkeshav.zuri.ui.theme.Z
import io.github.itisnotkeshav.zuri.ui.toColor

@Composable
fun LightScreen(l: SmartLight, s: UiState) {
    val env = LocalEnv.current
    val hub = env.hub
    val ip = l.ipAddress
    val col = l.activeColor.toColor()
    val lit = if (l.isOn && l.isOnline) col else null
    var editing by remember { mutableStateOf(false) }
    var more by remember { mutableStateOf(false) }
    val modes = buildList { add("White"); add("Colour"); if (l.hasScenes) add("Scenes") }
    var tab by rememberSaveable(ip) {
        mutableIntStateOf(
            when (l.currentMode) {
                LightMode.Color -> 1
                LightMode.Scene -> if (l.hasScenes) 2 else 1
                else -> 0
            },
        )
    }

    Tinted(lit, Section.Devices) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            DetailBar({ env.nav.back() }) {
                ZIconButton("zap", { hub.pulse(ip) }, tone = Tone.Secondary)
                ZIconButton("sliders", { editing = true }, tone = Tone.Secondary)
                ZIconButton("more", { more = true }, tone = Tone.Secondary)
            }
            Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconBadge(l.iconType.iconName, lit, size = 64.dp)
                    Spacer(Modifier.weight(1f))
                    ZSwitch(l.isOn, if (l.isOnline) { on -> hub.setPower(ip, on) } else null)
                }
                Column {
                    Headline(l.displayName, always = true, scale = 0.82f)
                    Text("${l.roomName} · ${l.protocol.fullName} · ${l.statusSummary}", style = Z.type.body, color = Z.c.ink2, modifier = Modifier.padding(top = 6.dp))
                }
                if (!l.isOnline) Note("Offline. This is the last state Zuri saw; it'll catch up when the light answers again.", icon = "refresh")
                if (l.protocol == LightProtocol.PhilipsHue) Note("Hue lights are found through the bridge but can't be controlled yet, same as Zuri on the desktop.")

                LevelSlider(l.brightness, 1..100, { hub.setBrightness(ip, it) }, "Brightness", tint = col)
                Segmented(modes, tab.coerceAtMost(modes.lastIndex), { tab = it }, Modifier.fillMaxWidth())
                when (tab.coerceAtMost(modes.lastIndex)) {
                    0 -> WhitePane(l)
                    1 -> ColourPane(l, s)
                    else -> ScenesPane(l)
                }

                Panel(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                    InfoRow("Model", l.moduleName)
                    Rule()
                    InfoRow("IP address", l.ipAddress)
                    Rule()
                    InfoRow("MAC", l.macAddress)
                    Rule()
                    InfoRow("Firmware", l.firmwareVersion)
                    if (l.rssi != 0) {
                        Rule()
                        InfoRow("Signal", "${l.rssi} dBm")
                    }
                }
                DetailEnd()
            }
        }
    }

    Presence(editing) { EditLightDialog(l, s) { editing = false } }
    Presence(more) { ZDialog(l.displayName, { more = false }) {
        Text("Rebooting takes the light offline for a few seconds. Removing forgets it until the next scan.", style = Z.type.body, color = Z.c.ink2)
        ZButton("Reboot", { hub.reboot(ip); more = false }, Modifier.fillMaxWidth(), tone = Tone.Secondary, icon = "rotate")
        ZButton("Remove light", { more = false; hub.removeLight(ip); env.nav.back() }, Modifier.fillMaxWidth(), tone = Tone.Danger, icon = "trash")
    } }
}

private val KelvinBrush = Brush.horizontalGradient((2000..6500 step 500).map { kelvinToRgb(it).toColor() })

@Composable
private fun WhitePane(l: SmartLight) {
    val hub = LocalEnv.current.hub
    val k = l.colorTemperature.coerceIn(2000, 6500)
    val white = l.currentMode == LightMode.Temperature || l.currentMode == LightMode.White
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Heading("Colour temperature") { Text("${k}K", style = Z.type.title, color = Z.c.ink) }
        TrackSlider((k - 2000) / 4500f, { hub.setTemperature(l.ipAddress, 2000 + Math.round(it * 45) * 100) }, brush = KelvinBrush, knob = kelvinToRgb(k).toColor())
        Flow {
            for ((name, kelvin) in KELVIN_PRESETS) {
                ZChip(name, white && k == kelvin, { hub.setTemperature(l.ipAddress, kelvin) }, dot = kelvinToRgb(kelvin).toColor())
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun Swatch(rgb: Rgb, selected: Boolean, onClick: () -> Unit, onLongClick: (() -> Unit)? = null) {
    Box(
        Modifier.size(44.dp).clip(CircleShape)
            .background(rgb.toColor())
            .border(if (selected) 3.dp else Z.shapes.border, if (selected) Z.c.ink else Z.c.line, CircleShape)
            .combinedClickable(onLongClick = onLongClick, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        if (selected) ZIcon("check", if (io.github.itisnotkeshav.zuri.core.relativeLuminance(rgb) > 0.5) Z.c.ink else androidx.compose.ui.graphics.Color.White, size = 18.dp)
    }
}

@Composable
private fun ColourPane(l: SmartLight, s: UiState) {
    val hub = LocalEnv.current.hub
    val ip = l.ipAddress
    val hsb = rgbToHsb(l.color)
    val isColour = l.currentMode == LightMode.Color
    val pure = hsbToRgb(hsb.hue, 1.0, 1.0).toColor()
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Heading("Hue") { Text(l.color.toHex(), style = Z.type.mono, color = Z.c.ink) }
        TrackSlider((hsb.hue / 360.0).toFloat(), { hub.setRgb(ip, hsbToRgb(it * 360.0, hsb.saturation.coerceAtLeast(0.15), 1.0)) }, brush = HueBrush, knob = pure)
        Heading("Saturation")
        TrackSlider(
            hsb.saturation.toFloat(),
            { hub.setRgb(ip, hsbToRgb(hsb.hue, it.toDouble(), 1.0)) },
            brush = Brush.horizontalGradient(listOf(androidx.compose.ui.graphics.Color.White, pure)),
            knob = l.color.toColor(),
        )
        Heading("Presets")
        Flow(10.dp) {
            for (sw in PRESET_SWATCHES) Swatch(sw.rgb, isColour && l.color == sw.rgb, { hub.setRgb(ip, sw.rgb) })
        }
        Heading("Your colours") {
            ZChip("Save current", false, { hub.savePreset(l.color) }, icon = "plus")
        }
        if (s.settings.customPresets.isEmpty()) {
            Text("Save a colour to keep it here. Long-press one to remove it.", style = Z.type.small, color = Z.c.ink3)
        } else Flow(10.dp) {
            for (c in s.settings.customPresets) Swatch(c, isColour && l.color == c, { hub.setRgb(ip, c) }, { hub.removePreset(c) })
        }
    }
}

@Composable
private fun ScenesPane(l: SmartLight) {
    val hub = LocalEnv.current.hub
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        for ((cat, scenes) in ALL_SCENES.groupBy { it.category }) {
            Heading(cat.name)
            Flow {
                for (sc in scenes) {
                    ZChip(sc.name, l.currentMode == LightMode.Scene && l.currentSceneId == sc.id, { hub.setScene(l.ipAddress, sc.id) }, dot = sc.color.toColor())
                }
            }
        }
        Heading("Scene speed") { Text("${l.speed}%", style = Z.type.title, color = Z.c.ink) }
        TrackSlider((l.speed - 10) / 190f, { hub.setSpeed(l.ipAddress, 10 + Math.round(it * 190)) })
    }
}

@Composable
private fun EditLightDialog(l: SmartLight, s: UiState, close: () -> Unit) {
    val hub = LocalEnv.current.hub
    var name by remember { mutableStateOf(l.customName) }
    var room by remember { mutableStateOf(l.roomName) }
    var newRoom by remember { mutableStateOf("") }
    var icon by remember { mutableStateOf(l.iconType) }
    ZDialog("Edit light", close) {
        ZField(name, { name = it }, l.displayName)
        Heading("Room")
        Flow {
            for (r in s.rooms) ZChip(r, room.equals(r, ignoreCase = true), { room = r; newRoom = "" })
        }
        ZField(newRoom, { newRoom = it; if (it.isNotBlank()) room = it }, "Or a new room")
        Heading("Icon")
        Flow(6.dp) {
            for (k in LightIconKind.entries) {
                Box(Modifier.clip(Z.shapes.chip).border(if (k == icon) 2.dp else 0.dp, Z.c.ink, Z.shapes.chip).padding(3.dp)) {
                    Box(Modifier.clickable { icon = k }) {
                        IconBadge(k.iconName, if (k == icon) l.activeColor.toColor() else null, size = 40.dp)
                    }
                }
            }
        }
        Text(icon.description, style = Z.type.small, color = Z.c.ink2)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ZButton("Cancel", close, Modifier.weight(1f), tone = Tone.Secondary)
            ZButton("Save", { hub.editLight(l.ipAddress, name, room, icon); close() }, Modifier.weight(1f))
        }
    }
}
