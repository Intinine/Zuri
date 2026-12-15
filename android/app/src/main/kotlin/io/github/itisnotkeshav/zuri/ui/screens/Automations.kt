package io.github.itisnotkeshav.zuri.ui.screens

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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.itisnotkeshav.zuri.core.Automation
import io.github.itisnotkeshav.zuri.core.AutomationAction
import io.github.itisnotkeshav.zuri.core.EVERY_DAY
import io.github.itisnotkeshav.zuri.core.LightScope
import io.github.itisnotkeshav.zuri.core.MINUTES_PER_DAY
import io.github.itisnotkeshav.zuri.core.WEEKDAYS
import io.github.itisnotkeshav.zuri.core.kelvinToRgb
import io.github.itisnotkeshav.zuri.data.UiState
import io.github.itisnotkeshav.zuri.ui.DetailBar
import io.github.itisnotkeshav.zuri.ui.LevelSlider
import io.github.itisnotkeshav.zuri.ui.LocalEnv
import io.github.itisnotkeshav.zuri.ui.Note
import io.github.itisnotkeshav.zuri.ui.RepeatButton
import io.github.itisnotkeshav.zuri.ui.Route
import io.github.itisnotkeshav.zuri.ui.Segmented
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
import io.github.itisnotkeshav.zuri.ui.theme.Tinted
import io.github.itisnotkeshav.zuri.ui.theme.Z
import io.github.itisnotkeshav.zuri.ui.toColor
import kotlinx.coroutines.launch

private const val WEEKENDS = EVERY_DAY and WEEKDAYS.inv()

private fun daysLabel(d: Int) = when (d and EVERY_DAY) {
    EVERY_DAY -> "Every day"
    WEEKDAYS -> "Weekdays"
    WEEKENDS -> "Weekends"
    else -> listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun").filterIndexed { i, _ -> d and (1 shl i) != 0 }.joinToString(" ")
}

@Composable
fun AutomationsScreen(s: UiState) {
    val env = LocalEnv.current
    val list = s.settings.automations.sortedBy { it.minuteOfDay }
    ScreenColumn {
        Row(Modifier.fillMaxWidth().padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Brand(Modifier.weight(1f))
            ZIconButton("plus", { env.nav.go(Route.Automation(null)) }, tone = Tone.Primary)
        }
        Headline("Automations", list.size)
        Text("Run lights, fans, groups and casts at a time of day, while Zuri is closed too.", style = Z.type.body, color = Z.c.ink2)

        if (!env.canRunExactly()) Panel(Modifier.fillMaxWidth()) {
            SettingRow("Allow exact alarms", "Without it Android may run automations a few minutes late.") {
                ZButton("Allow", env.openExactAlarmSettings, tone = Tone.Secondary)
            }
        }

        if (list.isEmpty()) Panel(Modifier.fillMaxWidth()) {
            Column(Modifier.padding(22.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                ZIcon("timer", Z.c.ink, size = 32.dp)
                Text("No automations yet", style = Z.type.title.copy(fontSize = 22.sp), color = Z.c.ink)
                Text("Wake up to warm light at 7, or switch everything off at midnight.", style = Z.type.body, color = Z.c.ink2)
                ZButton("New automation", { env.nav.go(Route.Automation(null)) }, icon = "plus")
            }
        }
        for (a in list) AutomationCard(a, s)
    }
}

@Composable
private fun AutomationCard(a: Automation, s: UiState) {
    val env = LocalEnv.current
    Panel(Modifier.fillMaxWidth(), onClick = { env.nav.go(Route.Automation(a.id)) }) {
        Column(Modifier.padding(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(a.timeLabel, style = Z.type.figure.copy(fontSize = 46.sp), color = if (a.enabled) Z.c.ink else Z.c.ink3, modifier = Modifier.weight(1f))
                ZSwitch(a.enabled, { env.hub.setAutomationEnabled(a.id, it) })
            }
            Spacer(Modifier.height(8.dp))
            Text(a.name, style = Z.type.title, color = Z.c.ink)
            Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                DAY_LETTERS.forEachIndexed { i, ch ->
                    val on = a.days and (1 shl i) != 0
                    Box(
                        Modifier.size(24.dp).clip(Z.shapes.chip).background(if (on) Z.c.accent else Z.c.raised),
                        contentAlignment = Alignment.Center,
                    ) { Text("$ch", style = Z.type.label.copy(fontSize = 11.sp), color = if (on) Z.c.onAccent else Z.c.ink3) }
                }
                Spacer(Modifier.width(6.dp))
                Text(daysLabel(a.days), style = Z.type.small, color = Z.c.ink2, modifier = Modifier.align(Alignment.CenterVertically))
            }
            Spacer(Modifier.height(10.dp))
            for (act in a.actions) Text("→ " + describe(act, s), style = Z.type.small, color = Z.c.ink2)
        }
    }
}

// ---------------------------------------------------------------- editor

