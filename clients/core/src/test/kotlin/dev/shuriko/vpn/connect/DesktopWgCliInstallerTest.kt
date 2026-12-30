package dev.shuriko.vpn.connect

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import org.junit.jupiter.api.io.TempDir

class DesktopWgCliInstallerTest {

    @TempDir
    lateinit var tempDir: java.io.File
    @Test
    fun `returns immediately when WireGuard is already installed`() {
        val invoked = mutableListOf<List<String>>()
        val installer = DesktopWgCliInstaller(
            os = TargetOs.LINUX,
            commandRunner = { cmd ->
                invoked += cmd
                DesktopWgCliDriver.CommandOutput(0, "", "")
            },
            isInstalledCheck = { true },
            binaryExists = { true },
        )

        val result = installer.install()
        assertTrue(result.installed)
        assertEquals("existing", result.method)
        assertTrue(invoked.isEmpty())
    }

    @Test
    fun `windows tries winget first and succeeds`() {
        var installed = false
        val invoked = mutableListOf<List<String>>()
        val installer = DesktopWgCliInstaller(
            os = TargetOs.WINDOWS,
            commandRunner = { cmd ->
                invoked += cmd
                if (cmd.firstOrNull() == "winget") {
                    installed = true
                }
                DesktopWgCliDriver.CommandOutput(0, "ok", "")
            },
            isInstalledCheck = { installed },
            binaryExists = { it == "winget" },
            fileDownloader = { _, _ -> false },
            downloadDir = java.io.File(tempDir, "shuriko-vpn"),
        )

        val result = installer.install()
        assertTrue(result.installed)
        assertEquals("winget", result.method)
        assertEquals("winget", invoked.first().first())
    }

    @Test
    fun `windows falls back from winget to choco then official installer`() {
        var installed = false
        var downloadedUrl: String? = null
        val invoked = mutableListOf<List<String>>()
        val installer = DesktopWgCliInstaller(
            os = TargetOs.WINDOWS,
            commandRunner = { cmd ->
                invoked += cmd
                if (cmd.firstOrNull() == "powershell.exe" && downloadedUrl != null) {
                    installed = true
                }
                DesktopWgCliDriver.CommandOutput(0, "", "")
            },
            isInstalledCheck = { installed },
            binaryExists = { it == "winget" || it == "choco" },
            fileDownloader = { url, file ->
                downloadedUrl = url
                file.writeBytes(byteArrayOf(1, 2, 3))
                true
            },
            downloadDir = java.io.File(tempDir, "shuriko-vpn"),
        )

        val result = installer.install()
        assertTrue(result.installed)
        assertEquals("official-installer", result.method)
        assertEquals(DesktopWgCliInstaller.WINDOWS_WIREGUARD_INSTALLER_URL, downloadedUrl)
        assertEquals(3, invoked.size)
        assertEquals("winget", invoked[0].first())
        assertEquals("powershell.exe", invoked[1].first())
        assertEquals("powershell.exe", invoked[2].first())
    }

    @Test
    fun `linux uses pkexec with detected pacman when non-root`() {
        var installed = false
        val invoked = mutableListOf<List<String>>()
        val installer = DesktopWgCliInstaller(
            os = TargetOs.LINUX,
            commandRunner = { cmd ->
                invoked += cmd
                when {
                    cmd == listOf("id", "-u") -> DesktopWgCliDriver.CommandOutput(0, "1000\n", "")
                    cmd.firstOrNull() == "pkexec" -> {
                        installed = true
                        DesktopWgCliDriver.CommandOutput(0, "", "")
                    }
                    else -> DesktopWgCliDriver.CommandOutput(1, "", "")
                }
            },
            isInstalledCheck = { installed },
            binaryExists = { it == "pacman" || it == "pkexec" },
        )

        val result = installer.install()
        assertTrue(result.installed)
        assertEquals("pacman", result.method)
        assertEquals(
            listOf("pkexec", "pacman", "-S", "--noconfirm", "--needed", "wireguard-tools"),
            invoked.last(),
        )
    }

    @Test
    fun `linux runs apt-get directly when already root`() {
        var installed = false
        val invoked = mutableListOf<List<String>>()
        val installer = DesktopWgCliInstaller(
            os = TargetOs.LINUX,
            commandRunner = { cmd ->
                invoked += cmd
                when {
                    cmd == listOf("id", "-u") -> DesktopWgCliDriver.CommandOutput(0, "0\n", "")
                    cmd.firstOrNull() == "sh" -> {
                        installed = true
                        DesktopWgCliDriver.CommandOutput(0, "", "")
                    }
                    else -> DesktopWgCliDriver.CommandOutput(1, "", "")
                }
            },
            isInstalledCheck = { installed },
            binaryExists = { it == "apt-get" },
        )

        val result = installer.install()
        assertTrue(result.installed)
        assertEquals("apt-get", result.method)
        assertEquals("sh", invoked.last().first())
    }

    @Test
    fun `macos installs wireguard-tools via Homebrew when present`() {
        var installed = false
        val invoked = mutableListOf<List<String>>()
        val installer = DesktopWgCliInstaller(
            os = TargetOs.MACOS,
            commandRunner = { cmd ->
                invoked += cmd
                if (cmd.lastOrNull() == "wireguard-tools") {
                    installed = true
                }
                DesktopWgCliDriver.CommandOutput(0, "", "")
            },
            isInstalledCheck = { installed },
            binaryExists = { it == "brew" },
        )

        val result = installer.install()
        assertTrue(result.installed)
        assertEquals("homebrew", result.method)
        // `resolveMacHomebrew()` probes the real filesystem first, so the runner's Homebrew
        // path (/opt/homebrew/bin/brew on Apple Silicon) is used instead of the bare `brew`.
        val command = invoked.single()
        assertTrue(command.first().endsWith("brew"))
        assertEquals(listOf("install", "wireguard-tools"), command.drop(1))
    }

    @Test
    fun `linux returns helpful error when no package manager exists`() {
        val installer = DesktopWgCliInstaller(
            os = TargetOs.LINUX,
            commandRunner = { DesktopWgCliDriver.CommandOutput(0, "1000\n", "") },
            isInstalledCheck = { false },
            binaryExists = { false },
        )

        val result = installer.install()
        assertFalse(result.installed)
        assertTrue(result.message.contains("wireguard-tools"))
    }
}
