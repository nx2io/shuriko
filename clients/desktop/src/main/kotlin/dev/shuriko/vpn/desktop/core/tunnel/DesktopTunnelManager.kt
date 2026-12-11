package dev.shuriko.vpn.desktop.core.tunnel

import dev.shuriko.vpn.connect.ConnectInput
import dev.shuriko.vpn.connect.ConnectStep
import dev.shuriko.vpn.connect.DesktopWgInstallResult
import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.connect.buildMultiplatformWireGuardConfig
import dev.shuriko.vpn.connect.connectStep
import dev.shuriko.vpn.connect.resolveAllowedIps
import dev.shuriko.vpn.desktop.app.model.DesktopConnectResult
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient.Companion.extractJsonString
import dev.shuriko.vpn.desktop.core.platform.DesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore

/**
 * Manages WireGuard exit-node session negotiation, config generation, tunnel startup
 * (tearing down any active interface first when switching servers), live reconfiguration
 * (DNS/LAN changes), disconnect, orphan cleanup, and real transfer counter polling.
 */
class DesktopTunnelManager(
    private val http: DesktopHttpClient,
    private val settingsStore: DesktopSettingsStore,
    private val blindTokenClient: DesktopBlindTokenClient,
    private val tunnelDriver: DesktopTunnelDriver,
) {
    private data class NegotiatedSession(
        val address: String,
        val defaultDns: String,
        val serverPublicKey: String,
        val endpoint: String,
    )

    @Volatile
    private var lastNegotiated: NegotiatedSession? = null

    @Volatile
    private var tunnelStarted: Boolean = false

    fun isWireGuardInstalled(): Boolean = tunnelDriver.isWireGuardInstalled()

    fun installWireGuard(): DesktopWgInstallResult = tunnelDriver.installWireGuard()

    fun isTunnelActive(): Boolean? = tunnelDriver.isTunnelActive()

    fun trafficTotals(): Pair<Long, Long>? = tunnelDriver.trafficTotals()

    fun isWarnSoon(nowMs: Long = System.currentTimeMillis()): Boolean =
        connectStep(ConnectInput(settingsStore.plan, settingsStore.tokenExpiresAtMs, nowMs)) == ConnectStep.WARN_SOON

    fun connectToNode(
        agentUrl: String,
        dnsOverride: String? = settingsStore.dnsValue,
        lanBypassEnabled: Boolean = settingsStore.lanBypass,
    ): DesktopConnectResult {
        if (!tunnelDriver.isWireGuardInstalled()) {
            return DesktopConnectResult(false, DesktopFailureReason.WIREGUARD_MISSING)
        }
        val expiresAt = settingsStore.tokenExpiresAtMs
        val step = connectStep(ConnectInput(settingsStore.plan, expiresAt, System.currentTimeMillis()))
        if (step != ConnectStep.CONNECT || settingsStore.readCachedBlindToken() == null) {
            val tokenOutcome = blindTokenClient.obtainBlindToken()
            if (tokenOutcome != DesktopFailureReason.NONE) {
                return DesktopConnectResult(
                    connected = false,
                    failureReason = tokenOutcome,
                    quotaExceeded = tokenOutcome == DesktopFailureReason.QUOTA_EXCEEDED,
                )
            }
        }

        val cached = settingsStore.readCachedBlindToken()
            ?: return DesktopConnectResult(false, DesktopFailureReason.TOKEN_EXPIRED)
        val keyPair = WgKeyPair.fromPrivateKeyBase64(cached.wgPrivateKey)

        val sessionBody =
            """{"message":"${cached.prepared}","signature":"${cached.signature}","info":"${cached.info}","wgPublicKey":"${keyPair.publicKeyBase64}"}"""
        val nodeRes = http.exchangeUrl(
            url = "${agentUrl.trimEnd('/')}/v1/session",
            method = "POST",
            json = sessionBody,
            includeAuth = false,
        )
        if (nodeRes.status == 0) {
            return DesktopConnectResult(false, DesktopFailureReason.SERVER_UNREACHABLE)
        }
        if (nodeRes.status == 401 || nodeRes.status == 403) {
            settingsStore.clearCachedToken()
            return DesktopConnectResult(false, DesktopFailureReason.TOKEN_EXPIRED)
        }
        if (nodeRes.status != 200) {
            return DesktopConnectResult(false, DesktopFailureReason.SERVER_UNREACHABLE)
        }

        val session = NegotiatedSession(
            address = extractJsonString(nodeRes.body, "address")
                ?: return DesktopConnectResult(false, DesktopFailureReason.GENERIC),
            defaultDns = extractJsonString(nodeRes.body, "dns") ?: "10.8.0.1",
            serverPublicKey = extractJsonString(nodeRes.body, "serverPublicKey")
                ?: return DesktopConnectResult(false, DesktopFailureReason.GENERIC),
            endpoint = extractJsonString(nodeRes.body, "endpoint")
                ?: return DesktopConnectResult(false, DesktopFailureReason.GENERIC),
        )
        lastNegotiated = session

        val configText = buildTunnelConfig(
            privateKey = keyPair.privateKeyBase64,
            session = session,
            dnsOverride = dnsOverride,
            lanBypassEnabled = lanBypassEnabled,
        )

        // Tear down any existing tunnel interface before bringing up the new node (prevents wg-quick collision on server switch)
        if (tunnelStarted || tunnelDriver.isTunnelActive() == true) {
            val stoppedOld = tunnelDriver.stop()
            if (!stoppedOld && tunnelDriver.isTunnelActive() == true) {
                return DesktopConnectResult(false, DesktopFailureReason.TUNNEL_START_FAILED)
            }
            tunnelStarted = false
        }

        val started = tunnelDriver.start(configText)
        tunnelStarted = started
        return if (started) {
            DesktopConnectResult(true)
        } else {
            val reason = if (!tunnelDriver.isWireGuardInstalled()) {
                DesktopFailureReason.WIREGUARD_MISSING
            } else {
                DesktopFailureReason.TUNNEL_START_FAILED
            }
            DesktopConnectResult(false, reason)
        }
    }

    fun reconfigureActiveTunnel(): Boolean {
        val wgPrivate = settingsStore.wgPrivateKey ?: return false
        val session = lastNegotiated ?: return false
        val configText = buildTunnelConfig(
            privateKey = wgPrivate,
            session = session,
            dnsOverride = settingsStore.dnsValue,
            lanBypassEnabled = settingsStore.lanBypass,
        )
        val ok = tunnelDriver.reconfigure(configText)
        tunnelStarted = ok
        return ok
    }

    fun disconnect(): Boolean {
        val stopped = tunnelDriver.stop()
        if (stopped) {
            tunnelStarted = false
            lastNegotiated = null
        }
        return stopped
    }

    fun cleanupOrphanedTunnel(): Boolean {
        val cleaned = tunnelDriver.cleanupOrphanedTunnel()
        if (tunnelDriver.isTunnelActive() != true) {
            tunnelStarted = false
            lastNegotiated = null
        }
        return cleaned
    }

    private fun buildTunnelConfig(
        privateKey: String,
        session: NegotiatedSession,
        dnsOverride: String?,
        lanBypassEnabled: Boolean,
    ): String {
        val effectiveDns = dnsOverride?.takeIf { it.isNotBlank() } ?: session.defaultDns
        val allowedIps = resolveAllowedIps(
            targetOs = tunnelDriver.hostOs,
            lanBypassEnabled = lanBypassEnabled,
            dns = effectiveDns,
        )
        return buildMultiplatformWireGuardConfig(
            privateKey = privateKey,
            address = session.address,
            dns = effectiveDns,
            peerPublicKey = session.serverPublicKey,
            endpoint = session.endpoint,
            allowedIps = allowedIps,
            targetOs = tunnelDriver.hostOs,
        )
    }
}
