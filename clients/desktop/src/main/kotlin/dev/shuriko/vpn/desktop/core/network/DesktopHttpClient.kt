package dev.shuriko.vpn.desktop.core.network

import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI

data class DesktopHttpResponse(
    val status: Int,
    val body: String,
)

/**
 * Shared lightweight HTTP JSON transport for control-plane and node-agent requests.
 * Injects `X-Client-Platform: desktop`, `X-Device-Id`, and optional `Authorization: Bearer`.
 */
class DesktopHttpClient(
    val apiBase: String,
    private val settingsStore: DesktopSettingsStore,
) {
    fun get(path: String, includeAuth: Boolean = true): DesktopHttpResponse =
        exchangeUrl(apiBase.trimEnd('/') + path, "GET", null, includeAuth = includeAuth)

    fun post(path: String, json: String, includeAuth: Boolean = true): DesktopHttpResponse =
        exchangeUrl(apiBase.trimEnd('/') + path, "POST", json, includeAuth = includeAuth)

    fun delete(path: String, json: String? = null, includeAuth: Boolean = true): DesktopHttpResponse =
        exchangeUrl(apiBase.trimEnd('/') + path, "DELETE", json, includeAuth = includeAuth)

    fun exchangeUrl(
        url: String,
        method: String,
        json: String?,
        includeAuth: Boolean,
    ): DesktopHttpResponse {
        val conn = try {
            URI.create(url).toURL().openConnection() as HttpURLConnection
        } catch (_: Exception) {
            return DesktopHttpResponse(0, "")
        }
        return try {
            conn.requestMethod = method
            conn.connectTimeout = 15_000
            conn.readTimeout = 20_000
            conn.setRequestProperty("accept", "application/json")
            conn.setRequestProperty("X-Client-Platform", "desktop")
            conn.setRequestProperty("X-Device-Id", settingsStore.deviceId)
            if (includeAuth) {
                settingsStore.sessionToken?.let { conn.setRequestProperty("authorization", "Bearer $it") }
            }
            if (json != null) {
                conn.doOutput = true
                conn.setRequestProperty("content-type", "application/json")
                conn.outputStream.use { it.write(json.toByteArray()) }
            }
            val status = conn.responseCode
            val stream = if (status >= 400) conn.errorStream else conn.inputStream
            val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
            DesktopHttpResponse(status, body)
        } catch (_: IOException) {
            DesktopHttpResponse(0, "")
        } finally {
            conn.disconnect()
        }
    }

    companion object {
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
