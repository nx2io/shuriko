package dev.shuriko.vpn.desktop.core.platform

import java.net.InetAddress
import java.net.ServerSocket
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopSingleInstanceGuardTest {

    private fun freeLoopbackPort(): Int =
        ServerSocket(0, 1, InetAddress.getByName("127.0.0.1")).use { it.localPort }

    @Test
    fun firstInstanceAcquiresAndSecondInstanceIsRejectedWhilePrimaryServesRequests() {
        val port = freeLoopbackPort()
        val primary = DesktopSingleInstanceGuard(port = port)
        try {
            assertTrue(primary.acquire())

            val secondary = DesktopSingleInstanceGuard(port = port)
            try {
                // The second process must learn an instance is already running,
                // and its show request must reach the primary instance.
                assertFalse(secondary.acquire())
                assertTrue(secondary.requestShowWindow())
                assertEquals(1L, primary.showRequests.value)

                // Re-acquiring in the same process stays a no-op.
                assertTrue(primary.acquire())
                assertEquals(1L, primary.showRequests.value)
            } finally {
                secondary.release()
            }
        } finally {
            primary.release()
        }
    }

    @Test
    fun requestShowWindowFailsGracefullyWhenNothingListens() {
        val port = freeLoopbackPort()
        val guard = DesktopSingleInstanceGuard(port = port)
        try {
            assertFalse(guard.requestShowWindow())
            assertEquals(0L, guard.showRequests.value)
        } finally {
            guard.release()
        }
    }

    @Test
    fun acquireTreatsForeignPortOwnerAsNotAnotherShurikoInstance() {
        val port = freeLoopbackPort()
        ServerSocket(port, 4, InetAddress.getByName("127.0.0.1")).use { foreign ->
            val guard = DesktopSingleInstanceGuard(port = port)
            try {
                // Port is busy but the peer is not Shuriko, so the app still starts.
                assertTrue(guard.acquire())
                assertFalse(guard.requestShowWindow())
            } finally {
                guard.release()
            }
        }
    }

    @Test
    fun releaseIsIdempotentAndFreesThePortForANewInstance() {
        val port = freeLoopbackPort()
        val first = DesktopSingleInstanceGuard(port = port)
        assertTrue(first.acquire())
        first.release()
        first.release()

        val second = DesktopSingleInstanceGuard(port = port)
        try {
            assertTrue(second.acquire())
        } finally {
            second.release()
        }
    }
}
