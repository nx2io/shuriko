package dev.shuriko.vpn.core.network

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import kotlin.math.roundToInt

/**
 * Pure-Kotlin TCP socket RTT probe. Avoids executing `/system/bin/ping` subprocesses
 * which are restricted or unreliable across Android versions and OEMs.
 */
object PingProbe {
    private const val CONNECT_TIMEOUT_MS = 1_200
    private const val DEFAULT_HTTPS_PORT = 443
    private const val SAMPLES = 2

    suspend fun pingEndpoint(agentUrl: String?, fallbackHost: String): Int? = withContext(Dispatchers.IO) {
        val parsed = runCatching {
            agentUrl?.takeIf { it.isNotBlank() }?.let { URI(it) }
        }.getOrNull()
        val targetHost = parsed?.host?.takeIf { it.isNotBlank() } ?: fallbackHost
        if (targetHost.isBlank()) return@withContext null

        val targetPort = when {
            parsed != null && parsed.port > 0 -> parsed.port
            parsed?.scheme.equals("http", ignoreCase = true) -> 80
            else -> DEFAULT_HTTPS_PORT
        }
        measureTcpRtt(targetHost, targetPort)
    }

    suspend fun pingHost(host: String, port: Int = DEFAULT_HTTPS_PORT): Int? = withContext(Dispatchers.IO) {
        if (host.isBlank()) return@withContext null
        measureTcpRtt(host, port)
    }

    private fun measureTcpRtt(host: String, port: Int): Int? {
        val samples = mutableListOf<Double>()
        repeat(SAMPLES) {
            val rttMs = runCatching {
                Socket().use { socket ->
                    val startNs = System.nanoTime()
                    socket.connect(InetSocketAddress(host, port), CONNECT_TIMEOUT_MS)
                    (System.nanoTime() - startNs) / 1_000_000.0
                }
            }.getOrNull()
            if (rttMs != null && rttMs >= 0.0) {
                samples += rttMs
            }
        }
        return samples.takeIf { it.isNotEmpty() }?.average()?.roundToInt()?.coerceAtLeast(1)
    }
}
