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
    private val linuxHelper: LinuxHelperClient? = null,
) : DesktopTunnelDriver {
    @Volatile
    private var usingGoEngine: Boolean = false

    @Volatile
    private var usingLinuxHelper: Boolean = false

    @Volatile
    private var lastErrorMessage: String? = null

    override val hostOs: TargetOs
        get() = wgFallback.hostOs

    override fun lastError(): String? = lastErrorMessage

    fun isGoEngineAvailable(): Boolean = ffi.isLibraryLoaded() || (linuxHelper?.isAvailable() == true)

    fun isNativeWireGuardInstalled(): Boolean = wgFallback.isWireGuardInstalled()

    override fun isWireGuardInstalled(): Boolean =
        ffi.isLibraryLoaded() || (linuxHelper?.isAvailable() == true) || wgFallback.isWireGuardInstalled()

    override fun installWireGuard(): DesktopWgInstallResult = wgFallback.installWireGuard()

    override fun isTunnelActive(): Boolean? {
        if (usingGoEngine) {
            val statsRaw = if (usingLinuxHelper) linuxHelper?.getStatsJson() else ffi.getStatsJson()
            return GoEngineStatsSnapshot.parse(statsRaw)?.running
        }
        return wgFallback.isTunnelActive()
    }

    override fun start(configText: String): Boolean {
        lastErrorMessage = null
        if (configText.trimStart().startsWith("{")) {
            if (linuxHelper?.isAvailable() == true) {
                val err = linuxHelper.startEngine(configText)
                usingLinuxHelper = err == null
                usingGoEngine = err == null
                lastErrorMessage = err
                return err == null
            }
            if (!ffi.isLibraryLoaded()) {
                lastErrorMessage = "Native Go engine library is not loaded"
                return false
            }
            val err = ffi.start(configText)
            usingLinuxHelper = false
            usingGoEngine = err == null
            lastErrorMessage = err
            return err == null
        }
        if (usingGoEngine) {
            if (usingLinuxHelper) linuxHelper?.stopEngine() else ffi.stop()
            usingGoEngine = false
            usingLinuxHelper = false
        }
        if (linuxHelper?.isAvailable() == true) {
            val err = linuxHelper.wgUp(wgFallback.tunnelInterfaceName(), configText)
            if (err == null) {
                return true
            }
            lastErrorMessage = err
            return false
        }
        val ok = wgFallback.start(configText)
        if (!ok) {
            lastErrorMessage = wgFallback.lastError()
        }
        return ok
    }

    override fun reconfigure(configText: String): Boolean {
        lastErrorMessage = null
        if (configText.trimStart().startsWith("{")) {
            if (linuxHelper?.isAvailable() == true) {
                val err = if (usingGoEngine && usingLinuxHelper) {
                    linuxHelper.switchEngine(configText)
                } else {
                    linuxHelper.startEngine(configText)
                }
                usingLinuxHelper = err == null
                usingGoEngine = err == null
                lastErrorMessage = err
                return err == null
            }
            if (!ffi.isLibraryLoaded()) {
                lastErrorMessage = "Native Go engine library is not loaded"
                return false
            }
            val err = if (usingGoEngine) ffi.switchProtocol(configText) else ffi.start(configText)
            usingLinuxHelper = false
            usingGoEngine = err == null
            lastErrorMessage = err
            return err == null
        }
        if (usingGoEngine) {
            if (usingLinuxHelper) linuxHelper?.stopEngine() else ffi.stop()
            usingGoEngine = false
            usingLinuxHelper = false
        }
        if (linuxHelper?.isAvailable() == true) {
            linuxHelper.wgDown(wgFallback.tunnelInterfaceName())
            val err = linuxHelper.wgUp(wgFallback.tunnelInterfaceName(), configText)
            lastErrorMessage = err
            return err == null
        }
        return wgFallback.reconfigure(configText)
    }

    override fun stop(): Boolean {
        val goOk = if (usingGoEngine) {
            val wasHelper = usingLinuxHelper
            usingGoEngine = false
            usingLinuxHelper = false
            if (wasHelper) linuxHelper?.stopEngine() == null else ffi.stop() == null
        } else {
            true
        }
        val wgOk = if (wgFallback.isTunnelActive() == true) {
            if (linuxHelper?.isAvailable() == true) {
                linuxHelper.wgDown(wgFallback.tunnelInterfaceName()) == null || wgFallback.isTunnelActive() == false
            } else {
                wgFallback.stop()
            }
        } else {
            true
        }
        return goOk && wgOk
    }

    override fun cleanupOrphanedTunnel(): Boolean {
        val helper = linuxHelper
        if (helper != null && helper.isAvailable()) {
            runCatching { helper.stopEngine() }
            runCatching { helper.wgDown(wgFallback.tunnelInterfaceName()) }
            usingGoEngine = false
            usingLinuxHelper = false
        }
        if (ffi.isLibraryLoaded()) {
            ffi.stop()
            usingGoEngine = false
        }
        return wgFallback.cleanupOrphanedTunnel()
    }

    override fun trafficTotals(): Pair<Long, Long>? {
        if (usingGoEngine) {
            val statsRaw = if (usingLinuxHelper) linuxHelper?.getStatsJson() else ffi.getStatsJson()
            val s = GoEngineStatsSnapshot.parse(statsRaw) ?: return null
            return s.rxBytes to s.txBytes
        }
        if (linuxHelper?.isAvailable() == true) {
            val raw = linuxHelper.wgShowTransfer(wgFallback.tunnelInterfaceName())
            if (raw != null) {
                val parsed = parseWgTransferOutput(raw)
                if (parsed != null) return parsed
            }
        }
        return wgFallback.trafficTotals()
    }

    override fun latestHandshakeEpochMillis(): Long? {
        if (usingGoEngine) {
            val statsRaw = if (usingLinuxHelper) linuxHelper?.getStatsJson() else ffi.getStatsJson()
            val s = GoEngineStatsSnapshot.parse(statsRaw) ?: return null
            return if (s.running) System.currentTimeMillis() else null
        }
        if (linuxHelper?.isAvailable() == true) {
            val raw = linuxHelper.wgShowLatestHandshakes(wgFallback.tunnelInterfaceName())
            if (raw != null) {
                val latestSec = raw.lineSequence()
                    .mapNotNull { it.trim().split(Regex("\\s+")).getOrNull(1)?.toLongOrNull() }
                    .maxOrNull()
                if (latestSec != null && latestSec > 0L) {
                    return latestSec * 1000L
                }
            }
        }
        return wgFallback.latestHandshakeEpochMillis()
    }

    override fun tunnelInterfaceName(): String =
        if (usingGoEngine) "shuriko0" else wgFallback.tunnelInterfaceName()

    private fun parseWgTransferOutput(stdout: String): Pair<Long, Long>? {
        var rx = 0L
        var tx = 0L
        var any = false
        stdout.lineSequence().forEach { line ->
            val parts = line.trim().split(Regex("\\s+"))
            if (parts.size >= 3) {
                val peerRx = parts[1].toLongOrNull()
                val peerTx = parts[2].toLongOrNull()
                if (peerRx != null && peerTx != null) {
                    rx += peerRx
                    tx += peerTx
                    any = true
                }
            }
        }
        return if (any) rx to tx else null
    }
}
