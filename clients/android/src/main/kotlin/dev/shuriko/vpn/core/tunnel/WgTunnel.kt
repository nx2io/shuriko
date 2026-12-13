package dev.shuriko.vpn.core.tunnel

import android.content.Context
import com.wireguard.android.backend.GoBackend
import com.wireguard.android.backend.Tunnel
import com.wireguard.config.Config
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

class WgTunnel(private val context: Context) : Tunnel {
    private val backend = GoBackend(context)
    private val name = "shuriko"

    @Volatile
    private var isReconfiguring = false
    var killSwitch: Boolean = true
    var onStateChanged: (Tunnel.State) -> Unit = {}

    override fun getName(): String = name

    override fun onStateChange(newState: Tunnel.State) {
        if (isReconfiguring && newState == Tunnel.State.DOWN) return
        onStateChanged(newState)
    }

    fun connect(configText: String): Boolean {
        val config = Config.parse(ByteArrayInputStream(configText.toByteArray()))
        return backend.setState(this, Tunnel.State.UP, config) == Tunnel.State.UP
    }

    /**
     * Re-applies an updated WireGuard config (e.g., new DNS servers, LAN bypass, or split tunneling)
     * to a live tunnel, recreating the Android VpnService TUN interface and flushing OS DNS caches.
     */
    fun reconfigure(configText: String): Boolean {
        val config = Config.parse(ByteArrayInputStream(configText.toByteArray()))
        isReconfiguring = true
        return try {
            runCatching { backend.setState(this, Tunnel.State.DOWN, null) }
            backend.setState(this, Tunnel.State.UP, config) == Tunnel.State.UP
        } finally {
            isReconfiguring = false
        }
    }

    /** Total received/transmitted bytes for the tunnel, or null while the backend has no live session. */
    fun trafficTotals(): Pair<Long, Long>? = try {
        val statistics = backend.getStatistics(this)
        statistics.totalRx() to statistics.totalTx()
    } catch (_: Exception) {
        null
    }

    /** Newest peer handshake, or null when WireGuard has not completed one. */
    fun latestHandshakeEpochMillis(): Long? = try {
        val statistics = backend.getStatistics(this)
        statistics.peers()
            .mapNotNull { statistics.peer(it)?.latestHandshakeEpochMillis() }
            .filter { it > 0L }
            .maxOrNull()
    } catch (_: Exception) {
        null
    }

    fun onPathDropped(userDisconnect: Boolean, tokenExpired: Boolean) {
        if (shouldTearDown(userDisconnect, tokenExpired, killSwitch)) {
            backend.setState(this, Tunnel.State.DOWN, null)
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
