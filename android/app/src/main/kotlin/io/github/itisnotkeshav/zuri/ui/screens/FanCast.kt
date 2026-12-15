package io.github.itisnotkeshav.zuri.ui.screens

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.itisnotkeshav.zuri.cast.CastPhase
import io.github.itisnotkeshav.zuri.core.cast.CastDevice
import io.github.itisnotkeshav.zuri.core.fan.FanCommand
import io.github.itisnotkeshav.zuri.core.fan.FanLightMode
import io.github.itisnotkeshav.zuri.core.fan.TIMER_HOURS
import io.github.itisnotkeshav.zuri.data.DeviceRoomRef
import io.github.itisnotkeshav.zuri.data.UiState
import io.github.itisnotkeshav.zuri.net.Fan
import io.github.itisnotkeshav.zuri.ui.DetailBar
import io.github.itisnotkeshav.zuri.ui.LevelSlider
import io.github.itisnotkeshav.zuri.ui.LocalEnv
import io.github.itisnotkeshav.zuri.ui.Note
import io.github.itisnotkeshav.zuri.ui.Rule
import io.github.itisnotkeshav.zuri.ui.Segmented
import io.github.itisnotkeshav.zuri.ui.SettingRow
import io.github.itisnotkeshav.zuri.ui.Tone
import io.github.itisnotkeshav.zuri.ui.ZButton
import io.github.itisnotkeshav.zuri.ui.ZChip
import io.github.itisnotkeshav.zuri.ui.ZField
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
private fun DetailScaffold(tint: androidx.compose.ui.graphics.Color?, actions: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit = {}, content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    val env = LocalEnv.current
    Tinted(tint, Section.Devices) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            DetailBar({ env.nav.back() }, actions)
            Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(16.dp), content = content)
            DetailEnd()
        }
    }
}

// ---------------------------------------------------------------- fan

@Composable
fun FanScreen(f: Fan, s: UiState) {
    val hub = LocalEnv.current.hub
    val st = f.state
    val on = f.online && st?.power == true
    val send = { cmd: FanCommand -> hub.fanCommand(f.id, cmd); Unit }
    DetailScaffold(if (on) FanGlow else null) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconBadge("fan", if (on) FanGlow else null, size = 72.dp, rpm = if (on) 40f + 30f * (st?.speed ?: 0) else 0f)
            Spacer(Modifier.weight(1f))
            ZSwitch(on, if (f.online) { v -> send(FanCommand.Power(v)) } else null)
        }
        Column {
            Headline(f.name, always = true, scale = 0.82f)
            Text(
                "Atomberg ${f.series.ifBlank { "fan" }} · ${s.settings.fanRooms[f.id]?.ifBlank { null } ?: "No room"} · ${fanDetail(f)}",
                style = Z.type.body, color = Z.c.ink2, modifier = Modifier.padding(top = 6.dp),
            )
        }
        if (!f.online) Note("Zuri hasn't heard from this fan for a while. It should come back when it next announces itself.", icon = "refresh")
        if (st == null) Note("Waiting for the fan to report its state. Changes still go through.")

        Heading("Speed")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (n in 1..6) {
                val sel = on && st?.speed == n
                val shape = Z.shapes.tile
                Box(
                    Modifier.weight(1f).height(64.dp).clip(shape)
                        .background(if (sel) Z.c.accent else Z.c.raised)
                        .border(Z.shapes.border, if (sel) Z.c.accent else Z.c.line, shape)
                        .clickable(enabled = f.online) { send(FanCommand.Speed(n)) },
                    contentAlignment = Alignment.Center,
                ) {
                    Text("$n", style = Z.type.figure.copy(fontSize = 28.sp), color = if (sel) Z.c.onAccent else Z.c.ink)
                }
            }
        }

        Panel(Modifier.fillMaxWidth()) {
            SettingRow("Sleep mode", "Eases the speed down through the night") {
                ZSwitch(st?.sleep == true, if (f.online) { v -> send(FanCommand.Sleep(v)) } else null)
            }
            Rule()
            SettingRow("Indicator light", "The LEDs on the fan's body") {
                ZSwitch(st?.led == true, if (f.online) { v -> send(FanCommand.Led(v)) } else null)
            }
        }

        Heading("Timer") {
            if (st != null && st.timerHours > 0) {
                val left = (st.timerHours * 60 - st.timerElapsedMins).coerceAtLeast(0)
                Text("${left / 60}h ${left % 60}m left", style = Z.type.small, color = Z.c.ink2)
            }
        }
        Flow {
            TIMER_HOURS.forEachIndexed { i, h ->
                ZChip(if (h == 0) "Off" else "${h}h", (st?.timerHours ?: 0) == h, { send(FanCommand.Timer(i)) }, icon = if (h == 0) null else "timer")
            }
        }

        if (f.dimmable) {
            Heading("Fan light")
            LevelSlider((st?.brightness ?: 10).coerceIn(10, 100), 10..100, { send(FanCommand.Brightness(it)) }, "Brightness", height = 64.dp)
        }
        if (f.lightModes) {
            val modes = FanLightMode.entries
            Segmented(modes.map { it.name }, modes.indexOf(st?.lightMode).coerceAtLeast(0), { send(FanCommand.LightMode(modes[it])) }, Modifier.fillMaxWidth())
        }

        Heading("Room")
        RoomPicker(s.rooms, s.settings.fanRooms[f.id], { hub.setDeviceRoom(DeviceRoomRef.Fan(f.id), it) })

        Panel(Modifier.fillMaxWidth()) {
            InfoRow("Series", f.series)
            Rule()
            InfoRow("IP address", f.ip)
            Rule()
            InfoRow("Device ID", f.id)
        }
    }
}

// ---------------------------------------------------------------- cast

