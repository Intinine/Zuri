package io.github.itisnotkeshav.zuri

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import io.github.itisnotkeshav.zuri.automation.Scheduler
import io.github.itisnotkeshav.zuri.cast.CastController
import io.github.itisnotkeshav.zuri.core.providers.LightService
import io.github.itisnotkeshav.zuri.data.Hub
import io.github.itisnotkeshav.zuri.data.Storage
import io.github.itisnotkeshav.zuri.net.FanController
import io.github.itisnotkeshav.zuri.net.MulticastHold
import io.github.itisnotkeshav.zuri.net.NsdBrowser
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

/** The app's single object graph; automation alarms and the UI share it. */
class Graph(app: ZuriApp) {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    val storage = Storage(app.filesDir)
    val multicast = MulticastHold(app)
    val mdns = NsdBrowser(app, multicast)
    val fans = FanController(multicast)
    val cast = CastController(app, mdns, scope)
    val hub = Hub(storage, LightService(mdns), fans, cast, multicast, scope) { Scheduler.reschedule(app, it) }
}

class ZuriApp : Application() {
    val graph by lazy { Graph(this) }

    /** True while Zuri's screen is visible (set by MainActivity). */
    @Volatile var inForeground = false

    override fun onCreate() {
        super.onCreate()
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL_CAST, "Casting", NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel(CHANNEL_AUTOMATIONS, "Automations", NotificationManager.IMPORTANCE_DEFAULT))
    }

    companion object {
        const val CHANNEL_CAST = "cast"
        const val CHANNEL_AUTOMATIONS = "automations"
    }
}
