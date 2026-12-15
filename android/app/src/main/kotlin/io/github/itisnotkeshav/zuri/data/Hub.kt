package io.github.itisnotkeshav.zuri.data

import io.github.itisnotkeshav.zuri.core.AppSettings
import io.github.itisnotkeshav.zuri.core.Automation
import io.github.itisnotkeshav.zuri.core.AutomationAction
import io.github.itisnotkeshav.zuri.core.DEFAULT_ROOM
import io.github.itisnotkeshav.zuri.core.DeviceGroup
import io.github.itisnotkeshav.zuri.core.DeviceRef
import io.github.itisnotkeshav.zuri.core.EVERY_DAY
import io.github.itisnotkeshav.zuri.core.LightIconKind
import io.github.itisnotkeshav.zuri.core.LightMode
import io.github.itisnotkeshav.zuri.core.LightScope
import io.github.itisnotkeshav.zuri.core.Rgb
import io.github.itisnotkeshav.zuri.core.SavedDevice
import io.github.itisnotkeshav.zuri.core.SmartLight
import io.github.itisnotkeshav.zuri.core.ThemeId
import io.github.itisnotkeshav.zuri.core.WEEKDAYS
import io.github.itisnotkeshav.zuri.core.WizScene
import io.github.itisnotkeshav.zuri.core.fan.FanCommand
import io.github.itisnotkeshav.zuri.core.providers.LightService
import io.github.itisnotkeshav.zuri.core.providers.Net
import io.github.itisnotkeshav.zuri.cast.CastController
import io.github.itisnotkeshav.zuri.cast.CastUi
import io.github.itisnotkeshav.zuri.net.Fan
import io.github.itisnotkeshav.zuri.net.FanController
import io.github.itisnotkeshav.zuri.net.MulticastHold
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.util.UUID

/** Everything the screens show. */
data class UiState(
    val lights: List<SmartLight> = emptyList(),
    val settings: AppSettings = AppSettings(),
    val fans: List<Fan> = emptyList(),
    val fanError: String? = null,
    val cast: CastUi = CastUi(),
    val isScanning: Boolean = false,
    val isRefreshing: Boolean = false,
    /** A short line about the last thing that happened ("Scan complete · 4 devices"). */
    val status: String? = null,
    val loaded: Boolean = false,
) {
    val demo: Boolean get() = settings.demoMode
    fun light(ip: String) = lights.firstOrNull { it.ipAddress == ip }
    fun fan(id: String) = fans.firstOrNull { it.id == id }

    /** Every room in order: the saved list, then any a light names that the list lacks. */
    val rooms: List<String>
        get() {
            val out = settings.rooms.toMutableList()
            for (l in lights) if (out.none { it.equals(l.roomName, ignoreCase = true) }) out += l.roomName
            return out
        }
}

private data class Core(
    val lights: List<SmartLight> = emptyList(),
    val settings: AppSettings = AppSettings(),
    val isScanning: Boolean = false,
    val isRefreshing: Boolean = false,
    val status: String? = null,
    val loaded: Boolean = false,
)

/**
 * The app's state and every action on it: the Android counterpart of the desktop shell's
 * `AppState` plus limelight-core's `LightEngine`. Screen actions update state at once and send
 * to the device in the background; brightness, temperature and colour are debounced 150 ms per
 * light, as on the desktop. In demo mode nothing is sent and nothing about devices is saved.
 */
