package io.github.itisnotkeshav.zuri.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.itisnotkeshav.zuri.core.Rgb
import io.github.itisnotkeshav.zuri.data.Hub
import io.github.itisnotkeshav.zuri.data.UiState
import io.github.itisnotkeshav.zuri.ui.screens.AddDeviceScreen
import io.github.itisnotkeshav.zuri.ui.screens.AutomationEditor
import io.github.itisnotkeshav.zuri.ui.screens.AutomationsScreen
import io.github.itisnotkeshav.zuri.ui.screens.CastScreen
import io.github.itisnotkeshav.zuri.ui.screens.DevicesScreen
import io.github.itisnotkeshav.zuri.ui.screens.FanScreen
import io.github.itisnotkeshav.zuri.ui.screens.GroupEditor
import io.github.itisnotkeshav.zuri.ui.screens.LightScreen
import io.github.itisnotkeshav.zuri.ui.screens.SettingsScreen
import io.github.itisnotkeshav.zuri.ui.theme.Backdrop
import io.github.itisnotkeshav.zuri.ui.theme.NavFrame
import io.github.itisnotkeshav.zuri.ui.theme.Section
import io.github.itisnotkeshav.zuri.ui.theme.ZuriTheme

/** Screens opened over the three sections. */
sealed interface Route {
    data class Light(val ip: String) : Route
    data class Fan(val id: String) : Route
    data class Cast(val id: String) : Route
    data object Add : Route
    /** `null` makes a new one. */
    data class Automation(val id: String?) : Route
    data class Group(val id: String?) : Route
}

/** A route on screen, and what was pressed to open it. It stays until it has closed ([Nav.gone]). */
class OpenRoute(val route: Route, val origin: Origin?) {
    var open by mutableStateOf(true)
    val expansion = Expansion()
}

class Nav(initial: Section) {
    var section by mutableStateOf(initial)
    val press = PressOrigin()
    /** Bottom to top, including any that are still closing. */
    val routes = mutableStateListOf<OpenRoute>()
    val top: OpenRoute? get() = routes.lastOrNull { it.open }

    fun go(r: Route) {
        if (top?.route != r) routes += OpenRoute(r, press.current)
    }

    fun back(): Boolean {
        (top ?: return false).open = false
        return true
    }

    fun gone(r: OpenRoute) { routes -= r }
}

/** What screens need from outside Compose: the hub and the few things only the activity can do. */
class Env(
    val hub: Hub,
    val nav: Nav,
    /** Asks for the capture consent, then casts to the device. */
    val startCast: (String) -> Unit,
    val canRunExactly: () -> Boolean,
    val openExactAlarmSettings: () -> Unit,
    val requestNotifications: () -> Unit,
    val version: String,
)

val LocalEnv = staticCompositionLocalOf<Env> { error("Env not provided") }

fun Rgb.toColor() = Color(r, g, b)

fun Color.toRgb() = Rgb.of(Math.round(red * 255), Math.round(green * 255), Math.round(blue * 255))

@Composable
fun ZuriRoot(env: Env) {
    val state by env.hub.state.collectAsStateWithLifecycle()
    val nav = env.nav
    ZuriTheme(state.settings.theme) {
        CompositionLocalProvider(LocalEnv provides env, LocalPressOrigin provides nav.press) {
            val pager = rememberPagerState(initialPage = nav.section.ordinal) { Section.entries.size }
            LaunchedEffect(pager.settledPage) { nav.section = Section.entries[pager.settledPage] }
            LaunchedEffect(nav.section) {
                if (pager.settledPage != nav.section.ordinal) pager.animateScrollToPage(nav.section.ordinal)
            }
            val glow = state.lights.filter { it.isOn && it.isOnline }.map { it.activeColor.toColor() }.distinct().take(4)
            val counts = mapOf(
                Section.Devices to state.lights.size + state.fans.size + state.cast.devices.size,
                Section.Automations to state.settings.automations.size,
            )
            Box(Modifier.fillMaxSize()) {
                Backdrop(nav.section, glow) {
                    NavFrame(nav.section, counts, onSelect = { nav.section = it }) {
                        HorizontalPager(pager, Modifier.fillMaxSize(), beyondViewportPageCount = 1) { page ->
                            when (Section.entries[page]) {
                                Section.Devices -> DevicesScreen(state)
                                Section.Automations -> AutomationsScreen(state)
                                Section.Settings -> SettingsScreen(state)
                            }
                        }
                    }
                }
                for (entry in nav.routes) key(entry) {
                    LaunchedEffect(entry.open) {
                        entry.expansion.animateTo(entry.open)
                        if (!entry.open) nav.gone(entry)
                    }
                    Box(
                        Modifier
                            .fillMaxSize()
                            .expandFrom(entry.expansion, entry.origin)
                            .pointerInput(Unit) { detectTapGestures {} },
                    ) { RouteScreen(entry, state) }
                }
            }
            BackHandler(enabled = nav.top != null || nav.section != Section.Devices) {
                if (!nav.back()) nav.section = Section.Devices
            }
        }
    }
}

@Composable
private fun RouteScreen(entry: OpenRoute, state: UiState) {
    val nav = LocalEnv.current.nav
    when (val r = entry.route) {
        is Route.Light -> state.light(r.ip)?.let { LightScreen(it, state) } ?: Gone(nav, entry)
        is Route.Fan -> state.fan(r.id)?.let { FanScreen(it, state) } ?: Gone(nav, entry)
        is Route.Cast -> state.cast.devices.firstOrNull { it.id == r.id }?.let { CastScreen(it, state) } ?: Gone(nav, entry)
        Route.Add -> AddDeviceScreen(state)
        is Route.Automation -> AutomationEditor(r.id, state)
        is Route.Group -> GroupEditor(r.id, state)
    }
}

/** The device behind a screen went away (removed, or demo switched off): drop it, there's nothing left to shrink. */
@Composable
private fun Gone(nav: Nav, entry: OpenRoute) {
    LaunchedEffect(entry) { nav.gone(entry) }
}