@Composable
fun AutomationEditor(id: String?, s: UiState) {
    val env = LocalEnv.current
    val hub = env.hub
    val existing = s.settings.automations.firstOrNull { it.id == id }
    var draft by remember(id) {
        mutableStateOf(existing ?: Automation(hub.newId(), "", true, 7 * 60, EVERY_DAY, listOf(AutomationAction.Lights())))
    }
    var error by remember { mutableStateOf<String?>(null) }
    var ran by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun set(f: (Automation) -> Automation) { draft = f(draft); error = null }

    Tinted(null, Section.Automations) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            DetailBar({ env.nav.back() }) {
                ZIconButton("zap", {
                    scope.launch {
                        val problems = hub.execute(draft) { env.startCast(it) }
                        ran = if (problems.isEmpty()) "Ran ${draft.name.ifBlank { "it" }} now" else problems.joinToString(". ")
                    }
                }, tone = Tone.Secondary)
                if (existing != null) ZIconButton("trash", { hub.deleteAutomation(existing.id); env.nav.back() }, tone = Tone.Danger)
            }
            Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Headline(if (existing == null) "New automation" else "Edit automation", always = true, scale = 0.7f)
                ZField(draft.name, { v -> set { it.copy(name = v) } }, "Name, like Good morning")

                TimePicker(draft.minuteOfDay) { m -> set { it.copy(minuteOfDay = m) } }

                Heading("Days") { Text(daysLabel(draft.days), style = Z.type.small, color = Z.c.ink2) }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    DAY_LETTERS.forEachIndexed { i, ch ->
                        val on = draft.days and (1 shl i) != 0
                        Box(
                            Modifier.weight(1f).height(44.dp).clip(Z.shapes.chip)
                                .background(if (on) Z.c.accent else Z.c.raised)
                                .border(Z.shapes.border, if (on) Z.c.accent else Z.c.line, Z.shapes.chip)
                                .clickable { set { it.copy(days = it.days xor (1 shl i)) } },
                            contentAlignment = Alignment.Center,
                        ) { Text("$ch", style = Z.type.button, color = if (on) Z.c.onAccent else Z.c.ink) }
                    }
                }
                Flow {
                    ZChip("Every day", draft.days == EVERY_DAY, { set { it.copy(days = EVERY_DAY) } })
                    ZChip("Weekdays", draft.days == WEEKDAYS, { set { it.copy(days = WEEKDAYS) } })
                    ZChip("Weekends", draft.days == WEEKENDS, { set { it.copy(days = WEEKENDS) } })
                }

                Heading("Actions")
                draft.actions.forEachIndexed { i, act ->
                    ActionEditor(act, s, { n -> set { a -> a.copy(actions = a.actions.toMutableList().also { it[i] = n }) } }) {
                        set { a -> a.copy(actions = a.actions.filterIndexed { j, _ -> j != i }) }
                    }
                }
                Flow {
                    val add = { n: AutomationAction -> set { it.copy(actions = it.actions + n) } }
                    ZChip("Lights", false, { add(AutomationAction.Lights()) }, icon = "plus")
                    if (s.fans.isNotEmpty()) ZChip("Fan", false, { add(AutomationAction.Fan(s.fans.first().id)) }, icon = "plus")
                    if (s.settings.groups.isNotEmpty()) ZChip("Group", false, { add(AutomationAction.Group(s.settings.groups.first().id)) }, icon = "plus")
                    if (s.cast.devices.isNotEmpty()) ZChip("Start cast", false, { add(AutomationAction.CastStart(s.cast.devices.first().id)) }, icon = "plus")
                    ZChip("Stop cast", false, { add(AutomationAction.CastStop) }, icon = "plus")
                }

                error?.let { Note(it, icon = "zap") }
                ran?.let { Note(it, Modifier.clickable { ran = null }) }
                ZButton("Save", {
                    error = hub.saveAutomation(draft)
                    if (error == null) env.nav.back()
                }, Modifier.fillMaxWidth(), icon = "check")
                DetailEnd()
            }
        }
    }
}

@Composable
private fun TimePicker(minute: Int, onChange: (Int) -> Unit) {
    val h = minute / 60
    val m = minute % 60
    val wrap = { v: Int -> ((v % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY }
    Panel(Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                RepeatButton("chevron", { onChange(wrap(minute + 60)) }, rotate = 180f)
                Text("%02d".format(h), style = Z.type.figure.copy(fontSize = 64.sp), color = Z.c.ink, textAlign = TextAlign.Center, modifier = Modifier.width(100.dp))
                RepeatButton("chevron", { onChange(wrap(minute - 60)) })
            }
            Text(":", style = Z.type.figure.copy(fontSize = 56.sp), color = Z.c.ink3)
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                RepeatButton("chevron", { onChange(h * 60 + (m + 1) % 60) }, rotate = 180f)
                Text("%02d".format(m), style = Z.type.figure.copy(fontSize = 64.sp), color = Z.c.ink, textAlign = TextAlign.Center, modifier = Modifier.width(100.dp))
                RepeatButton("chevron", { onChange(h * 60 + (m + 59) % 60) })
            }
        }
    }
}

