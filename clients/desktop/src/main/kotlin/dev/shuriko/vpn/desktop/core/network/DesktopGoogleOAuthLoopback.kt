package dev.shuriko.vpn.desktop.core.network

import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull

enum class DesktopGoogleOAuthPurpose(val apiValue: String) {
    LOGIN("login"),
    UPGRADE("upgrade"),
    DELETE("delete"),
}

sealed interface DesktopGoogleCallbackOutcome {
    data class Success(val handoffCode: String) : DesktopGoogleCallbackOutcome
    data object Cancelled : DesktopGoogleCallbackOutcome
    data object TimedOut : DesktopGoogleCallbackOutcome
    data class Failed(val errorCode: String) : DesktopGoogleCallbackOutcome
}

data class DesktopGooglePkceChallenge(
    val codeVerifier: String,
    val codeChallenge: String,
    val clientState: String,
)

object DesktopGooglePkce {
    private val secureRandom = SecureRandom()
    private val base64Url = Base64.getUrlEncoder().withoutPadding()

    fun generate(): DesktopGooglePkceChallenge {
        val verifier = randomBase64Url(32)
        val challenge = sha256Base64Url(verifier)
        val clientState = randomBase64Url(24)
        return DesktopGooglePkceChallenge(
            codeVerifier = verifier,
            codeChallenge = challenge,
            clientState = clientState,
        )
    }

    fun sha256Base64Url(value: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(StandardCharsets.UTF_8))
        return base64Url.encodeToString(digest)
    }

    private fun randomBase64Url(numBytes: Int): String {
        val bytes = ByteArray(numBytes)
        secureRandom.nextBytes(bytes)
        return base64Url.encodeToString(bytes)
    }
}

interface DesktopOAuthLoopbackListener : AutoCloseable {
    val port: Int
    suspend fun awaitCallback(timeoutMs: Long = DEFAULT_TIMEOUT_MS): DesktopGoogleCallbackOutcome

    companion object {
        const val DEFAULT_TIMEOUT_MS: Long = 5 * 60 * 1000L
    }
}

/**
 * Ephemeral IPv4 loopback (`127.0.0.1:0`) HTTP/1.1 listener built strictly on `java.base`
 * [ServerSocket] (no optional `jdk.httpserver` module dependency) for receiving backend-brokered
 * Google OAuth handoff redirects from the user's system browser.
 */
