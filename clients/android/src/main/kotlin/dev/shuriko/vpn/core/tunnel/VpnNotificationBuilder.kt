package dev.shuriko.vpn.core.tunnel

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import dev.shuriko.vpn.MainActivity
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.format.formatBytesCompact
import dev.shuriko.vpn.format.formatDurationHms
import java.util.Locale

internal object VpnNotificationBuilder {
    const val CHANNEL_ID = "shuriko_vpn_active_channel"
    const val NOTIFICATION_ID = 4108
    const val EXPIRED_NOTIFICATION_ID = 4109
    const val QUOTA_NOTIFICATION_ID = 4110

    fun ensureNotificationChannel(context: Context) {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val locCtx = localizedServiceContext(context)
        val channel = NotificationChannel(
            CHANNEL_ID,
            locCtx.getString(R.string.notif_channel_name),
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = locCtx.getString(R.string.notif_channel_desc)
            setShowBadge(false)
            enableVibration(false)
            setSound(null, null)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(channel)
    }

    fun buildOngoingNotification(
        context: Context,
        serverLabel: String,
        telemetry: VpnTelemetryState,
    ): Notification {
        val contentPendingIntent = createOpenAppPendingIntent(context, requestCode = 100)
        val disconnectIntent = Intent(context, ShurikoVpnMonitorService::class.java).apply {
            action = ShurikoVpnMonitorService.ACTION_DISCONNECT
        }
        val disconnectPendingIntent = PendingIntent.getService(
            context,
            101,
            disconnectIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val locCtx = localizedServiceContext(context)
        val displayServer = serverLabel.ifBlank { locCtx.getString(R.string.home_stealth_relay) }
        val connectedTitle = locCtx.getString(R.string.notif_connected_title, displayServer)
        val disconnectActionText = locCtx.getString(R.string.notif_disconnect_action)
        val timerText = formatDurationHms(telemetry.remainingSeconds)
        val downSpeed = String.format(Locale.US, "%.1f Mbps", telemetry.downMbps)
        val upSpeed = String.format(Locale.US, "%.1f Mbps", telemetry.upMbps)
        val downTotal = formatBytesCompact(telemetry.rxTotalBytes)
        val upTotal = formatBytesCompact(telemetry.txTotalBytes)

        val collapsedText = "↓ $downSpeed ($downTotal)  •  ↑ $upSpeed ($upTotal)"
        val expandedText = buildString {
            appendLine("$displayServer  •  $timerText")
            appendLine("↓ $downSpeed ($downTotal)")
            append("↑ $upSpeed ($upTotal)")
        }

        return NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_symbol_white)
            .setContentTitle(connectedTitle)
            .setContentText(collapsedText)
            .setSubText(timerText)
            .setStyle(
                NotificationCompat.BigTextStyle()
                    .setBigContentTitle(connectedTitle)
                    .bigText(expandedText),
            )
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(contentPendingIntent)
            .addAction(
                R.drawable.ic_symbol_red,
                disconnectActionText,
                disconnectPendingIntent,
            )
            .build()
    }

    fun notifySessionExpired(context: Context, serverLabel: String) {
        runCatching {
            val locCtx = localizedServiceContext(context)
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            ensureNotificationChannel(context)
            val displayServer = serverLabel.ifBlank { locCtx.getString(R.string.home_stealth_relay) }
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_symbol_red)
                .setContentTitle(locCtx.getString(R.string.notif_expired_title, displayServer))
                .setContentText(locCtx.getString(R.string.notif_expired_message))
                .setAutoCancel(true)
                .setContentIntent(createOpenAppPendingIntent(context, requestCode = 102))
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .build()
            manager.notify(EXPIRED_NOTIFICATION_ID, notification)
        }
    }

    fun notifyQuotaExceeded(context: Context) {
        runCatching {
            val locCtx = localizedServiceContext(context)
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            ensureNotificationChannel(context)
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_symbol_red)
                .setContentTitle(locCtx.getString(R.string.notif_quota_exceeded_title))
                .setContentText(locCtx.getString(R.string.notif_quota_exceeded_message))
                .setAutoCancel(true)
                .setContentIntent(createOpenAppPendingIntent(context, requestCode = 103))
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .build()
            manager.notify(QUOTA_NOTIFICATION_ID, notification)
        }
    }

    private fun createOpenAppPendingIntent(context: Context, requestCode: Int): PendingIntent {
        val openAppIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun localizedServiceContext(context: Context): Context {
        val prefs = context.getSharedPreferences("vpn", Context.MODE_PRIVATE)
        val appLang = AppLanguage.fromKey(prefs.getString("appLanguage", AppLanguage.SYSTEM.storageKey))
        return AppLanguage.createLocalizedContext(context, appLang)
    }
}
