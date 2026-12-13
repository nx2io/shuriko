package dev.shuriko.vpn.core.tunnel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import dev.shuriko.vpn.VpnApplication
import kotlinx.coroutines.flow.StateFlow

class VpnConnectionViewModel(application: Application) : AndroidViewModel(application) {
    private val runtime: VpnSessionRuntime =
        (application as? VpnApplication)?.sessionRuntime ?: VpnSessionRuntime(application)

    val connection: VpnConnectionController
        get() = runtime.connection

    val telemetry: StateFlow<VpnTelemetryState>
        get() = runtime.telemetry

    var killSwitch: Boolean
        get() = runtime.killSwitch
        set(value) { runtime.killSwitch = value }

    fun setConnectedServerLabel(label: String) = runtime.setConnectedServerLabel(label)

    fun updatePlan(plan: String) = runtime.updatePlan(plan)

    fun syncServerQuota(month: String, usedBytes: Long, limitBytes: Long?) =
        runtime.syncServerQuota(month, usedBytes, limitBytes)

    fun onQuotaDeltaReported(
        acknowledgedDeltaBytes: Long,
        month: String,
        usedBytes: Long,
        limitBytes: Long?,
    ) = runtime.onQuotaDeltaReported(acknowledgedDeltaBytes, month, usedBytes, limitBytes)

    fun onQuotaDeltaReportFailed(deltaBytes: Long) = runtime.onQuotaDeltaReportFailed(deltaBytes)

    fun consumePendingDeltaBytes(): Long = runtime.consumePendingDeltaBytes()

    fun resetQuotaState() = runtime.resetQuotaState()

    fun setQuotaCallbacks(
        onDeltaReady: ((Long) -> Unit)?,
        onCutoff: (() -> Unit)?,
        onTunnelStale: (() -> Unit)? = null,
    ) {
        runtime.onQuotaDeltaReady = onDeltaReady
        runtime.onQuotaCutoff = onCutoff
        runtime.bindTunnelStaleCallback(onTunnelStale)
    }

    fun trafficTotals(): Pair<Long, Long>? = runtime.trafficTotals()
}
