package dev.shuriko.vpn.core.network

import com.wireguard.crypto.Key
import com.wireguard.crypto.KeyPair
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.connect.PinnedIpTlsSocketFactory
import dev.shuriko.vpn.connect.openPinnedPlainSocket
import dev.shuriko.vpn.core.tunnel.ConnectionFailure
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.core.tunnel.ShurikoVpnService
import dev.shuriko.vpn.protocol.AutoProtocolSelector
import dev.shuriko.vpn.protocol.ProtocolConfigBuilder
import dev.shuriko.vpn.protocol.SessionAssignment
import dev.shuriko.vpn.protocol.SessionResumeState
import dev.shuriko.vpn.protocol.VpnProtocol
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.BufferedInputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.Socket
import java.net.URI
import java.net.URL
import java.nio.charset.StandardCharsets

/**
 * Multi-protocol node-agent session client supporting Stage 2 endpoints:
 * - `POST /v1/session` (redeems 1 blind token for WireGuard, VLESS + REALITY, or Hysteria 2)
 * - `POST /v1/session/resume` (same-node reconnect / Auto protocol fallback with 0 extra tokens)
 * - `DELETE /v1/session` (explicit voluntary teardown purging RAM credentials immediately)
 *
 * Uses pinned-IP `VpnService.protect` sockets whenever the blackhole kill switch is engaged so
 * zero OS DNS queries or non-recovery packets leak. Never logs keys, UUIDs, tokens, or IPs.
 */
object MultiProtocolSessionClient {

    data class NegotiatedSession(
        val assignment: SessionAssignment,
        val wgPrivateKey: String?,
        val wgPublicKey: String?,
        val usedResume: Boolean,
        val tokenSpent: Boolean,
    )

    interface Transport {
        fun exchange(
            method: String,
            url: String,
            body: String,
            addressCache: ControlPlaneAddressCache?,
            protectSocketProvider: () -> ((Socket) -> Boolean)?,
            isKillSwitchLockdownActive: () -> Boolean,
        ): Pair<Int, String>
    }

    @Volatile
    var transport: Transport = DefaultHttpTransport

    fun openSession(
        agentUrl: String,
        held: HeldToken,
        protocol: VpnProtocol,
        requireHttps: Boolean = !BuildConfig.DEV,
        addressCache: ControlPlaneAddressCache? = null,
        protectSocketProvider: () -> ((Socket) -> Boolean)? = ShurikoVpnService::activeProtectCallback,
        isKillSwitchLockdownActive: () -> Boolean = ShurikoVpnService::isBlackholeLockdownActive,
    ): NegotiatedSession {
        val baseUrl = WireGuardSessionClient.validateAgentUrl(agentUrl, requireHttps)
        val wgKeys = if (protocol == VpnProtocol.WIREGUARD) {
            held.wgPrivate?.takeIf { it.isNotBlank() }?.let { encoded ->
                runCatching { KeyPair(Key.fromBase64(encoded)) }.getOrNull()
            } ?: KeyPair().also { generated ->
                held.wgPrivate = generated.privateKey.toBase64()
            }
        } else {
            null
        }
        val body = buildJsonObject {
            held.prepared?.let { put("message", it) }
            held.signature?.let { put("signature", it) }
            held.info?.let { put("info", it) }
            put("protocol", protocol.wireName)
            wgKeys?.let { put("wgPublicKey", it.publicKey.toBase64()) }
        }.toString()

        val (status, responseBody) = transport.exchange(
            method = "POST",
            url = "$baseUrl/v1/session",
            body = body,
            addressCache = addressCache,
            protectSocketProvider = protectSocketProvider,
            isKillSwitchLockdownActive = isKillSwitchLockdownActive,
        )
        validateStatus(status)
        val assignment = ProtocolConfigBuilder.parseSessionAssignment(responseBody)
        return NegotiatedSession(
            assignment = assignment,
            wgPrivateKey = wgKeys?.privateKey?.toBase64(),
            wgPublicKey = wgKeys?.publicKey?.toBase64(),
            usedResume = false,
            tokenSpent = true,
        )
    }

