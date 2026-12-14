package dev.shuriko.vpn.desktop

import com.sun.net.httpserver.HttpServer
import dev.shuriko.vpn.connect.ControlPlaneAddressCache
import dev.shuriko.vpn.connect.DesktopKillSwitchDriver
import dev.shuriko.vpn.connect.DesktopSecretCipher
import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.connect.KillSwitchMode
import dev.shuriko.vpn.connect.KillSwitchPolicy
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.desktop.app.model.DesktopFailureReason
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import dev.shuriko.vpn.desktop.core.network.DesktopHttpClient
import dev.shuriko.vpn.desktop.core.network.DesktopServersApi
import dev.shuriko.vpn.desktop.core.platform.DesktopPreferencesStore
import dev.shuriko.vpn.desktop.core.platform.DesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.desktop.core.storage.InMemoryDesktopSecretStore
import dev.shuriko.vpn.desktop.core.storage.OsDesktopKeychainStore
import dev.shuriko.vpn.desktop.core.tunnel.DesktopBlindTokenClient
import dev.shuriko.vpn.desktop.core.tunnel.DesktopTunnelManager
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import java.io.File
import java.net.InetSocketAddress
import java.nio.file.Files
import java.util.Base64
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class Stage0DesktopKillSwitchAndLeakTest {

    private class InMemoryPrefs : DesktopPreferencesStore {
        val rawMap = LinkedHashMap<String, String>()
        override fun getString(key: String, default: String?): String? = rawMap[key] ?: default
        override fun putString(key: String, value: String) { rawMap[key] = value }
        override fun getBoolean(key: String, default: Boolean): Boolean = rawMap[key]?.toBooleanStrictOrNull() ?: default
        override fun putBoolean(key: String, value: Boolean) { rawMap[key] = value.toString() }
        override fun getLong(key: String, default: Long): Long = rawMap[key]?.toLongOrNull() ?: default
        override fun putLong(key: String, value: Long) { rawMap[key] = value.toString() }
        override fun remove(key: String) { rawMap.remove(key) }
    }

    private class RecordingKillSwitchDriver : DesktopKillSwitchDriver {
        val appliedPolicies = CopyOnWriteArrayList<KillSwitchPolicy>()
        @Volatile
        override var currentPolicy: KillSwitchPolicy = KillSwitchPolicy(mode = KillSwitchMode.DISARMED)
            private set

        override fun apply(policy: KillSwitchPolicy): Boolean {
            appliedPolicies += policy
            currentPolicy = policy
            return true
        }
    }

    private class RecordingTunnelDriver(
        override val hostOs: TargetOs = TargetOs.LINUX,
    ) : DesktopTunnelDriver {
        val events = CopyOnWriteArrayList<String>()
        @Volatile var active = false
        override fun isWireGuardInstalled(): Boolean = true
        override fun isTunnelActive(): Boolean = active
        override fun start(configText: String): Boolean { events += "start"; active = true; return true }
        override fun reconfigure(configText: String): Boolean { events += "reconfigure"; active = true; return true }
        override fun stop(): Boolean { events += "stop"; active = false; return true }
        override fun cleanupOrphanedTunnel(): Boolean { events += "cleanup"; active = false; return true }
        override fun trafficTotals(): Pair<Long, Long>? = if (active) 1024L to 512L else null
    }

    @Test
    fun serverSwitchAndReconfigureKeepOsKillSwitchContinuouslyArmedWithoutDisarming() {
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        val seenPubKeys = CopyOnWriteArrayList<String>()
        server.createContext("/v1/session") { exchange ->
            val req = exchange.requestBody.bufferedReader().readText()
            Regex(""""wgPublicKey"\s*:\s*"([^"]+)"""").find(req)?.groupValues?.get(1)?.let { seenPubKeys += it }
            val body = """{"address":"10.8.0.2/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"198.51.100.1:51820"}"""
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
        val agentUrl = "http://127.0.0.1:${server.address.port}"
        val tempDir = Files.createTempDirectory("shuriko-desktop-ks").toFile()

        try {
            val prefs = InMemoryPrefs()
            val secretStore = InMemoryDesktopSecretStore()
            val settings = DesktopSettingsStore(prefs, secretStore)
            settings.killSwitch = true
            settings.plan = "paid"
            val wgKeys = WgKeyPair.generate()
            settings.saveCachedBlindToken(
                prepared = "cHJlcGFyZWQ=",
                signature = "c2lnbmF0dXJl",
                info = "aW5mbw==",
                wgPrivateKey = wgKeys.privateKeyBase64,
                expiresAtMs = System.currentTimeMillis() + 3_600_000L,
            )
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
            val wgDriver = RecordingTunnelDriver()
            val client = DesktopVpnClient(
                apiBase = agentUrl,
                settingsStore = settings,
                tunnelDriver = wgDriver,
                killSwitchDriver = ksDriver,
            )

            // Connect to server A
            assertTrue(client.connectToNode(agentUrl).connected)
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, ksDriver.currentPolicy.mode)

            // Reconnecting with the SAME cached token sends its consistent bound ephemeral key
            assertTrue(client.connectToNode(agentUrl).connected)
            assertEquals(seenPubKeys[0], seenPubKeys[1], "Same-token resume/retry must keep its bound ephemeral keypair")

            // Switch to server B with a fresh token: kill switch must NEVER disarm during stop -> start,
            // and the new token must get a fresh ephemeral X25519 keypair!
            val beforeSwitchCount = ksDriver.appliedPolicies.size
            assertTrue(client.connectToNode(agentUrl, forceFreshToken = true).connected)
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
        } finally {
            server.stop(0)
            tempDir.deleteRecursively()
        }
    }

    @Test
    fun expiredSparesUnderArmedKillSwitchReachOnlyPinnedControlPlaneWithZeroDnsAndTightenBackAfterReconnect() {
        val tempDir = Files.createTempDirectory("shuriko-desktop-expired-spare").toFile()
        // Load a real 2048-bit RSA modulus from the shared vector fixture so BlindToken.blind/finalize runs end-to-end
        val vectorFile = listOf(
            File("../core/src/test/resources/vector.json"),
            File("core/src/test/resources/vector.json"),
            File("clients/core/src/test/resources/vector.json"),
        ).first { it.isFile }
        val vectorText = vectorFile.readText()
        val publicKeyPem = DesktopHttpClient.extractJsonString(vectorText, "publicKeyPem")!!
        val futureExpSec = (System.currentTimeMillis() / 1000L) + 7200L
        val infoB64 = Base64.getEncoder().encodeToString("""{"exp":$futureExpSec,"kid":"1","tier":"paid","v":1}""".toByteArray())
        val dummySigB64 = Base64.getEncoder().encodeToString(ByteArray(256) { 0x01 })

        val grantCalls = AtomicInteger(0)
        val signCalls = AtomicInteger(0)
        val sessionCalls = AtomicInteger(0)
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/tokens/grant") { exchange ->
            grantCalls.incrementAndGet()
            val escapedPem = DesktopHttpClient.escapeJson(publicKeyPem.replace("\n", "\\n"))
            val body = """{"grantId":"grant-recovery-1","info":"$infoB64","publicKey":"$escapedPem","kid":"1"}"""
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/tokens/sign") { exchange ->
            signCalls.incrementAndGet()
            val body = """{"blindSig":"$dummySigB64"}"""
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.createContext("/v1/session") { exchange ->
            sessionCalls.incrementAndGet()
            val body = """{"address":"10.8.0.9/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"198.51.100.77:51820"}"""
            val bytes = body.toByteArray()
            exchange.sendResponseHeaders(200, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
        server.start()
        val port = server.address.port

        try {
            val prefs = InMemoryPrefs()
            val secretStore = InMemoryDesktopSecretStore()
            val settings = DesktopSettingsStore(prefs, secretStore)
            settings.killSwitch = true
            settings.plan = "paid"
            settings.sessionToken = "desktop-bearer-secret"

            // Verify secrets are NOT stored in underlying preference map (stored exclusively in secretStore)
            assertNull(prefs.rawMap["session"])
            assertEquals("desktop-bearer-secret", secretStore.get("session"))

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
            val wgDriver = RecordingTunnelDriver()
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

            // Attempt reconnect with expired spares -> must temporarily open ARMED_TOKEN_RECOVERY
            // scoped ONLY to cached control-plane IP:port + agent IP:port with zero OS DNS,
            // then immediately tighten back to ARMED_TUNNEL_ACTIVE!
            val result = manager.connectToNode(
                agentUrl = "http://agent.recovery.invalid:$port",
                forceFreshToken = true,
            )
            assertTrue(result.connected, "Expected reconnect to succeed via pinned control-plane recovery, got $result")
            assertEquals(0, dnsCalls.get(), "Zero OS DNS lookups permitted during expired-spare recovery")
            assertEquals(1, grantCalls.get())
            assertEquals(1, signCalls.get())
            assertEquals(1, sessionCalls.get())

            // Verify exact kill-switch state transitions:
            // ARMED_BLACKHOLE -> ARMED_TOKEN_RECOVERY (scoped to 127.0.0.1:$port) -> ARMED_TUNNEL_ACTIVE (no CP exception!)
            val modes = ksDriver.appliedPolicies.map { it.mode }
            assertEquals(KillSwitchMode.ARMED_BLACKHOLE, modes.first())
            assertTrue(modes.contains(KillSwitchMode.ARMED_TOKEN_RECOVERY))
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, modes.last())
            assertFalse(modes.contains(KillSwitchMode.DISARMED), "Kill switch must NEVER disarm during recovery")

            val recoveryPolicy = ksDriver.appliedPolicies.first { it.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY }
            assertEquals(1000, recoveryPolicy.appUid)
            assertTrue(recoveryPolicy.controlPlaneEndpoints.any { it.ip == "127.0.0.1" && it.port == port })

            // Verify final active policy revoked control-plane recovery rules
            val finalActive = ksDriver.currentPolicy
            assertEquals(KillSwitchMode.ARMED_TUNNEL_ACTIVE, finalActive.mode)
            assertTrue(finalActive.controlPlaneEndpoints.isEmpty())

            // Verify failure during recovery stays in ARMED_BLACKHOLE (never disarms!)
            server.stop(0)
            val failResult = manager.connectToNode(
                agentUrl = "http://agent.recovery.invalid:$port",
                forceFreshToken = true,
            )
            assertFalse(failResult.connected)
            assertEquals(DesktopFailureReason.CONTROL_UNREACHABLE, failResult.failureReason)
            assertEquals(KillSwitchMode.ARMED_BLACKHOLE, ksDriver.currentPolicy.mode)
        } finally {
            runCatching { server.stop(0) }
            tempDir.deleteRecursively()
        }
    }

    @Test
    fun desktopServersApiParsesNestedProtocolObjectsCleanly() {
        val json = """
            {
              "servers": [
                {
                  "id": "de-fra-01",
                  "label": "No-Log Frankfurt",
                  "region": "eu-central",
                  "country": "DE",
                  "endpoint": "198.51.100.20:51820",
                  "publicKey": "c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=",
                  "load": 22,
                  "freeTier": true,
                  "agentUrl": "https://198.51.100.20:3001",
                  "protocols": {
                    "wireguard": { "enabled": true, "healthy": true, "port": 51820 },
                    "vless": { "enabled": true, "healthy": true, "port": 443, "flow": "xtls-rprx-vision" },
                    "hysteria2": { "enabled": true, "healthy": true, "port": 443 }
                  }
                }
              ]
            }
        """.trimIndent()
        val nodes = DesktopServersApi.parseServerNodes(json)
        assertEquals(1, nodes.size)
        assertEquals("de-fra-01", nodes[0].id)
        assertEquals("No-Log Frankfurt", nodes[0].label)
        assertEquals(22, nodes[0].load)
        assertEquals("https://198.51.100.20:3001", nodes[0].agentUrl)
    }

    @Test
    fun desktopRecoversAutomaticallyFrom409TokenInUseByReplacingSpentCachedToken() {
        val seenMessages = CopyOnWriteArrayList<String>()
        val seenPubKeys = CopyOnWriteArrayList<String>()
        val server = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
        server.createContext("/v1/session") { exchange ->
            val req = exchange.requestBody.bufferedReader().readText()
            val msg = DesktopHttpClient.extractJsonString(req, "message") ?: ""
            val pub = DesktopHttpClient.extractJsonString(req, "wgPublicKey") ?: ""
            seenMessages += msg
            seenPubKeys += pub
            if (msg == "spent-msg") {
                val bytes = """{"error":"token_in_use"}""".toByteArray()
                exchange.sendResponseHeaders(409, bytes.size.toLong())
                exchange.responseBody.use { it.write(bytes) }
            } else {
                val bytes = """{"address":"10.8.0.5/32","dns":"10.8.0.1","serverPublicKey":"c2VydmVyUHVibGljS2V5MTIzNDU2Nzg5MDEyMzQ1Njc4OTA=","endpoint":"198.51.100.2:51820"}""".toByteArray()
                exchange.sendResponseHeaders(200, bytes.size.toLong())
                exchange.responseBody.use { it.write(bytes) }
            }
        }
        server.start()
        val agentUrl = "http://127.0.0.1:${server.address.port}"

        try {
            val prefs = InMemoryPrefs()
            val settings = DesktopSettingsStore(prefs, InMemoryDesktopSecretStore())
            settings.killSwitch = true
            settings.plan = "paid"
            val oldKeys = WgKeyPair.generate()
            val futureMs = System.currentTimeMillis() + 3_600_000L
            settings.saveCachedBlindToken("spent-msg", "spent-sig", "spent-info", oldKeys.privateKeyBase64, futureMs)
            settings.saveSpareTokenPool(
                SpareTokenPool(listOf(UnusedBlindToken("fresh-msg", "fresh-sig", "fresh-info", futureMs))),
            )

            val ksDriver = RecordingKillSwitchDriver()
            val wgDriver = RecordingTunnelDriver()
            val client = DesktopVpnClient(
                apiBase = agentUrl,
                settingsStore = settings,
                tunnelDriver = wgDriver,
                killSwitchDriver = ksDriver,
            )

            val res = client.connectToNode(agentUrl)
            assertTrue(res.connected, "409 token_in_use on stale cached token must automatically recover using spare token")
            assertEquals(listOf("spent-msg", "fresh-msg"), seenMessages)
            assertEquals(oldKeys.publicKeyBase64, seenPubKeys[0])
            assertNotEquals(seenPubKeys[0], seenPubKeys[1], "Replacement token must use a fresh ephemeral WG keypair")
            assertEquals("fresh-msg", settings.readCachedBlindToken()?.prepared)
        } finally {
            server.stop(0)
        }
    }

    @Test
    fun osKeychainDriversPassSecretsStrictlyViaStdinAcrossLinuxMacOsWindowsAndMigrateLegacyPrefs() {
        val secretVal = "shuriko-top-secret-bearer-token-!@#\$"

        // 1. Linux libsecret (secret-tool)
        val linuxVault = LinkedHashMap<String, String>()
        val linuxCalls = mutableListOf<Pair<List<String>, String?>>()
        val linuxStore = OsDesktopKeychainStore(
            os = TargetOs.LINUX,
            serviceName = "dev.shuriko.vpn",
            allowEncryptedFileFallback = false,
            commandRunner = { cmd, stdin ->
                linuxCalls += cmd to stdin
                assertFalse(cmd.any { it.contains(secretVal) }, "Secret must NEVER appear in Linux argv")
                when (cmd[1]) {
                    "store" -> { linuxVault[cmd.last()] = stdin ?: ""; DesktopWgCliDriver.CommandOutput(0, "", "") }
                    "lookup" -> linuxVault[cmd.last()]?.let { DesktopWgCliDriver.CommandOutput(0, it, "") }
                        ?: DesktopWgCliDriver.CommandOutput(1, "", "")
                    "clear" -> { linuxVault.remove(cmd.last()); DesktopWgCliDriver.CommandOutput(0, "", "") }
                    else -> DesktopWgCliDriver.CommandOutput(1, "", "unknown")
                }
            },
        )
        assertEquals("linux-libsecret", linuxStore.backendName)
        assertTrue(linuxStore.put("session", secretVal))
        linuxStore.invalidateCache()
        assertEquals(secretVal, linuxStore.get("session"))
        assertFalse(linuxStore.lastOperationUsedFallback)
        assertTrue(linuxStore.delete("session"))
        assertNull(linuxStore.get("session"))

        // 2. macOS Keychain (security -i over stdin)
        val macVault = LinkedHashMap<String, String>()
        val macStore = OsDesktopKeychainStore(
            os = TargetOs.MACOS,
            serviceName = "dev.shuriko.vpn",
            allowEncryptedFileFallback = false,
            commandRunner = { cmd, stdin ->
                assertFalse(cmd.any { it.contains(secretVal) }, "Secret must NEVER appear in macOS argv")
                when {
                    cmd == listOf("security", "-i") -> {
                        val account = Regex("""-a\s+(\S+)""").find(stdin.orEmpty())!!.groupValues[1]
                        val b64 = Regex("""-w\s+(\S+)""").find(stdin.orEmpty())!!.groupValues[1]
                        macVault[account] = b64
                        DesktopWgCliDriver.CommandOutput(0, "", "")
                    }
                    cmd[1] == "find-generic-password" -> {
                        val account = cmd[cmd.indexOf("-a") + 1]
                        macVault[account]?.let { DesktopWgCliDriver.CommandOutput(0, it, "") }
                            ?: DesktopWgCliDriver.CommandOutput(44, "", "could not be found")
                    }
                    cmd[1] == "delete-generic-password" -> {
                        val account = cmd[cmd.indexOf("-a") + 1]
                        macVault.remove(account)
                        DesktopWgCliDriver.CommandOutput(0, "", "")
                    }
                    else -> DesktopWgCliDriver.CommandOutput(1, "", "unknown")
                }
            },
        )
        assertEquals("macos-keychain", macStore.backendName)
        assertTrue(macStore.put("session", secretVal))
        macStore.invalidateCache()
        assertEquals(secretVal, macStore.get("session"))
        assertTrue(macStore.delete("session"))
        assertNull(macStore.get("session"))

        // 3. Windows DPAPI (ProtectedData CurrentUser over stdin/stdout)
        val winDir = Files.createTempDirectory("shuriko-win-dpapi-test").toFile()
        try {
            val winStore = OsDesktopKeychainStore(
                os = TargetOs.WINDOWS,
                dpapiVaultDir = winDir,
                allowEncryptedFileFallback = false,
                commandRunner = { cmd, stdin ->
                    assertFalse(cmd.any { it.contains(secretVal) }, "Secret must NEVER appear in Windows PowerShell argv")
                    val script = cmd.last()
                    val path = Regex("""'([^']+\.dpapi)'""").find(script)!!.groupValues[1]
                    if (script.contains("::Protect(")) {
                        File(path).apply { parentFile?.mkdirs(); writeText("DPAPI:" + (stdin ?: "")) }
                        DesktopWgCliDriver.CommandOutput(0, "", "")
                    } else if (script.contains("::Unprotect(")) {
                        val raw = File(path).readText().removePrefix("DPAPI:")
                        DesktopWgCliDriver.CommandOutput(0, raw, "")
                    } else {
                        DesktopWgCliDriver.CommandOutput(1, "", "unexpected script")
                    }
                },
            )
            assertEquals("windows-dpapi", winStore.backendName)
            assertTrue(winStore.put("session", secretVal))
            assertTrue(File(winDir, "session.dpapi").isFile)
            winStore.invalidateCache()
            assertEquals(secretVal, winStore.get("session"))
            assertTrue(winStore.delete("session"))
            assertFalse(File(winDir, "session.dpapi").exists())
            assertNull(winStore.get("session"))
        } finally {
            winDir.deleteRecursively()
        }

        // 4. Legacy migration: both plaintext and enc:v1: in Preferences migrate into OS keychain and are wiped from Preferences
        val legacyDir = Files.createTempDirectory("shuriko-legacy-mig").toFile()
        try {
            val legacyCipher = DesktopSecretCipher(File(legacyDir, "secret.key"))
            val prefs = InMemoryPrefs()
            prefs.putString(DesktopSettingsStore.KEY_SESSION, "legacy-plaintext-session")
            prefs.putString(DesktopSettingsStore.KEY_WG_PRIVATE, legacyCipher.encrypt("legacy-aes-wg-key"))

            val settings = DesktopSettingsStore(prefs, linuxStore, legacyCipher)
            assertEquals("legacy-plaintext-session", settings.sessionToken)
            assertEquals("legacy-aes-wg-key", settings.wgPrivateKey)
            // Legacy Preferences entries must be wiped after migration!
            assertNull(prefs.rawMap[DesktopSettingsStore.KEY_SESSION])
            assertNull(prefs.rawMap[DesktopSettingsStore.KEY_WG_PRIVATE])
            // Keychain holds both migrated values
            linuxStore.invalidateCache()
            assertEquals("legacy-plaintext-session", linuxStore.get(DesktopSettingsStore.KEY_SESSION))
            assertEquals("legacy-aes-wg-key", linuxStore.get(DesktopSettingsStore.KEY_WG_PRIVATE))
        } finally {
            legacyDir.deleteRecursively()
        }
    }

    @Test
    fun liveLinuxLibsecretKeyringStoresReadsAndDeletesDesktopSecretsWithoutTouchingPreferences() {
        if (DesktopWgCliDriver.detectHostOs() != TargetOs.LINUX) return
        val probe = runCatching {
            OsDesktopKeychainStore.defaultRunWithStdin(
                listOf("dbus-send", "--session", "--dest=org.freedesktop.DBus", "--type=method_call", "--print-reply", "/org/freedesktop/DBus", "org.freedesktop.DBus.NameHasOwner", "string:org.freedesktop.secrets"),
                null,
            )
        }.getOrNull()
        if (probe == null || probe.exitCode != 0 || !probe.stdout.contains("true")) return

        val testService = "dev.shuriko.vpn.test.${UUID.randomUUID()}"
        val liveKeychain = OsDesktopKeychainStore(
            os = TargetOs.LINUX,
            serviceName = testService,
            allowEncryptedFileFallback = false,
        )
        val prefs = InMemoryPrefs()
        val settings = DesktopSettingsStore(prefs, liveKeychain)
        try {
            val wgKey = WgKeyPair.generate().privateKeyBase64
            settings.sessionToken = "live-libsecret-session-token"
            settings.saveCachedBlindToken("live-prep", "live-sig", "live-info", wgKey, System.currentTimeMillis() + 3_600_000L)
            settings.saveSpareTokenPool(
                SpareTokenPool(listOf(UnusedBlindToken("sp1", "ss1", "si1", System.currentTimeMillis() + 3_600_000L))),
            )

            // Zero secrets stored in Java Preferences!
            assertNull(prefs.rawMap[DesktopSettingsStore.KEY_SESSION])
            assertNull(prefs.rawMap[DesktopSettingsStore.KEY_PREPARED])
            assertNull(prefs.rawMap[DesktopSettingsStore.KEY_SIGNATURE])
            assertNull(prefs.rawMap[DesktopSettingsStore.KEY_WG_PRIVATE])
            assertNull(prefs.rawMap[DesktopSettingsStore.KEY_SPARE_TOKEN_POOL])

            // Simulate full app restart by clearing RAM cache -> must read back from real Linux libsecret!
            liveKeychain.invalidateCache()
            assertEquals("live-libsecret-session-token", settings.sessionToken)
            assertFalse(liveKeychain.lastOperationUsedFallback)
            val reloadedToken = settings.readCachedBlindToken()
            assertEquals("live-prep", reloadedToken?.prepared)
            assertEquals(wgKey, reloadedToken?.wgPrivateKey)
            assertEquals(1, settings.loadSpareTokenPool().size())

            // Clearing cached token removes secrets from libsecret too
            settings.clearCachedToken()
            liveKeychain.invalidateCache()
            assertNull(settings.readCachedBlindToken())
        } finally {
            liveKeychain.delete(DesktopSettingsStore.KEY_SESSION)
            liveKeychain.delete(DesktopSettingsStore.KEY_PREPARED)
            liveKeychain.delete(DesktopSettingsStore.KEY_SIGNATURE)
            liveKeychain.delete(DesktopSettingsStore.KEY_WG_PRIVATE)
            liveKeychain.delete(DesktopSettingsStore.KEY_SPARE_TOKEN_POOL)
        }
    }
}