class Hub(
    private val storage: Storage,
    private val service: LightService,
    val fans: FanController,
    val cast: CastController,
    private val multicast: MulticastHold,
    private val scope: CoroutineScope,
    /** Called with the automations whenever they change, so alarms can be rescheduled. */
    private val onAutomationsChanged: (List<Automation>) -> Unit,
) {
    private val core = MutableStateFlow(Core())
    /** The user's own settings and lights while demo mode shows samples. */
    private var realSettings: AppSettings? = null
    private var realLights: List<SmartLight> = emptyList()
    private val debouncers = HashMap<String, Job>()
    private val loadMutex = Mutex()
    private val devicesSaveMutex = Mutex()
    private val settingsSaveMutex = Mutex()

    val state: StateFlow<UiState> = combine(core, fans.fans, fans.listenError, cast.ui) { c, f, fe, cu ->
        UiState(c.lights, c.settings, f, fe, cu, c.isScanning, c.isRefreshing, c.status, c.loaded)
    }.stateIn(scope, SharingStarted.Eagerly, UiState())

    private val demo get() = core.value.settings.demoMode
    private val settings get() = core.value.settings

    // ------------------------------------------------------------------ lifecycle

    /** Loads saved settings and lights once off the main thread. Safe to call again. */
    suspend fun load() = loadMutex.withLock {
        if (core.value.loaded) return
        val (s, lights) = withContext(Dispatchers.IO) {
            storage.loadSettings() to storage.loadDevices().map { it.toLight() }
        }
        core.value = Core(lights = lights, settings = s.copy(demoMode = false), loaded = true)
        if (s.demoMode) setDemo(true) else if (lights.isNotEmpty()) refreshAll()
    }

    /**
     * Polls the lights while the app is on screen, every 5–60 s (the setting). With no lights yet it
     * first looks for some: lights only answer when asked, unlike fans, which announce themselves.
     */
    suspend fun refreshLoop() {
        if (!demo && core.value.lights.isEmpty()) scan(quiet = true)
        while (true) {
            delay(settings.refreshIntervalSecs * 1000)
            if (!demo && core.value.lights.isNotEmpty()) refreshAll(quiet = true)
        }
    }

    // ------------------------------------------------------------------ saving

    private fun saveDevices() {
        if (demo) return
        scope.launch {
            devicesSaveMutex.withLock {
                if (demo) return@withLock
                val records = core.value.lights.map(SavedDevice::of)
                storage.saveDevices(records)
            }
        }
    }

    private fun saveSettings() {
        val snapshot = settings
        onAutomationsChanged((if (snapshot.demoMode) realSettings ?: snapshot else snapshot).automations)
        scope.launch {
            settingsSaveMutex.withLock {
                val s = settings
                val toSave = if (s.demoMode) (realSettings ?: s).copy(theme = s.theme, demoMode = true) else s
                storage.saveSettings(toSave)
            }
        }
    }

    private fun setSettings(save: Boolean = true, f: (AppSettings) -> AppSettings) {
        core.update { it.copy(settings = f(it.settings)) }
        if (save) saveSettings()
    }

    private fun status(msg: String?) = core.update { it.copy(status = msg) }
    fun clearStatus() = status(null)

    private fun updateLight(ip: String, f: (SmartLight) -> SmartLight): SmartLight? {
        var out: SmartLight? = null
        core.update { c -> c.copy(lights = c.lights.map { if (it.ipAddress == ip) f(it).also { n -> out = n } else it }) }
        return out
    }

    private fun send(block: suspend LightService.() -> Unit) {
        if (!demo) scope.launch { runCatching { service.block() } }
    }

    private fun debounced(key: String, block: suspend LightService.() -> Unit) {
        if (demo) return
        synchronized(debouncers) {
            debouncers.remove(key)?.cancel()
            debouncers[key] = scope.launch {
                delay(150)
                runCatching { service.block() }
            }
        }
    }

    // ------------------------------------------------------------------ one light

    fun togglePower(ip: String) {
        val l = core.value.lights.firstOrNull { it.ipAddress == ip } ?: return
        setPower(ip, !l.isOn)
    }

    fun setPower(ip: String, on: Boolean) {
        val l = updateLight(ip) { it.copy(isOn = on) } ?: return
        if (demo) return
        scope.launch {
            val ok = runCatching { service.of(l.protocol)?.setPower(l.ipAddress, on) == true }.getOrDefault(false)
            if (ok) updateLight(ip) { it.copy(isOnline = true) }
        }
    }

    fun setBrightness(ip: String, brightness: Int) {
        val b = brightness.coerceIn(1, 100)
        val l = updateLight(ip) { it.copy(brightness = b) } ?: return
        debounced("bri:$ip") { of(l.protocol)?.setBrightness(l.ipAddress, b) }
    }

    fun setTemperature(ip: String, kelvin: Int) {
        val k = kelvin.coerceIn(2000, 6500)
        val l = updateLight(ip) { it.copy(colorTemperature = k, currentMode = LightMode.Temperature, isOn = true) } ?: return
        debounced("ct:$ip") { of(l.protocol)?.setTemperature(l.ipAddress, k) }
    }

    fun setRgb(ip: String, rgb: Rgb) {
        val l = updateLight(ip) { it.copy(color = rgb, currentMode = LightMode.Color, isOn = true) } ?: return
        debounced("rgb:$ip") { of(l.protocol)?.setRgb(l.ipAddress, rgb) }
    }

    fun setScene(ip: String, sceneId: Int) {
        val col = WizScene.find(sceneId)?.color
        val l = updateLight(ip) { it.copy(currentSceneId = sceneId, currentMode = LightMode.Scene, color = col ?: it.color, isOn = true) } ?: return
        send { of(l.protocol)?.setScene(l.ipAddress, sceneId, l.speed) }
    }

    /** Scene speed, `10..200`. */
    fun setSpeed(ip: String, speed: Int) {
        val s = speed.coerceIn(10, 200)
        val l = updateLight(ip) { it.copy(speed = s) } ?: return
        debounced("speed:$ip") { of(l.protocol)?.setSpeed(l.ipAddress, s) }
    }

    fun editLight(ip: String, name: String, room: String, icon: LightIconKind) {
        val r = room.trim().ifEmpty { DEFAULT_ROOM }
        updateLight(ip) { it.copy(customName = name.trim(), room = r, iconType = icon) } ?: return
        // A light moved to a new room adds that room.
        if (settings.rooms.none { it.equals(r, ignoreCase = true) }) setSettings { it.copy(rooms = it.rooms + r) }
        saveDevices()
    }

    fun removeLight(ip: String) {
        core.update { c -> c.copy(lights = c.lights.filterNot { it.ipAddress == ip }) }
        saveDevices()
    }

    fun pulse(ip: String) {
        val l = core.value.lights.firstOrNull { it.ipAddress == ip } ?: return
        send { of(l.protocol)?.pulse(l.ipAddress) }
    }

    fun reboot(ip: String) {
        val l = core.value.lights.firstOrNull { it.ipAddress == ip } ?: return
        send { of(l.protocol)?.reboot(l.ipAddress) }
    }

    // ------------------------------------------------------------------ many lights

    /** Sets power, and optionally brightness and white temperature, on every light [matches] picks, awaiting delivery. */
    private suspend fun applyLightsAndAwait(matches: (SmartLight) -> Boolean, on: Boolean, brightness: Int?, kelvin: Int?): Int {
        val changed = mutableListOf<SmartLight>()
        core.update { c ->
            c.copy(lights = c.lights.map { l ->
                if (!matches(l)) return@map l
                var n = l.copy(isOn = on)
                if (on && brightness != null) n = n.copy(brightness = brightness.coerceIn(1, 100))
                if (on && kelvin != null) n = n.copy(colorTemperature = kelvin.coerceIn(2000, 6500), currentMode = LightMode.Temperature)
                changed += n
                n
            })
        }
        if (!demo && changed.isNotEmpty()) coroutineScope {
            changed.map { l ->
                async {
                    runCatching {
                        val p = service.of(l.protocol) ?: return@runCatching
                        if (on && brightness != null) p.setBrightness(l.ipAddress, l.brightness)
                        if (on && kelvin != null) p.setTemperature(l.ipAddress, l.colorTemperature)
                        p.setPower(l.ipAddress, on)
                    }
                }
            }.awaitAll()
        }
        return changed.size
    }

    /** The one path the room switch, group switch and automations share. Returns (reached, problems). */
    private suspend fun switchDevices(lights: (SmartLight) -> Boolean, fanIds: List<String>, on: Boolean): Pair<Int, List<String>> {
        var reached = applyLightsAndAwait(lights, on, null, null)
        val problems = mutableListOf<String>()
        for (id in fanIds) {
            val err = fanSend(id, FanCommand.Power(on))
            if (err == null) reached++ else problems += err
        }
        return reached to problems
    }

    /** Switches a room: its lights and the fans placed in it. */
    fun setRoomPower(room: String, on: Boolean) = scope.launch {
        val r = room.trim()
        val fanIds = settings.fanRooms.filterValues { it.trim().equals(r, ignoreCase = true) }.keys.toList()
        val (_, problems) = switchDevices({ it.roomName.equals(r, ignoreCase = true) }, fanIds, on)
        if (problems.isNotEmpty()) status(problems.joinToString(". "))
    }

    fun setAllPower(on: Boolean) {
        scope.launch { applyLightsAndAwait({ true }, on, null, null) }
    }

    private suspend fun switchGroup(groupId: String, on: Boolean): List<String> {
        val g = settings.groups.firstOrNull { it.id == groupId } ?: return listOf("That group was deleted")
        val (reached, problems) = switchDevices({ l -> g.lightKeys.any { l.hasKey(it) } }, g.fanIds, on)
        return if (reached == 0 && problems.isEmpty()) listOf("None of ${g.name}'s devices are here") else problems
    }

    fun setGroupPower(groupId: String, on: Boolean) = scope.launch {
        val problems = switchGroup(groupId, on)
        if (problems.isNotEmpty()) status(problems.joinToString(". "))
    }

    // ------------------------------------------------------------------ discovery

    /** The refresh button: updates the lights already here and looks for new ones. */
    fun refresh() {
        if (!demo && core.value.lights.isNotEmpty()) refreshAll(quiet = true)
        scan()
    }

    /** Looks for lights and Cast devices. [quiet] (the search on opening) says nothing when none answer. */
    fun scan(quiet: Boolean = false) {
        if (demo) return status("Demo mode: showing sample devices")
        if (core.value.isScanning) return
        core.update { it.copy(isScanning = true, status = if (quiet) it.status else "Scanning local network…") }
        cast.search()
        scope.launch {
            val (found, error) = multicast.during { service.discover(timeoutMs = 3000) }
            if (demo) return@launch core.update { it.copy(isScanning = false) }
            core.update { c ->
                val lights = c.lights.toMutableList()
                for (fresh in found) {
                    val i = lights.indexOfFirst { it.sameMac(fresh.macAddress) || it.ipAddress == fresh.ipAddress }
                    if (i >= 0) lights[i] = lights[i].withProbe(fresh) else lights += fresh
                }
                val msg = when {
                    found.isNotEmpty() -> "Found ${found.size} light${if (found.size == 1) "" else "s"}"
                    quiet -> c.status
                    error != null -> "Couldn't search this network: $error"
                    else -> "No lights answered. Check they're on and on the same Wi-Fi as this phone, or add one by its IP address."
                }
                c.copy(lights = lights, isScanning = false, status = msg)
            }
            saveDevices()
        }
    }

    fun refreshAll(quiet: Boolean = false) {
        if (demo) return status("Demo mode: refreshed sample devices")
        val lights = core.value.lights
        if (lights.isEmpty()) return status("No saved devices to refresh")
        if (core.value.isRefreshing) return
        core.update { it.copy(isRefreshing = true, status = if (quiet) it.status else "Refreshing devices…") }
        scope.launch {
            val results = lights.map { t ->
                async { t to withTimeoutOrNull(2200) { runCatching { service.probe(t.ipAddress, t.protocol, false) }.getOrNull() } }
            }.awaitAll().toMutableList()
            // A light that moved to a new IP: rediscover its protocol and match by MAC.
            val missing = results.filter { (t, r) -> r == null && SmartLight.normalizedMac(t.macAddress).isNotEmpty() }.map { it.first.protocol }.distinct()
            if (missing.isNotEmpty()) {
                val found = multicast.during { service.discover(missing, 1500).lights }
                for (i in results.indices) {
                    val (t, r) = results[i]
                    if (r == null) found.firstOrNull { it.sameMac(t.macAddress) }?.let { results[i] = t to it }
                }
            }
            if (demo) return@launch core.update { it.copy(isRefreshing = false) }
            var ipChanged = false
            core.update { c ->
                val updated = c.lights.map { l ->
                    val hit = results.firstOrNull { (t, fresh) -> t.ipAddress == l.ipAddress || (fresh != null && l.sameMac(fresh.macAddress)) }
                        ?: return@map l
                    val fresh = hit.second
                    if (fresh == null) l.copy(isOnline = false) else {
                        if (fresh.ipAddress != l.ipAddress) ipChanged = true
                        l.withProbe(fresh)
                    }
                }
                val online = updated.count { it.isOnline }
                val msg = if (c.status == "Refreshing devices…") "Refresh complete · $online/${updated.size} online" else c.status
                c.copy(lights = updated, isRefreshing = false, status = msg)
            }
            if (ipChanged) saveDevices()
        }
    }

    fun addByIp(raw: String) {
        val ip = raw.trim()
        if (ip.isEmpty()) return
        if (!Net.isIpv4(ip)) return status("Please enter a valid IPv4 address (e.g. 192.168.1.100).")
        if (demo) return status("Demo mode: devices can't be added")
        status("Probing $ip…")
        scope.launch {
            val fresh = runCatching { service.probe(ip, null, true) }.getOrNull()
            if (fresh == null) return@launch status("No supported light responded at $ip")
            core.update { c ->
                val i = c.lights.indexOfFirst { it.ipAddress == fresh.ipAddress }
                val lights = if (i >= 0) c.lights.toMutableList().also { it[i] = it[i].withProbe(fresh) } else c.lights + fresh
                c.copy(lights = lights, status = "Added ${fresh.displayName}")
            }
            saveDevices()
        }
    }

    // ------------------------------------------------------------------ fans

    private suspend fun fanSend(id: String, cmd: FanCommand): String? = fans.send(id, cmd)

    fun fanCommand(id: String, cmd: FanCommand) = scope.launch {
        fanSend(id, cmd)?.let { status(it) }
    }

    // ------------------------------------------------------------------ rooms & presets

    fun addRoom(name: String) {
        val n = name.trim()
        if (n.isEmpty() || settings.rooms.any { it.equals(n, ignoreCase = true) }) return
        setSettings { it.copy(rooms = it.rooms + n) }
    }

    /** Lights in it move to the first remaining room; fans and speakers go back to their kind. */
    fun removeRoom(name: String) {
        if (settings.rooms.size <= 1) return
        val n = name.trim()
        val rest = settings.rooms.filterNot { it.equals(n, ignoreCase = true) }
        val fallback = rest.firstOrNull() ?: DEFAULT_ROOM
        var moved = false
        core.update { c ->
            c.copy(lights = c.lights.map { if (it.roomName.equals(n, ignoreCase = true)) { moved = true; it.copy(room = fallback) } else it })
        }
        if (moved) saveDevices()
        setSettings { it.copy(rooms = rest).forgetRoom(n) }
    }

    /** Puts a fan or Cast device in a room, or (blank) back under its kind. */
    fun setDeviceRoom(ref: DeviceRoomRef, room: String) {
        val r = room.trim()
        setSettings { s ->
            when (ref) {
                is DeviceRoomRef.Fan -> s.copy(fanRooms = if (r.isEmpty()) s.fanRooms - ref.id else s.fanRooms + (ref.id to r))
                is DeviceRoomRef.Cast -> s.copy(castRooms = if (r.isEmpty()) s.castRooms - ref.id else s.castRooms + (ref.id to r))
            }.let { if (r.isNotEmpty() && it.rooms.none { x -> x.equals(r, ignoreCase = true) }) it.copy(rooms = it.rooms + r) else it }
        }
    }

    fun savePreset(rgb: Rgb) = setSettings { it.copy(customPresets = (listOf(rgb) + it.customPresets.filterNot { c -> c == rgb }).take(8)) }
    fun removePreset(rgb: Rgb) = setSettings { it.copy(customPresets = it.customPresets.filterNot { c -> c == rgb }) }

    // ------------------------------------------------------------------ settings

    fun setTheme(t: ThemeId) = setSettings { it.copy(theme = t) }
    fun setNotifications(on: Boolean) = setSettings { it.copy(notificationsEnabled = on) }
    fun setRefreshInterval(secs: Int) = setSettings { it.copy(autoRefreshIntervalSeconds = secs.coerceIn(5, 60)) }

    /** Swaps between sample devices and the user's own. Demo changes stay in the sandbox. */
    fun setDemo(on: Boolean) {
        if (on == demo) return
        if (on) {
            realSettings = settings
            realLights = core.value.lights
            val s = settings
            core.value = core.value.copy(
                lights = Demo.lights,
                settings = s.copy(
                    demoMode = true,
                    fanRooms = Demo.fanRooms,
                    castRooms = Demo.castRooms,
                    groups = s.groups.ifEmpty { demoGroups() },
                    automations = s.automations.ifEmpty { demoAutomations() },
                ),
                isScanning = false,
                isRefreshing = false,
                status = "Demo mode: showing sample devices",
            )
            fans.showDemo(Demo.fans)
            cast.showDemo(Demo.casts)
        } else {
            val real = (realSettings ?: settings).copy(theme = settings.theme, demoMode = false)
            core.value = core.value.copy(lights = realLights, settings = real, status = null)
            realSettings = null
            fans.showDemo(null)
            cast.showDemo(null)
            if (realLights.isNotEmpty()) refreshAll()
        }
        saveSettings()
    }

    private fun demoGroups() = listOf(
        DeviceGroup("demo-night", "Night mode", listOf(DeviceRef.Light("a8:bb:50:11:22:33"), DeviceRef.Light("0x0000000018ea"), DeviceRef.Fan("a1b2c3d4e5f6"))),
        DeviceGroup("demo-cooking", "Cooking", listOf(DeviceRef.Light("00:17:88:aa:bb:cc"), DeviceRef.Light("a8:bb:50:44:55:66"))),
    )

    private fun demoAutomations() = listOf(
        Automation("demo-morning", "Good morning", true, 7 * 60, WEEKDAYS, listOf(
            AutomationAction.Lights(LightScope.All, true, 80, 4000),
            AutomationAction.Fan("a1b2c3d4e5f6", false),
        )),
        Automation("demo-movie", "Movie night", true, 21 * 60 + 30, EVERY_DAY, listOf(
            AutomationAction.Group("demo-cooking", false),
            AutomationAction.Lights(LightScope.Room("Bedroom"), true, 25, 2200),
            AutomationAction.CastStart("demo-living-tv"),
        )),
        Automation("demo-out", "Lights out", false, 23 * 60 + 45, EVERY_DAY, listOf(
            AutomationAction.Lights(LightScope.All, false),
            AutomationAction.CastStop,
        )),
    )

    // ------------------------------------------------------------------ groups

    fun saveGroup(g: DeviceGroup): String? {
        val clean = g.sanitized().getOrElse { return it.message }
        setSettings { s ->
            val i = s.groups.indexOfFirst { it.id == clean.id }
            s.copy(groups = if (i >= 0) s.groups.toMutableList().also { it[i] = clean } else s.groups + clean)
        }
        return null
    }

    fun deleteGroup(id: String) = setSettings { it.copy(groups = it.groups.filterNot { g -> g.id == id }) }

    // ------------------------------------------------------------------ automations

    fun saveAutomation(a: Automation): String? {
        val clean = a.sanitized().getOrElse { return it.message }
        setSettings { s ->
            val i = s.automations.indexOfFirst { it.id == clean.id }
            s.copy(automations = if (i >= 0) s.automations.toMutableList().also { it[i] = clean } else s.automations + clean)
        }
        return null
    }

    fun deleteAutomation(id: String) = setSettings { it.copy(automations = it.automations.filterNot { a -> a.id == id }) }

    fun setAutomationEnabled(id: String, on: Boolean) =
        setSettings { s -> s.copy(automations = s.automations.map { if (it.id == id) it.copy(enabled = on) else it }) }

    /**
     * Runs every action of [a] and returns what didn't work. A cast can't start without a person
     * (Android asks for consent each time), so [requestCast] is given the speaker to ask about.
     */
    suspend fun execute(a: Automation, requestCast: (String) -> Unit): List<String> {
        val problems = mutableListOf<String>()
        for (action in a.actions) when (action) {
            is AutomationAction.Lights -> {
                val n = when (val sc = action.scope) {
                    LightScope.All -> applyLightsAndAwait({ true }, action.power, action.brightness, action.kelvin)
                    is LightScope.Room -> applyLightsAndAwait({ it.roomName.equals(sc.value.trim(), ignoreCase = true) }, action.power, action.brightness, action.kelvin)
                    is LightScope.Light -> applyLightsAndAwait({ it.hasKey(sc.value) }, action.power, action.brightness, action.kelvin)
                }
                if (n == 0) problems += when (val sc = action.scope) {
                    LightScope.All -> "No lights are set up"
                    is LightScope.Room -> "No lights are in ${sc.value}"
                    is LightScope.Light -> "That light was removed"
                }
            }
            is AutomationAction.Fan -> {
                var err = fanSend(action.id, FanCommand.Power(action.power))
                if (err == null && action.power && action.speed != null) err = fanSend(action.id, FanCommand.Speed(action.speed))
                err?.let { problems += it }
            }
            is AutomationAction.Group -> problems += switchGroup(action.groupId, action.power)
            is AutomationAction.CastStart -> requestCast(action.deviceId)
            AutomationAction.CastStop -> cast.stop()
        }
        return problems
    }

    fun newId(): String = UUID.randomUUID().toString()
}

sealed interface DeviceRoomRef {
    val id: String
    data class Fan(override val id: String) : DeviceRoomRef
    data class Cast(override val id: String) : DeviceRoomRef
}
