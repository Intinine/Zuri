package io.github.itisnotkeshav.zuri.cast

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import io.github.itisnotkeshav.zuri.MainActivity
import io.github.itisnotkeshav.zuri.R
import io.github.itisnotkeshav.zuri.ZuriApp
import io.github.itisnotkeshav.zuri.core.cast.CastDevice
import io.github.itisnotkeshav.zuri.core.cast.CastKind
import io.github.itisnotkeshav.zuri.core.providers.MdnsBrowser
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

sealed interface CastPhase {
    data object Idle : CastPhase
    /** Capture started, session being set up. */
    data class Connecting(val device: CastDevice) : CastPhase
    /** Audio is playing on the device. */
    data class Casting(val device: CastDevice) : CastPhase
}

data class CastUi(
    val devices: List<CastDevice> = emptyList(),
    val searching: Boolean = false,
    val phase: CastPhase = CastPhase.Idle,
    /** Why the last cast ended, when it ended because something failed. */
    val error: String? = null,
) {
    val activeId: String?
        get() = when (val p = phase) {
            is CastPhase.Casting -> p.device.id
            is CastPhase.Connecting -> p.device.id
            CastPhase.Idle -> null
        }
}

/**
 * Finds Cast receivers and tracks the one cast. Starting a cast needs a MediaProjection grant,
 * which only the person can give (Android asks every time), so the UI asks and hands the result
 * to [begin]. Ported from limelight-cast `lib.rs` and the shell's `cast.rs`.
 */
class CastController(private val context: Context, private val mdns: MdnsBrowser, private val scope: CoroutineScope) {
    private val _ui = MutableStateFlow(CastUi())
    val ui: StateFlow<CastUi> = _ui.asStateFlow()
    @Volatile var demo = false
        private set

    fun device(id: String) = _ui.value.devices.firstOrNull { it.id == id }

    fun search(): Job? {
        if (demo || _ui.value.searching) return null
        _ui.update { it.copy(searching = true) }
        return scope.launch {
            val found = mdns.browse("_googlecast._tcp", DISCOVERY_WINDOW_MS).mapNotNull { s ->
                val model = s.txt["md"].orEmpty()
                CastDevice(
                    id = s.txt["id"]?.takeIf { it.isNotBlank() } ?: s.name,
                    name = s.txt["fn"]?.takeIf { it.isNotBlank() } ?: "Cast device",
                    model = model,
                    kind = CastKind.classify(model, s.txt["ca"]?.trim()?.toLongOrNull()),
                    ip = s.ip,
                    port = s.port,
                )
            }.distinctBy { it.id }.sortedBy { it.name.lowercase() }
            _ui.update { u ->
                // Keep the device being cast to even if it didn't answer this round.
                val active = u.activeId?.let { id -> u.devices.firstOrNull { it.id == id } }
                u.copy(devices = if (active != null && found.none { it.id == active.id }) found + active else found, searching = false)
            }
        }
    }

    /** Starts casting to [deviceId] with a projection grant from the consent screen. */
    fun begin(deviceId: String, resultCode: Int, data: Intent) {
        val d = device(deviceId) ?: return fail("That speaker isn't on the network any more")
        if (demo) {
            _ui.update { it.copy(phase = CastPhase.Casting(d), error = null) }
            return
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return fail("Casting phone audio needs Android 10 or later")
        _ui.update { it.copy(phase = CastPhase.Connecting(d), error = null) }
        val intent = Intent(context, CastService::class.java)
            .setAction(CastService.ACTION_START)
            .putExtra(CastService.EXTRA_DEVICE, deviceId)
            .putExtra(CastService.EXTRA_CODE, resultCode)
            .putExtra(CastService.EXTRA_DATA, data)
        ContextCompat.startForegroundService(context, intent)
    }

    /** Demo mode skips the consent screen: nothing is captured. */
    fun beginDemo(deviceId: String) {
        val d = device(deviceId) ?: return
        _ui.update { it.copy(phase = CastPhase.Casting(d), error = null) }
    }

    fun stop() {
        if (_ui.value.phase == CastPhase.Idle) return
        if (demo) {
            _ui.update { it.copy(phase = CastPhase.Idle) }
            return
        }
        if (!CastService.requestStop()) {
            _ui.update { it.copy(phase = CastPhase.Idle) }
        }
    }

    internal fun onPlaying(d: CastDevice) = _ui.update { it.copy(phase = CastPhase.Casting(d)) }
    internal fun onEnded(error: String?) = _ui.update { it.copy(phase = CastPhase.Idle, error = error) }
    fun fail(msg: String) = _ui.update { it.copy(error = msg) }
    fun clearError() = _ui.update { it.copy(error = null) }

    fun showDemo(devices: List<CastDevice>?) {
        demo = devices != null
        _ui.value = CastUi(devices = devices.orEmpty())
    }

    companion object {
        private const val DISCOVERY_WINDOW_MS = 3000L
    }
}

/** Holds the projection, capture, stream server and Cast session for one cast. */
class CastService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var job: Job? = null
    private var stopSignal: CompletableDeferred<Unit>? = null
    private var sessionSeq = 0L

