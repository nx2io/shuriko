package dev.shuriko.vpn.core.network

import com.wireguard.crypto.Key
import com.wireguard.crypto.KeyPair
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.connect.PinnedIpTlsSocketFactory
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.connect.openPinnedPlainSocket
import dev.shuriko.vpn.connect.resolveAllowedIps
import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.core.tunnel.PreparedTunnel
import dev.shuriko.vpn.core.tunnel.ShurikoVpnService
import dev.shuriko.vpn.core.tunnel.wireGuardConfig
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.core.json.optInt
import dev.shuriko.vpn.core.json.optJsonArray
import dev.shuriko.vpn.core.json.optString
import dev.shuriko.vpn.core.json.parseJsonObject
import dev.shuriko.vpn.core.json.reqLong
import dev.shuriko.vpn.core.json.reqString
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.BufferedInputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.Socket
import java.net.URI
import java.net.URL
import java.nio.charset.StandardCharsets
import javax.net.ssl.HttpsURLConnection

data class ActiveSessionParams(
    val privateKey: String,
    val address: String,
    val defaultDns: String,
    val serverPublicKey: String,
    val endpoint: String,
    val serverAllowedIps: List<String>,
    val persistentKeepalive: Int,
    val expiresAtMs: Long,
    val agentUrl: String? = null,
    val sessionSecret: String? = null,
)

