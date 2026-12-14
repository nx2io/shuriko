package dev.shuriko.vpn.core.network

import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.connect.PinnedIpTlsSocketFactory
import dev.shuriko.vpn.connect.openPinnedPlainSocket
import dev.shuriko.vpn.core.tunnel.ShurikoVpnService
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.Socket
import java.net.URI
import java.net.URL
import java.nio.charset.StandardCharsets
import javax.net.ssl.HttpsURLConnection

data class ApiResult(val status: Int, val body: String)

class ControlApi(
    private val base: String,
    val addressCache: ControlPlaneAddressCache = ControlPlaneAddressCache(),
    private val protectSocketProvider: () -> ((Socket) -> Boolean)? = ShurikoVpnService::activeProtectCallback,
    private val isKillSwitchLockdownActive: () -> Boolean = ShurikoVpnService::isBlackholeLockdownActive,
) {
    var session: String? = null
    var appCheck: String? = null
    var deviceId: String? = null

    fun prewarmAddressCache() {
        addressCache.refreshUrl(base)
    }

    fun post(path: String, json: String, forceProtectedRecovery: Boolean = false): ApiResult =
        exchange("POST", path, json, forceProtectedRecovery)

    fun get(path: String, forceProtectedRecovery: Boolean = false): ApiResult =
        exchange("GET", path, null, forceProtectedRecovery)

    fun delete(path: String, json: String? = null, forceProtectedRecovery: Boolean = false): ApiResult =
        exchange("DELETE", path, json, forceProtectedRecovery)

    private fun exchange(
        method: String,
        path: String,
        json: String?,
        forceProtectedRecovery: Boolean,
    ): ApiResult {
        val fullUrl = base.trimEnd('/') + path
        val protectFn = protectSocketProvider()
        val useProtectedPinnedIp = (forceProtectedRecovery || isKillSwitchLockdownActive()) && protectFn != null

        if (useProtectedPinnedIp) {
            return exchangeProtectedPinnedIp(fullUrl, method, json, protectFn!!)
        }

        val normalResult = exchangeStandard(fullUrl, method, json)
        if (normalResult.status > 0) {
            // Keep cached control-plane IPs warm while connected so future expired-spare
            // recovery under a blackhole kill switch requires zero DNS lookups.
            val host = ControlPlaneAddressCache.extractHostFromUrl(base)
            if (host != null && addressCache.getCachedIps(host, allowStale = false).isEmpty()) {
                runCatching { addressCache.refresh(host) }
            }
            return normalResult
        }

        // If the standard route failed while the VpnService is active (e.g., stale tunnel
        // blackholing traffic before lockdown flips), retry exclusively to the cached
        // control-plane IP over a protected socket with zero OS DNS queries.
        if (protectFn != null) {
            val cachedHost = ControlPlaneAddressCache.extractHostFromUrl(fullUrl)
            if (cachedHost != null && addressCache.getCachedIps(cachedHost, allowStale = true).isNotEmpty()) {
                return exchangeProtectedPinnedIp(fullUrl, method, json, protectFn)
            }
        }
        return normalResult
    }

    private fun exchangeStandard(fullUrl: String, method: String, json: String?): ApiResult {
        val connection = try {
            URL(fullUrl).openConnection() as HttpURLConnection
        } catch (_: IOException) {
            return ApiResult(0, "")
        }
        return try {
            connection.requestMethod = method
            connection.connectTimeout = 15_000
            connection.readTimeout = 20_000
            applyHeaders(connection)
            if (json != null) {
                connection.doOutput = true
                connection.setRequestProperty("content-type", "application/json")
                connection.outputStream.use { it.write(json.toByteArray(StandardCharsets.UTF_8)) }
            }
            val status = connection.responseCode
            val stream = if (status >= 400) connection.errorStream else connection.inputStream
            val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
            ApiResult(status, body)
        } catch (_: IOException) {
            ApiResult(0, "")
        } finally {
            connection.disconnect()
        }
    }

    /**
     * Connects exclusively to a pre-cached control-plane IP literal via [protectSocket]
     * (`VpnService.protect`) with TLS SNI + strict hostname verification, emitting ZERO OS DNS
     * queries while the blackhole TUN blocks all other device traffic and DNS.
     */
    private fun exchangeProtectedPinnedIp(
        fullUrl: String,
        method: String,
        json: String?,
        protectSocket: (Socket) -> Boolean,
    ): ApiResult {
        val uri = runCatching { URI.create(fullUrl) }.getOrNull() ?: return ApiResult(0, "")
        val host = uri.host?.takeIf { it.isNotBlank() } ?: return ApiResult(0, "")
        val isHttps = uri.scheme.equals("https", ignoreCase = true)
        val port = when {
            uri.port in 1..65535 -> uri.port
            isHttps -> 443
            else -> 80
        }
        val cachedIps = addressCache.getCachedIps(host, allowStale = true)
        if (cachedIps.isEmpty()) {
            // Fail closed: never invoke OS DNS while blackhole kill switch is engaged.
            return ApiResult(0, "")
        }

        for (ip in cachedIps) {
            val result = exchangeProtectedRawHttp(
                uri = uri,
                host = host,
                ipLiteral = ip,
                port = port,
                isHttps = isHttps,
                method = method,
                json = json,
                protectSocket = protectSocket,
            )
            if (result.status > 0) return result
        }
        return ApiResult(0, "")
    }

    private fun exchangeProtectedRawHttp(
        uri: URI,
        host: String,
        ipLiteral: String,
        port: Int,
        isHttps: Boolean,
        method: String,
        json: String?,
        protectSocket: (Socket) -> Boolean,
    ): ApiResult {
        val rawPath = buildString {
            append(uri.rawPath?.takeIf { it.isNotEmpty() } ?: "/")
            uri.rawQuery?.takeIf { it.isNotEmpty() }?.let { append("?").append(it) }
        }
        val bodyBytes = json?.toByteArray(StandardCharsets.UTF_8) ?: ByteArray(0)
        val defaultPort = if (isHttps) 443 else 80
        val hostHeader = if (port == defaultPort) host else "$host:$port"
        val headers = buildString {
            append("$method $rawPath HTTP/1.1\r\n")
            append("Host: $hostHeader\r\n")
            append("Accept: application/json\r\n")
            append("X-Client-Platform: android\r\n")
            session?.let { append("Authorization: Bearer $it\r\n") }
            appCheck?.let { append("X-Firebase-AppCheck: $it\r\n") }
            deviceId?.takeIf { it.isNotBlank() }?.let { append("X-Device-Id: $it\r\n") }
            if (json != null) {
                append("Content-Type: application/json\r\n")
                append("Content-Length: ${bodyBytes.size}\r\n")
            }
            append("Connection: close\r\n\r\n")
        }
        return try {
            val socket = if (isHttps) {
                PinnedIpTlsSocketFactory.openPinnedTlsSocket(
                    sniHost = host,
                    ipLiteral = ipLiteral,
                    port = port,
                    connectTimeoutMs = 12_000,
                    protectSocket = protectSocket,
                )
            } else {
                openPinnedPlainSocket(
                    host = host,
                    ipLiteral = ipLiteral,
                    port = port,
                    connectTimeoutMs = 12_000,
                    protectSocket = protectSocket,
                )
            }
            socket.use { conn ->
                conn.soTimeout = 18_000
                conn.getOutputStream().apply {
                    write(headers.toByteArray(StandardCharsets.ISO_8859_1))
                    if (bodyBytes.isNotEmpty()) write(bodyBytes)
                    flush()
                }
                parseRawHttpResponse(BufferedInputStream(conn.getInputStream()))
            }
        } catch (_: IOException) {
            ApiResult(0, "")
        }
    }

    private fun applyHeaders(connection: HttpURLConnection) {
        connection.setRequestProperty("accept", "application/json")
        connection.setRequestProperty("X-Client-Platform", "android")
        session?.let { connection.setRequestProperty("authorization", "Bearer $it") }
        appCheck?.let { connection.setRequestProperty("X-Firebase-AppCheck", it) }
        deviceId?.takeIf { it.isNotBlank() }?.let { connection.setRequestProperty("X-Device-Id", it) }
    }

    companion object {
        internal fun parseRawHttpResponse(input: BufferedInputStream): ApiResult {
            val raw = ByteArrayOutputStream()
            val buf = ByteArray(4096)
            while (true) {
                val n = input.read(buf)
                if (n < 0) break
                raw.write(buf, 0, n)
            }
            val text = raw.toString(StandardCharsets.UTF_8.name())
            val sep = text.indexOf("\r\n\r\n")
            if (sep < 0) return ApiResult(0, "")
            val head = text.substring(0, sep)
            val statusLine = head.lineSequence().firstOrNull() ?: return ApiResult(0, "")
            val status = statusLine.split(' ').getOrNull(1)?.toIntOrNull() ?: return ApiResult(0, "")
            val rawBody = text.substring(sep + 4)
            val isChunked = head.lineSequence().any {
                it.startsWith("Transfer-Encoding:", ignoreCase = true) && it.contains("chunked", ignoreCase = true)
            }
            val body = if (isChunked) decodeChunked(rawBody) else rawBody
            return ApiResult(status, body)
        }

        private fun decodeChunked(raw: String): String {
            val out = StringBuilder()
            var idx = 0
            while (idx < raw.length) {
                val lineEnd = raw.indexOf("\r\n", idx)
                if (lineEnd < 0) break
                val sizeHex = raw.substring(idx, lineEnd).substringBefore(';').trim()
                val size = sizeHex.toIntOrNull(16) ?: break
                if (size == 0) break
                val start = lineEnd + 2
                val end = (start + size).coerceAtMost(raw.length)
                out.append(raw, start, end)
                idx = end + 2
            }
            return out.toString()
        }
    }
}