@Composable
private fun ActionEditor(a: AutomationAction, s: UiState, onChange: (AutomationAction) -> Unit, onRemove: () -> Unit) {
    val (title, icon) = when (a) {
        is AutomationAction.Lights -> "Lights" to "Bulb"
        is AutomationAction.Fan -> "Fan" to "fan"
        is AutomationAction.Group -> "Group" to "layers"
        is AutomationAction.CastStart -> "Start casting" to "cast"
        AutomationAction.CastStop -> "Stop casting" to "stop"
    }
    Panel(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                ZIcon(icon, Z.c.ink, size = 20.dp)
                Spacer(Modifier.width(10.dp))
                Text(title, style = Z.type.title, color = Z.c.ink, modifier = Modifier.weight(1f))
                ZIconButton("trash", onRemove, tone = Tone.Secondary, size = 36.dp)
            }
            when (a) {
                is AutomationAction.Lights -> LightsAction(a, s, onChange)
                is AutomationAction.Fan -> {
                    Flow {
                        for (f in s.fans) ZChip(f.name, f.id == a.id, { onChange(a.copy(id = f.id)) }, icon = "fan")
                        if (s.fans.none { it.id == a.id }) ZChip("Fan not seen", true, {})
                    }
                    Segmented(listOf("On", "Off"), if (a.power) 0 else 1, { onChange(a.copy(power = it == 0)) }, Modifier.fillMaxWidth())
                    if (a.power) Segmented(listOf("Keep") + (1..6).map { "$it" }, a.speed ?: 0, { onChange(a.copy(speed = if (it == 0) null else it)) }, Modifier.fillMaxWidth())
                }
                is AutomationAction.Group -> {
                    Flow {
                        for (g in s.settings.groups) ZChip(g.name, g.id == a.groupId, { onChange(a.copy(groupId = g.id)) }, icon = "layers")
                    }
                    Segmented(listOf("On", "Off"), if (a.power) 0 else 1, { onChange(a.copy(power = it == 0)) }, Modifier.fillMaxWidth())
                }
                is AutomationAction.CastStart -> {
                    Flow {
                        for (d in s.cast.devices) ZChip(d.name, d.id == a.deviceId, { onChange(a.copy(deviceId = d.id)) }, icon = d.kind.iconName)
                    }
                    Note("Android has to ask before each cast, so at this time Zuri sends a notification: tap it to start.")
                }
                AutomationAction.CastStop -> Text("Stops whatever Zuri is casting.", style = Z.type.small, color = Z.c.ink2)
            }
        }
    }
}

@Composable
private fun LightsAction(a: AutomationAction.Lights, s: UiState, onChange: (AutomationAction) -> Unit) {
    Flow {
        ZChip("All lights", a.scope == LightScope.All, { onChange(a.copy(scope = LightScope.All)) })
        for (r in s.rooms) ZChip(r, (a.scope as? LightScope.Room)?.value.equals(r, ignoreCase = true), { onChange(a.copy(scope = LightScope.Room(r))) })
        for (l in s.lights) ZChip(l.displayName, (a.scope as? LightScope.Light)?.let { l.hasKey(it.value) } == true, { onChange(a.copy(scope = LightScope.Light(l.key))) }, icon = l.iconType.iconName)
    }
    Segmented(listOf("On", "Off"), if (a.power) 0 else 1, { onChange(a.copy(power = it == 0)) }, Modifier.fillMaxWidth())
    if (a.power) {
        SettingRowCompact("Set brightness", a.brightness != null) { onChange(a.copy(brightness = if (it) 80 else null)) }
        a.brightness?.let { b -> LevelSlider(b, 1..100, { onChange(a.copy(brightness = it)) }, "Brightness", height = 56.dp) }
        SettingRowCompact("Set white", a.kelvin != null) { onChange(a.copy(kelvin = if (it) 2700 else null)) }
        a.kelvin?.let { k ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                TrackSlider((k - 2000) / 4500f, { onChange(a.copy(kelvin = 2000 + Math.round(it * 45) * 100)) }, Modifier.weight(1f), knob = kelvinToRgb(k).toColor(), brush = androidx.compose.ui.graphics.Brush.horizontalGradient((2000..6500 step 500).map { kelvinToRgb(it).toColor() }))
                Spacer(Modifier.width(12.dp))
                Text("${k}K", style = Z.type.title, color = Z.c.ink)
            }
        }
    }
}

@Composable
private fun SettingRowCompact(title: String, on: Boolean, onChange: (Boolean) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(title, style = Z.type.body, color = Z.c.ink, modifier = Modifier.weight(1f))
        ZSwitch(on, onChange)
    }
}
