package io.github.itisnotkeshav.zuri.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.itisnotkeshav.zuri.cast.CastPhase
import io.github.itisnotkeshav.zuri.core.DeviceGroup
import io.github.itisnotkeshav.zuri.core.SmartLight
import io.github.itisnotkeshav.zuri.core.cast.CastDevice
import io.github.itisnotkeshav.zuri.core.fan.FanCommand
import io.github.itisnotkeshav.zuri.data.UiState
import io.github.itisnotkeshav.zuri.net.Fan
import io.github.itisnotkeshav.zuri.ui.LocalEnv
import io.github.itisnotkeshav.zuri.ui.Note
import io.github.itisnotkeshav.zuri.ui.Route
import io.github.itisnotkeshav.zuri.ui.Tone
import io.github.itisnotkeshav.zuri.ui.ZButton
import io.github.itisnotkeshav.zuri.ui.ZIcon
import io.github.itisnotkeshav.zuri.ui.ZIconButton
import io.github.itisnotkeshav.zuri.ui.ZSwitch
import io.github.itisnotkeshav.zuri.ui.iconName
import io.github.itisnotkeshav.zuri.ui.theme.Brand
import io.github.itisnotkeshav.zuri.ui.theme.Headline
import io.github.itisnotkeshav.zuri.ui.theme.IconBadge
import io.github.itisnotkeshav.zuri.ui.theme.Panel
import io.github.itisnotkeshav.zuri.ui.theme.Tile
import io.github.itisnotkeshav.zuri.ui.theme.Z
import io.github.itisnotkeshav.zuri.ui.toColor

/** A fan that is running, for tiles and the Swiss bloom. */
val FanGlow = Color(0xFF7FD9C4)
/** A speaker that is playing. */
val CastGlow = Color(0xFFFF8E5E)

private sealed interface Item {
    data class L(val light: SmartLight) : Item
    data class F(val fan: Fan) : Item
    data class C(val device: CastDevice) : Item
}

@Composable
fun DevicesScreen(s: UiState) {
    val env = LocalEnv.current
    val hub = env.hub
    val nav = env.nav
    val fanRoom = { f: Fan -> s.settings.fanRooms[f.id]?.trim()?.takeIf { it.isNotEmpty() } }
    val castRoom = { d: CastDevice -> s.settings.castRooms[d.id]?.trim()?.takeIf { it.isNotEmpty() } }
    val empty = s.lights.isEmpty() && s.fans.isEmpty() && s.cast.devices.isEmpty()

    ScreenColumn {
        Row(Modifier.fillMaxWidth().padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Brand(Modifier.weight(1f))
            ZIconButton("refresh", { hub.refresh() }, tone = Tone.Secondary)
            Spacer(Modifier.width(8.dp))
            ZIconButton("plus", { nav.go(Route.Add) }, tone = Tone.Primary)
        }
        Headline("Devices", s.lights.size + s.fans.size + s.cast.devices.size)

        val on = s.lights.count { it.isOn && it.isOnline }
        val running = s.fans.count { it.state?.power == true }
        if (!empty) Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                buildString {
                    append("$on of ${s.lights.size} lights on")
                    if (s.fans.isNotEmpty()) append(" · $running fan${if (running == 1) "" else "s"} running")
                },
                style = Z.type.body, color = Z.c.ink2, modifier = Modifier.weight(1f),
            )
            ZButton(if (on > 0) "All off" else "All on", { hub.setAllPower(on == 0) }, tone = Tone.Secondary, icon = "power")
        }

        for (msg in listOfNotNull(s.status, s.fanError, s.cast.error)) {
            Note(msg, Modifier.clickable { hub.clearStatus(); env.hub.cast.clearError() })
        }

        if (empty) EmptyDevices(s.isScanning)

        for (room in s.rooms) {
            val items = s.lights.filter { it.roomName.equals(room, ignoreCase = true) }.map { Item.L(it) } +
                s.fans.filter { fanRoom(it).equals(room, ignoreCase = true) }.map { Item.F(it) } +
                s.cast.devices.filter { castRoom(it).equals(room, ignoreCase = true) }.map { Item.C(it) }
            if (items.isEmpty()) continue
            val anyOn = items.any { (it is Item.L && it.light.isOn) || (it is Item.F && it.fan.state?.power == true) }
            Heading(room) {
                Text("${items.size}", style = Z.type.label, color = Z.c.ink3)
                Spacer(Modifier.width(12.dp))
                ZSwitch(anyOn, { hub.setRoomPower(room, it) })
            }
            TileGrid(items, s)
        }

        val looseFans = s.fans.filter { fanRoom(it) == null }
        if (looseFans.isNotEmpty()) {
            Heading("Fans")
            TileGrid(looseFans.map { Item.F(it) }, s)
        }
        val looseCasts = s.cast.devices.filter { castRoom(it) == null }
        if (looseCasts.isNotEmpty()) {
            Heading("Speakers & TVs")
            TileGrid(looseCasts.map { Item.C(it) }, s)
        }

        if (!empty) {
            Heading("Groups")
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                for (g in s.settings.groups) GroupCard(g, s)
                Panel(Modifier.width(150.dp).height(132.dp), onClick = { nav.go(Route.Group(null)) }) {
                    Column(Modifier.padding(16.dp).fillMaxHeight(), verticalArrangement = Arrangement.SpaceBetween) {
                        ZIcon("plus", Z.c.ink, size = 22.dp)
                        Text("New group", style = Z.type.title, color = Z.c.ink)
                    }
                }
            }
        }
    }
}

