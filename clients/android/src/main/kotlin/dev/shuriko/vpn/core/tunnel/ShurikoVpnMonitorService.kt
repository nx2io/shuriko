package dev.shuriko.vpn.core.tunnel

import android.app.Notification
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.content.ContextCompat
import dev.shuriko.vpn.VpnApplication
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch

class ShurikoVpnMonitorService : Service() {

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var monitorJob: Job? = null

    override fun onCreate() {
        super.onCreate()
        VpnNotificationBuilder.ensureNotificationChannel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_DISCONNECT) {
            val runtime = (application as? VpnApplication)?.sessionRuntime
            runtime?.connection?.disconnect()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }

        val runtime = (application as? VpnApplication)?.sessionRuntime
        val serverName = runtime?.connectedServerLabel?.value.orEmpty()
        val telemetry = runtime?.telemetry?.value ?: VpnTelemetryState()

        promoteToForeground(
            VpnNotificationBuilder.buildOngoingNotification(this, serverName, telemetry),
        )
        startObservingTelemetry()

        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Keep the VPN tunnel and foreground notification alive when the user swipes the app closed
        val runtime = (application as? VpnApplication)?.sessionRuntime
        if (runtime != null && runtime.connection.state.value.phase == ConnectionPhase.ACTIVE) {
            val notification = VpnNotificationBuilder.buildOngoingNotification(
                context = this,
                serverLabel = runtime.connectedServerLabel.value,
                telemetry = runtime.telemetry.value,
            )
            promoteToForeground(notification)
        }
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        monitorJob?.cancel()
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startObservingTelemetry() {
        if (monitorJob?.isActive == true) return
        val runtime = (application as? VpnApplication)?.sessionRuntime ?: return
        val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        monitorJob = serviceScope.launch {
            var lastPhase: ConnectionPhase? = null
            var lastServerLabel: String? = null
            var lastNotifiedAtMs = 0L

            combine(
                runtime.connection.state,
                runtime.connectedServerLabel,
                runtime.telemetry,
            ) { connState, serverLabel, telemetry ->
                Triple(connState.phase, serverLabel, telemetry)
            }.collect { (phase, serverLabel, telemetry) ->
                if (phase == ConnectionPhase.ACTIVE || phase == ConnectionPhase.STARTING) {
                    val nowMs = android.os.SystemClock.elapsedRealtime()
                    val stateChanged = phase != lastPhase || serverLabel != lastServerLabel
                    val intervalElapsed = (nowMs - lastNotifiedAtMs) >= NOTIFICATION_UPDATE_INTERVAL_MS
                    if (stateChanged || intervalElapsed) {
                        lastPhase = phase
                        lastServerLabel = serverLabel
                        lastNotifiedAtMs = nowMs
                        val notification = VpnNotificationBuilder.buildOngoingNotification(
                            context = this@ShurikoVpnMonitorService,
                            serverLabel = serverLabel,
                            telemetry = telemetry,
                        )
                        runCatching {
                            notificationManager.notify(VpnNotificationBuilder.NOTIFICATION_ID, notification)
                        }
                    }
                } else if (phase == ConnectionPhase.IDLE || phase == ConnectionPhase.ERROR) {
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    stopSelf()
                }
            }
        }
    }

    private fun promoteToForeground(notification: Notification) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                    VpnNotificationBuilder.NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
                )
            } else {
                startForeground(VpnNotificationBuilder.NOTIFICATION_ID, notification)
            }
        } catch (err: Exception) {
            android.util.Log.w(TAG, "Unable to promote VPN monitor to foreground: ${err.javaClass.simpleName}")
            stopSelf()
        }
    }

    companion object {
        private const val TAG = "ShurikoVpnMonitor"
        private const val NOTIFICATION_UPDATE_INTERVAL_MS = 15_000L
        const val ACTION_DISCONNECT = "dev.shuriko.vpn.action.DISCONNECT_TUNNEL"

        fun start(context: Context) {
            val intent = Intent(context, ShurikoVpnMonitorService::class.java)
            try {
                ContextCompat.startForegroundService(context, intent)
            } catch (err: Exception) {
                android.util.Log.w(TAG, "Skipped starting monitor service from background: ${err.javaClass.simpleName}")
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, ShurikoVpnMonitorService::class.java)
            runCatching {
                context.stopService(intent)
            }
        }

        fun notifySessionExpired(context: Context, serverLabel: String) {
            VpnNotificationBuilder.notifySessionExpired(context, serverLabel)
        }

        fun notifyQuotaExceeded(context: Context) {
            VpnNotificationBuilder.notifyQuotaExceeded(context)
        }
    }
}
