package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.connect.DesktopWgInstallResult
import dev.shuriko.vpn.connect.TargetOs

/**
 * Platform interface abstracting the native desktop WireGuard tunnel driver.
 */
interface DesktopTunnelDriver {
    val hostOs: TargetOs
    fun isWireGuardInstalled(): Boolean
    fun installWireGuard(): DesktopWgInstallResult = DesktopWgInstallResult(
        installed = isWireGuardInstalled(),
        message = "Automatic installation is not supported by this tunnel driver.",
    )
    fun isTunnelActive(): Boolean?
    fun start(configText: String): Boolean
    fun reconfigure(configText: String): Boolean
    fun stop(): Boolean
    fun cleanupOrphanedTunnel(): Boolean
    fun trafficTotals(): Pair<Long, Long>?
    fun latestHandshakeEpochMillis(): Long? = null
    fun tunnelInterfaceName(): String = "shuriko0"
}

/**
 * Default desktop tunnel driver delegating to the shared `:core` [DesktopWgCliDriver].
 */
class WgCliDesktopTunnelDriver(
    private val delegate: DesktopWgCliDriver = DesktopWgCliDriver(),
) : DesktopTunnelDriver {
    override val hostOs: TargetOs
        get() = delegate.os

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

/**
 * Multi-protocol desktop tunnel driver backed by the Clean Pure Go `clients/engine`
 * native shared library (`libshuriko_engine.{so,dylib,dll}`) for VLESS + REALITY,
 * Hysteria 2, and userspace WireGuard, with seamless fallback to [WgCliDesktopTunnelDriver]
 * for native WireGuard configs when the shared library is not bundled.
 */
class GoEngineTunnelDriver(
    private val ffi: GoEngineFfi = PanamaGoEngineFfiBridge(),
    private val wgFallback: DesktopTunnelDriver = WgCliDesktopTunnelDriver(),
) : DesktopTunnelDriver {
    @Volatile
    private var usingGoEngine: Boolean = false

    override val hostOs: TargetOs
        get() = wgFallback.hostOs

    fun isGoEngineAvailable(): Boolean = ffi.isLibraryLoaded()

    override fun isWireGuardInstalled(): Boolean =
        ffi.isLibraryLoaded() || wgFallback.isWireGuardInstalled()

    override fun installWireGuard(): DesktopWgInstallResult = wgFallback.installWireGuard()

    override fun isTunnelActive(): Boolean? {
        if (usingGoEngine) {
            return GoEngineStatsSnapshot.parse(ffi.getStatsJson())?.running
        }
        return wgFallback.isTunnelActive()
    }

    override fun start(configText: String): Boolean {
        if (configText.trimStart().startsWith("{")) {
            if (!ffi.isLibraryLoaded()) return false
            val err = ffi.start(configText)
            usingGoEngine = err == null
            return err == null
        }
        if (usingGoEngine) {
            ffi.stop()
            usingGoEngine = false
        }
        return wgFallback.start(configText)
    }

    override fun reconfigure(configText: String): Boolean {
        if (configText.trimStart().startsWith("{")) {
            if (!ffi.isLibraryLoaded()) return false
            val err = if (usingGoEngine) ffi.switchProtocol(configText) else ffi.start(configText)
            usingGoEngine = err == null
            return err == null
        }
        if (usingGoEngine) {
            ffi.stop()
            usingGoEngine = false
        }
        return wgFallback.reconfigure(configText)
    }

    override fun stop(): Boolean {
        val goOk = if (usingGoEngine) {
            usingGoEngine = false
            ffi.stop() == null
        } else {
            true
        }
        val wgOk = if (wgFallback.isTunnelActive() == true) wgFallback.stop() else true
        return goOk && wgOk
    }

    override fun cleanupOrphanedTunnel(): Boolean {
        if (ffi.isLibraryLoaded()) {
            ffi.stop()
            usingGoEngine = false
        }
        return wgFallback.cleanupOrphanedTunnel()
    }

    override fun trafficTotals(): Pair<Long, Long>? {
        if (usingGoEngine) {
            val s = GoEngineStatsSnapshot.parse(ffi.getStatsJson()) ?: return null
            return s.rxBytes to s.txBytes
        }
        return wgFallback.trafficTotals()
    }

    override fun latestHandshakeEpochMillis(): Long? {
        if (usingGoEngine) {
            val s = GoEngineStatsSnapshot.parse(ffi.getStatsJson()) ?: return null
            return if (s.running) System.currentTimeMillis() else null
        }
        return wgFallback.latestHandshakeEpochMillis()
    }

    override fun tunnelInterfaceName(): String =
        if (usingGoEngine) "shuriko0" else wgFallback.tunnelInterfaceName()
}
