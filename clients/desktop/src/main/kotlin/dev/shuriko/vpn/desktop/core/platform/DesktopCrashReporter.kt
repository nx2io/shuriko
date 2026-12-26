package dev.shuriko.vpn.desktop.core.platform

import java.net.HttpURLConnection
import java.net.URI
import java.util.UUID
import kotlin.concurrent.thread

/**
 * Sends crash reports to Instatus while the user has crash reports turned on in Settings.
 *
 * A report holds exception class names, stack frames, the app version, and the OS name. Exception
 * messages are left out because they can name a server, address, or file path. Nothing is written
 * to disk, so turning the setting off leaves nothing behind.
 */
class DesktopCrashReporter(
    dsn: String?,
    private val appVersion: String?,
    private val osName: String,
    private val isEnabled: () -> Boolean,
    private val send: (endpoint: String, publicKey: String, body: String) -> Unit = ::postEnvelope,
) {
    private val target = parseDsn(dsn)
    private val sent = mutableSetOf<String>()

    fun install() {
        if (target == null) return
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { crashedThread, error ->
            // The app may exit right after this, so give the report a moment to leave.
            runCatching { report(error)?.join(SEND_WAIT_MS) }
            if (previous != null) {
                previous.uncaughtException(crashedThread, error)
            } else {
                System.err.print("Exception in thread \"${crashedThread.name}\" ")
                error.printStackTrace()
            }
        }
    }

    internal fun report(error: Throwable): Thread? {
        val (endpoint, publicKey) = target ?: return null
        if (!isEnabled()) return null
        val exceptions = describe(error)
        synchronized(sent) {
            if (sent.size >= MAX_REPORTS_PER_RUN || !sent.add(exceptions)) return null
        }
        val eventId = UUID.randomUUID().toString().replace("-", "")
        val release = appVersion?.takeIf(SAFE_TEXT::matches)?.let { "\"release\":\"$it\"," }.orEmpty()
        val os = osName.takeIf(SAFE_TEXT::matches) ?: "unknown"
        val event = "{\"event_id\":\"$eventId\",\"timestamp\":${System.currentTimeMillis() / 1000}," +
            "\"platform\":\"java\",\"level\":\"fatal\",$release" +
            "\"tags\":{\"service\":\"shuriko-desktop\",\"os\":\"$os\"}," +
            "\"exception\":{\"values\":$exceptions}}"
        val body = "{\"event_id\":\"$eventId\"}\n{\"type\":\"event\"}\n$event\n"
        return thread(name = "crash-report") {
            runCatching { send(endpoint, publicKey, body) }
        }
    }

    private fun describe(error: Throwable): String =
        generateSequence(error) { it.cause }
            .take(MAX_CAUSES)
            .toList()
            // Sentry's format lists the root cause and the oldest call first.
            .asReversed()
            .joinToString(",", "[", "]") { item ->
                val frames = item.stackTrace.take(MAX_FRAMES).asReversed().joinToString(",") { frame ->
                    "{\"module\":\"${safe(frame.className)}\",\"function\":\"${safe(frame.methodName)}\"," +
                        "\"filename\":\"${safe(frame.fileName.orEmpty())}\"," +
                        "\"lineno\":${frame.lineNumber.coerceAtLeast(0)}," +
                        "\"in_app\":${frame.className.startsWith("dev.shuriko.")}}"
                }
                "{\"type\":\"${safe(item.javaClass.name)}\",\"value\":\"Message not sent\"," +
                    "\"mechanism\":{\"type\":\"generic\",\"handled\":false}," +
                    "\"stacktrace\":{\"frames\":[$frames]}}"
            }

    private fun safe(name: String): String = name.replace(UNSAFE_NAME, "_").take(200)

    companion object {
        private const val SEND_WAIT_MS = 2_000L
        private const val MAX_REPORTS_PER_RUN = 10
        private const val MAX_CAUSES = 4
        private const val MAX_FRAMES = 40
        private const val TIMEOUT_MS = 5_000
        private val SAFE_TEXT = Regex("""[\w .-]{1,40}""")
        private val UNSAFE_NAME = Regex("""[^\w.$<>-]""")
        private val DSN_KEY = Regex("""[0-9a-f]{36}""")
        private val DSN_PATH = Regex("""(/[\w/-]*)?/(\d+)""")

        /** Reads the DSN stored in the packaged app. Without one, reporting stays off. */
        fun fromBuild(isEnabled: () -> Boolean) = DesktopCrashReporter(
            dsn = System.getProperty("shuriko.instatus.dsn"),
            appVersion = System.getProperty("jpackage.app-version"),
            osName = System.getProperty("os.name").orEmpty(),
            isEnabled = isEnabled,
        )

        internal fun parseDsn(dsn: String?): Pair<String, String>? {
            val uri = runCatching { URI(dsn.orEmpty().trim()) }.getOrNull() ?: return null
            val key = uri.userInfo?.takeIf(DSN_KEY::matches) ?: return null
            val path = DSN_PATH.matchEntire(uri.path.orEmpty()) ?: return null
            if (uri.scheme != "https" || uri.host == null) return null
            val port = if (uri.port > 0) ":${uri.port}" else ""
            return "https://${uri.host}$port${path.groupValues[1]}/api/${path.groupValues[2]}/envelope/" to key
        }

        private fun postEnvelope(endpoint: String, publicKey: String, body: String) {
            val connection = URI(endpoint).toURL().openConnection() as HttpURLConnection
            try {
                connection.requestMethod = "POST"
                connection.connectTimeout = TIMEOUT_MS
                connection.readTimeout = TIMEOUT_MS
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/x-sentry-envelope")
                connection.setRequestProperty("User-Agent", "shuriko-desktop")
                connection.setRequestProperty(
                    "X-Sentry-Auth",
                    "Sentry sentry_version=7, sentry_client=shuriko-desktop/1.0, sentry_key=$publicKey",
                )
                connection.outputStream.use { it.write(body.toByteArray()) }
                connection.responseCode
            } finally {
                connection.disconnect()
            }
        }
    }
}
