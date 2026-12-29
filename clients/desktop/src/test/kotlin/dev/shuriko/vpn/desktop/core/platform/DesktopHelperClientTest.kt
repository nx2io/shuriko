package dev.shuriko.vpn.desktop.core.platform

import dev.shuriko.vpn.connect.TargetOs
import java.io.File
import java.nio.file.FileSystems
import java.nio.file.Files
import java.nio.file.attribute.PosixFilePermission
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class DesktopHelperClientTest {
    @Test
    fun packagedNonExecutableResourceIsCopiedToPrivateRunnableHelper() {
        if (!FileSystems.getDefault().supportedFileAttributeViews().contains("posix")) return
        val root = Files.createTempDirectory("shuriko-helper-test").toFile()
        val source = File(root, "shuriko-helper").apply { writeText("test-helper") }
        Files.setPosixFilePermissions(
            source.toPath(),
            setOf(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE),
        )
        val prepared = prepareExecutableHelper(source, TargetOs.LINUX, File(root, "home"))
        assertNotNull(prepared)
        assertTrue(prepared.canExecute())
        assertTrue(prepared.absolutePath.startsWith(File(root, "home").absolutePath))
        assertEquals("test-helper", prepared.readText())
    }

    @Test
    fun existingExecutableIsNotCopied() {
        val source = Files.createTempFile("shuriko-helper", ".bin").toFile()
        source.setExecutable(true, true)
        assertEquals(source, prepareExecutableHelper(source, TargetOs.LINUX))
    }

    @Test
    fun linuxDisconnectIncludesHelperStderr() {
        if (!FileSystems.getDefault().supportedFileAttributeViews().contains("posix")) return
        val script = Files.createTempFile("shuriko-helper-failure", ".sh").toFile()
        script.writeText("#!/bin/sh\necho 'polkit test failure' >&2\nexit 1\n")
        script.setExecutable(true, true)
        val client = DesktopHelperClient(TargetOs.LINUX, script) { listOf(it) }
        try {
            assertEquals("helper closed the connection: polkit test failure", client.startEngine("{}"))
        } finally {
            client.shutdown()
        }
    }
}
