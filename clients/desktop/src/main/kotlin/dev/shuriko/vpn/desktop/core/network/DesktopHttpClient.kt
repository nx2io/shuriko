package dev.shuriko.vpn.desktop.core.network

import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.connect.PinnedIpTlsSocketFactory
import dev.shuriko.vpn.connect.openPinnedPlainSocket
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.nio.charset.StandardCharsets
import javax.net.ssl.HttpsURLConnection

data class DesktopHttpResponse(
    val status: Int,
    val body: String,
)

/**
 * Shared lightweight HTTP JSON transport for control-plane and node-agent requests.
 * Injects `X-Client-Platform: desktop`, `X-Device-Id`, and optional `Authorization: Bearer`.
 *
 * When [pinnedIpMode] is enabled (during kill-switch expired-spare token recovery while OS
 * DNS is blocked), dials ONLY pre-cached IP literals directly with TLS SNI + certificate
 * verification, emitting ZERO OS DNS queries.
 */
class DesktopHttpClient(
    val apiBase: String,
    private val settingsStore: DesktopSettingsStore,
    val addressCache: ControlPlaneAddressCache = ControlPlaneAddressCache(),
) {
    init {
        addressCache.loadSerialized(settingsStore.cachedHostIpsJson)
    }

    fun prewarmHost(url: String): List<String> {
        val ips = addressCache.refreshUrl(url)
        if (ips.isNotEmpty()) {
            settingsStore.cachedHostIpsJson = addressCache.serialize()
        }
        return ips
    }

    fun get(path: String, includeAuth: Boolean = true, pinnedIpMode: Boolean = false): DesktopHttpResponse =
        exchangeUrl(apiBase.trimEnd('/') + path, "GET", null, includeAuth = includeAuth, pinnedIpMode = pinnedIpMode)

    fun post(path: String, json: String, includeAuth: Boolean = true, pinnedIpMode: Boolean = false): DesktopHttpResponse =
        exchangeUrl(apiBase.trimEnd('/') + path, "POST", json, includeAuth = includeAuth, pinnedIpMode = pinnedIpMode)

    fun delete(path: String, json: String? = null, includeAuth: Boolean = true): DesktopHttpResponse =
        exchangeUrl(apiBase.trimEnd('/') + path, "DELETE", json, includeAuth = includeAuth, pinnedIpMode = false)

    fun exchangeUrl(
        url: String,
        method: String,
        json: String?,
        includeAuth: Boolean,
        pinnedIpMode: Boolean = false,
    ): DesktopHttpResponse {
        if (pinnedIpMode) {
            return exchangePinnedIp(url, method, json, includeAuth)
        }
        val conn = try {
            URI.create(url).toURL().openConnection() as HttpURLConnection
        } catch (_: Exception) {
            return DesktopHttpResponse(0, "")
        }
        return try {
            conn.requestMethod = method
            conn.connectTimeout = 15_000
            conn.readTimeout = 20_000
            applyHeaders(conn, includeAuth)
            if (json != null) {
                conn.doOutput = true
                conn.setRequestProperty("content-type", "application/json")
                conn.outputStream.use { it.write(json.toByteArray(StandardCharsets.UTF_8)) }
            }
            val status = conn.responseCode
            val stream = if (status >= 400) conn.errorStream else conn.inputStream
            val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
            if (status > 0) {
                val host = ControlPlaneAddressCache.extractHostFromUrl(url)
                if (host != null && addressCache.getCachedIps(host, allowStale = false).isEmpty()) {
                    runCatching { prewarmHost(url) }
                }
            }
            DesktopHttpResponse(status, body)
        } catch (_: IOException) {
            DesktopHttpResponse(0, "")
        } finally {
            conn.disconnect()
        }
    }

    private fun exchangePinnedIp(
        url: String,
        method: String,
        json: String?,
        includeAuth: Boolean,
    ): DesktopHttpResponse {
        val uri = runCatching { URI.create(url) }.getOrNull() ?: return DesktopHttpResponse(0, "")
        val host = uri.host?.takeIf { it.isNotBlank() } ?: return DesktopHttpResponse(0, "")
        val isHttps = uri.scheme.equals("https", ignoreCase = true)
        val port = when {
            uri.port in 1..65535 -> uri.port
            isHttps -> 443
            else -> 80
        }
        val cachedIps = addressCache.getCachedIps(host, allowStale = true)
        if (cachedIps.isEmpty()) {
            // Fail closed: never invoke OS DNS while kill switch is blocking DNS.
            return DesktopHttpResponse(0, "")
        }
        for (ip in cachedIps) {
            val res = exchangePinnedRawHttp(
                uri = uri,
                host = host,
                ipLiteral = ip,
                port = port,
                isHttps = isHttps,
                method = method,
                json = json,
                includeAuth = includeAuth,
            )
            if (res.status > 0) return res
        }
        return DesktopHttpResponse(0, "")
    }

    private fun exchangePinnedRawHttp(
        uri: URI,
        host: String,
        ipLiteral: String,
        port: Int,
        isHttps: Boolean,
        method: String,
        json: String?,
        includeAuth: Boolean,
    ): DesktopHttpResponse {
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
            append("X-Client-Platform: desktop\r\n")
            append("X-Device-Id: ${settingsStore.deviceId}\r\n")
            if (includeAuth) {
                settingsStore.sessionToken?.let { append("Authorization: Bearer $it\r\n") }
            }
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
                )
            } else {
                openPinnedPlainSocket(host = host, ipLiteral = ipLiteral, port = port, connectTimeoutMs = 12_000)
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
            DesktopHttpResponse(0, "")
        }
    }

    private fun applyHeaders(conn: HttpURLConnection, includeAuth: Boolean) {
        conn.setRequestProperty("accept", "application/json")
        conn.setRequestProperty("X-Client-Platform", "desktop")
        conn.setRequestProperty("X-Device-Id", settingsStore.deviceId)
        if (includeAuth) {
            settingsStore.sessionToken?.let { conn.setRequestProperty("authorization", "Bearer $it") }
        }
    }

    companion object {
        private fun parseRawHttpResponse(input: BufferedInputStream): DesktopHttpResponse {
            val raw = ByteArrayOutputStream()
            val buf = ByteArray(4096)
            while (true) {
                val n = input.read(buf)
                if (n < 0) break
                raw.write(buf, 0, n)
            }
            val text = raw.toString(StandardCharsets.UTF_8.name())
            val sep = text.indexOf("\r\n\r\n")
            if (sep < 0) return DesktopHttpResponse(0, "")
            val head = text.substring(0, sep)
            val statusLine = head.lineSequence().firstOrNull() ?: return DesktopHttpResponse(0, "")
            val status = statusLine.split(' ').getOrNull(1)?.toIntOrNull() ?: return DesktopHttpResponse(0, "")
            val rawBody = text.substring(sep + 4)
            val isChunked = head.lineSequence().any {
                it.startsWith("Transfer-Encoding:", ignoreCase = true) && it.contains("chunked", ignoreCase = true)
            }
            val body = if (isChunked) decodeChunked(rawBody) else rawBody
            return DesktopHttpResponse(status, body)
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

        fun extractJsonString(json: String, key: String): String? {
            val regex = Regex(""""$key"\s*:\s*"((?:\\.|[^"\\])*)"""")
            val raw = regex.find(json)?.groupValues?.get(1) ?: return null
            return unescapeJsonString(raw)
        }

        fun extractJsonBoolean(json: String, key: String): Boolean? {
            val regex = Regex(""""$key"\s*:\s*(true|false)\b""")
            return when (regex.find(json)?.groupValues?.get(1)) {
                "true" -> true
                "false" -> false
                else -> null
            }
        }

        fun escapeJson(value: String): String =
            value.replace("\\", "\\\\").replace("\"", "\\\"")

        private fun unescapeJsonString(raw: String): String {
            if (!raw.contains('\\')) return raw
            val sb = StringBuilder(raw.length)
            var i = 0
            while (i < raw.length) {
                val c = raw[i]
                if (c == '\\' && i + 1 < raw.length) {
                    when (val next = raw[i + 1]) {
                        '"' -> { sb.append('"'); i += 2 }
                        '\\' -> { sb.append('\\'); i += 2 }
                        '/' -> { sb.append('/'); i += 2 }
                        'n' -> { sb.append('\n'); i += 2 }
                        'r' -> { sb.append('\r'); i += 2 }
                        't' -> { sb.append('\t'); i += 2 }
                        'u' -> {
                            if (i + 5 < raw.length) {
                                val codePoint = raw.substring(i + 2, i + 6).toIntOrNull(16)
                                if (codePoint != null) {
                                    sb.append(codePoint.toChar())
                                    i += 6
                                } else {
                                    sb.append(next)
                                    i += 2
                                }
                            } else {
                                sb.append(next)
                                i += 2
                            }
                        }
                        else -> { sb.append(next); i += 2 }
                    }
                } else {
                    sb.append(c)
                    i++
                }
            }
            return sb.toString()
        }
    }
}
