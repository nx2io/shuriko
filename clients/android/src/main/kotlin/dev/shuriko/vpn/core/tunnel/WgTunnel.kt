package dev.shuriko.vpn.core.tunnel

import android.content.Context
import com.wireguard.android.backend.Tunnel
import com.wireguard.config.Config
import dev.shuriko.vpn.connect.DEFAULT_ALLOWED_IPS
import dev.shuriko.vpn.connect.SHARED_LAN_BYPASS_ALLOWED_IPS
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.connect.buildMultiplatformWireGuardConfig
import dev.shuriko.vpn.connect.shouldTearDown
import java.io.ByteArrayInputStream

/**
 * Public-internet CIDR blocks that exclude RFC1918 & link-local LAN subnets,
 * delegated directly to the shared multiplatform list in `:core`.
 */
val LAN_BYPASS_ALLOWED_IPS: List<String> = SHARED_LAN_BYPASS_ALLOWED_IPS

/**
 * Abstract engine interface underneath [WgTunnel] so zero-gap atomic TUN replacement,
 * blackhole kill-switch lockdown, and disconnect behavior can be thoroughly unit-tested.
 */
interface AndroidWireGuardEngine {
    fun startOrReplace(config: Config): Boolean
    fun startOrSwitchGoEngine(engineConfigJson: String, lanBypass: Boolean): Boolean = false
    fun enterBlackholeLockdown(lanBypass: Boolean): Boolean
    fun stopCompletely()
    fun stats(): WireGuardUapiParser.Stats?
    fun isBlackholeActive(): Boolean
    fun isSystemLockdownEnabled(): Boolean = false
    fun setOnRevokedListener(listener: (() -> Unit)?)
}

private class ShurikoServiceWireGuardEngine(
    private val context: Context,
) : AndroidWireGuardEngine {
    override fun startOrReplace(config: Config): Boolean {
        val service = ShurikoVpnService.ensureRunning(context) ?: return false
        return service.startOrReplaceWireGuard(config)
    }

    override fun startOrSwitchGoEngine(engineConfigJson: String, lanBypass: Boolean): Boolean {
        val service = ShurikoVpnService.ensureRunning(context) ?: return false
        return service.startOrSwitchGoEngine(
            engineConfigJson = engineConfigJson,
            tunSettings = EngineTunSettings(
                routes = if (lanBypass) SHARED_LAN_BYPASS_ALLOWED_IPS else DEFAULT_ALLOWED_IPS,
            ),
        )
    }

    override fun enterBlackholeLockdown(lanBypass: Boolean): Boolean {
        val service = ShurikoVpnService.ensureRunning(context) ?: return false
        return service.enterBlackholeKillSwitch(lanBypass)
    }

    override fun stopCompletely() {
        ShurikoVpnService.current()?.stopCompletely()
    }

    override fun stats(): WireGuardUapiParser.Stats? =
        ShurikoVpnService.current()?.readStats()

    override fun isBlackholeActive(): Boolean =
        ShurikoVpnService.isBlackholeLockdownActive()

    override fun isSystemLockdownEnabled(): Boolean =
        ShurikoVpnService.current()?.isSystemLockdown() == true

    override fun setOnRevokedListener(listener: (() -> Unit)?) {
        ShurikoVpnService.onRevokedCallback = listener
    }
}

class WgTunnel(
    private val context: Context? = null,
    private val engine: AndroidWireGuardEngine = ShurikoServiceWireGuardEngine(
        requireNotNull(context) { "Context is required when no custom AndroidWireGuardEngine is supplied" },
    ),
) : Tunnel {
    private val name = "shuriko"

    @Volatile
    var killSwitch: Boolean = true

    @Volatile
    var lanBypass: Boolean = true

    var onStateChanged: (Tunnel.State) -> Unit = {}

    init {
        engine.setOnRevokedListener {
            onStateChanged(Tunnel.State.DOWN)
        }
    }

    override fun getName(): String = name

    override fun onStateChange(newState: Tunnel.State) {
        onStateChanged(newState)
    }

    fun connect(configText: String): Boolean {
        if (configText.trimStart().startsWith("{")) {
            return engine.startOrSwitchGoEngine(configText, lanBypass)
        }
        val config = Config.parse(ByteArrayInputStream(configText.toByteArray()))
        return engine.startOrReplace(config)
    }

    /**
     * Atomically replaces the live TUN configuration (WireGuard or Clean Pure Go VLESS/Hysteria 2)
     * WITHOUT calling `DOWN` first—eliminating the leak gap.
     */
    fun reconfigure(configText: String): Boolean {
        if (configText.trimStart().startsWith("{")) {
            return engine.startOrSwitchGoEngine(configText, lanBypass)
        }
        val config = Config.parse(ByteArrayInputStream(configText.toByteArray()))
        return engine.startOrReplace(config)
    }

    /**
     * Engages the blackhole kill-switch TUN so no traffic or OS DNS can leak while the tunnel
     * is dropped or fetching a replacement blind token when all spares have expired.
     */
    fun enterKillSwitchLockdown(): Boolean {
        if (!killSwitch) {
            engine.stopCompletely()
            return false
        }
        return engine.enterBlackholeLockdown(lanBypass)
    }

    fun isBlackholeLockdownActive(): Boolean = engine.isBlackholeActive()

    fun isSystemLockdownEnabled(): Boolean = engine.isSystemLockdownEnabled()

    /** Total received/transmitted bytes for the tunnel, or null while the backend has no live session. */
    fun trafficTotals(): Pair<Long, Long>? =
        engine.stats()?.let { it.rxBytes to it.txBytes }

    /** Newest peer handshake, or null when WireGuard has not completed one. */
    fun latestHandshakeEpochMillis(): Long? =
        engine.stats()?.latestHandshakeEpochMs

    fun onPathDropped(userDisconnect: Boolean, tokenExpired: Boolean) {
        if (shouldTearDown(userDisconnect, tokenExpired, killSwitch)) {
            engine.stopCompletely()
        } else {
            engine.enterBlackholeLockdown(lanBypass)
        }
    }
}

fun wireGuardConfig(
    privateKey: String,
    address: String,
    dns: String,
    peerPublicKey: String,
    endpoint: String,
    allowedIps: List<String> = listOf("0.0.0.0/0", "::/0"),
    persistentKeepalive: Int = 25,
    includedApplications: Set<String> = emptySet(),
    excludedApplications: Set<String> = emptySet(),
): String = buildMultiplatformWireGuardConfig(
    privateKey = privateKey,
    address = address,
    dns = dns,
    peerPublicKey = peerPublicKey,
    endpoint = endpoint,
    allowedIps = allowedIps,
    persistentKeepalive = persistentKeepalive,
    targetOs = TargetOs.ANDROID,
    includedApplications = includedApplications,
    excludedApplications = excludedApplications,
)