class JvmDesktopOAuthLoopbackListener(
    private val expectedState: String,
    private val purpose: DesktopGoogleOAuthPurpose,
) : DesktopOAuthLoopbackListener {
    private val resultDeferred = CompletableDeferred<DesktopGoogleCallbackOutcome>()
    private val closed = AtomicBoolean(false)
    private val workerPool = Executors.newFixedThreadPool(4) { runnable ->
        Thread(runnable, "shuriko-google-oauth-worker").apply { isDaemon = true }
    }
    private val serverSocket: ServerSocket = ServerSocket(
        0,
        16,
        InetAddress.getByName("127.0.0.1"),
    )
    private val acceptThread: Thread = Thread(
        { acceptLoop() },
        "shuriko-google-oauth-loopback",
    ).apply {
        isDaemon = true
        start()
    }

    override val port: Int
        get() = serverSocket.localPort

    override suspend fun awaitCallback(timeoutMs: Long): DesktopGoogleCallbackOutcome {
        return try {
            withTimeoutOrNull(timeoutMs) {
                resultDeferred.await()
            } ?: DesktopGoogleCallbackOutcome.TimedOut
        } catch (ce: CancellationException) {
            close()
            throw ce
        } finally {
            close()
        }
    }

    override fun close() {
        if (closed.compareAndSet(false, true)) {
            runCatching { serverSocket.close() }
            runCatching { workerPool.shutdownNow() }
            if (!resultDeferred.isCompleted) {
                resultDeferred.complete(DesktopGoogleCallbackOutcome.Cancelled)
            }
        }
    }

    private fun acceptLoop() {
        while (!closed.get() && !resultDeferred.isCompleted) {
            val socket = try {
                serverSocket.accept()
            } catch (_: SocketException) {
                break
            } catch (_: Exception) {
                if (closed.get()) break else continue
            }
            try {
                workerPool.execute { handleConnection(socket) }
            } catch (_: Exception) {
                runCatching { socket.close() }
            }
        }
    }

    private fun handleConnection(socket: Socket) {
        val outcome: DesktopGoogleCallbackOutcome? = try {
            socket.use { conn ->
                conn.soTimeout = 5_000
                val reader = BufferedReader(InputStreamReader(conn.getInputStream(), StandardCharsets.ISO_8859_1))
                val requestLine = reader.readLine()?.trim() ?: return@use null
                if (requestLine.length > MAX_REQUEST_LINE_LENGTH) {
                    sendStatusOnly(conn, 414, "URI Too Long")
                    return@use null
                }
                // Drain request headers (bounded) before writing response
                var headerCount = 0
                while (headerCount < MAX_HEADER_LINES) {
                    val line = reader.readLine() ?: break
                    if (line.isEmpty()) break
                    headerCount++
                }

                val parts = requestLine.split(' ')
                if (parts.size < 2) {
                    sendStatusOnly(conn, 400, "Bad Request")
                    return@use null
                }
                val method = parts[0]
                val target = parts[1]
                val queryIdx = target.indexOf('?')
                val path = if (queryIdx >= 0) target.substring(0, queryIdx) else target
                val rawQuery = if (queryIdx >= 0) target.substring(queryIdx + 1) else null

                if (path != "/callback") {
                    sendStatusOnly(conn, 404, "Not Found")
                    return@use null
                }

                if (!method.equals("GET", ignoreCase = true)) {
                    sendStaticHtml(
                        socket = conn,
                        status = 405,
                        reason = "Method Not Allowed",
                        title = "Method Not Allowed",
                        message = "Please return to Shuriko VPN and try again.",
                        accent = Accent.ERROR,
                    )
                    return@use null
                }

                val params = parseQueryParams(rawQuery)
                val state = params["state"].orEmpty()
                val code = params["code"].orEmpty()
                val error = params["error"].orEmpty()

                val stateMatches = MessageDigest.isEqual(
                    state.toByteArray(StandardCharsets.UTF_8),
                    expectedState.toByteArray(StandardCharsets.UTF_8),
                )
                if (!stateMatches) {
                    sendStaticHtml(
                        socket = conn,
                        status = 400,
                        reason = "Bad Request",
                        title = "Sign-In Session Mismatch",
                        message = "This browser callback does not match the active Shuriko VPN session. You can close this tab.",
                        accent = Accent.ERROR,
                    )
                    return@use null
                }

                when {
                    error == "cancelled" -> {
                        sendStaticHtml(
                            socket = conn,
                            status = 200,
                            reason = "OK",
                            title = "Sign-In Cancelled",
                            message = "You cancelled Google authentication. You can close this tab and return to Shuriko VPN.",
                            accent = Accent.ERROR,
                        )
                        DesktopGoogleCallbackOutcome.Cancelled
                    }

                    error.isNotBlank() -> {
                        sendStaticHtml(
                            socket = conn,
                            status = 200,
                            reason = "OK",
                            title = "Authentication Failed",
                            message = "Google authentication could not be completed. Return to Shuriko VPN to try again.",
                            accent = Accent.ERROR,
                        )
                        DesktopGoogleCallbackOutcome.Failed(error)
                    }

                    code.isNotBlank() -> {
                        val (title, body) = when (purpose) {
                            DesktopGoogleOAuthPurpose.LOGIN ->
                                "Signed In to Shuriko VPN" to "Google authentication succeeded. You can close this tab and return to Shuriko VPN."
                            DesktopGoogleOAuthPurpose.UPGRADE ->
                                "Google Account Linked" to "Your guest session is being upgraded in Shuriko VPN. You can close this tab."
                            DesktopGoogleOAuthPurpose.DELETE ->
                                "Verification Complete" to "Google verification succeeded. Return to Shuriko VPN to finish account deletion."
                        }
                        sendStaticHtml(
                            socket = conn,
                            status = 200,
                            reason = "OK",
                            title = title,
                            message = body,
                            accent = Accent.SUCCESS,
                        )
                        DesktopGoogleCallbackOutcome.Success(code)
                    }

                    else -> {
                        sendStaticHtml(
                            socket = conn,
                            status = 400,
                            reason = "Bad Request",
                            title = "Authentication Incomplete",
                            message = "No authorization result was received. Return to Shuriko VPN and try again.",
                            accent = Accent.ERROR,
                        )
                        DesktopGoogleCallbackOutcome.Failed("missing_code")
                    }
                }
            }
        } catch (_: Exception) {
            runCatching { socket.close() }
            null
        }
        if (outcome != null) {
            resultDeferred.complete(outcome)
        }
    }

    private enum class Accent { SUCCESS, ERROR }

    private fun sendStatusOnly(socket: Socket, status: Int, reason: String) {
        val headers = buildString {
            append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n")
            append("Cache-Control: no-store\r\n")
            append("Content-Length: 0\r\n")
            append("Connection: close\r\n")
            append("\r\n")
        }.toByteArray(StandardCharsets.US_ASCII)
        val out = socket.getOutputStream()
        out.write(headers)
        out.flush()
    }

    private fun sendStaticHtml(
        socket: Socket,
        status: Int,
        reason: String,
        title: String,
        message: String,
        accent: Accent,
    ) {
        val accentDark = if (accent == Accent.SUCCESS) "#2ECC8A" else "#D4382A"
        val accentLight = if (accent == Accent.SUCCESS) "#15804D" else "#BF2D1F"
        val badgeGlyph = if (accent == Accent.SUCCESS) "✓" else "!"
        val html = """
            <!doctype html>
            <html lang="en">
            <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width,initial-scale=1" />
            <title>$title — Shuriko VPN</title>
            <style>
            :root{color-scheme:dark light;--bg:#0E0D0C;--card:#1B1816;--border:#332D28;--text:#F4EFE6;--muted:#948B7E;--accent:$accentDark;}
            @media (prefers-color-scheme:light){:root{--bg:#F5F1E8;--card:#FCFBF7;--border:#D3C9B6;--text:#1C1917;--muted:#6E665C;--accent:$accentLight;}}
            *{box-sizing:border-box}
            body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}
            .card{max-width:420px;width:100%;background:var(--card);border:1px solid var(--border);border-radius:18px;padding:30px 26px;text-align:center;}
            .seal{width:46px;height:46px;margin:0 auto 14px;border-radius:14px;border:1.5px solid var(--accent);display:grid;place-items:center;color:var(--accent);font-weight:700;font-size:20px;}
            .brand{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin-bottom:8px;font-weight:600;}
            h1{margin:0 0 10px;font-size:20px;line-height:1.3;}
            p{margin:0;color:var(--muted);font-size:14px;line-height:1.55;}
            </style>
            </head>
            <body>
            <main class="card">
            <div class="seal" aria-hidden="true">$badgeGlyph</div>
            <div class="brand">Shuriko VPN</div>
            <h1>$title</h1>
            <p>$message</p>
            </main>
            </body>
            </html>
        """.trimIndent()
        val bodyBytes = html.toByteArray(StandardCharsets.UTF_8)
        val headerBytes = buildString {
            append("HTTP/1.1 ").append(status).append(' ').append(reason).append("\r\n")
            append("Content-Type: text/html; charset=utf-8\r\n")
            append("Content-Length: ").append(bodyBytes.size).append("\r\n")
            append("Cache-Control: no-store\r\n")
            append("X-Content-Type-Options: nosniff\r\n")
            append("Referrer-Policy: no-referrer\r\n")
            append("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\n")
            append("Connection: close\r\n")
            append("\r\n")
        }.toByteArray(StandardCharsets.US_ASCII)
        val out = socket.getOutputStream()
        out.write(headerBytes)
        out.write(bodyBytes)
        out.flush()
    }

    companion object {
        private const val MAX_REQUEST_LINE_LENGTH = 8_192
        private const val MAX_HEADER_LINES = 64

        internal fun parseQueryParams(rawQuery: String?): Map<String, String> {
            if (rawQuery.isNullOrBlank()) return emptyMap()
            val result = LinkedHashMap<String, String>()
            rawQuery.split('&').forEach { pair ->
                if (pair.isBlank()) return@forEach
                val idx = pair.indexOf('=')
                val rawKey = if (idx >= 0) pair.substring(0, idx) else pair
                val rawVal = if (idx >= 0) pair.substring(idx + 1) else ""
                val key = runCatching { URLDecoder.decode(rawKey, StandardCharsets.UTF_8) }.getOrDefault(rawKey)
                val value = runCatching { URLDecoder.decode(rawVal, StandardCharsets.UTF_8) }.getOrDefault(rawVal)
                if (key.isNotEmpty()) {
                    result[key] = value
                }
            }
            return result
        }
    }
}