    override fun onCreate() {
        super.onCreate()
        activeInstance = this
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val cast = (application as ZuriApp).graph.cast
        when (intent?.action) {
            ACTION_STOP -> {
                stopSignal?.complete(Unit) ?: stopSelf()
                return START_NOT_STICKY
            }
            ACTION_START -> {
                val device = cast.device(intent.getStringExtra(EXTRA_DEVICE).orEmpty())
                val code = intent.getIntExtra(EXTRA_CODE, 0)
                @Suppress("DEPRECATION")
                val data: Intent? = intent.getParcelableExtra(EXTRA_DATA)
                // Always enter foreground before any stopSelf() since startForegroundService() launched us.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ServiceCompat.startForeground(
                        this,
                        NOTIFICATION_ID,
                        notification(device?.name ?: "speaker"),
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION,
                    )
                } else {
                    startForeground(NOTIFICATION_ID, notification(device?.name ?: "speaker"))
                }
                if (device == null || data == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                    cast.onEnded("Couldn't start casting")
                    stopSelf()
                    return START_NOT_STICKY
                }
                val prev = job
                stopSignal?.complete(Unit)
                val signal = CompletableDeferred<Unit>().also { stopSignal = it }
                val projection = (getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager).getMediaProjection(code, data) ?: run {
                    cast.onEnded("Couldn't start casting")
                    stopSelf()
                    return START_NOT_STICKY
                }
                val seq = ++sessionSeq
                job = scope.launch {
                    prev?.cancelAndJoin()
                    run(cast, device, projection, signal, seq)
                }
            }
        }
        return START_NOT_STICKY
    }

    @androidx.annotation.RequiresApi(Build.VERSION_CODES.Q)
    private suspend fun run(
        cast: CastController,
        device: CastDevice,
        projection: MediaProjection,
        stop: CompletableDeferred<Unit>,
        seq: Long,
    ) {
        var capture: PlaybackCapture? = null
        var server: StreamServer? = null
        var error: String? = null
        try {
            projection.registerCallback(object : MediaProjection.Callback() {
                override fun onStop() { stop.complete(Unit) }
            }, android.os.Handler(mainLooper))
            capture = PlaybackCapture(projection)
            server = StreamServer(capture::nextFrame, device.ip)
            CastSession(device).run(server.url, stop) { cast.onPlaying(device) }
        } catch (e: CastError) {
            error = e.message
        } catch (e: SecurityException) {
            error = "Zuri needs permission to capture audio"
        } catch (e: Exception) {
            error = e.message ?: "Casting stopped"
        } finally {
            server?.close()
            capture?.stop()
            runCatching { projection.stop() }
            if (seq == sessionSeq) {
                cast.onEnded(error)
                stopSelf()
            }
        }
    }

    private fun notification(name: String): Notification {
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 1, Intent(this, CastService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
        return NotificationCompat.Builder(this, ZuriApp.CHANNEL_CAST)
            .setSmallIcon(R.drawable.ic_stat_cast)
            .setContentTitle("Casting to $name")
            .setContentText("Everything this phone plays goes to $name")
            .setOngoing(true)
            .setContentIntent(open)
            .addAction(0, "Stop", stop)
            .build()
    }

    override fun onDestroy() {
        if (activeInstance === this) activeInstance = null
        stopSignal?.complete(Unit)
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "zuri.cast.START"
        const val ACTION_STOP = "zuri.cast.STOP"
        const val EXTRA_DEVICE = "device"
        const val EXTRA_CODE = "code"
        const val EXTRA_DATA = "data"
        private const val NOTIFICATION_ID = 7
        @Volatile private var activeInstance: CastService? = null

        fun requestStop(): Boolean {
            val s = activeInstance ?: return false
            s.stopSignal?.complete(Unit) ?: s.stopSelf()
            return true
        }

        fun projectionIntent(context: Context): Intent =
            (context.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager).createScreenCaptureIntent()
    }
}