object WireGuardSessionClient {
    fun requestTunnelWithRetry(
        candidateServers: List<ServerNode>,
        held: HeldToken,
        dnsOverride: String? = null,
        localNetwork: LocalNetworkOption = LocalNetworkOption.REACHABLE,
        includedApplications: Set<String> = emptySet(),
        excludedApplications: Set<String> = emptySet(),
        addressCache: ControlPlaneAddressCache? = null,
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
                        addressCache = addressCache,
                        onSessionNegotiated = onSessionNegotiated,
                    )
                    onServerConnected(serverNode)
                    return prepared
                } catch (err: ConnectionFailure) {
                    // Never retry a token that the exit node explicitly rejected as spent/expired/invalid;
                    // bubble up immediately so the caller can replace it with a fresh token.
                    if (err.reason == ConnectionFailureReason.TOKEN_EXPIRED) {
                        throw err
                    }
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
        addressCache: ControlPlaneAddressCache? = null,
        protectSocketProvider: () -> ((Socket) -> Boolean)? = ShurikoVpnService::activeProtectCallback,
        isKillSwitchLockdownActive: () -> Boolean = ShurikoVpnService::isBlackholeLockdownActive,
        onSessionNegotiated: (ActiveSessionParams) -> Unit = {},
    ): PreparedTunnel {
        val agentUrl = validateAgentUrl(server.reqString("agentUrl"), requireHttps)
        // Use the per-token ephemeral X25519 keypair bound to this token (fresh per minted/popped
        // token, never reused across tokens) so same-token reconnects and network retries send a
        // consistent public key instead of tripping HTTP 409 token_in_use.
        val keys = held.wgPrivate?.takeIf { it.isNotBlank() }?.let { encoded ->
            runCatching { KeyPair(Key.fromBase64(encoded)) }.getOrNull()
        } ?: KeyPair().also { generated ->
            held.wgPrivate = generated.privateKey.toBase64()
        }
        val body = buildJsonObject {
            held.prepared?.let { put("message", it) }
            held.signature?.let { put("signature", it) }
            held.info?.let { put("info", it) }
            put("wgPublicKey", keys.publicKey.toBase64())
        }.toString()
        val (statusCode, responseText) = postSession(
            sessionUrl = "$agentUrl/v1/session",
            body = body,
            addressCache = addressCache,
            protectSocketProvider = protectSocketProvider,
            isKillSwitchLockdownActive = isKillSwitchLockdownActive,
        )
        if (statusCode == 0) {
            throw ConnectionFailure(
                message = "Could not reach the VPN server. Check your connection or try another location.",
                reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
                shortHint = "server unreachable · tap to retry",
            )
        }
        if (statusCode == 409 || statusCode == 403 || statusCode == 401) {
            throw ConnectionFailure(
                message = "Your session token was already used or expired. Requesting a fresh session…",
                reason = ConnectionFailureReason.TOKEN_EXPIRED,
                shortHint = "session token expired · tap to retry",
            )
        }
        if (statusCode != 200) {
            throw ConnectionFailure(
                message = "VPN server refused the session handshake (HTTP $statusCode). Try again or pick another server.",
                reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
                shortHint = "server busy · tap to retry or switch location",
            )
        }
        val session = parseJsonObject(responseText)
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
                agentUrl = agentUrl,
                sessionSecret = session.optString("sessionSecret").takeIf { it.isNotBlank() },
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
    }

    private fun postSession(
        sessionUrl: String,
        body: String,
        addressCache: ControlPlaneAddressCache?,
        protectSocketProvider: () -> ((Socket) -> Boolean)?,
        isKillSwitchLockdownActive: () -> Boolean,
    ): Pair<Int, String> {
        val protectFn = protectSocketProvider()
        if (isKillSwitchLockdownActive() && protectFn != null) {
            return postSessionProtected(sessionUrl, body, addressCache, protectFn)
        }
        val http = try {
            URL(sessionUrl).openConnection() as HttpURLConnection
        } catch (_: IOException) {
            return 0 to ""
        }
        val standard = try {
            http.requestMethod = "POST"
            http.connectTimeout = 12_000
            http.readTimeout = 15_000
            http.doOutput = true
            http.setRequestProperty("content-type", "application/json")
            http.outputStream.use { it.write(body.toByteArray(StandardCharsets.UTF_8)) }
            val code = http.responseCode
            val stream = if (code >= 400) http.errorStream else http.inputStream
            code to (stream?.bufferedReader()?.use { it.readText() } ?: "")
        } catch (_: IOException) {
            0 to ""
        } finally {
            http.disconnect()
        }
        if (standard.first > 0) return standard
        if (protectFn != null) {
            return postSessionProtected(sessionUrl, body, addressCache, protectFn)
        }
        return standard
    }

    private fun postSessionProtected(
        sessionUrl: String,
        body: String,
        addressCache: ControlPlaneAddressCache?,
        protectSocket: (Socket) -> Boolean,
    ): Pair<Int, String> {
        val uri = runCatching { URI.create(sessionUrl) }.getOrNull() ?: return 0 to ""
        val host = uri.host?.takeIf { it.isNotBlank() } ?: return 0 to ""
        val isHttps = uri.scheme.equals("https", ignoreCase = true)
        val port = when {
            uri.port in 1..65535 -> uri.port
            isHttps -> 443
            else -> 80
        }
        val cachedIps = ControlPlaneAddressCache.normalizeIpLiteral(host)?.let { listOf(it) }
            ?: addressCache?.getCachedIps(host, allowStale = true).orEmpty()
        if (cachedIps.isEmpty()) return 0 to ""

        val bodyBytes = body.toByteArray(StandardCharsets.UTF_8)
        val path = uri.rawPath?.takeIf { it.isNotEmpty() } ?: "/v1/session"
        val defaultPort = if (isHttps) 443 else 80
        val hostHeader = if (port == defaultPort) host else "$host:$port"
        val req = "POST $path HTTP/1.1\r\nHost: $hostHeader\r\nContent-Type: application/json\r\nContent-Length: ${bodyBytes.size}\r\nConnection: close\r\n\r\n"

        for (ip in cachedIps) {
            val res = try {
                val socket = if (isHttps) {
                    PinnedIpTlsSocketFactory.openPinnedTlsSocket(
                        sniHost = host,
                        ipLiteral = ip,
                        port = port,
                        connectTimeoutMs = 12_000,
                        protectSocket = protectSocket,
                    )
                } else {
                    openPinnedPlainSocket(host, ip, port, 12_000, protectSocket)
                }
                socket.use { conn ->
                    conn.soTimeout = 15_000
                    conn.getOutputStream().apply {
                        write(req.toByteArray(StandardCharsets.ISO_8859_1))
                        write(bodyBytes)
                        flush()
                    }
                    val parsed = ControlApi.parseRawHttpResponse(BufferedInputStream(conn.getInputStream()))
                    parsed.status to parsed.body
                }
            } catch (_: IOException) {
                0 to ""
            }
            if (res.first > 0) return res
        }
        return 0 to ""
    }
}
