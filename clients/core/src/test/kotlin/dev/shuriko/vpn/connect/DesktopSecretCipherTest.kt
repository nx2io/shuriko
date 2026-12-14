package dev.shuriko.vpn.connect

import java.io.File
import java.nio.file.Files
import java.nio.file.attribute.PosixFilePermission
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopSecretCipherTest {

    @Test
    fun desktopSecretCipherEncryptsAtRestAndMigratesLegacyPlaintext() {
        val tempDir = Files.createTempDirectory("shuriko-cipher-test").toFile()
        try {
            val keyFile = File(tempDir, "secret.key")
            val cipher = DesktopSecretCipher(keyFile)

            val enc1 = cipher.encrypt("super-secret-blind-token")
            val enc2 = cipher.encrypt("super-secret-blind-token")
            assertTrue(cipher.isEncrypted(enc1))
            assertNotEquals(enc1, enc2, "Fresh GCM IV should produce distinct ciphertexts")
            assertFalse(enc1.contains("super-secret-blind-token"))
            assertEquals("super-secret-blind-token", cipher.decrypt(enc1))
            assertEquals("super-secret-blind-token", cipher.decrypt(enc2))

            // Legacy plaintext passes through cleanly
            assertEquals("legacy-plain-value", cipher.decrypt("legacy-plain-value"))
            assertNull(cipher.decrypt(null))
            assertFalse(cipher.isEncrypted("legacy-plain-value"))
            assertFalse(cipher.isEncrypted(null))

            // Tampered / malformed ciphertext returns null (AEAD authentication failure)
            val tampered = enc1.dropLast(2) + if (enc1.endsWith("AA")) "BB" else "AA"
            assertNull(cipher.decrypt(tampered))
            assertNull(cipher.decrypt("enc:v1:not_valid_base64!!!"))
            assertNull(cipher.decrypt("enc:v1:AAAA"))

            // Reloading from disk keyfile decrypts previously written ciphertext
            val reloadedCipher = DesktopSecretCipher(keyFile)
            assertEquals("super-secret-blind-token", reloadedCipher.decrypt(enc1))
            assertNotNull(keyFile.takeIf { it.isFile && it.length() == 32L })

            // Verify POSIX 0600 permissions when running on POSIX filesystem
            if (DesktopWgCliDriver.detectHostOs() != TargetOs.WINDOWS) {
                val perms = Files.getPosixFilePermissions(keyFile.toPath())
                assertEquals(
                    setOf(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE),
                    perms,
                )
            }
        } finally {
            tempDir.deleteRecursively()
        }
    }
}
