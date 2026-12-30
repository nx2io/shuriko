package dev.shuriko.vpn.desktop.core.tunnel

import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.connect.KillSwitchMode
import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.InMemoryDesktopPreferencesStore
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import dev.shuriko.vpn.desktop.testutil.RecordingDesktopTunnelDriver
import dev.shuriko.vpn.desktop.testutil.RecordingKillSwitchDriver
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import kotlinx.serialization.json.jsonPrimitive
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopTunnelKillSwitchTest {

    @Test
    fun serverSwitchAndReconfigureKeepOsKillSwitchContinuouslyArmedWithoutDisarming() {
        val seenPubKeys = CopyOnWriteArrayList<String>()
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/session") { exchange ->
                val req = exchange.requestBody.bufferedReader().readText()
                Regex(""""wgPublicKey"\s*:\s*"([^"]+)"""").find(req)?.groupValues?.get(1)?.let { seenPubKeys += it }
                200 to """{"address":"10.8.0.2/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"198.51.100.1:51820"}"""
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore(seedValidCachedToken = true).apply {
                killSwitch = true
                plan = "paid"
            }
            // Seed a fresh spare token for server switch (forceFreshToken = true)
            settings.saveSpareTokenPool(
                SpareTokenPool(
                    listOf(
                        UnusedBlindToken(
                            prepared = "c3BhcmUtcHJlcA==",
                            signature = "c3BhcmUtc2ln",
                            info = "c3BhcmUtaW5mbw==",
                            expiresAtMs = System.currentTimeMillis() + 3_600_000L,
                        ),
                    ),
                ),
            )

            val ksDriver = RecordingKillSwitchDriver()
            val wgDriver = RecordingDesktopTunnelDriver()
            val client = DesktopTestFixtures.createTestVpnClient(
                apiBase = srv.baseUrl,
                settingsStore = settings,
                tunnelDriver = wgDriver,
                killSwitchDriver = ksDriver,
            )

            // Connect to server A
            assertTrue(client.connectToNode(srv.baseUrl).connected)
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, ksDriver.currentPolicy.mode)

            // Reconnecting with the SAME cached token sends its consistent bound ephemeral key
            assertTrue(client.connectToNode(srv.baseUrl).connected)
            assertEquals(seenPubKeys[0], seenPubKeys[1], "Same-token resume/retry must keep its bound ephemeral keypair")

            // Switch to server B with a fresh token: kill switch must NEVER disarm during stop -> start,
            // and the new token must get a fresh ephemeral X25519 keypair!
            val beforeSwitchCount = ksDriver.appliedPolicies.size
            assertTrue(client.connectToNode(srv.baseUrl, forceFreshToken = true).connected)
            val duringSwitch = ksDriver.appliedPolicies.drop(beforeSwitchCount)
            assertTrue(duringSwitch.none { it.mode == KillSwitchMode.DISARMED }, "Kill switch must NEVER disarm on server switch")
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, ksDriver.currentPolicy.mode)

            assertEquals(3, seenPubKeys.size)
            assertNotEquals(seenPubKeys[0], seenPubKeys[2], "Fresh token must generate a fresh ephemeral WG keypair")

            // Live reconfigure keeps kill switch armed
            assertTrue(client.reconfigureActiveTunnel())
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, ksDriver.currentPolicy.mode)

            // Explicit user disconnect disarms kill switch
            assertTrue(client.disconnect())
            assertEquals(KillSwitchMode.DISARMED, ksDriver.currentPolicy.mode)
        }
    }

    @Test
    fun expiredSparesUnderArmedKillSwitchReachOnlyPinnedControlPlaneWithZeroDnsAndTightenBackAfterReconnect() {
        val vector = DesktopTestFixtures.loadSharedVectorJson()
        val publicKeyPem = vector.getValue("publicKeyPem").jsonPrimitive.content
        val futureExpSec = (System.currentTimeMillis() / 1000L) + 7200L
        val infoB64 = Base64.getEncoder().encodeToString("""{"exp":$futureExpSec,"kid":"1","tier":"paid","v":1}""".toByteArray())
        val dummySigB64 = Base64.getEncoder().encodeToString(ByteArray(256) { 0x01 })

        val grantCalls = AtomicInteger(0)
        val signCalls = AtomicInteger(0)
        val sessionCalls = AtomicInteger(0)
        val srv = LocalFakeControlServer()
        srv.handle("/v1/tokens/grant") {
            grantCalls.incrementAndGet()
            val escapedPem = DesktopHttpClient.escapeJson(publicKeyPem.replace("\n", "\\n"))
            200 to """{"grantId":"grant-recovery-1","info":"$infoB64","publicKey":"$escapedPem","kid":"1"}"""
        }
        srv.handle("/v1/tokens/sign") {
            signCalls.incrementAndGet()
            200 to """{"blindSig":"$dummySigB64"}"""
        }
        srv.handle("/v1/session") {
            sessionCalls.incrementAndGet()
            200 to """{"address":"10.8.0.9/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"198.51.100.77:51820"}"""
        }
        srv.start()
        val port = srv.port

        try {
            val prefs = InMemoryDesktopPreferencesStore()
            val settings = DesktopTestFixtures.createSettingsStore(prefs).apply {
                killSwitch = true
                plan = "paid"
                sessionToken = "desktop-bearer-secret"
            }

            // Verify secrets are NOT stored in underlying preference map
            assertNull(prefs.rawMap["session"])

            // Seed ONLY EXPIRED spares in SpareTokenPool + expired cached token
            val nowMs = System.currentTimeMillis()
            val expiredPool = SpareTokenPool(
                listOf(
                    UnusedBlindToken("exp-p1", "exp-s1", "exp-i1", nowMs - 60_000L),
                    UnusedBlindToken("exp-p2", "exp-s2", "exp-i2", nowMs + 15_000L), // < 60s safety margin
                ),
            )
            settings.saveSpareTokenPool(expiredPool)
            settings.saveCachedBlindToken("old-p", "old-s", "old-i", WgKeyPair.generate().privateKeyBase64, nowMs - 5_000L)

            // DNS resolver MUST NOT be invoked while kill switch is armed!
            val dnsCalls = AtomicInteger(0)
            val addressCache = ControlPlaneAddressCache(
                resolver = {
                    dnsCalls.incrementAndGet()
                    error("OS DNS must not be invoked during kill-switch recovery!")
                },
            )
            addressCache.seed("api.recovery.invalid", listOf("127.0.0.1"), nowMs)
            addressCache.seed("agent.recovery.invalid", listOf("127.0.0.1"), nowMs)

            val http = DesktopHttpClient("http://api.recovery.invalid:$port", settings, addressCache)
            val blindTokenClient = DesktopBlindTokenClient(http, settings)
            val ksDriver = RecordingKillSwitchDriver()
            val wgDriver = RecordingDesktopTunnelDriver()
            val manager = DesktopTunnelManager(
                http = http,
                settingsStore = settings,
                blindTokenClient = blindTokenClient,
                tunnelDriver = wgDriver,
                killSwitchDriver = ksDriver,
                appUidProvider = { 1000 },
                appExecutableProvider = { "/usr/bin/shuriko" },
            )

            // Simulate tunnel dropped and locked in ARMED_BLACKHOLE
            assertTrue(manager.enterKillSwitchLockdown())
            assertEquals(KillSwitchMode.ARMED_BLACKHOLE, ksDriver.currentPolicy.mode)

            // Attempt reconnect with expired spares -> ARMED_TOKEN_RECOVERY -> ARMED_TUNNEL_ACTIVE!
            val result = manager.connectToNode(
                agentUrl = "http://agent.recovery.invalid:$port",
                forceFreshToken = true,
            )
            assertTrue(result.connected, "Expected reconnect to succeed via pinned control-plane recovery, got $result")
            assertEquals(0, dnsCalls.get(), "Zero OS DNS lookups permitted during expired-spare recovery")
            assertEquals(1, grantCalls.get())
            assertEquals(1, signCalls.get())
            assertEquals(1, sessionCalls.get())

            val modes = ksDriver.appliedPolicies.map { it.mode }
            assertEquals(KillSwitchMode.ARMED_BLACKHOLE, modes.first())
            assertTrue(modes.contains(KillSwitchMode.ARMED_TOKEN_RECOVERY))
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, modes.last())
            assertFalse(modes.contains(KillSwitchMode.DISARMED), "Kill switch must NEVER disarm during recovery")

            val recoveryPolicy = ksDriver.appliedPolicies.first { it.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY }
            assertEquals(1000, recoveryPolicy.appUid)
            assertTrue(recoveryPolicy.controlPlaneEndpoints.any { it.ip == "127.0.0.1" && it.port == port })

            // Final active policy revoked control-plane recovery rules
            val finalActive = ksDriver.currentPolicy
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, finalActive.mode)
            assertTrue(finalActive.controlPlaneEndpoints.isEmpty())

            // Failure during recovery stays in ARMED_BLACKHOLE (never disarms!)
            srv.close()
            val failResult = manager.connectToNode(
                agentUrl = "http://agent.recovery.invalid:$port",
                forceFreshToken = true,
            )
            assertFalse(failResult.connected)
            assertEquals(DesktopFailureReason.CONTROL_UNREACHABLE, failResult.failureReason)
            assertEquals(KillSwitchMode.ARMED_BLACKHOLE, ksDriver.currentPolicy.mode)
        } finally {
            srv.close()
        }
    }

    @Test
    fun hostnameEndpointIsResolvedBeforeKillSwitchBlocksDns() {
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/session") {
                200 to """{"address":"10.8.0.2/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"node.example.invalid:51820"}"""
            }
            srv.start()
            val settings = DesktopTestFixtures.createSettingsStore(seedValidCachedToken = true).apply { killSwitch = true }
            val ks = RecordingKillSwitchDriver()
            val lookupModes = CopyOnWriteArrayList<KillSwitchMode>()
            val cache = ControlPlaneAddressCache(resolver = { host ->
                if (host == "node.example.invalid") {
                    lookupModes += ks.currentPolicy.mode
                    listOf("2001:db8::7", "198.51.100.7")
                } else {
                    listOf("127.0.0.1")
                }
            })
            val http = DesktopHttpClient(srv.baseUrl, settings, cache)
            val driver = RecordingDesktopTunnelDriver()
            val mgr = DesktopTunnelManager(http, settings, DesktopBlindTokenClient(http, settings), driver, ks)

            assertTrue(mgr.connectToNode(srv.baseUrl).connected)
            assertEquals("198.51.100.7", ks.currentPolicy.exitEndpoint?.ip)
            assertTrue(mgr.connectToNode(srv.baseUrl).connected)
            assertEquals("198.51.100.7", ks.currentPolicy.exitEndpoint?.ip)
            assertEquals(listOf(KillSwitchMode.DISARMED), lookupModes.toList())
        }
    }

    @Test
    fun crashReopenPreservesBlockBeforeOrphanCleanupAndFailedReconnectStaysBlocked() {
        val settings = DesktopTestFixtures.createSettingsStore(seedValidCachedToken = true).apply {
            killSwitch = true
            plan = "paid"
        }
        val http = DesktopHttpClient("http://127.0.0.1:1", settings)
        val events = CopyOnWriteArrayList<String>()
        val ks = RecordingKillSwitchDriver(initialSystemBlockActive = true, events = events)
        val driver = RecordingDesktopTunnelDriver(initiallyActive = true, events = events)
        val mgr = DesktopTunnelManager(http, settings, DesktopBlindTokenClient(http, settings), driver, ks)

        assertTrue(mgr.cleanupOrphanedTunnel())
        assertEquals(KillSwitchMode.ARMED_BLACKHOLE, ks.currentPolicy.mode)
        assertTrue(events.indexOf("kill-switch:ARMED_BLACKHOLE") < events.indexOf("cleanup"))
        assertFalse(ks.appliedPolicies.any { it.mode == KillSwitchMode.DISARMED })

        val failedReconnect = mgr.connectToNode("http://127.0.0.1:1")
        assertFalse(failedReconnect.connected)
        assertEquals(KillSwitchMode.ARMED_BLACKHOLE, ks.currentPolicy.mode)
        assertFalse(ks.appliedPolicies.any { it.mode == KillSwitchMode.DISARMED })
    }

    @Test
    fun normalStartupWithoutPreexistingBlockDoesNotArmKillSwitch() {
        val settings = DesktopTestFixtures.createSettingsStore(seedValidCachedToken = true).apply {
            killSwitch = true
        }
        val http = DesktopHttpClient("http://127.0.0.1:1", settings)
        val ks = RecordingKillSwitchDriver()
        val driver = RecordingDesktopTunnelDriver(initiallyActive = true)
        val mgr = DesktopTunnelManager(http, settings, DesktopBlindTokenClient(http, settings), driver, ks)

        assertTrue(mgr.cleanupOrphanedTunnel())
        assertEquals(KillSwitchMode.DISARMED, ks.currentPolicy.mode)
        assertFalse(ks.systemBlockActive)
        assertTrue(ks.appliedPolicies.none { it.mode != KillSwitchMode.DISARMED })
    }

    @Test
    fun explicitDisableReleasesStartupBlockAndFailedDisarmKeepsItReportedActive() {
        val settings = DesktopTestFixtures.createSettingsStore(seedValidCachedToken = true).apply {
            killSwitch = true
        }
        val http = DesktopHttpClient("http://127.0.0.1:1", settings)
        val ks = RecordingKillSwitchDriver(initialSystemBlockActive = true)
        val driver = RecordingDesktopTunnelDriver(initiallyActive = true)
        val mgr = DesktopTunnelManager(http, settings, DesktopBlindTokenClient(http, settings), driver, ks)
        assertTrue(mgr.cleanupOrphanedTunnel())

        ks.disarmSucceeds = false
        assertFalse(mgr.syncKillSwitchSetting(false))
        assertEquals(KillSwitchMode.ARMED_BLACKHOLE, ks.currentPolicy.mode)
        assertTrue(ks.systemBlockActive)

        ks.disarmSucceeds = true
        assertTrue(mgr.syncKillSwitchSetting(false))
        assertEquals(KillSwitchMode.DISARMED, ks.currentPolicy.mode)
        assertFalse(ks.systemBlockActive)
    }

    @Test
    fun reconnectAfterCrashUsesPersistedServerAddressesWithoutDns() {
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/session") {
                200 to """{"address":"10.8.0.2/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"node.reconnect.invalid:51820"}"""
            }
            srv.start()
            val agentUrl = "http://agent.reconnect.invalid:${srv.port}"
            val settings = DesktopTestFixtures.createSettingsStore(seedValidCachedToken = true).apply {
                killSwitch = true
                plan = "paid"
                cachedHostIpsJson = ControlPlaneAddressCache().apply {
                    seed("agent.reconnect.invalid", listOf("127.0.0.1"))
                    seed("node.reconnect.invalid", listOf("198.51.100.77"))
                }.serialize()
            }
            val dnsCalls = AtomicInteger(0)
            val restoredCache = ControlPlaneAddressCache(
                resolver = {
                    dnsCalls.incrementAndGet()
                    error("OS DNS must stay blocked after crash recovery")
                },
            )
            val http = DesktopHttpClient(agentUrl, settings, restoredCache)
            val ks = RecordingKillSwitchDriver(initialSystemBlockActive = true)
            val driver = RecordingDesktopTunnelDriver(initiallyActive = true)
            val mgr = DesktopTunnelManager(http, settings, DesktopBlindTokenClient(http, settings), driver, ks)

            assertTrue(mgr.cleanupOrphanedTunnel())
            val result = mgr.connectToNode(agentUrl)

            assertTrue(result.connected, "Cached-address reconnect should succeed, got $result")
            assertEquals(0, dnsCalls.get())
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, ks.currentPolicy.mode)
            assertEquals("198.51.100.77", ks.currentPolicy.exitEndpoint?.ip)
            assertFalse(ks.appliedPolicies.any { it.mode == KillSwitchMode.DISARMED })
        }
    }

    @Test
    fun syncKillSwitchSettingAndDisarmBehaviorRespectSetting() {
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/session") {
                200 to """{"address":"10.8.0.2/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"198.51.100.1:51820"}"""
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore(seedValidCachedToken = true).apply {
                killSwitch = true
            }
            val http = DesktopHttpClient(srv.baseUrl, settings)
            val ks = RecordingKillSwitchDriver()
            val driver = RecordingDesktopTunnelDriver()
            val mgr = DesktopTunnelManager(http, settings, DesktopBlindTokenClient(http, settings), driver, ks)

            assertTrue(mgr.connectToNode(srv.baseUrl).connected)
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, ks.currentPolicy.mode)

            settings.killSwitch = false
            assertTrue(mgr.syncKillSwitchSetting(false))
            assertEquals(KillSwitchMode.DISARMED, ks.currentPolicy.mode)

            settings.killSwitch = true
            assertTrue(mgr.syncKillSwitchSetting(true))
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, ks.currentPolicy.mode)

            settings.killSwitch = false
            assertTrue(mgr.enterKillSwitchLockdown())
            assertEquals(KillSwitchMode.DISARMED, ks.currentPolicy.mode)
        }
    }
}