    /**
     * Resumes an active session or switches protocol on the same exit node using
     * `POST /v1/session/resume` without spending a second blind token.
     */
    fun resumeSession(
        agentUrl: String,
        sessionSecret: String,
        protocol: VpnProtocol,
        existingWgPrivateKey: String? = null,
        requireHttps: Boolean = !BuildConfig.DEV,
        addressCache: ControlPlaneAddressCache? = null,
        protectSocketProvider: () -> ((Socket) -> Boolean)? = ShurikoVpnService::activeProtectCallback,
        isKillSwitchLockdownActive: () -> Boolean = ShurikoVpnService::isBlackholeLockdownActive,
    ): NegotiatedSession {
        val baseUrl = WireGuardSessionClient.validateAgentUrl(agentUrl, requireHttps)
        val wgKeys = if (protocol == VpnProtocol.WIREGUARD) {
            existingWgPrivateKey?.takeIf { it.isNotBlank() }?.let { encoded ->
                runCatching { KeyPair(Key.fromBase64(encoded)) }.getOrNull()
            } ?: KeyPair()
        } else {
            null
        }
        val body = buildJsonObject {
            put("sessionSecret", sessionSecret)
            put("protocol", protocol.wireName)
            wgKeys?.let { put("wgPublicKey", it.publicKey.toBase64()) }
        }.toString()

        val (status, responseBody) = transport.exchange(
            method = "POST",
            url = "$baseUrl/v1/session/resume",
            body = body,
            addressCache = addressCache,
            protectSocketProvider = protectSocketProvider,
            isKillSwitchLockdownActive = isKillSwitchLockdownActive,
        )
        validateStatus(status, isResume = true)
        val assignment = ProtocolConfigBuilder.parseSessionAssignment(responseBody)
        return NegotiatedSession(
            assignment = assignment,
            wgPrivateKey = wgKeys?.privateKey?.toBase64() ?: existingWgPrivateKey,
            wgPublicKey = wgKeys?.publicKey?.toBase64(),
            usedResume = true,
            tokenSpent = false,
        )
    }

    /**
     * Best-effort voluntary disconnect teardown (`DELETE /v1/session`) so the exit node
     * immediately purges ephemeral WG keys, VLESS UUIDs, and Hysteria 2 auth from RAM.
     */
    fun closeSession(
        agentUrl: String,
        sessionSecret: String,
        requireHttps: Boolean = !BuildConfig.DEV,
        addressCache: ControlPlaneAddressCache? = null,
        protectSocketProvider: () -> ((Socket) -> Boolean)? = ShurikoVpnService::activeProtectCallback,
        isKillSwitchLockdownActive: () -> Boolean = ShurikoVpnService::isBlackholeLockdownActive,
    ): Boolean {
        if (sessionSecret.isBlank()) return false
        val baseUrl = runCatching { WireGuardSessionClient.validateAgentUrl(agentUrl, requireHttps) }
            .getOrNull() ?: return false
        val body = buildJsonObject { put("sessionSecret", sessionSecret) }.toString()
        val (status, _) = transport.exchange(
            method = "DELETE",
            url = "$baseUrl/v1/session",
            body = body,
            addressCache = addressCache,
            protectSocketProvider = protectSocketProvider,
            isKillSwitchLockdownActive = isKillSwitchLockdownActive,
        )
        return status in 200..299
    }

