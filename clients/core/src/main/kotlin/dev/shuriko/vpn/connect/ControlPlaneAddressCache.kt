package dev.shuriko.vpn.connect

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import java.io.IOException
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import java.util.concurrent.ConcurrentHashMap
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SNIHostName
import javax.net.ssl.SSLException
import javax.net.ssl.SSLSocket
import javax.net.ssl.SSLSocketFactory

/**
 * Resolved IP address list for a control-plane or exit-node HTTPS host, cached while the
 * network/tunnel is healthy so token recovery under an armed kill switch can dial the IP
 * directly without emitting any OS DNS queries.
 */
data class CachedHostResolution(
    val host: String,
    val ips: List<String>,
    val resolvedAtMs: Long,
)

class ControlPlaneAddressCache(
    private val resolver: (String) -> List<String> = ::defaultResolveHost,
    private val ttlMs: Long = DEFAULT_TTL_MS,
) {
    private val entries = ConcurrentHashMap<String, CachedHostResolution>()

    fun seed(host: String, ips: List<String>, nowMs: Long = System.currentTimeMillis()) {
        val cleanHost = normalizeHost(host) ?: return
        val validIps = ips.mapNotNull(::normalizeIpLiteral).distinct()
        if (validIps.isEmpty()) return
        entries[cleanHost] = CachedHostResolution(cleanHost, validIps, nowMs)
    }

    fun seedFromUrl(url: String, ips: List<String>, nowMs: Long = System.currentTimeMillis()) {
        val host = extractHostFromUrl(url) ?: return
        seed(host, ips, nowMs)
    }

    /**
     * Resolves [host] via [resolver] and caches the resulting IPs. If [host] is already an IP
     * literal, returns it directly without invoking DNS.
     */
    fun refresh(host: String, nowMs: Long = System.currentTimeMillis()): List<String> {
        val cleanHost = normalizeHost(host) ?: return emptyList()
        normalizeIpLiteral(cleanHost)?.let { literal ->
            entries[cleanHost] = CachedHostResolution(cleanHost, listOf(literal), nowMs)
            return listOf(literal)
        }
        val resolved = runCatching { resolver(cleanHost) }
            .getOrDefault(emptyList())
            .mapNotNull(::normalizeIpLiteral)
            .distinct()
        if (resolved.isNotEmpty()) {
            entries[cleanHost] = CachedHostResolution(cleanHost, resolved, nowMs)
            return resolved
        }
        return getCachedIps(cleanHost, allowStale = true, nowMs = nowMs)
    }

    fun refreshUrl(url: String, nowMs: Long = System.currentTimeMillis()): List<String> {
        val host = extractHostFromUrl(url) ?: return emptyList()
        return refresh(host, nowMs)
    }

    /**
     * Returns cached IPs for [host] without performing any DNS lookup.
     * During kill-switch recovery, callers pass `allowStale = true` so recovery can still dial
     * the last-known control-plane IP even if the cache TTL elapsed while offline.
     */
    fun getCachedIps(
        host: String,
        allowStale: Boolean = true,
        nowMs: Long = System.currentTimeMillis(),
    ): List<String> {
        val cleanHost = normalizeHost(host) ?: return emptyList()
        normalizeIpLiteral(cleanHost)?.let { return listOf(it) }
        val entry = entries[cleanHost] ?: return emptyList()
        if (!allowStale && (nowMs - entry.resolvedAtMs) > ttlMs) return emptyList()
        return entry.ips
    }

    fun getCachedEndpointsForUrl(
        url: String,
        allowStale: Boolean = true,
        nowMs: Long = System.currentTimeMillis(),
    ): List<KillSwitchEndpoint> {
        val parsed = runCatching { URI.create(url.trim()) }.getOrNull() ?: return emptyList()
        val host = parsed.host?.takeIf { it.isNotBlank() } ?: return emptyList()
        val port = when {
            parsed.port in 1..65535 -> parsed.port
            parsed.scheme.equals("https", ignoreCase = true) -> 443
            parsed.scheme.equals("http", ignoreCase = true) -> 80
            else -> return emptyList()
        }
        return getCachedIps(host, allowStale = allowStale, nowMs = nowMs).map { ip ->
            KillSwitchEndpoint(ip = ip, port = port, protocol = KillSwitchProtocol.TCP)
        }
    }

    fun serialize(): String = buildJsonArray {
        for (entry in entries.values) {
            add(
                buildJsonObject {
                    put("host", entry.host)
                    put("resolvedAtMs", entry.resolvedAtMs)
                    put(
                        "ips",
                        buildJsonArray {
                            entry.ips.forEach { add(JsonPrimitive(it)) }
                        },
                    )
                },
            )
        }
    }.toString()

    fun loadSerialized(raw: String?) {
        if (raw.isNullOrBlank()) return
        runCatching {
            val arr = Json.parseToJsonElement(raw).jsonArray
            for (el in arr) {
                val obj = el.jsonObject
                val host = obj["host"]?.jsonPrimitive?.content ?: continue
                val resolvedAtMs = obj["resolvedAtMs"]?.jsonPrimitive?.longOrNull ?: 0L
                val ips = obj["ips"]?.jsonArray?.mapNotNull { it.jsonPrimitive.content } ?: continue
                seed(host, ips, resolvedAtMs)
            }
        }
    }

    companion object {
        const val DEFAULT_TTL_MS = 24L * 60L * 60L * 1000L

        fun extractHostFromUrl(url: String): String? =
            runCatching { URI.create(url.trim()).host?.trim()?.lowercase()?.takeIf { it.isNotEmpty() } }
                .getOrNull()

        fun normalizeHost(raw: String): String? =
            raw.trim().removePrefix("[").removeSuffix("]").lowercase().takeIf { it.isNotEmpty() }

        fun normalizeIpLiteral(raw: String): String? {
            val clean = raw.trim().removePrefix("[").removeSuffix("]")
            if (clean.isEmpty()) return null
            if (!isIpv4Literal(clean) && !isIpv6Literal(clean)) return null
            return runCatching {
                val bytes = parseIpBytes(clean) ?: return null
                InetAddress.getByAddress(bytes).hostAddress
            }.getOrNull()
        }

        fun isIpv4Literal(value: String): Boolean {
            val parts = value.split('.')
            if (parts.size != 4) return false
            return parts.all { part ->
                part.isNotEmpty() && part.length <= 3 && part.all { it.isDigit() } &&
                    (part.toIntOrNull()?.let { it in 0..255 } == true)
            }
        }

        fun isIpv6Literal(value: String): Boolean {
            if (!value.contains(':')) return false
            if (value.any { !it.isDigit() && it !in 'a'..'f' && it !in 'A'..'F' && it != ':' && it != '.' }) {
                return false
            }
            return runCatching {
                InetAddress.getByName(value) is Inet6Address
            }.getOrDefault(false)
        }

        /**
         * Parses an IPv4 or IPv6 literal to raw address bytes without invoking OS DNS.
         */
        fun parseIpBytes(literal: String): ByteArray? {
            val clean = literal.trim().removePrefix("[").removeSuffix("]")
            if (isIpv4Literal(clean)) {
                val parts = clean.split('.')
                return ByteArray(4) { i -> parts[i].toInt().toByte() }
            }
            if (isIpv6Literal(clean)) {
                return runCatching { InetAddress.getByName(clean).address }.getOrNull()
            }
            return null
        }

        /**
         * Creates an [InetAddress] bound to [ipLiteral] while preserving [sniHost] as its
         * hostname so Java's TLS stack sends the right SNI and verifies the server certificate
         * WITHOUT performing any DNS lookup.
         */
        fun inetAddressWithoutDns(sniHost: String, ipLiteral: String): InetAddress {
            val bytes = parseIpBytes(ipLiteral)
                ?: throw IllegalArgumentException("Not a valid IP literal: $ipLiteral")
            return InetAddress.getByAddress(sniHost, bytes)
        }

        private fun defaultResolveHost(host: String): List<String> {
            val all = InetAddress.getAllByName(host)
            // Prefer IPv4 first for broad NAT/network compatibility, keeping IPv6 as fallback.
            val v4 = all.filterIsInstance<Inet4Address>().mapNotNull { it.hostAddress }
            val v6 = all.filterIsInstance<Inet6Address>().mapNotNull { it.hostAddress }
            return (v4 + v6).distinct()
        }
    }
}

