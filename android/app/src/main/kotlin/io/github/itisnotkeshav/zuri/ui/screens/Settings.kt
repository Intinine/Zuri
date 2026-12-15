package io.github.itisnotkeshav.zuri.ui.screens

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.itisnotkeshav.zuri.core.DeviceGroup
import io.github.itisnotkeshav.zuri.core.DeviceRef
import io.github.itisnotkeshav.zuri.core.ThemeId
import io.github.itisnotkeshav.zuri.data.UiState
import io.github.itisnotkeshav.zuri.ui.DetailBar
import io.github.itisnotkeshav.zuri.ui.LocalEnv
import io.github.itisnotkeshav.zuri.ui.Note
import io.github.itisnotkeshav.zuri.ui.Rule
import io.github.itisnotkeshav.zuri.ui.SettingRow
import io.github.itisnotkeshav.zuri.ui.Tone
import io.github.itisnotkeshav.zuri.ui.TrackSlider
import io.github.itisnotkeshav.zuri.ui.ZButton
import io.github.itisnotkeshav.zuri.ui.ZChip
import io.github.itisnotkeshav.zuri.ui.ZField
import io.github.itisnotkeshav.zuri.ui.ZIcon
import io.github.itisnotkeshav.zuri.ui.ZIconButton
import io.github.itisnotkeshav.zuri.ui.ZSwitch
import io.github.itisnotkeshav.zuri.ui.iconName
import io.github.itisnotkeshav.zuri.ui.theme.Brand
import io.github.itisnotkeshav.zuri.ui.theme.Headline
import io.github.itisnotkeshav.zuri.ui.theme.Panel
import io.github.itisnotkeshav.zuri.ui.theme.Section
import io.github.itisnotkeshav.zuri.ui.theme.ThemeSwatch
import io.github.itisnotkeshav.zuri.ui.theme.Tinted
import io.github.itisnotkeshav.zuri.ui.theme.Z

@Composable
fun SettingsScreen(s: UiState) {
    val env = LocalEnv.current
    val hub = env.hub
    var newRoom by remember { mutableStateOf("") }
    ScreenColumn {
        Brand(Modifier.padding(top = 22.dp))
        Headline("Settings")

        Heading("Theme")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            for (t in ThemeId.entries) ThemeCard(t, s.settings.theme == t, Modifier.weight(1f)) { hub.setTheme(t) }
        }
        Text(s.settings.theme.tagline, style = Z.type.small, color = Z.c.ink2)

        Heading("General")
        Panel(Modifier.fillMaxWidth()) {
            SettingRow("Demo mode", "Sample lights, fans and speakers. Your own devices wait aside.") {
                ZSwitch(s.settings.demoMode, { hub.setDemo(it) })
            }
            Rule()
            SettingRow("Notifications", "When an automation can't reach a device") {
                ZSwitch(s.settings.notificationsEnabled, { on -> hub.setNotifications(on); if (on) env.requestNotifications() })
            }
            Rule()
            val secs = s.settings.refreshIntervalSecs.toInt()
            SettingRow("Refresh every ${secs}s", "How often Zuri checks on the lights while it's open")
            Box(Modifier.padding(start = 18.dp, end = 18.dp, bottom = 14.dp)) {
                TrackSlider((secs - 5) / 55f, { hub.setRefreshInterval(5 + Math.round(it * 55)) })
            }
            Rule()
            val exact = env.canRunExactly()
            SettingRow("Exact alarms", if (exact) "Automations run on the minute" else "Off: automations may run a few minutes late") {
                if (!exact) ZButton("Allow", env.openExactAlarmSettings, tone = Tone.Secondary)
                else ZIcon("check", Z.c.positive, size = 22.dp)
            }
        }

        Heading("Rooms") { Text("${s.rooms.size}", style = Z.type.label, color = Z.c.ink3) }
        Panel(Modifier.fillMaxWidth()) {
            s.rooms.forEachIndexed { i, r ->
                if (i > 0) Rule()
                val lights = s.lights.count { it.roomName.equals(r, ignoreCase = true) }
                val others = s.settings.fanRooms.values.count { it.trim().equals(r, ignoreCase = true) } +
                    s.settings.castRooms.values.count { it.trim().equals(r, ignoreCase = true) }
                SettingRow(r, "${lights + others} device${if (lights + others == 1) "" else "s"}") {
                    if (s.settings.rooms.size > 1 && s.settings.rooms.any { it.equals(r, ignoreCase = true) }) {
                        ZIconButton("trash", { hub.removeRoom(r) }, tone = Tone.Secondary, size = 36.dp)
                    }
                }
            }
            Rule()
            Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                ZField(newRoom, { newRoom = it }, "New room", Modifier.weight(1f), onDone = { hub.addRoom(newRoom); newRoom = "" })
                Spacer(Modifier.width(10.dp))
                ZIconButton("plus", { hub.addRoom(newRoom); newRoom = "" }, tone = Tone.Primary)
            }
        }
        Text("Removing a room moves its lights to the first room left; fans and speakers go back under their kind.", style = Z.type.small, color = Z.c.ink3)

        Heading("About")
        Panel(Modifier.fillMaxWidth()) {
            InfoRow("Zuri", "Android ${env.version}")
            Rule()
            InfoRow("Lights", "WiZ · Yeelight · LIFX · WLED · Hue*")
            Rule()
            InfoRow("Fans", "Atomberg")
            Rule()
            InfoRow("Speakers", "Google Cast")
        }
        Text("*Hue lights are found, not controlled. Everything stays on your Wi-Fi: no account, no cloud.", style = Z.type.small, color = Z.c.ink3)
    }
}

