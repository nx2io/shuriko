package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.connect.DesktopWgInstallResult
import dev.shuriko.vpn.connect.TargetOs

/** Platform interface for the desktop tunnel managed by the Go engine helper. */
interface DesktopTunnelDriver {
    val hostOs: TargetOs
    fun isWireGuardInstalled(): Boolean
    fun installWireGuard(): DesktopWgInstallResult = DesktopWgInstallResult(
        installed = isWireGuardInstalled(),
        message = "The Go engine is bundled. No WireGuard installation is needed.",
        messageKey = "desktop_wg_msg_driver_unsupported",
    )
    fun isTunnelActive(): Boolean?
    fun start(configText: String): Boolean
    fun reconfigure(configText: String): Boolean
    fun stop(): Boolean
    fun cleanupOrphanedTunnel(): Boolean
    fun trafficTotals(): Pair<Long, Long>?
    fun latestHandshakeEpochMillis(): Long? = null
    fun tunnelInterfaceName(): String = "shuriko0"
    fun lastError(): String? = null
}

/** Legacy CLI adapter retained for shared-code tests; production desktop does not use it. */
class WgCliDesktopTunnelDriver(
    private val delegate: DesktopWgCliDriver = DesktopWgCliDriver(),
) : DesktopTunnelDriver {
    override val hostOs: TargetOs get() = delegate.os
    override fun isWireGuardInstalled(): Boolean = delegate.isWireGuardInstalled()
    override fun installWireGuard(): DesktopWgInstallResult = delegate.installWireGuard()
    override fun isTunnelActive(): Boolean? = delegate.isTunnelActive()
    override fun start(configText: String): Boolean = delegate.start(configText)
    override fun reconfigure(configText: String): Boolean = delegate.reconfigure(configText)
    override fun stop(): Boolean = delegate.stop()
    override fun cleanupOrphanedTunnel(): Boolean = delegate.cleanupOrphanedTunnel()
    override fun trafficTotals(): Pair<Long, Long>? = delegate.trafficTotals()
    override fun latestHandshakeEpochMillis(): Long? = delegate.latestHandshakeEpochMillis()
    override fun tunnelInterfaceName(): String = delegate.resolvedTunnelInterfaceName()
}

/** Engine-only driver. Every protocol, including WireGuard, uses the Go helper. */
class GoEngineTunnelDriver(
    private val helper: DesktopEngineHelper,
) : DesktopTunnelDriver {
    @Volatile private var usingGoEngine = false
    @Volatile private var lastErrorMessage: String? = null
    @Volatile private var activeTunName: String = defaultTunName(helper.hostOs)

    override val hostOs: TargetOs get() = helper.hostOs
    override fun lastError(): String? = lastErrorMessage
    fun isGoEngineAvailable(): Boolean = helper.isAvailable()
    override fun isWireGuardInstalled(): Boolean = helper.isAvailable()

    override fun isTunnelActive(): Boolean? {
        if (!usingGoEngine) return false
        val stats = currentStats() ?: return null
        return stats.running
    }

    override fun start(configText: String): Boolean {
        lastErrorMessage = null
        if (!configText.trimStart().startsWith("{")) {
            lastErrorMessage = "Desktop tunnel config must be Go engine JSON"
            return false
        }
        val error = helper.startEngine(configText)
        usingGoEngine = error == null
        lastErrorMessage = error
        if (error == null) currentStats()
        return error == null
    }

    override fun reconfigure(configText: String): Boolean {
        lastErrorMessage = null
        if (!configText.trimStart().startsWith("{")) {
            lastErrorMessage = "Desktop tunnel config must be Go engine JSON"
            return false
        }
        val error = if (usingGoEngine) helper.switchEngine(configText) else helper.startEngine(configText)
        usingGoEngine = error == null
        lastErrorMessage = error
        if (error == null) currentStats()
        return error == null
    }

    override fun stop(): Boolean {
        if (!usingGoEngine) return true
        val error = helper.stopEngine()
        usingGoEngine = false
        activeTunName = defaultTunName(hostOs)
        lastErrorMessage = error
        return error == null
    }

    override fun cleanupOrphanedTunnel(): Boolean {
        val error = helper.stopEngine()
        usingGoEngine = false
        activeTunName = defaultTunName(hostOs)
        lastErrorMessage = error
        return error == null
    }

    override fun trafficTotals(): Pair<Long, Long>? {
        if (!usingGoEngine) return null
        val stats = currentStats() ?: return null
        return stats.rxBytes to stats.txBytes
    }

    override fun latestHandshakeEpochMillis(): Long? =
        if (usingGoEngine && currentStats()?.running == true) System.currentTimeMillis() else null

    override fun tunnelInterfaceName(): String = activeTunName

    private fun currentStats(): GoEngineStatsSnapshot? {
        val stats = GoEngineStatsSnapshot.parse(helper.getStatsJson()) ?: return null
        stats.tunName?.let { activeTunName = it }
        return stats
    }

    private fun defaultTunName(os: TargetOs): String = when (os) {
        TargetOs.WINDOWS -> "Shuriko"
        TargetOs.MACOS -> "utun"
        else -> "shuriko0"
    }
}
