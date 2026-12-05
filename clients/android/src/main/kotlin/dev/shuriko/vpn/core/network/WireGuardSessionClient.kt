package dev.shuriko.vpn.core.network

import com.wireguard.crypto.Key
import com.wireguard.crypto.KeyPair
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.connect.resolveAllowedIps
import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.core.tunnel.PreparedTunnel
import dev.shuriko.vpn.core.tunnel.wireGuardConfig
import dev.shuriko.vpn.core.json.optInt
import dev.shuriko.vpn.core.json.optJsonArray
import dev.shuriko.vpn.core.json.parseJsonObject
import dev.shuriko.vpn.core.json.reqLong
import dev.shuriko.vpn.core.json.reqString
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

data class ActiveSessionParams(
    val privateKey: String,
    val address: String,
    val defaultDns: String,
    val serverPublicKey: String,
    val endpoint: String,
    val serverAllowedIps: List<String>,
    val persistentKeepalive: Int,
    val expiresAtMs: Long,
)

object WireGuardSessionClient {
    fun requestTunnelWithRetry(
        candidateServers: List<ServerNode>,
        held: HeldToken,
        dnsOverride: String? = null,
        localNetwork: LocalNetworkOption = LocalNetworkOption.REACHABLE,
        includedApplications: Set<String> = emptySet(),
        excludedApplications: Set<String> = emptySet(),
        onProgress: (String) -> Unit = {},
        onServerConnected: (ServerNode) -> Unit = {},
        onSessionNegotiated: (ActiveSessionParams) -> Unit = {},
    ): PreparedTunnel {
        var lastError: ConnectionFailure? = null
        for ((serverIndex, serverNode) in candidateServers.withIndex()) {
            val maxAttemptsForServer = if (candidateServers.size == 1) 3 else 2
            for (attempt in 1..maxAttemptsForServer) {
                try {
                    if (serverIndex > 0 || attempt > 1) {
                        onProgress("Reconnecting to ${serverNode.regionLabel}…")
                    }
                    val prepared = requestTunnel(
                        server = serverNode.toJsonObject(),
                        held = held,
                        dnsOverride = dnsOverride,
                        localNetwork = localNetwork,
                        includedApplications = includedApplications,
                        excludedApplications = excludedApplications,
                        onSessionNegotiated = onSessionNegotiated,
                    )
                    onServerConnected(serverNode)
                    return prepared
                } catch (err: ConnectionFailure) {
                    lastError = err
                    if (attempt < maxAttemptsForServer) {
                        Thread.sleep(600L * attempt)
                    }
                }
            }
        }
        val hasActiveSessionWindow = (held.expiresAtMs ?: 0L) > System.currentTimeMillis()
        if (hasActiveSessionWindow) {
            throw ConnectionFailure(
                message = "Your session token is active, but the VPN server did not respond. Tap to retry or pick another server.",
                reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
                shortHint = "server unreachable · tap to retry",
                troubleshootingGuide = "Your encrypted session token is ready. Tap the connect button to retry or switch to another exit location.",
            )
        }
        throw lastError ?: ConnectionFailure(
            message = "Could not reach the VPN server. Try again or select another server.",
            reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
            shortHint = "server unreachable · tap to retry",
        )
    }

    internal fun validateAgentUrl(rawUrl: String, requireHttps: Boolean = !BuildConfig.DEV): String {
        val normalized = rawUrl.trim().trimEnd('/')
        if (requireHttps && !normalized.startsWith("https://", ignoreCase = true)) {
            throw ConnectionFailure(
                message = "Refusing insecure VPN server endpoint. Please pick another location.",
                reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
                shortHint = "insecure endpoint · switch location",
            )
        }
        return normalized
    }

    fun requestTunnel(
        server: JsonObject,
        held: HeldToken,
        dnsOverride: String? = null,
        localNetwork: LocalNetworkOption = LocalNetworkOption.REACHABLE,
        includedApplications: Set<String> = emptySet(),
        excludedApplications: Set<String> = emptySet(),
        requireHttps: Boolean = !BuildConfig.DEV,
        onSessionNegotiated: (ActiveSessionParams) -> Unit = {},
    ): PreparedTunnel {
        val privateKey = held.wgPrivate ?: throw ConnectionFailure(
            message = "Missing device key. Tap to try connecting again.",
            reason = ConnectionFailureReason.UNKNOWN,
            shortHint = "missing device key · tap to retry",
        )
        val agentUrl = validateAgentUrl(server.reqString("agentUrl"), requireHttps)
        val keys = KeyPair(Key.fromBase64(privateKey))
        val body = buildJsonObject {
            held.prepared?.let { put("message", it) }
            held.signature?.let { put("signature", it) }
            held.info?.let { put("info", it) }
            put("wgPublicKey", keys.publicKey.toBase64())
        }.toString()
        val http = URL("$agentUrl/v1/session").openConnection() as HttpURLConnection
        try {
            http.requestMethod = "POST"
            http.connectTimeout = 12_000
            http.readTimeout = 15_000
            http.doOutput = true
            http.setRequestProperty("content-type", "application/json")
            http.outputStream.use { it.write(body.toByteArray()) }
            if (http.responseCode != 200) {
                throw ConnectionFailure(
                    message = "VPN server refused the session handshake (HTTP ${http.responseCode}). Try again or pick another server.",
                    reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
                    shortHint = "server busy · tap to retry or switch location",
                )
            }
            val session = parseJsonObject(http.inputStream.bufferedReader().use { it.readText() })
            val serverAllowedIps = session.optJsonArray("allowedIps")?.let { values ->
                values.mapNotNull { el -> (el as? JsonPrimitive)?.content?.takeIf { it.isNotBlank() } }
            }.orEmpty().ifEmpty { listOf("0.0.0.0/0", "::/0") }

            val defaultDns = session.reqString("dns")
            val effectiveDns = dnsOverride?.takeIf { it.isNotBlank() } ?: defaultDns
            val effectiveAllowedIps = resolveAllowedIps(
                targetOs = TargetOs.ANDROID,
                lanBypassEnabled = localNetwork == LocalNetworkOption.REACHABLE,
                dns = effectiveDns,
                baseAllowedIps = serverAllowedIps,
            )
            val expiresAtMs = session.reqLong("expiresAt") * 1000L
            val address = session.reqString("address")
            val serverPublicKey = session.reqString("serverPublicKey")
            val endpoint = session.reqString("endpoint")
            val persistentKeepalive = session.optInt("persistentKeepalive", 25)

            onSessionNegotiated(
                ActiveSessionParams(
                    privateKey = keys.privateKey.toBase64(),
                    address = address,
                    defaultDns = defaultDns,
                    serverPublicKey = serverPublicKey,
                    endpoint = endpoint,
                    serverAllowedIps = serverAllowedIps,
                    persistentKeepalive = persistentKeepalive,
                    expiresAtMs = expiresAtMs,
                ),
            )

            return PreparedTunnel(
                config = wireGuardConfig(
                    privateKey = keys.privateKey.toBase64(),
                    address = address,
                    dns = effectiveDns,
                    peerPublicKey = serverPublicKey,
                    endpoint = endpoint,
                    allowedIps = effectiveAllowedIps,
                    persistentKeepalive = persistentKeepalive,
                    includedApplications = includedApplications,
                    excludedApplications = excludedApplications,
                ),
                expiresAtMs = expiresAtMs,
            )
        } catch (_: IOException) {
            throw ConnectionFailure(
                message = "Could not reach the VPN server. Check your connection or try another location.",
                reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
                shortHint = "server unreachable · tap to retry",
            )
        } finally {
            http.disconnect()
        }
    }
}
