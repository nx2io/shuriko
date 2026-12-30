// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
package dev.shuriko.vpn.desktop.core.platform

import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.SocketException
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Loopback single-instance guard for the desktop app.
 *
 * Closing the window only hides the app to the tray, so launching the app again
 * while an instance is already running used to start a second process and add a
 * second identical tray icon (the Windows tray popup showed the same icon several
 * times in a row). The primary instance binds a fixed loopback port; later
 * instances fail to bind, verify via handshake that the port really belongs to
 * Shuriko, ask the primary to surface its window, and exit without ever touching
 * the system tray.
 *
 * Built strictly on `java.base` sockets so the packaged runtime keeps working
 * without optional platform modules.
 */
class DesktopSingleInstanceGuard(
    private val port: Int = DEFAULT_PORT,
    private val host: String = "127.0.0.1",
) {
    private val lock = Any()
    private val closed = AtomicBoolean(false)
    private var serverSocket: ServerSocket? = null
    private var acceptThread: Thread? = null
    private val _showRequests = MutableStateFlow(0L)

    /** Increments every time another instance asks this one to show its window. */
    val showRequests: StateFlow<Long> get() = _showRequests

    /**
     * Tries to become the primary instance.
     *
     * Returns true when this process owns the guard port, or when the port is
     * held by an unrelated process (degraded mode: still run, we simply cannot
     * listen for show requests). Returns false only when another Shuriko
     * instance answers the handshake.
     */
    fun acquire(): Boolean {
        synchronized(lock) {
            if (serverSocket != null) return true
            val address = runCatching { InetAddress.getByName(host) }.getOrNull() ?: return true
            val bound = runCatching { ServerSocket(port, 4, address) }.getOrNull()
            if (bound != null) {
                serverSocket = bound
                acceptThread = thread(isDaemon = true, name = "shuriko-single-instance") {
                    acceptLoop(bound)
                }
                return true
            }
        }
        // Port busy: only yield to it when the peer proves it is Shuriko.
        return !isAnotherShurikoInstance()
    }

    /**
     * Asks the running primary instance to bring its window back up.
     * Returns true when the primary acknowledged the request.
     */
    fun requestShowWindow(): Boolean {
        val socket = connect() ?: return false
        return exchange(socket, SHOW_COMMAND)
    }

    /** Releases the guard port. Safe to call more than once. */
    fun release() {
        val socket: ServerSocket?
        val thread: Thread?
        synchronized(lock) {
            if (closed.getAndSet(true)) return
            socket = serverSocket
            thread = acceptThread
            serverSocket = null
            acceptThread = null
        }
        socket?.let { runCatching { it.close() } }
        thread?.let { runCatching { it.join(500L) } }
    }

    private fun acceptLoop(server: ServerSocket) {
        while (!closed.get()) {
            val socket = try {
                server.accept()
            } catch (_: SocketException) {
                break
            } catch (_: Exception) {
                if (closed.get()) break else continue
            }
            handleConnection(socket)
        }
    }

    private fun handleConnection(socket: Socket) {
        runCatching {
            socket.use { s ->
                s.soTimeout = IO_TIMEOUT_MS.toInt()
                val reader = BufferedReader(InputStreamReader(s.getInputStream(), Charsets.UTF_8))
                val line = reader.readLine() ?: return
                if (line == SHOW_COMMAND) {
                    _showRequests.value = _showRequests.value + 1L
                }
                s.getOutputStream().apply {
                    write((REPLY + "\n").toByteArray(Charsets.UTF_8))
                    flush()
                }
            }
        }
    }

    private fun isAnotherShurikoInstance(): Boolean {
        val socket = connect() ?: return false
        return exchange(socket, PING_COMMAND)
    }

    private fun connect(): Socket? = runCatching {
        Socket().also { socket ->
            socket.connect(InetSocketAddress(host, port), IO_TIMEOUT_MS.toInt())
            socket.soTimeout = IO_TIMEOUT_MS.toInt()
        }
    }.getOrNull()

    /** Sends one command line and returns true when the peer replies with our magic token. */
    private fun exchange(socket: Socket, command: String): Boolean = runCatching {
        socket.use { s ->
            s.getOutputStream().apply {
                write((command + "\n").toByteArray(Charsets.UTF_8))
                flush()
            }
            val reply = BufferedReader(InputStreamReader(s.getInputStream(), Charsets.UTF_8)).readLine()
            reply == REPLY
        }
    }.getOrDefault(false)

    companion object {
        /** Fixed loopback port owned by the primary instance while the app runs. */
        const val DEFAULT_PORT = 51851

        const val PING_COMMAND = "ping"
        const val SHOW_COMMAND = "show"
        const val REPLY = "shuriko"
        const val IO_TIMEOUT_MS: Long = 1_500L
    }
}
