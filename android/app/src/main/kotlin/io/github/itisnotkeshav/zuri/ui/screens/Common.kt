package io.github.itisnotkeshav.zuri.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.FlowRowScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.itisnotkeshav.zuri.core.AutomationAction
import io.github.itisnotkeshav.zuri.core.LightScope
import io.github.itisnotkeshav.zuri.core.SmartLight
import io.github.itisnotkeshav.zuri.core.LightProtocol
import io.github.itisnotkeshav.zuri.data.UiState
import io.github.itisnotkeshav.zuri.ui.ZChip
import io.github.itisnotkeshav.zuri.ui.theme.Label
import io.github.itisnotkeshav.zuri.ui.theme.NavClearance
import io.github.itisnotkeshav.zuri.ui.theme.Z

/** A scrolling screen body with the standard side margins. */
@Composable
fun ScreenColumn(bottom: Dp = NavClearance, gap: Dp = 14.dp, content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = bottom),
        verticalArrangement = Arrangement.spacedBy(gap),
        content = content,
    )
}

/** The bottom of a detail screen: clear of the gesture bar. */
@Composable
fun DetailEnd() = Spacer(Modifier.windowInsetsPadding(WindowInsets.navigationBars).height(28.dp))

/** A section label with an optional trailing control. */
@Composable
fun Heading(text: String, modifier: Modifier = Modifier, trailing: @Composable () -> Unit = {}) {
    Row(modifier.fillMaxWidth().padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Label(text, Modifier.weight(1f))
        trailing()
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun Flow(gap: Dp = 8.dp, content: @Composable FlowRowScope.() -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(gap), verticalArrangement = Arrangement.spacedBy(gap), content = content)
}

/** "Bedroom" chips for placing a fan or speaker: "No room" puts it back under its kind. */
@Composable
fun RoomPicker(rooms: List<String>, current: String?, onPick: (String) -> Unit, allowNone: Boolean = true) {
    Flow {
        if (allowNone) ZChip("No room", current.isNullOrBlank(), { onPick("") })
        for (r in rooms) ZChip(r, current?.trim().equals(r, ignoreCase = true), { onPick(r) })
    }
}

/** Key and value in a device's info panel. */
@Composable
fun InfoRow(key: String, value: String) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 11.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(key, style = Z.type.small, color = Z.c.ink2, modifier = Modifier.width(110.dp))
        Text(
            value.ifBlank { "—" }, style = Z.type.mono, color = Z.c.ink, modifier = Modifier.weight(1f),
            textAlign = TextAlign.End, maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
    }
}

val SmartLight.hasScenes: Boolean get() = protocol == LightProtocol.WiZ || protocol == LightProtocol.WLED

/** "Bedroom on · 25% · 2200K", for an automation's summary. */
fun describe(a: AutomationAction, s: UiState): String = when (a) {
    is AutomationAction.Lights -> {
        val who = when (val sc = a.scope) {
            LightScope.All -> "All lights"
            is LightScope.Room -> sc.value
            is LightScope.Light -> s.lights.firstOrNull { it.hasKey(sc.value) }?.displayName ?: "A removed light"
        }
        buildString {
            append(who).append(if (a.power) " on" else " off")
            if (a.power) {
                a.brightness?.let { append(" · $it%") }
                a.kelvin?.let { append(" · ${it}K") }
            }
        }
    }
    is AutomationAction.Fan -> {
        val name = s.fan(a.id)?.name ?: "Fan"
        if (a.power) "$name on" + (a.speed?.let { " · speed $it" } ?: "") else "$name off"
    }
    is AutomationAction.Group -> (s.settings.groups.firstOrNull { it.id == a.groupId }?.name ?: "A deleted group") + if (a.power) " on" else " off"
    is AutomationAction.CastStart -> "Cast to " + (s.cast.devices.firstOrNull { it.id == a.deviceId }?.name ?: "a speaker")
    AutomationAction.CastStop -> "Stop casting"
}

const val DAY_LETTERS = "MTWTFSS"