    /**
     * Negotiates a session across [attemptOrder] (e.g. `WG -> Hysteria 2 -> VLESS`),
     * preferring `POST /v1/session/resume` whenever a valid [resumeState] or newly opened
     * `sessionSecret` exists on the same node so fallback across blocked protocols NEVER
     * burns an extra blind token.
     */
    fun negotiateWithAutoFallback(
        nodeId: String,
        agentUrl: String,
        attemptOrder: List<VpnProtocol>,
        held: HeldToken?,
        resumeState: SessionResumeState?,
        nowMs: Long = System.currentTimeMillis(),
        requireHttps: Boolean = !BuildConfig.DEV,
        addressCache: ControlPlaneAddressCache? = null,
        verifyTunnelStart: (NegotiatedSession) -> Boolean = { true },
        onProtocolAttempt: (VpnProtocol) -> Unit = {},
    ): NegotiatedSession {
        if (attemptOrder.isEmpty()) {
            throw ConnectionFailure(
                message = "The selected VPN protocol is currently unavailable on this server.",
                reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
                shortHint = "protocol unavailable · try Auto",
            )
        }
        var currentSecret = resumeState?.takeIf { it.canResumeOn(nodeId, nowMs) }?.sessionSecret
        var currentWgPrivate = resumeState?.wgPrivateKey ?: held?.wgPrivate
        var tokenAlreadySpent = false
        var lastError: ConnectionFailure? = null

        for (protocol in attemptOrder) {
            onProtocolAttempt(protocol)
            try {
                val negotiated = if (currentSecret != null) {
                    try {
                        resumeSession(
                            agentUrl = agentUrl,
                            sessionSecret = currentSecret,
                            protocol = protocol,
                            existingWgPrivateKey = currentWgPrivate,
                            requireHttps = requireHttps,
                            addressCache = addressCache,
                        )
                    } catch (resumeErr: ConnectionFailure) {
                        if (resumeErr.reason == ConnectionFailureReason.TOKEN_EXPIRED && held != null && !tokenAlreadySpent) {
                            currentSecret = null
                            openSession(
                                agentUrl = agentUrl,
                                held = held,
                                protocol = protocol,
                                requireHttps = requireHttps,
                                addressCache = addressCache,
                            )
                        } else {
                            throw resumeErr
                        }
                    }
                } else {
                    val token = held ?: throw ConnectionFailure(
                        message = "Session token expired. Requesting a fresh session…",
                        reason = ConnectionFailureReason.TOKEN_EXPIRED,
                        shortHint = "session token expired · tap to retry",
                    )
                    openSession(
                        agentUrl = agentUrl,
                        held = token,
                        protocol = protocol,
                        requireHttps = requireHttps,
                        addressCache = addressCache,
                    )
                }

                // Capture sessionSecret immediately so any fallback to the next protocol on
                // this node reuses this exact session via /v1/session/resume (0 extra tokens!).
                negotiated.assignment.sessionSecret?.let { currentSecret = it }
                negotiated.wgPrivateKey?.let { currentWgPrivate = it }
                if (negotiated.tokenSpent) tokenAlreadySpent = true

                if (verifyTunnelStart(negotiated)) {
                    return negotiated
                }
                lastError = ConnectionFailure(
                    message = "${protocol.displayName} appears blocked on this network; trying fallback…",
                    reason = ConnectionFailureReason.TUNNEL_START_FAILED,
                    shortHint = "${protocol.displayName} blocked · falling back",
                )
            } catch (err: ConnectionFailure) {
                if (err.reason == ConnectionFailureReason.TOKEN_EXPIRED && currentSecret == null) {
                    throw err
                }
                lastError = err
                if (AutoProtocolSelector.nextFallback(attemptOrder, protocol) == null) {
                    throw err
                }
            }
        }
        throw lastError ?: ConnectionFailure(
            message = "Could not connect with any available protocol on this server.",
            reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
            shortHint = "all protocols failed · try another location",
        )
    }

    private fun validateStatus(statusCode: Int, isResume: Boolean = false) {
        if (statusCode == 0) {
            throw ConnectionFailure(
                message = "Could not reach the VPN server. Check your connection or try another location.",
                reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
                shortHint = "server unreachable · tap to retry",
            )
        }
        if (statusCode == 409 || statusCode == 403 || statusCode == 401 || (isResume && statusCode == 404)) {
            throw ConnectionFailure(
                message = "Your session token was already used or expired. Requesting a fresh session…",
                reason = ConnectionFailureReason.TOKEN_EXPIRED,
                shortHint = "session token expired · tap to retry",
            )
        }
        if (statusCode != 200) {
            throw ConnectionFailure(
                message = "VPN server refused the session handshake (HTTP $statusCode).",
                reason = ConnectionFailureReason.VPN_SERVER_UNREACHABLE,
                shortHint = "server busy · tap to retry or switch location",
            )
        }
    }

    private object DefaultHttpTransport : Transport {
        override fun exchange(
            method: String,
            url: String,
            body: String,
            addressCache: ControlPlaneAddressCache?,
            protectSocketProvider: () -> ((Socket) -> Boolean)?,
            isKillSwitchLockdownActive: () -> Boolean,
        ): Pair<Int, String> {
            val protectFn = protectSocketProvider()
            if (isKillSwitchLockdownActive() && protectFn != null) {
                return exchangeProtected(method, url, body, addressCache, protectFn)
            }
            val http = try {
                URL(url).openConnection() as HttpURLConnection
            } catch (_: IOException) {
                return 0 to ""
            }
            val standard = try {
                http.requestMethod = method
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
                return exchangeProtected(method, url, body, addressCache, protectFn)
            }
            return standard
        }

        private fun exchangeProtected(
            method: String,
            url: String,
            body: String,
            addressCache: ControlPlaneAddressCache?,
            protectSocket: (Socket) -> Boolean,
        ): Pair<Int, String> {
            val uri = runCatching { URI.create(url) }.getOrNull() ?: return 0 to ""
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
            val req = "$method $path HTTP/1.1\r\nHost: $hostHeader\r\nContent-Type: application/json\r\nContent-Length: ${bodyBytes.size}\r\nConnection: close\r\n\r\n"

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
}
