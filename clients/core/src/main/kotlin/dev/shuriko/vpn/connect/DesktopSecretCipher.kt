package dev.shuriko.vpn.connect

import java.io.File
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.attribute.PosixFilePermission
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Authenticated AES-256-GCM encryption for Desktop secrets (session tokens, spare blind tokens,
 * and cached control-plane IPs) stored in desktop preferences.
 *
 * Key material lives in a 0600 user-private file under `~/.config/shuriko-vpn/secret.key`
 * (or `%APPDATA%\ShurikoVPN\secret.key` on Windows), keeping secrets encrypted at rest instead
 * of plaintext in Java `Preferences` XML/Registry entries.
 */
class DesktopSecretCipher(
    private val keyFile: File = defaultKeyFile(),
) {
    private val random = SecureRandom()

    @Volatile
    private var cachedKey: SecretKeySpec? = null

    fun isEncrypted(raw: String?): Boolean = raw?.startsWith(PREFIX) == true

    fun encrypt(plaintext: String): String {
        val key = getOrCreateKey()
        val iv = ByteArray(IV_BYTES).also { random.nextBytes(it) }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
        val ciphertext = cipher.doFinal(plaintext.toByteArray(StandardCharsets.UTF_8))
        val combined = ByteArray(iv.size + ciphertext.size)
        iv.copyInto(combined, 0)
        ciphertext.copyInto(combined, iv.size)
        return PREFIX + Base64.getEncoder().encodeToString(combined)
    }

    /**
     * Decrypts a value previously produced by [encrypt], or passes through legacy plaintext values
     * seamlessly so callers can transparently migrate them on next write.
     */
    fun decrypt(raw: String?): String? {
        if (raw == null) return null
        if (!isEncrypted(raw)) return raw
        val key = getOrCreateKey()
        return runCatching {
            val combined = Base64.getDecoder().decode(raw.removePrefix(PREFIX))
            if (combined.size <= IV_BYTES) return null
            val iv = combined.copyOfRange(0, IV_BYTES)
            val ciphertext = combined.copyOfRange(IV_BYTES, combined.size)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
            String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8)
        }.getOrNull()
    }

    private fun getOrCreateKey(): SecretKeySpec {
        cachedKey?.let { return it }
        synchronized(this) {
            cachedKey?.let { return it }
            val keyBytes = if (keyFile.isFile && keyFile.length() == KEY_BYTES.toLong()) {
                keyFile.readBytes()
            } else {
                val fresh = ByteArray(KEY_BYTES).also { random.nextBytes(it) }
                keyFile.parentFile?.mkdirs()
                keyFile.writeBytes(fresh)
                restrictFilePermissions(keyFile)
                fresh
            }
            return SecretKeySpec(keyBytes, "AES").also { cachedKey = it }
        }
    }

    companion object {
        private const val PREFIX = "enc:v1:"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val KEY_BYTES = 32
        private const val IV_BYTES = 12
        private const val TAG_BITS = 128

        fun defaultKeyFile(): File {
            val os = DesktopWgCliDriver.detectHostOs()
            val dir = when (os) {
                TargetOs.WINDOWS -> {
                    val appData = System.getenv("APPDATA")?.takeIf { it.isNotBlank() }
                        ?: System.getProperty("user.home")
                    File(appData, "ShurikoVPN")
                }
                TargetOs.MACOS -> File(System.getProperty("user.home"), "Library/Application Support/ShurikoVPN")
                else -> {
                    val xdg = System.getenv("XDG_CONFIG_HOME")?.takeIf { it.isNotBlank() }
                        ?: File(System.getProperty("user.home"), ".config").absolutePath
                    File(xdg, "shuriko-vpn")
                }
            }
            return File(dir, "secret.key")
        }

        private fun restrictFilePermissions(file: File) {
            runCatching {
                Files.setPosixFilePermissions(
                    file.toPath(),
                    setOf(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE),
                )
            }
            runCatching {
                file.setReadable(false, false)
                file.setWritable(false, false)
                file.setReadable(true, true)
                file.setWritable(true, true)
            }
        }
    }
}
