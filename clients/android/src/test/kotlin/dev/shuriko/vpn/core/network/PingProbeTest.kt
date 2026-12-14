package dev.shuriko.vpn.core.network

import kotlinx.coroutines.runBlocking
import java.net.InetAddress
import java.net.ServerSocket
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.test.Test
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class PingProbeTest {

    @Test
    fun measuresPositiveTcpRttAgainstLocalListenerAndReturnsNullOnBlankHost() = runBlocking {
        val running = AtomicBoolean(true)
        val server = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
        val acceptThread = Thread {
            while (running.get()) {
                runCatching { server.accept().close() }
            }
        }.apply {
            isDaemon = true
            start()
        }

        try {
            val port = server.localPort
            val rttFromUrl = PingProbe.pingEndpoint("http://127.0.0.1:$port", "127.0.0.1")
            assertNotNull(rttFromUrl)
            assertTrue(rttFromUrl >= 1)

            val rttFromHost = PingProbe.pingHost("127.0.0.1", port)
            assertNotNull(rttFromHost)
            assertTrue(rttFromHost >= 1)

            assertNull(PingProbe.pingEndpoint(null, ""))
            assertNull(PingProbe.pingHost("   ", port))
        } finally {
            running.set(false)
            runCatching { server.close() }
            acceptThread.join(1_000L)
        }
    }
}