/**
 * SSLSocketFactory that connects to a pre-resolved IP literal without issuing any OS DNS query,
 * optionally invokes [protectSocket] (e.g. Android `VpnService.protect`) BEFORE connect so the
 * socket bypasses a blackholed kill-switch TUN, sets TLS SNI to [sniHost], and verifies the TLS
 * peer certificate against [sniHost].
 */
class PinnedIpTlsSocketFactory(
    private val sniHost: String,
    private val ipLiteral: String,
    private val connectTimeoutMs: Int = 12_000,
    private val protectSocket: ((Socket) -> Boolean)? = null,
    private val delegate: SSLSocketFactory = SSLSocketFactory.getDefault() as SSLSocketFactory,
) : SSLSocketFactory() {

    override fun getDefaultCipherSuites(): Array<String> = delegate.defaultCipherSuites

    override fun getSupportedCipherSuites(): Array<String> = delegate.supportedCipherSuites

    override fun createSocket(): Socket = wrapAndConnect(null)

    override fun createSocket(s: Socket, host: String, port: Int, autoClose: Boolean): Socket {
        protectSocket?.invoke(s)
        val ssl = delegate.createSocket(s, sniHost, port, autoClose) as SSLSocket
        configureAndVerify(ssl)
        return ssl
    }

    override fun createSocket(host: String, port: Int): Socket = wrapAndConnect(port)

    override fun createSocket(host: String, port: Int, localHost: InetAddress?, localPort: Int): Socket =
        wrapAndConnect(port, localHost, localPort)

    override fun createSocket(host: InetAddress, port: Int): Socket = wrapAndConnect(port)

    override fun createSocket(address: InetAddress, port: Int, localAddress: InetAddress?, localPort: Int): Socket =
        wrapAndConnect(port, localAddress, localPort)

    private fun wrapAndConnect(
        port: Int?,
        localAddress: InetAddress? = null,
        localPort: Int = 0,
    ): Socket {
        val targetAddr = ControlPlaneAddressCache.inetAddressWithoutDns(sniHost, ipLiteral)
        if (port == null) {
            return ProtectedDirectSocket(targetAddr, sniHost, connectTimeoutMs, protectSocket, delegate)
        }
        val raw = Socket()
        try {
            if (localAddress != null) {
                raw.bind(InetSocketAddress(localAddress, localPort))
            }
            if (protectSocket != null && !protectSocket.invoke(raw)) {
                throw IOException("Failed to protect control-plane recovery socket")
            }
            raw.connect(InetSocketAddress(targetAddr, port), connectTimeoutMs)
            val ssl = delegate.createSocket(raw, sniHost, port, true) as SSLSocket
            configureAndVerify(ssl)
            return ssl
        } catch (err: Exception) {
            runCatching { raw.close() }
            throw err
        }
    }

    private fun configureAndVerify(ssl: SSLSocket) {
        configureAndVerifyTlsSocket(ssl, sniHost)
    }

    companion object {
        /**
         * Opens a raw TCP socket, invokes [protectSocket] BEFORE `connect()` (required by
         * Android `VpnService.protect`), connects directly to [ipLiteral]:[port] without emitting
         * any OS DNS query, upgrades to TLS with SNI=[sniHost], and verifies the certificate
         * hostname against [sniHost].
         */
        fun openPinnedTlsSocket(
            sniHost: String,
            ipLiteral: String,
            port: Int,
            connectTimeoutMs: Int = 12_000,
            protectSocket: ((Socket) -> Boolean)? = null,
            delegate: SSLSocketFactory = SSLSocketFactory.getDefault() as SSLSocketFactory,
        ): SSLSocket {
            val targetAddr = ControlPlaneAddressCache.inetAddressWithoutDns(sniHost, ipLiteral)
            val raw = Socket()
            try {
                if (protectSocket != null && !protectSocket.invoke(raw)) {
                    throw IOException("Failed to protect control-plane recovery socket")
                }
                raw.connect(InetSocketAddress(targetAddr, port), connectTimeoutMs)
                val ssl = delegate.createSocket(raw, sniHost, port, true) as SSLSocket
                configureAndVerifyTlsSocket(ssl, sniHost)
                return ssl
            } catch (err: Exception) {
                runCatching { raw.close() }
                throw err
            }
        }

        private fun configureAndVerifyTlsSocket(ssl: SSLSocket, sniHost: String) {
            if (!ControlPlaneAddressCache.isIpv4Literal(sniHost) && !ControlPlaneAddressCache.isIpv6Literal(sniHost)) {
                val params = ssl.sslParameters
                params.serverNames = listOf(SNIHostName(sniHost))
                params.endpointIdentificationAlgorithm = "HTTPS"
                ssl.sslParameters = params
            }
            ssl.startHandshake()
            if (!HttpsURLConnection.getDefaultHostnameVerifier().verify(sniHost, ssl.session)) {
                runCatching { ssl.close() }
                throw SSLException("TLS hostname verification failed for $sniHost")
            }
        }
    }
}