@Composable
private fun ThemeCard(t: ThemeId, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val ring by animateColorAsState(if (selected) Z.c.ink else Color.Transparent, label = "ring")
    val shape = Z.shapes.tile
    Column(modifier.clickable(onClick = onClick)) {
        Box(Modifier.fillMaxWidth().height(156.dp).clip(shape).border(if (selected) 3.dp else Z.shapes.border, if (selected) ring else Z.c.line, shape)) {
            ThemeSwatch(t, Modifier.fillMaxSize())
            if (selected) Box(
                Modifier.align(Alignment.TopEnd).padding(8.dp).size(26.dp).clip(CircleShape).background(Z.c.accent),
                contentAlignment = Alignment.Center,
            ) { ZIcon("check", Z.c.onAccent, size = 16.dp) }
        }
        Text(t.label, style = Z.type.title.copy(fontSize = 15.sp), color = Z.c.ink, modifier = Modifier.padding(top = 8.dp))
    }
}

// ---------------------------------------------------------------- groups

@Composable
fun GroupEditor(id: String?, s: UiState) {
    val env = LocalEnv.current
    val hub = env.hub
    val existing = s.settings.groups.firstOrNull { it.id == id }
    var draft by remember(id) { mutableStateOf(existing ?: DeviceGroup(hub.newId(), "", emptyList())) }
    var error by remember { mutableStateOf<String?>(null) }

    Tinted(null, Section.Devices) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            DetailBar({ env.nav.back() }) {
                if (existing != null) ZIconButton("trash", { hub.deleteGroup(existing.id); env.nav.back() }, tone = Tone.Danger)
            }
            Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Headline(if (existing == null) "New group" else "Edit group", always = true, scale = 0.7f)
                Text("Switch lights and fans together, from the Devices screen or an automation.", style = Z.type.body, color = Z.c.ink2)
                ZField(draft.name, { draft = draft.copy(name = it); error = null }, "Name, like Night mode")

                Heading("Lights") { Text("${draft.lightKeys.size}", style = Z.type.label, color = Z.c.ink3) }
                if (s.lights.isEmpty()) Text("No lights yet.", style = Z.type.small, color = Z.c.ink3)
                Flow {
                    for (l in s.lights) {
                        val inside = draft.members.any { it is DeviceRef.Light && l.hasKey(it.id) }
                        ZChip(l.displayName, inside, {
                            draft = draft.copy(
                                members = if (inside) draft.members.filterNot { it is DeviceRef.Light && l.hasKey(it.id) }
                                else draft.members + DeviceRef.Light(l.key),
                            )
                            error = null
                        }, icon = l.iconType.iconName)
                    }
                }
                Heading("Fans") { Text("${draft.fanIds.size}", style = Z.type.label, color = Z.c.ink3) }
                if (s.fans.isEmpty()) Text("No fans seen on the network.", style = Z.type.small, color = Z.c.ink3)
                Flow {
                    for (f in s.fans) {
                        val ref = DeviceRef.Fan(f.id)
                        val inside = ref in draft.members
                        ZChip(f.name, inside, {
                            draft = draft.copy(members = if (inside) draft.members - ref else draft.members + ref)
                            error = null
                        }, icon = "fan")
                    }
                }
                Note("Speakers and TVs stay out of groups: one cast plays at a time.", icon = "speaker")
                error?.let { Note(it, icon = "zap") }
                ZButton("Save", {
                    error = hub.saveGroup(draft)
                    if (error == null) env.nav.back()
                }, Modifier.fillMaxWidth(), icon = "check")
                DetailEnd()
            }
        }
    }
}
