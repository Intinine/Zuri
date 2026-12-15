package io.github.itisnotkeshav.zuri.automation

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import io.github.itisnotkeshav.zuri.MainActivity
import io.github.itisnotkeshav.zuri.R
import io.github.itisnotkeshav.zuri.ZuriApp
import io.github.itisnotkeshav.zuri.core.Automation
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Calendar

/*
 * Runs automations at their time of day, like the desktop's scheduler thread: one alarm for the
 * next minute anything is due. Runs missed while the phone was off are skipped, not run late.
 */
object Scheduler {
    private const val EXTRA_AT = "at"
    /** A run this late (Doze can hold an inexact alarm back) is skipped. */
    private const val LATE_LIMIT_MS = 2 * 60_000L

    /** Weekday with 0 = Monday, as the automation's day bits use. */
    fun weekday(c: Calendar) = (c.get(Calendar.DAY_OF_WEEK) + 5) % 7

    /** The next time after [nowMs] any enabled automation is due, or null. */
    fun nextDue(automations: List<Automation>, nowMs: Long): Long? {
        if (automations.none { it.enabled }) return null
        val c = Calendar.getInstance().apply {
            timeInMillis = nowMs
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            add(Calendar.MINUTE, 1)
        }
        repeat(8 * 24 * 60) {
            val minute = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE)
            if (automations.any { it.isDue(weekday(c), minute) }) return c.timeInMillis
            c.add(Calendar.MINUTE, 1)
        }
        return null
    }

    fun canRunExactly(context: Context): Boolean {
        val am = context.getSystemService(AlarmManager::class.java)
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
    }

    fun reschedule(context: Context, automations: List<Automation>) {
        val am = context.getSystemService(AlarmManager::class.java)
        val at = nextDue(automations, System.currentTimeMillis())
        val pi = pending(context, at ?: 0L)
        am.cancel(pi)
        if (at == null) return
        if (canRunExactly(context)) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
        } else {
            // Without exact alarms Android may fire within a minute or so of the time.
            am.setWindow(AlarmManager.RTC_WAKEUP, at, 60_000L, pi)
        }
    }

    private fun pending(context: Context, at: Long): PendingIntent = PendingIntent.getBroadcast(
        context, 0,
        Intent(context, AutomationReceiver::class.java).putExtra(EXTRA_AT, at),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    internal fun dueAt(intent: Intent) = intent.getLongExtra(EXTRA_AT, 0L)
    internal fun isLate(at: Long, now: Long) = now - at > LATE_LIMIT_MS
}

/** Fires at an automation's minute: runs what's due, reports problems, arms the next alarm. */
class AutomationReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext as ZuriApp
        val at = Scheduler.dueAt(intent)
        val pending = goAsync()
        CoroutineScope(Dispatchers.Default).launch {
            try {
                val hub = app.graph.hub
                hub.load()
                val now = System.currentTimeMillis()
                val s = hub.state.value.settings
                if (at > 0 && !Scheduler.isLate(at, now)) {
                    val c = Calendar.getInstance().apply { timeInMillis = at }
                    val minute = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE)
                    val due = s.automations.filter { it.isDue(Scheduler.weekday(c), minute) }
                    if (due.isNotEmpty()) {
                        // A cold start has heard no fans yet: listen briefly before fan actions.
                        app.graph.fans.start()
                        try {
                            withTimeoutOrNull(25_000) {
                                for (a in due) {
                                    a.actions.filterIsInstance<io.github.itisnotkeshav.zuri.core.AutomationAction.Fan>()
                                        .forEach { app.graph.fans.awaitFan(it.id, 2500) }
                                    val problems = hub.execute(a) { deviceId -> notifyCast(context, a, deviceId) }
                                    if (problems.isNotEmpty() && s.notificationsEnabled) notifyProblems(context, a, problems)
                                }
                            }
                        } finally {
                            app.graph.fans.stop()
                        }
                    }
                }
                Scheduler.reschedule(context, hub.state.value.settings.automations)
            } finally {
                pending.finish()
            }
        }
    }

    private fun notifyProblems(context: Context, a: Automation, problems: List<String>) {
        val n = NotificationCompat.Builder(context, ZuriApp.CHANNEL_AUTOMATIONS)
            .setSmallIcon(R.drawable.ic_stat_zuri)
            .setContentTitle("“${a.name}” didn't fully run")
            .setContentText(problems.joinToString(". "))
            .setStyle(NotificationCompat.BigTextStyle().bigText(problems.joinToString(". ")))
            .setAutoCancel(true)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(a.id.hashCode(), n) }
    }

    /** Android asks the person before any app captures audio, so the cast waits for a tap. */
    private fun notifyCast(context: Context, a: Automation, deviceId: String) {
        val open = PendingIntent.getActivity(
            context, deviceId.hashCode(),
            Intent(context, MainActivity::class.java).putExtra(MainActivity.EXTRA_CAST, deviceId).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val n = NotificationCompat.Builder(context, ZuriApp.CHANNEL_AUTOMATIONS)
            .setSmallIcon(R.drawable.ic_stat_cast)
            .setContentTitle(a.name)
            .setContentText("Tap to start casting")
            .setContentIntent(open)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        runCatching { NotificationManagerCompat.from(context).notify(("cast" + a.id).hashCode(), n) }
    }
}

/** Re-arms the next automation after a reboot, an app update, or the exact-alarm permission changing. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext as ZuriApp
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                Scheduler.reschedule(context, app.graph.storage.loadSettings().automations)
            } finally {
                pending.finish()
            }
        }
    }
}