@Composable
fun CastScreen(d: CastDevice, s: UiState) {
    val env = LocalEnv.current
    val hub = env.hub
    val active = s.cast.activeId == d.id
    val phase = s.cast.phase
    val other = (phase as? CastPhase.Casting)?.device ?: (phase as? CastPhase.Connecting)?.device
    DetailScaffold(if (active) CastGlow else null) {
        IconBadge(d.kind.iconName, if (active) CastGlow else null, size = 72.dp)
        Column {
            Headline(d.name, always = true, scale = 0.82f)
            Text(d.model, style = Z.type.body, color = Z.c.ink2, modifier = Modifier.padding(top = 6.dp))
        }
        Panel(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (active) Pulse()
                    Text(
                        when {
                            active && phase is CastPhase.Casting -> "Playing your phone's audio"
                            active -> "Connecting…"
                            else -> "Ready"
                        },
                        style = Z.type.title.copy(fontSize = 20.sp), color = Z.c.ink,
                    )
                }
                if (active) ZButton("Stop casting", { hub.cast.stop() }, Modifier.fillMaxWidth(), tone = Tone.Danger, icon = "stop")
                else ZButton("Cast phone audio", { env.startCast(d.id) }, Modifier.fillMaxWidth(), icon = "cast")
            }
        }
        if (!active && other != null) Note("Casting to ${other.name} now. Starting here moves the audio over.")
        s.cast.error?.let { Note(it, Modifier.clickable { hub.cast.clearError() }) }
        Note("Android asks before every cast so Zuri can capture what's playing. Apps that block capture (some streaming apps) stay silent. Needs Android 10 or later.")

        Heading("Room")
        RoomPicker(s.rooms, s.settings.castRooms[d.id], { hub.setDeviceRoom(DeviceRoomRef.Cast(d.id), it) })

        Panel(Modifier.fillMaxWidth()) {
            InfoRow("Kind", when (d.kind) { io.github.itisnotkeshav.zuri.core.cast.CastKind.Speaker -> "Speaker"; io.github.itisnotkeshav.zuri.core.cast.CastKind.Tv -> "TV"; io.github.itisnotkeshav.zuri.core.cast.CastKind.Group -> "Speaker group" })
            Rule()
            InfoRow("Address", "${d.ip}:${d.port}")
        }
    }
}

/** A dot that breathes while audio plays. */
@Composable
private fun Pulse() {
    val a by rememberInfiniteTransition(label = "pulse").animateFloat(
        0.25f, 1f, infiniteRepeatable(tween(900, easing = LinearEasing), RepeatMode.Reverse), label = "a",
    )
    Box(Modifier.padding(end = 10.dp).width(10.dp).height(10.dp).clip(androidx.compose.foundation.shape.CircleShape).background(Z.c.ink.copy(alpha = a)))
}

// ---------------------------------------------------------------- add

@Composable
fun AddDeviceScreen(s: UiState) {
    val hub = LocalEnv.current.hub
    var ip by remember { mutableStateOf("") }
    DetailScaffold(null) {
        Headline("Add devices", always = true, scale = 0.82f)
        Panel(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Scan this Wi-Fi", style = Z.type.title, color = Z.c.ink)
                Text("Finds WiZ, Yeelight, LIFX, WLED and Philips Hue lights, and Google Cast speakers and TVs.", style = Z.type.small, color = Z.c.ink2)
                ZButton(if (s.isScanning) "Scanning…" else "Scan network", { hub.scan() }, Modifier.fillMaxWidth(), icon = "search", enabled = !s.isScanning)
                if (s.isScanning) ScanBar()
            }
        }
        Panel(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Add by IP address", style = Z.type.title, color = Z.c.ink)
                Text("For a light the scan can't see, like one on another subnet.", style = Z.type.small, color = Z.c.ink2)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    ZField(ip, { ip = it }, "192.168.1.100", Modifier.weight(1f), KeyboardType.Uri, onDone = { hub.addByIp(ip) })
                    Spacer(Modifier.width(10.dp))
                    ZButton("Add", { hub.addByIp(ip) }, enabled = ip.isNotBlank())
                }
            }
        }
        s.status?.let { Note(it) }

        if (s.lights.isNotEmpty()) {
            Heading("Lights") { Text("${s.lights.size}", style = Z.type.label, color = Z.c.ink3) }
            Panel(Modifier.fillMaxWidth()) {
                s.lights.forEachIndexed { i, l ->
                    if (i > 0) Rule()
                    Row(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                        IconBadge(l.iconType.iconName, if (l.isOn) l.activeColor.toColor() else null, size = 36.dp)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(l.displayName, style = Z.type.title.copy(fontSize = 15.sp), color = Z.c.ink, maxLines = 1)
                            Text("${l.protocol.displayName} · ${l.ipAddress}", style = Z.type.mono, color = Z.c.ink2)
                        }
                        Text(if (l.isOnline) "Online" else "Offline", style = Z.type.small, color = if (l.isOnline) Z.c.positive else Z.c.ink3)
                    }
                }
            }
        }
        Note("Atomberg fans don't need a scan: they show up by themselves when they announce on the network.", icon = "fan")
    }
}

/** An indeterminate bar under the scan button. */
@Composable
private fun ScanBar() {
    val x by rememberInfiniteTransition(label = "scan").animateFloat(
        0f, 1f, infiniteRepeatable(tween(1100, easing = LinearEasing)), label = "x",
    )
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth().height(4.dp).clip(Z.shapes.control).background(Z.c.raised)) {
        Box(
            Modifier.offset(x = maxWidth * (x * 1.3f - 0.3f)).width(maxWidth * 0.3f).height(4.dp).background(Z.c.accent),
        )
    }
}
