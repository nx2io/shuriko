package dev.shuriko.vpn.desktop.core.storage

import dev.shuriko.vpn.connect.DesktopSecretCipher
import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.connect.TargetOs
import java.io.File
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.nio.file.attribute.PosixFilePermission
import java.util.Base64
import java.util.Optional
import java.util.concurrent.ConcurrentHashMap

/**
 * Platform secret store abstraction for desktop credentials (session tokens, cached blind tokens,
 * ephemeral WireGuard private keys, and spare blind token pools).
 */
interface DesktopSecretStore {
    val backendName: String

    fun get(key: String): String?
    fun put(key: String, value: String): Boolean
    fun delete(key: String): Boolean
}

/**
 * Isolated in-memory secret store used by unit tests backed by `InMemoryPreferencesStore` so
 * unrelated tests never touch the developer's live OS keychain.
 */
class InMemoryDesktopSecretStore : DesktopSecretStore {
    override val backendName: String = "in-memory"
    private val map = ConcurrentHashMap<String, String>()

    override fun get(key: String): String? = map[key]

    override fun put(key: String, value: String): Boolean {
        map[key] = value
        return true
    }

    override fun delete(key: String): Boolean {
        map.remove(key)
        return true
    }

    fun snapshot(): Map<String, String> = map.toMap()
}

/**
 * OS-native desktop secret store:
 * - **Linux**: Freedesktop Secret Service / `libsecret` (`secret-tool`), passing secrets strictly
 *   over `stdin` so secret material never appears in process arguments (`/proc/<pid>/cmdline`).
 * - **macOS**: Apple Keychain (`security -i` interactive `stdin` mode for writes,
 *   `security find-generic-password` / `delete-generic-password` for reads/deletes).
 * - **Windows**: Windows DPAPI (`System.Security.Cryptography.ProtectedData` with
 *   `DataProtectionScope.CurrentUser` + application entropy), reading/writing secrets strictly
 *   over `stdin`/`stdout` with zero 2.5 KB Credential Manager size ceiling.
 *
 * Keeps a RAM-only cache keyed by account name so hot paths (e.g. reading `sessionToken` for API
 * headers) do not spawn a subprocess on every request, while every write/delete hits the OS vault
 * synchronously.
 *
 * When running on a headless Linux environment with no running Secret Service daemon, optionally
 * falls back to an AES-256-GCM encrypted per-key vault file (never plaintext in `Preferences`).
 */
