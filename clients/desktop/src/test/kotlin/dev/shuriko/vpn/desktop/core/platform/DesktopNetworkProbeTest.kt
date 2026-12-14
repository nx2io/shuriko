package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.TargetOs
import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread
import kotlin.test.Test
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopNetworkProbeTest {

    @Test
    fun fallsBackToTcpConnectOnLocalLoopbackAndReturnsNullForUnreachableOrBlank() {
        val probe = JvmDesktopNetworkProbe(hostOs = TargetOs.LINUX)
        assertNull(probe.measureLatencyMs("", "http://127.0.0.1:80"))

        // Bind an ephemeral loopback TCP socket so TCP fallback succeeds after non-existent host ICMP fails
        ServerSocket(0, 4, InetAddress.getByName("127.0.0.1")).use { serverSocket ->
            val acceptor = thread(isDaemon = true) {
                runCatching { serverSocket.accept().close() }
            }
            val ms = probe.measureLatencyMs(
                endpoint = "nonexistent.invalid:51820",
                agentUrl = "http://127.0.0.1:${serverSocket.localPort}",
            )
            acceptor.join(1_000L)
            assertNotNull(ms)
            assertTrue(ms >= 1)
        }

        // Unreachable port returns null cleanly
        val unusedPort = ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { it.localPort }
        assertNull(
            probe.measureLatencyMs(
                endpoint = "nonexistent.invalid:51820",
                agentUrl = "http://127.0.0.1:$unusedPort",
            ),
        )
    }
}
