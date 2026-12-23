package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.connect.TargetOs
import java.awt.Desktop
import java.awt.Toolkit
import java.awt.datatransfer.StringSelection
import java.net.URI
import java.util.Locale

/**
 * Platform bridge for OS-level capabilities: host OS identification, external browser launch,
 * system clipboard copy, and system dark-mode detection.
 */
interface DesktopSystemBridge {
    val hostOs: TargetOs
    fun openUrlInBrowser(url: String): Boolean
    fun copyToClipboard(text: String): Boolean = false
    fun isSystemDarkTheme(): Boolean
}

/**
 * Default JVM desktop implementation using AWT `Desktop` and OS CLI fallbacks
 * (`open` on macOS, `rundll32` on Windows, `xdg-open` on Linux, and macOS `defaults`).
 */
class JvmDesktopSystemBridge(
    override val hostOs: TargetOs = DesktopWgCliDriver.detectHostOs(),
    private val macOsThemeReader: () -> String? = ::readMacOsInterfaceStyle,
) : DesktopSystemBridge {
    override fun openUrlInBrowser(url: String): Boolean {
        return runCatching {
            val parsed = URI(url)
            val scheme = parsed.scheme?.lowercase(Locale.US)
            if (scheme == "mailto") {
                return if (Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.MAIL)) {
                    Desktop.getDesktop().mail(parsed)
                    true
                } else {
                    when (hostOs) {
                        TargetOs.MACOS -> ProcessBuilder("open", url).start()
                        TargetOs.WINDOWS -> ProcessBuilder("rundll32", "url.dll,FileProtocolHandler", url).start()
                        else -> ProcessBuilder("xdg-open", url).start()
                    }
                    true
                }
            }
            if (scheme != "https" && scheme != "http") {
                return false
            }
            if (Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.BROWSE)) {
                Desktop.getDesktop().browse(parsed)
                true
            } else {
                val safeUrl = parsed.toASCIIString()
                when (hostOs) {
                    TargetOs.MACOS -> ProcessBuilder("open", safeUrl).start()
                    TargetOs.WINDOWS -> ProcessBuilder("rundll32", "url.dll,FileProtocolHandler", safeUrl).start()
                    else -> ProcessBuilder("xdg-open", safeUrl).start()
                }
                true
            }
        }.getOrDefault(false)
    }

    override fun copyToClipboard(text: String): Boolean {
        return runCatching {
            val clipboard = Toolkit.getDefaultToolkit().systemClipboard
            clipboard.setContents(StringSelection(text), null)
            true
        }.getOrDefault(false)
    }

    override fun isSystemDarkTheme(): Boolean {
        if (hostOs == TargetOs.MACOS) {
            return runCatching {
                macOsThemeReader()?.trim()?.equals("Dark", ignoreCase = true) ?: true
            }.getOrDefault(true)
        }
        return true
    }

    private companion object {
        fun readMacOsInterfaceStyle(): String {
            val process = ProcessBuilder("defaults", "read", "-g", "AppleInterfaceStyle")
                .redirectErrorStream(true)
                .start()
            val out = process.inputStream.bufferedReader().use { it.readText() }
            process.waitFor()
            return out
        }
    }
}
