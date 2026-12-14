package dev.shuriko.vpn.desktop.core.storage

import dev.shuriko.vpn.connect.DesktopSecretCipher
import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.desktop.testutil.InMemoryDesktopPreferencesStore
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.token.UnusedBlindToken
import org.junit.Assume.assumeTrue
import java.io.File
import java.nio.file.Files
import java.util.UUID
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopKeychainStoreTest {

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
            val prefs = InMemoryDesktopPreferencesStore()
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
    fun encryptedFileFallbackAndKeySanitizationWorkWhenOsKeychainUnavailable() {
        val tempDir = Files.createTempDirectory("shuriko-kc-fallback").toFile()
        try {
            val cipher = DesktopSecretCipher(File(tempDir, "secret.key"))
            val vaultDir = File(tempDir, "vault")
            val store = OsDesktopKeychainStore(
                os = TargetOs.LINUX,
                commandRunner = { _, _ -> DesktopWgCliDriver.CommandOutput(1, "", "No keyring daemon") },
                allowEncryptedFileFallback = true,
                fallbackVaultDir = vaultDir,
                fallbackCipherProvider = { cipher },
            )

            assertFalse(store.put("../bad-key", "val"))
            assertNull(store.get("../bad-key"))

            assertTrue(store.put("session", "fallback-secret-token"))
            assertTrue(store.lastOperationUsedFallback)
            assertTrue(File(vaultDir, "session.enc").isFile)

            store.invalidateCache()
            assertEquals("fallback-secret-token", store.get("session"))
            assertTrue(store.delete("session"))
            assertFalse(File(vaultDir, "session.enc").exists())
        } finally {
            tempDir.deleteRecursively()
        }
    }

    @Test
    fun inMemorySecretStoreRoundTripsAndSnapshots() {
        val store = InMemoryDesktopSecretStore()
        assertEquals("in-memory", store.backendName)
        assertTrue(store.put("k1", "v1"))
        assertEquals("v1", store.get("k1"))
        assertEquals(mapOf("k1" to "v1"), store.snapshot())
        assertTrue(store.delete("k1"))
        assertNull(store.get("k1"))
    }

    @Test
    fun liveLinuxLibsecretKeyringStoresReadsAndDeletesDesktopSecretsWithoutTouchingPreferences() {
        assumeTrue(
            "[STAGING] Set SHURIKO_STAGING_DEVICE=1 on Linux desktop with org.freedesktop.secrets",
            System.getenv("SHURIKO_STAGING_DEVICE") == "1" && DesktopWgCliDriver.detectHostOs() == TargetOs.LINUX,
        )
        val probe = runCatching {
            OsDesktopKeychainStore.defaultRunWithStdin(
                listOf("dbus-send", "--session", "--dest=org.freedesktop.DBus", "--type=method_call", "--print-reply", "/org/freedesktop/DBus", "org.freedesktop.DBus.NameHasOwner", "string:org.freedesktop.secrets"),
                null,
            )
        }.getOrNull()
        assumeTrue(
            "[STAGING] org.freedesktop.secrets D-Bus service unavailable",
            probe != null && probe.exitCode == 0 && probe.stdout.contains("true"),
        )

        val testService = "dev.shuriko.vpn.test.${UUID.randomUUID()}"
        val liveKeychain = OsDesktopKeychainStore(
            os = TargetOs.LINUX,
            serviceName = testService,
            allowEncryptedFileFallback = false,
        )
        val prefs = InMemoryDesktopPreferencesStore()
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
