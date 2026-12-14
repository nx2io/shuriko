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
