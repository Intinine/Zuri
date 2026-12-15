package io.github.itisnotkeshav.zuri.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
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

class Nav(initial: Section) {
    var section by mutableStateOf(initial)
    val stack = mutableStateListOf<Route>()
    fun go(r: Route) { stack += r }
    fun back(): Boolean {
        if (stack.isEmpty()) return false
        stack.removeAt(stack.lastIndex)
        return true
    }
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
        CompositionLocalProvider(LocalEnv provides env) {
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
                AnimatedContent(
                    targetState = nav.stack.lastOrNull(),
                    transitionSpec = {
                        val forward = (targetState != null && initialState == null) || nav.stack.size > 1 && targetState != null
                        if (forward) {
                            (slideInHorizontally(tween(320)) { it / 3 } + fadeIn(tween(220))) togetherWith fadeOut(tween(160))
                        } else {
                            fadeIn(tween(200)) togetherWith (slideOutHorizontally(tween(280)) { it / 3 } + fadeOut(tween(220)))
                        }
                    },
                    label = "route",
                ) { r ->
                    if (r != null) RouteScreen(r, state)
                }
            }
            BackHandler(enabled = nav.stack.isNotEmpty() || nav.section != Section.Devices) {
                if (!nav.back()) nav.section = Section.Devices
            }
        }
    }
}

@Composable
private fun RouteScreen(r: Route, state: UiState) {
    val nav = LocalEnv.current.nav
    when (r) {
        is Route.Light -> state.light(r.ip)?.let { LightScreen(it, state) } ?: Gone(nav)
        is Route.Fan -> state.fan(r.id)?.let { FanScreen(it, state) } ?: Gone(nav)
        is Route.Cast -> state.cast.devices.firstOrNull { it.id == r.id }?.let { CastScreen(it, state) } ?: Gone(nav)
        Route.Add -> AddDeviceScreen(state)
        is Route.Automation -> AutomationEditor(r.id, state)
        is Route.Group -> GroupEditor(r.id, state)
    }
}

/** The device behind a screen went away (removed, or demo switched off): close it. */
@Composable
private fun Gone(nav: Nav) {
    LaunchedEffect(Unit) { nav.back() }
}