private class ProtectedDirectSocket(
    private val targetAddress: InetAddress,
    private val sniHost: String,
    private val defaultTimeoutMs: Int,
    private val protectSocket: ((Socket) -> Boolean)?,
    private val delegate: SSLSocketFactory,
) : Socket() {
    override fun connect(endpoint: java.net.SocketAddress?, timeout: Int) {
        val port = (endpoint as? InetSocketAddress)?.port
            ?: throw IOException("Unsupported socket address: $endpoint")
        if (protectSocket != null && !protectSocket.invoke(this)) {
            throw IOException("Failed to protect socket before connect")
        }
        val effectiveTimeout = if (timeout > 0) timeout else defaultTimeoutMs
        super.connect(InetSocketAddress(targetAddress, port), effectiveTimeout)
    }
}

/**
 * Plain TCP socket helper used for HTTP-only dev/local test endpoints under a blackhole TUN,
 * dialing [ipLiteral] directly without OS DNS and optionally invoking [protectSocket].
 */
fun openPinnedPlainSocket(
    host: String,
    ipLiteral: String,
    port: Int,
    connectTimeoutMs: Int = 12_000,
    protectSocket: ((Socket) -> Boolean)? = null,
): Socket {
    val targetAddr = ControlPlaneAddressCache.inetAddressWithoutDns(host, ipLiteral)
    val socket = Socket()
    try {
        if (protectSocket != null && !protectSocket.invoke(socket)) {
            throw IOException("Failed to protect recovery socket")
        }
        socket.connect(InetSocketAddress(targetAddr, port), connectTimeoutMs)
        return socket
    } catch (err: Exception) {
        runCatching { socket.close() }
        throw err
    }
}