@Composable
private fun EmptyDevices(scanning: Boolean) {
    val env = LocalEnv.current
    Panel(Modifier.fillMaxWidth().padding(top = 8.dp)) {
        Column(Modifier.padding(22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            IconBadge("Bulb", null, size = 56.dp)
            Text(if (scanning) "Looking for devices…" else "Nothing here yet", style = Z.type.title.copy(fontSize = 22.sp), color = Z.c.ink)
            Text(
                "Zuri looks for WiZ, Yeelight, LIFX, WLED and Hue lights, Atomberg fans and Cast speakers on your Wi-Fi. Nothing leaves your network.",
                style = Z.type.body, color = Z.c.ink2,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ZButton("Scan", { env.hub.scan(); env.nav.go(Route.Add) }, icon = "search")
                ZButton("Try demo", { env.hub.setDemo(true) }, tone = Tone.Secondary)
            }
        }
    }
}

@Composable
private fun TileGrid(items: List<Item>, s: UiState) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        for (row in items.chunked(2)) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                for (it in row) {
                    val m = Modifier.weight(1f).height(158.dp)
                    when (it) {
                        is Item.L -> LightTile(it.light, m)
                        is Item.F -> FanTile(it.fan, m)
                        is Item.C -> CastTile(it.device, s, m)
                    }
                }
                if (row.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun TileBody(
    badge: @Composable () -> Unit,
    title: String,
    detail: String,
    trailing: @Composable () -> Unit = {},
) {
    Column(Modifier.padding(14.dp).fillMaxHeight()) {
        Row(verticalAlignment = Alignment.Top) {
            badge()
            Spacer(Modifier.weight(1f))
            trailing()
        }
        Spacer(Modifier.weight(1f))
        Text(title, style = Z.type.title.copy(fontSize = 16.sp), color = Z.c.ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(detail, style = Z.type.small, color = Z.c.ink2, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp))
    }
}

@Composable
private fun LightTile(l: SmartLight, modifier: Modifier) {
    val env = LocalEnv.current
    val lit = if (l.isOn && l.isOnline) l.activeColor.toColor() else null
    Tile(lit, { env.nav.go(Route.Light(l.ipAddress)) }, modifier.alpha(if (l.isOnline) 1f else 0.55f)) {
        TileBody(
            badge = { IconBadge(l.iconType.iconName, lit) },
            title = l.displayName,
            detail = l.statusSummary,
            trailing = { ZSwitch(l.isOn, if (l.isOnline) { on -> env.hub.setPower(l.ipAddress, on) } else null) },
        )
    }
}

fun fanDetail(f: Fan): String {
    val st = f.state
    return when {
        !f.online -> "Offline"
        st == null -> "Waiting for state…"
        !st.power -> "Off"
        else -> buildString {
            append("Speed ${st.speed}")
            if (st.sleep) append(" · sleep")
            if (st.timerHours > 0) append(" · ${st.timerHours}h timer")
        }
    }
}

@Composable
private fun FanTile(f: Fan, modifier: Modifier) {
    val env = LocalEnv.current
    val on = f.online && f.state?.power == true
    Tile(if (on) FanGlow else null, { env.nav.go(Route.Fan(f.id)) }, modifier.alpha(if (f.online) 1f else 0.55f)) {
        TileBody(
            badge = { IconBadge("fan", if (on) FanGlow else null, rpm = if (on) 40f + 30f * (f.state?.speed ?: 0) else 0f) },
            title = f.name,
            detail = fanDetail(f),
            trailing = { ZSwitch(on, if (f.online) { v -> env.hub.fanCommand(f.id, FanCommand.Power(v)) } else null) },
        )
    }
}

@Composable
private fun CastTile(d: CastDevice, s: UiState, modifier: Modifier) {
    val env = LocalEnv.current
    val active = s.cast.activeId == d.id
    val phase = s.cast.phase
    Tile(if (active) CastGlow else null, { env.nav.go(Route.Cast(d.id)) }, modifier) {
        TileBody(
            badge = { IconBadge(d.kind.iconName, if (active) CastGlow else null) },
            title = d.name,
            detail = when {
                active && phase is CastPhase.Casting -> "Playing phone audio"
                active -> "Connecting…"
                else -> d.model
            },
            trailing = {
                if (active) ZIconButton("stop", { env.hub.cast.stop() }, tone = Tone.Secondary, size = 36.dp)
                else ZIconButton("cast", { env.startCast(d.id) }, tone = Tone.Secondary, size = 36.dp)
            },
        )
    }
}

@Composable
private fun GroupCard(g: DeviceGroup, s: UiState) {
    val env = LocalEnv.current
    val lights = s.lights.filter { l -> g.lightKeys.any { l.hasKey(it) } }
    val fans = g.fanIds.size
    val anyOn = lights.any { it.isOn } || g.fanIds.any { s.fan(it)?.state?.power == true }
    Panel(Modifier.width(196.dp).height(132.dp), onClick = { env.nav.go(Route.Group(g.id)) }) {
        Column(Modifier.padding(16.dp).fillMaxHeight()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                ZIcon("layers", Z.c.ink, size = 18.dp)
                Spacer(Modifier.weight(1f))
                ZSwitch(anyOn, { env.hub.setGroupPower(g.id, it) })
            }
            Spacer(Modifier.weight(1f))
            Text(g.name, style = Z.type.title, color = Z.c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                buildString {
                    append("${lights.size} light${if (lights.size == 1) "" else "s"}")
                    if (fans > 0) append(" · $fans fan${if (fans == 1) "" else "s"}")
                },
                style = Z.type.small, color = Z.c.ink2,
            )
        }
    }
}