class OsDesktopKeychainStore(
    private val os: TargetOs = DesktopWgCliDriver.detectHostOs(),
    private val serviceName: String = DEFAULT_SERVICE_NAME,
    private val commandRunner: (List<String>, String?) -> DesktopWgCliDriver.CommandOutput = ::defaultRunWithStdin,
    private val dpapiVaultDir: File = defaultWindowsDpapiDir(),
    private val allowEncryptedFileFallback: Boolean = true,
    private val fallbackVaultDir: File = defaultFallbackVaultDir(os),
    private val fallbackCipherProvider: () -> DesktopSecretCipher = { DesktopSecretCipher() },
) : DesktopSecretStore {

    private val cache = ConcurrentHashMap<String, Optional<String>>()

    @Volatile
    var lastOperationUsedFallback: Boolean = false
        private set

    override val backendName: String
        get() = when (os) {
            TargetOs.LINUX -> "linux-libsecret"
            TargetOs.MACOS -> "macos-keychain"
            TargetOs.WINDOWS -> "windows-dpapi"
            else -> "fallback-aes-gcm"
        }

    fun invalidateCache() {
        cache.clear()
    }

    override fun get(key: String): String? {
        val cleanKey = sanitizeAccountKey(key) ?: return null
        cache[cleanKey]?.let { return it.orElse(null) }

        val nativeResult = readFromOsKeychain(cleanKey)
        if (nativeResult.succeeded) {
            lastOperationUsedFallback = false
            cache[cleanKey] = Optional.ofNullable(nativeResult.value)
            return nativeResult.value
        }

        if (allowEncryptedFileFallback) {
            val fallbackVal = readFallbackEncrypted(cleanKey)
            if (fallbackVal != null) {
                lastOperationUsedFallback = true
                cache[cleanKey] = Optional.of(fallbackVal)
                return fallbackVal
            }
        }
        cache[cleanKey] = Optional.empty()
        return null
    }

    override fun put(key: String, value: String): Boolean {
        val cleanKey = sanitizeAccountKey(key) ?: return false
        val encoded = encodeSecret(value)
        val ok = writeToOsKeychain(cleanKey, encoded)
        if (ok) {
            lastOperationUsedFallback = false
            cache[cleanKey] = Optional.of(value)
            // Remove any stale headless fallback file now that the OS keychain accepted it
            deleteFallbackEncrypted(cleanKey)
            return true
        }
        if (allowEncryptedFileFallback) {
            val fbOk = writeFallbackEncrypted(cleanKey, value)
            if (fbOk) {
                lastOperationUsedFallback = true
                cache[cleanKey] = Optional.of(value)
                return true
            }
        }
        return false
    }

    override fun delete(key: String): Boolean {
        val cleanKey = sanitizeAccountKey(key) ?: return false
        cache.remove(cleanKey)
        val nativeDeleted = deleteFromOsKeychain(cleanKey)
        val fallbackDeleted = deleteFallbackEncrypted(cleanKey)
        return nativeDeleted || fallbackDeleted
    }

    private data class ReadResult(
        val succeeded: Boolean,
        val value: String?,
    )

    private fun readFromOsKeychain(account: String): ReadResult {
        return when (os) {
            TargetOs.LINUX -> {
                val out = runCatching {
                    commandRunner(
                        listOf("secret-tool", "lookup", "service", serviceName, "account", account),
                        null,
                    )
                }.getOrNull() ?: return ReadResult(false, null)
                when {
                    out.exitCode == 0 -> ReadResult(true, decodeSecret(out.stdout.trim()))
                    out.stderr.isBlank() && out.stdout.isBlank() -> {
                        // `secret-tool lookup` exits with code 1 and empty stderr when the key is not found
                        ReadResult(true, null)
                    }
                    else -> ReadResult(false, null)
                }
            }

            TargetOs.MACOS -> {
                val out = runCatching {
                    commandRunner(
                        listOf("security", "find-generic-password", "-s", serviceName, "-a", account, "-w"),
                        null,
                    )
                }.getOrNull() ?: return ReadResult(false, null)
                when {
                    out.exitCode == 0 -> ReadResult(true, decodeSecret(out.stdout.trim()))
                    out.exitCode == 44 || out.stderr.contains("could not be found", ignoreCase = true) -> {
                        // errSecItemNotFound (44)
                        ReadResult(true, null)
                    }
                    else -> ReadResult(false, null)
                }
            }

            TargetOs.WINDOWS -> {
                val blobFile = dpapiFileFor(account)
                if (!blobFile.isFile) return ReadResult(true, null)
                val escapedPath = escapePowerShellSingleQuoted(blobFile.absolutePath)
                val script = buildWindowsDpapiUnprotectScript(escapedPath)
                val out = runCatching {
                    commandRunner(
                        listOf(
                            "powershell.exe",
                            "-NoProfile",
                            "-NonInteractive",
                            "-ExecutionPolicy",
                            "Bypass",
                            "-Command",
                            script,
                        ),
                        null,
                    )
                }.getOrNull() ?: return ReadResult(false, null)
                if (out.exitCode == 0) {
                    ReadResult(true, decodeSecret(out.stdout.trim()))
                } else {
                    ReadResult(false, null)
                }
            }

            else -> ReadResult(false, null)
        }
    }

    private fun writeToOsKeychain(account: String, encodedValue: String): Boolean = when (os) {
        TargetOs.LINUX -> {
            val out = runCatching {
                commandRunner(
                    listOf(
                        "secret-tool",
                        "store",
                        "--label=Shuriko VPN ($account)",
                        "service",
                        serviceName,
                        "account",
                        account,
                    ),
                    encodedValue,
                )
            }.getOrNull()
            out != null && out.exitCode == 0
        }

        TargetOs.MACOS -> {
            // Pass the add-generic-password command over stdin to `security -i` so the secret
            // never appears in argv (`ps` output).
            val interactiveCmd =
                "add-generic-password -U -s $serviceName -a $account -l \"Shuriko VPN ($account)\" -w $encodedValue\n"
            val out = runCatching {
                commandRunner(listOf("security", "-i"), interactiveCmd)
            }.getOrNull()
            out != null && out.exitCode == 0
        }

        TargetOs.WINDOWS -> {
            val blobFile = dpapiFileFor(account)
            runCatching { blobFile.parentFile?.mkdirs() }
            val escapedPath = escapePowerShellSingleQuoted(blobFile.absolutePath)
            val script = buildWindowsDpapiProtectScript(escapedPath)
            val out = runCatching {
                commandRunner(
                    listOf(
                        "powershell.exe",
                        "-NoProfile",
                        "-NonInteractive",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-Command",
                        script,
                    ),
                    encodedValue,
                )
            }.getOrNull()
            out != null && out.exitCode == 0
        }

        else -> false
    }

    private fun deleteFromOsKeychain(account: String): Boolean = when (os) {
        TargetOs.LINUX -> {
            val out = runCatching {
                commandRunner(
                    listOf("secret-tool", "clear", "service", serviceName, "account", account),
                    null,
                )
            }.getOrNull()
            out != null && out.exitCode == 0
        }

        TargetOs.MACOS -> {
            val out = runCatching {
                commandRunner(
                    listOf("security", "delete-generic-password", "-s", serviceName, "-a", account),
                    null,
                )
            }.getOrNull()
            out != null && (out.exitCode == 0 || out.exitCode == 44)
        }

        TargetOs.WINDOWS -> {
            val blobFile = dpapiFileFor(account)
            !blobFile.exists() || runCatching { blobFile.delete() }.getOrDefault(false)
        }

        else -> false
    }

    private fun dpapiFileFor(account: String): File = File(dpapiVaultDir, "$account.dpapi")

    private fun fallbackFileFor(account: String): File = File(fallbackVaultDir, "$account.enc")

    private fun readFallbackEncrypted(account: String): String? {
        val file = fallbackFileFor(account)
        if (!file.isFile) return null
        val raw = runCatching { file.readText(StandardCharsets.UTF_8).trim() }.getOrNull() ?: return null
        val cipher = fallbackCipherProvider()
        if (!cipher.isEncrypted(raw)) return null
        return cipher.decrypt(raw)
    }

    private fun writeFallbackEncrypted(account: String, plaintext: String): Boolean = runCatching {
        val cipher = fallbackCipherProvider()
        val encrypted = cipher.encrypt(plaintext)
        fallbackVaultDir.mkdirs()
        val target = fallbackFileFor(account)
        val tmp = File(fallbackVaultDir, "$account.enc.tmp")
        tmp.writeText(encrypted, StandardCharsets.UTF_8)
        restrictOwnerOnly(tmp)
        Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
        restrictOwnerOnly(target)
        true
    }.getOrDefault(false)

    private fun deleteFallbackEncrypted(account: String): Boolean {
        val file = fallbackFileFor(account)
        return !file.exists() || runCatching { file.delete() }.getOrDefault(false)
    }

    companion object {
        const val DEFAULT_SERVICE_NAME = "dev.shuriko.vpn"
        private const val DPAPI_ENTROPY = "dev.shuriko.vpn.dpapi.v1"

        internal fun sanitizeAccountKey(raw: String): String? {
            val trimmed = raw.trim()
            if (trimmed.isEmpty() || trimmed.length > 64) return null
            if (!trimmed.all { it.isLetterOrDigit() || it == '_' || it == '-' || it == '.' }) return null
            return trimmed
        }

        internal fun encodeSecret(value: String): String =
            Base64.getEncoder().encodeToString(value.toByteArray(StandardCharsets.UTF_8))

        internal fun decodeSecret(encoded: String): String? {
            if (encoded.isEmpty()) return null
            return runCatching {
                String(Base64.getDecoder().decode(encoded), StandardCharsets.UTF_8)
            }.getOrNull()
        }

        internal fun escapePowerShellSingleQuoted(value: String): String = value.replace("'", "''")

        internal fun buildWindowsDpapiProtectScript(escapedPath: String): String =
            "\$ErrorActionPreference='Stop'; " +
                "Add-Type -AssemblyName System.Security; " +
                "\$plain=[Console]::In.ReadToEnd().Trim(); " +
                "\$bytes=[System.Text.Encoding]::UTF8.GetBytes(\$plain); " +
                "\$entropy=[System.Text.Encoding]::UTF8.GetBytes('$DPAPI_ENTROPY'); " +
                "\$protected=[System.Security.Cryptography.ProtectedData]::Protect(\$bytes,\$entropy,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); " +
                "\$dir=Split-Path -Parent '$escapedPath'; " +
                "if(\$dir -and -not (Test-Path \$dir)){ New-Item -ItemType Directory -Path \$dir -Force | Out-Null }; " +
                "[System.IO.File]::WriteAllText('$escapedPath',[Convert]::ToBase64String(\$protected))"

        internal fun buildWindowsDpapiUnprotectScript(escapedPath: String): String =
            "\$ErrorActionPreference='Stop'; " +
                "Add-Type -AssemblyName System.Security; " +
                "\$b64=[System.IO.File]::ReadAllText('$escapedPath').Trim(); " +
                "\$protected=[Convert]::FromBase64String(\$b64); " +
                "\$entropy=[System.Text.Encoding]::UTF8.GetBytes('$DPAPI_ENTROPY'); " +
                "\$bytes=[System.Security.Cryptography.ProtectedData]::Unprotect(\$protected,\$entropy,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); " +
                "[Console]::Out.Write([System.Text.Encoding]::UTF8.GetString(\$bytes))"

        fun defaultWindowsDpapiDir(): File {
            val base = System.getenv("LOCALAPPDATA")?.takeIf { it.isNotBlank() }
                ?: System.getenv("APPDATA")?.takeIf { it.isNotBlank() }
                ?: System.getProperty("user.home")
            return File(File(base, "ShurikoVPN"), "vault")
        }

        fun defaultFallbackVaultDir(os: TargetOs = DesktopWgCliDriver.detectHostOs()): File {
            val dir = when (os) {
                TargetOs.WINDOWS -> {
                    val base = System.getenv("LOCALAPPDATA")?.takeIf { it.isNotBlank() }
                        ?: System.getenv("APPDATA")?.takeIf { it.isNotBlank() }
                        ?: System.getProperty("user.home")
                    File(base, "ShurikoVPN")
                }
                TargetOs.MACOS -> File(System.getProperty("user.home"), "Library/Application Support/ShurikoVPN")
                else -> {
                    val xdg = System.getenv("XDG_CONFIG_HOME")?.takeIf { it.isNotBlank() }
                        ?: File(System.getProperty("user.home"), ".config").absolutePath
                    File(xdg, "shuriko-vpn")
                }
            }
            return File(dir, "vault")
        }

        private fun restrictOwnerOnly(file: File) {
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

        internal fun defaultRunWithStdin(
            command: List<String>,
            stdin: String?,
        ): DesktopWgCliDriver.CommandOutput {
            val process = ProcessBuilder(command).start()
            if (stdin != null) {
                process.outputStream.use { it.write(stdin.toByteArray(StandardCharsets.UTF_8)) }
            } else {
                runCatching { process.outputStream.close() }
            }
            val stdout = process.inputStream.bufferedReader().use { it.readText() }
            val stderr = process.errorStream.bufferedReader().use { it.readText() }
            val code = process.waitFor()
            return DesktopWgCliDriver.CommandOutput(code, stdout, stderr)
        }
    }
}
