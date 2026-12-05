package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.connect.TargetOs
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import kotlin.math.roundToInt

/**
 * Platform contract for measuring round-trip latency to a VPN exit node.
 */
interface DesktopNetworkProbe {
    fun measureLatencyMs(endpoint: String, agentUrl: String): Int?
}

/**
 * JVM desktop latency probe using OS-native `ping` CLI with a TCP connect fallback
 * to the node agent URL when ICMP is unavailable.
 */
class JvmDesktopNetworkProbe(
    private val hostOs: TargetOs = DesktopWgCliDriver.detectHostOs(),
) : DesktopNetworkProbe {
    override fun measureLatencyMs(endpoint: String, agentUrl: String): Int? {
        val host = endpoint.substringBeforeLast(':').trim('[', ']')
        if (host.isBlank()) return null

        val pingCmd = when (hostOs) {
            TargetOs.WINDOWS -> listOf("ping", "-n", "2", "-w", "1000", host)
            TargetOs.MACOS -> listOf("ping", "-c", "2", "-t", "1", host)
            else -> listOf("ping", "-c", "2", "-W", "1", host)
        }
        val cliPing = runCatching {
            val process = ProcessBuilder(pingCmd)
                .redirectErrorStream(true)
                .start()
            val output = process.inputStream.bufferedReader().use { it.readText() }
            process.waitFor()
            val samples = PING_TIME_REGEX
                .findAll(output)
                .mapNotNull { it.groupValues[1].toDoubleOrNull() }
                .toList()
            samples.takeIf { it.isNotEmpty() }?.average()?.roundToInt()
        }.getOrNull()
        if (cliPing != null) return cliPing

        return runCatching {
            val uri = URI.create(agentUrl)
            val targetHost = uri.host ?: host
            val targetPort = if (uri.port > 0) uri.port else if (uri.scheme == "https") 443 else 80
            val startNs = System.nanoTime()
            Socket().use { socket ->
                socket.connect(InetSocketAddress(targetHost, targetPort), 1_500)
            }
            ((System.nanoTime() - startNs) / 1_000_000.0).roundToInt().coerceAtLeast(1)
        }.getOrNull()
    }

    private companion object {
        val PING_TIME_REGEX = Regex("""time[=<]\s*([0-9]+(?:\.[0-9]+)?)\s*ms""", RegexOption.IGNORE_CASE)
    }
}
