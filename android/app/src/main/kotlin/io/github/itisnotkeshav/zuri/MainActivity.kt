package io.github.itisnotkeshav.zuri

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import io.github.itisnotkeshav.zuri.automation.Scheduler
import io.github.itisnotkeshav.zuri.cast.CastService
import io.github.itisnotkeshav.zuri.core.ThemeId
import io.github.itisnotkeshav.zuri.data.Demo
import io.github.itisnotkeshav.zuri.ui.Env
import io.github.itisnotkeshav.zuri.ui.Nav
import io.github.itisnotkeshav.zuri.ui.Route
import io.github.itisnotkeshav.zuri.ui.ZuriRoot
import io.github.itisnotkeshav.zuri.ui.theme.Section
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val app get() = application as ZuriApp
    private val graph get() = app.graph

    /** The speaker waiting on the capture consent. */
    private var pendingCast: String? = null

    private val projection = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val id = pendingCast
        pendingCast = null
        val data = r.data
        if (id != null && r.resultCode == Activity.RESULT_OK && data != null) graph.cast.begin(id, r.resultCode, data)
    }

    private val audioPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        if (ok) projection.launch(CastService.projectionIntent(this))
        else {
            pendingCast = null
            graph.cast.fail("Zuri needs the audio permission to capture what's playing")
        }
    }

    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        pendingCast = savedInstanceState?.getString(STATE_PENDING_CAST)
        val hub = graph.hub

        var section = Section.Devices
        var route: Route? = null
        if (BuildConfig.DEBUG) {
            when (intent.getStringExtra("screen")) {
                "automations" -> section = Section.Automations
                "settings" -> section = Section.Settings
                "light" -> route = Route.Light(intent.getStringExtra("ip") ?: Demo.lights[3].ipAddress)
                "fan" -> route = Route.Fan(Demo.fans[0].id)
                "cast" -> route = Route.Cast(Demo.casts[1].id)
                "add" -> route = Route.Add
                "automation" -> { section = Section.Automations; route = Route.Automation("demo-movie") }
                "group" -> route = Route.Group("demo-night")
            }
        }
        val nav = Nav(section).also { n -> route?.let(n::go) }

        val env = Env(
            hub = hub,
            nav = nav,
            startCast = ::startCast,
            canRunExactly = { Scheduler.canRunExactly(this) },
            openExactAlarmSettings = ::openExactAlarmSettings,
            requestNotifications = ::requestNotifications,
            version = BuildConfig.VERSION_NAME,
        )
        setContent { ZuriRoot(env) }

        lifecycleScope.launch {
            hub.load()
            if (BuildConfig.DEBUG) {
                // Screenshot hooks: adb shell am start -n ... --es theme Poster --es screen light --ez demo true
                intent.getStringExtra("theme")?.let { name -> ThemeId.entries.firstOrNull { it.name.equals(name, true) }?.let(hub::setTheme) }
                if (intent.getBooleanExtra("demo", false)) hub.setDemo(true)
            }
        }

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                hub.load()
                app.inForeground = true
                graph.fans.start()
                try {
                    hub.refreshLoop()
                } finally {
                    app.inForeground = false
                    graph.fans.stop()
                }
            }
        }
        handleCastIntent(intent)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        pendingCast?.let { outState.putString(STATE_PENDING_CAST, it) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleCastIntent(intent)
    }

    /** An automation's "tap to start casting" notification opened the app. */
    private fun handleCastIntent(i: Intent?) {
        val id = i?.getStringExtra(EXTRA_CAST) ?: return
        i.removeExtra(EXTRA_CAST)
        startCast(id)
    }

    /** Casting needs the capture consent every time; demo mode skips it. */
    private fun startCast(deviceId: String) {
        if (graph.hub.state.value.demo) return graph.cast.beginDemo(deviceId)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return graph.cast.fail("Casting phone audio needs Android 10 or later")
        pendingCast = deviceId
        requestNotifications()
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            projection.launch(CastService.projectionIntent(this))
        } else {
            audioPermission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    private fun requestNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    private fun openExactAlarmSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            runCatching {
                startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:$packageName")))
            }
        }
    }

    companion object {
        /** A Cast device id to start casting to (from an automation's notification). */
        const val EXTRA_CAST = "zuri.cast.device"
        private const val STATE_PENDING_CAST = "zuri.pending_cast"
    }
}
