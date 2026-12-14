package dev.shuriko.vpn.desktop.core.tunnel

import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import dev.shuriko.vpn.desktop.testutil.RecordingDesktopTunnelDriver
import dev.shuriko.vpn.desktop.testutil.RecordingKillSwitchDriver
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopTunnelLifecycleTest {

    @Test
    fun returnsWireGuardMissingWhenDriverReportsNotInstalled() {
        val settings = DesktopTestFixtures.createSettingsStore(seedValidCachedToken = true)
        val http = DesktopHttpClient("http://127.0.0.1:1", settings)
        val driver = RecordingDesktopTunnelDriver().apply { wireGuardInstalled = false }
        val manager = DesktopTunnelManager(http, settings, DesktopBlindTokenClient(http, settings), driver)

        val res = manager.connectToNode("http://127.0.0.1:1")
        assertFalse(res.connected)
        assertEquals(DesktopFailureReason.WIREGUARD_MISSING, res.failureReason)
    }

    @Test
    fun desktopRecoversAutomaticallyFrom409TokenInUseByReplacingSpentCachedToken() {
        val seenMessages = CopyOnWriteArrayList<String>()
        val seenPubKeys = CopyOnWriteArrayList<String>()
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/session") { exchange ->
                val req = exchange.requestBody.bufferedReader().readText()
                val msg = DesktopHttpClient.extractJsonString(req, "message") ?: ""
                val pub = DesktopHttpClient.extractJsonString(req, "wgPublicKey") ?: ""
                seenMessages += msg
                seenPubKeys += pub
                if (msg == "spent-msg") {
                    409 to """{"error":"token_in_use"}"""
                } else {
                    200 to """{"address":"10.8.0.5/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"198.51.100.2:51820"}"""
                }
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore().apply {
                killSwitch = true
                plan = "paid"
            }
            val oldKeys = WgKeyPair.generate()
            val futureMs = System.currentTimeMillis() + 3_600_000L
            settings.saveCachedBlindToken("spent-msg", "spent-sig", "spent-info", oldKeys.privateKeyBase64, futureMs)
            settings.saveSpareTokenPool(
                SpareTokenPool(listOf(UnusedBlindToken("fresh-msg", "fresh-sig", "fresh-info", futureMs))),
            )

            val ksDriver = RecordingKillSwitchDriver()
            val wgDriver = RecordingDesktopTunnelDriver()
            val client = DesktopTestFixtures.createTestVpnClient(
                apiBase = srv.baseUrl,
                settingsStore = settings,
                tunnelDriver = wgDriver,
                killSwitchDriver = ksDriver,
            )

            val res = client.connectToNode(srv.baseUrl)
            assertTrue(res.connected, "409 token_in_use on stale cached token must automatically recover using spare token")
            assertEquals(listOf("spent-msg", "fresh-msg"), seenMessages)
            assertEquals(oldKeys.publicKeyBase64, seenPubKeys[0])
            assertNotEquals(seenPubKeys[0], seenPubKeys[1], "Replacement token must use a fresh ephemeral WG keypair")
            assertEquals("fresh-msg", settings.readCachedBlindToken()?.prepared)
        }
    }

    @Test
    fun reconfigureDisconnectAndOrphanCleanupManageSessionAndResumeState() {
        val methods = CopyOnWriteArrayList<String>()
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/session") { ex ->
                methods += ex.requestMethod
                if (ex.requestMethod == "DELETE") {
                    200 to """{"closed":true}"""
                } else {
                    200 to """{"address":"10.8.0.2/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"198.51.100.1:51820","expiresAt":${(System.currentTimeMillis() / 1000L) + 3600L},"sessionSecret":"secret-123456789012345678901234"}"""
                }
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore(
                seedValidCachedToken = true,
                tokenExpiresAtMs = System.currentTimeMillis() + 5 * 60_000L,
            ).apply { plan = "free" }
            val http = DesktopHttpClient(srv.baseUrl, settings)
            val driver = RecordingDesktopTunnelDriver()
            val ks = RecordingKillSwitchDriver()
            val manager = DesktopTunnelManager(http, settings, DesktopBlindTokenClient(http, settings), driver, ks)

            assertTrue(manager.isWarnSoon())
            assertFalse(manager.reconfigureActiveTunnel())

            // Update cached token to >15m remaining so connectToNode uses cached token directly
            val validKeys = WgKeyPair.generate()
            settings.saveCachedBlindToken(
                prepared = "cHJlcGFyZWQ=",
                signature = "c2lnbmF0dXJl",
                info = "aW5mbw==",
                wgPrivateKey = validKeys.privateKeyBase64,
                expiresAtMs = System.currentTimeMillis() + 3_600_000L,
            )
            assertFalse(manager.isWarnSoon())

            assertTrue(manager.connectToNode(srv.baseUrl, nodeId = "de-1").connected)
            assertTrue(manager.reconfigureActiveTunnel())

            assertTrue(manager.disconnect())
            assertNull(manager.activeResumeState)
            assertNull(manager.activeProtocol)
            assertTrue(methods.contains("DELETE"))

            // Orphan cleanup
            driver.active = true
            assertTrue(manager.cleanupOrphanedTunnel())
            assertFalse(driver.active)
        }
    }
}
