package dev.shuriko.vpn.core.tunnel

import android.content.Context
import android.content.Intent
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import com.wireguard.android.backend.GoBackend
import com.wireguard.android.util.SharedLibraryLoader
import com.wireguard.config.Config
import dev.shuriko.vpn.connect.DEFAULT_ALLOWED_IPS
import dev.shuriko.vpn.connect.SHARED_LAN_BYPASS_ALLOWED_IPS
import dev.shuriko.vpn.protocol.ProtocolConfigBuilder
import dev.shuriko.vpn.protocol.SessionAssignment
import java.io.FileInputStream
import java.lang.reflect.Method
import java.net.Inet6Address
import java.net.Socket
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Thin JNI bridge to the `libwg-go.so` WireGuard userspace engine bundled in
 * `com.wireguard.android:tunnel`, allowing [ShurikoVpnService] to own the Android TUN
 * lifecycle directly and perform zero-gap atomic `Builder.establish()` swaps.
 */
internal object WireGuardGoBridge {
    private val loaded = AtomicBoolean(false)

    private val wgTurnOnMethod: Method by lazy {
        GoBackend::class.java.getDeclaredMethod(
            "wgTurnOn",
            String::class.java,
            Int::class.javaPrimitiveType,
            String::class.java,
        ).apply { isAccessible = true }
    }

    private val wgTurnOffMethod: Method by lazy {
        GoBackend::class.java.getDeclaredMethod(
            "wgTurnOff",
            Int::class.javaPrimitiveType,
        ).apply { isAccessible = true }
    }

    private val wgGetSocketV4Method: Method by lazy {
        GoBackend::class.java.getDeclaredMethod(
            "wgGetSocketV4",
            Int::class.javaPrimitiveType,
        ).apply { isAccessible = true }
    }

    private val wgGetSocketV6Method: Method by lazy {
        GoBackend::class.java.getDeclaredMethod(
            "wgGetSocketV6",
            Int::class.javaPrimitiveType,
        ).apply { isAccessible = true }
    }

    private val wgGetConfigMethod: Method by lazy {
        GoBackend::class.java.getDeclaredMethod(
            "wgGetConfig",
            Int::class.javaPrimitiveType,
        ).apply { isAccessible = true }
    }

    fun ensureLoaded(context: Context) {
        if (loaded.compareAndSet(false, true)) {
            runCatching { SharedLibraryLoader.loadSharedLibrary(context, "wg-go") }
                .onFailure {
                    loaded.set(false)
                    throw it
                }
        }
    }

    fun turnOn(name: String, tunFd: Int, settings: String): Int =
        wgTurnOnMethod.invoke(null, name, tunFd, settings) as Int

    fun turnOff(handle: Int) {
        if (handle >= 0) {
            wgTurnOffMethod.invoke(null, handle)
        }
    }

    fun getSocketV4(handle: Int): Int = wgGetSocketV4Method.invoke(null, handle) as Int

    fun getSocketV6(handle: Int): Int = wgGetSocketV6Method.invoke(null, handle) as Int

    fun getConfig(handle: Int): String? =
        if (handle >= 0) wgGetConfigMethod.invoke(null, handle) as? String else null
}

/**
 * Pure parser for WireGuard userspace UAPI config output (`wgGetConfig`) returning
 * `(rxBytes, txBytes, latestHandshakeEpochMs)` without retaining any peer endpoint IPs.
 */
object WireGuardUapiParser {
    data class Stats(
        val rxBytes: Long,
        val txBytes: Long,
        val latestHandshakeEpochMs: Long?,
    )

    fun parseStats(uapiConfig: String?): Stats? {
        if (uapiConfig.isNullOrBlank()) return null
        var rx = 0L
        var tx = 0L
        var maxHandshakeSec = 0L
        var sawMetric = false
        for (line in uapiConfig.lineSequence()) {
            val eq = line.indexOf('=')
            if (eq <= 0) continue
            val key = line.substring(0, eq).trim()
            val value = line.substring(eq + 1).trim()
            when (key) {
                "rx_bytes" -> value.toLongOrNull()?.let { rx += it; sawMetric = true }
                "tx_bytes" -> value.toLongOrNull()?.let { tx += it; sawMetric = true }
                "last_handshake_time_sec" -> value.toLongOrNull()?.let {
                    if (it > maxHandshakeSec) maxHandshakeSec = it
                    sawMetric = true
                }
            }
        }
        if (!sawMetric) return null
        return Stats(
            rxBytes = rx,
            txBytes = tx,
            latestHandshakeEpochMs = if (maxHandshakeSec > 0L) maxHandshakeSec * 1000L else null,
        )
    }
}

/**
 * What Android is told about the engine's TUN. None of it can change while that TUN is up, so a
 * live TUN is only reused for a connection that needs exactly the same settings.
 */
internal data class EngineTunSettings(
    val localAddress: String = "10.0.0.2",
    val localPrefix: Int = 32,
    val dnsServers: List<String> = listOf("1.1.1.1", "1.0.0.1"),
    val routes: List<String> = SHARED_LAN_BYPASS_ALLOWED_IPS,
    val includedApplications: Set<String> = emptySet(),
    val excludedApplications: Set<String> = emptySet(),
    val mtu: Int = 1280,
) {
    fun fitsLiveTun(live: EngineTunSettings?): Boolean = live == this

    companion object {
        /**
         * WireGuard needs the address the exit node assigned, because the node drops packets from
         * any other. The routes are the peer's allowed IPs: with LAN bypass they leave out
         * 10.0.0.0/8 but keep the node's DNS server (10.8.0.1/32), without which no name resolves.
         */
        fun forWireGuard(config: Config): EngineTunSettings {
            val address = config.`interface`.addresses.firstOrNull()
            val allowed = config.peers.flatMap { it.allowedIps }
            val routes = allowed.map { "${it.address.hostAddress}/${it.mask}" }.ifEmpty { DEFAULT_ALLOWED_IPS }
            // IPv6 must always enter the tunnel, or it would leave the phone outside the VPN.
            val capturesIpv6 = allowed.isEmpty() || allowed.any { it.address is Inet6Address && it.mask == 0 }
            val defaults = EngineTunSettings()
            return EngineTunSettings(
                localAddress = address?.address?.hostAddress ?: defaults.localAddress,
                localPrefix = address?.mask ?: defaults.localPrefix,
                dnsServers = config.`interface`.dnsServers.mapNotNull { it.hostAddress }
                    .ifEmpty { defaults.dnsServers },
                routes = if (capturesIpv6) routes else routes + "::/0",
                includedApplications = config.`interface`.includedApplications,
                excludedApplications = config.`interface`.excludedApplications,
                mtu = config.`interface`.mtu.orElse(defaults.mtu),
            )
        }
    }
}

/**
 * Persistent Android [VpnService] for Shuriko VPN.
 *
 * Eliminates the `DOWN -> UP` leak window in `GoBackend`:
 * 1. **Atomic TUN replacement:** On server switch, DNS/LAN reconfigure, or stale reconnect,
 *    `Builder.establish()` installs the new TUN interface in the kernel *before* the old
 *    WireGuard handle is shut down, so there is never an unprotected gap.
 * 2. **Blackhole kill-switch lockdown:** When the tunnel drops or tokens expire while
 *    `killSwitch` is enabled, a lockdown TUN routes `0.0.0.0/0` + `::/0` + DNS into a packet
 *    sink, blocking all device traffic and OS DNS queries.
 * 3. **Scoped control-plane recovery:** Exposes [protectSocket] exclusively for Shuriko's
 *    `ControlApi` and `WireGuardSessionClient` pinned-IP sockets so expired-spare token
 *    recovery succeeds while every other app and DNS query remains blackholed.
 */
class ShurikoVpnService : VpnService() {

    private val stateLock = Any()
    private var activeHandle: Int = -1
    private var goEngineActive: Boolean = false
    private var goEngineTun: ParcelFileDescriptor? = null
    private var goEngineTunSettings: EngineTunSettings? = null
    private var blackholeTun: ParcelFileDescriptor? = null
    private var blackholeDrainThread: Thread? = null

    @Volatile
    private var inBlackholeLockdown: Boolean = false

    override fun onCreate() {
        super.onCreate()
        // Never eagerly load libwg-go.so here: loading two Go c-shared runtimes
        // (libwg-go.so + libgojni.so from shuriko-engine.aar) in the same process causes
        // SIGSEGV signal-handler collisions. Load libwg-go.so lazily only when the unified
        // Go engine AAR is not bundled.
        serviceFuture.complete(this)
        currentInstance = this
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        currentInstance = this
        if (!serviceFuture.isDone) {
            serviceFuture.complete(this)
        }
        return START_STICKY
    }

    override fun onRevoke() {
        stopCompletely()
        onRevokedCallback?.invoke()
        super.onRevoke()
    }

    override fun onDestroy() {
        stopCompletely()
        if (currentInstance === this) {
            currentInstance = null
            serviceFuture = CompletableFuture()
        }
        super.onDestroy()
    }

    /**
     * Starts or atomically replaces the active WireGuard tunnel.
     * The new TUN fd is established and brought UP before the old handle or blackhole TUN is
     * released, preventing any traffic or DNS leak during reconfigure, server switch, or reconnect.
     */
    fun startOrReplaceWireGuard(config: Config): Boolean = synchronized(stateLock) {
        // Resolve peer endpoints before establishing so WireGuard userspace gets numeric IPs
        for (peer in config.peers) {
            val endpoint = peer.endpoint.orElse(null) ?: continue
            var resolved = endpoint.resolved.orElse(null)
            var attempt = 0
            while (resolved == null && attempt < 5) {
                attempt++
                runCatching { Thread.sleep(250L) }
                resolved = endpoint.resolved.orElse(null)
            }
        }

        // When the unified Clean Pure Go engine AAR (libgojni.so) is bundled, run WireGuard
        // inside the same single Go runtime instead of loading libwg-go.so (two Go runtimes
        // in one Android process collide on SIGURG/SIGSEGV signal handlers).
        if (ShurikoEngineBridge.isAvailable()) {
            val peer = config.peers.firstOrNull()
            val endpoint = peer?.endpoint?.orElse(null)
            val resolvedEndpoint = endpoint?.resolved?.orElse(null)
            val endpointStr = resolvedEndpoint?.toString() ?: endpoint?.toString()
            if (peer != null && config.`interface`.addresses.isNotEmpty() && !endpointStr.isNullOrBlank()) {
                val tunSettings = EngineTunSettings.forWireGuard(config)
                val allowedIps = peer.allowedIps.map { "${it.address.hostAddress}/${it.mask}" }
                    .ifEmpty { DEFAULT_ALLOWED_IPS }
                val assignment = SessionAssignment.WireGuard(
                    address = "${tunSettings.localAddress}/${tunSettings.localPrefix}",
                    dns = tunSettings.dnsServers.joinToString(","),
                    serverPublicKey = peer.publicKey.toBase64(),
                    endpoint = endpointStr,
                    allowedIps = allowedIps,
                    persistentKeepalive = peer.persistentKeepalive.orElse(25),
                    expiresAtSeconds = 0L,
                    sessionSecret = null,
                )
                val engineJson = ProtocolConfigBuilder.buildEngineStartConfigJson(
                    assignment = assignment,
                    tunFd = -1,
                    wgPrivateKey = config.`interface`.keyPair.privateKey.toBase64(),
                    dnsServers = tunSettings.dnsServers,
                    mtu = tunSettings.mtu,
                    mobileMemoryMode = true,
                )
                return@synchronized startOrSwitchGoEngine(engineJson, tunSettings)
            }
        }

        WireGuardGoBridge.ensureLoaded(applicationContext)

        val builder = Builder()
            .setSession(TUNNEL_SESSION_NAME)
            .setBlocking(true)

        for (app in config.`interface`.excludedApplications) {
            runCatching { builder.addDisallowedApplication(app) }
        }
        for (app in config.`interface`.includedApplications) {
            runCatching { builder.addAllowedApplication(app) }
        }
        for (addr in config.`interface`.addresses) {
            builder.addAddress(addr.address, addr.mask)
        }
        for (dns in config.`interface`.dnsServers) {
            dns.hostAddress?.let { builder.addDnsServer(it) }
        }
        for (domain in config.`interface`.dnsSearchDomains) {
            builder.addSearchDomain(domain)
        }

        var sawDefaultRoute = false
        for (peer in config.peers) {
            for (allowed in peer.allowedIps) {
                builder.addRoute(allowed.address, allowed.mask)
                if (allowed.mask == 0) sawDefaultRoute = true
            }
        }
        if (!sawDefaultRoute) {
            // Ensure IPv6 is still captured if only IPv4 routes were configured
            runCatching { builder.addRoute("::", 0) }
        }

        val mtu = config.`interface`.mtu.orElse(1280)
        builder.setMtu(mtu)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            builder.setMetered(false)
        }

        // Atomic kernel replacement: establish new TUN BEFORE closing old WireGuard / blackhole TUN
        val newTun = builder.establish() ?: return false
        val newFd = newTun.detachFd()
        val wgUserspaceConfig = config.toWgUserspaceString()
        val newHandle = WireGuardGoBridge.turnOn(TUNNEL_SESSION_NAME, newFd, wgUserspaceConfig)
        if (newHandle < 0) {
            // newFd ownership transferred to wgTurnOn on success; close defensively on failure
            runCatching { ParcelFileDescriptor.adoptFd(newFd).close() }
            return false
        }

        val sock4 = WireGuardGoBridge.getSocketV4(newHandle)
        if (sock4 >= 0) protect(sock4)
        val sock6 = WireGuardGoBridge.getSocketV6(newHandle)
        if (sock6 >= 0) protect(sock6)

        val previousHandle = activeHandle
        val previousGoActive = goEngineActive
        activeHandle = newHandle
        goEngineActive = false
        inBlackholeLockdown = false

        // Now safe to tear down previous handle, Go engine, and blackhole sink with zero leak gap
        stopBlackholeSinkLocked()
        if (previousGoActive) {
            runCatching { ShurikoEngineBridge.stop() }
            runCatching { goEngineTun?.close() }
            goEngineTun = null
        }
        if (previousHandle >= 0 && previousHandle != newHandle) {
            runCatching { WireGuardGoBridge.turnOff(previousHandle) }
        }
        return true
    }

    /**
     * Starts or atomically switches the Clean Pure Go multi-protocol engine (`clients/engine`)
     * for VLESS + REALITY, Hysteria 2, or WireGuard on a live Android TUN fd.
     *
     * When the Go engine is already active on a live TUN fd, swaps protocols in-place via
     * [ShurikoEngineBridge.switchProtocol] with zero TUN drop or traffic leak.
     */
    internal fun startOrSwitchGoEngine(
        engineConfigJson: String,
        tunSettings: EngineTunSettings,
    ): Boolean = synchronized(stateLock) {
        if (!ShurikoEngineBridge.isAvailable()) return false

        // Fast atomic in-place protocol swap on the already-live TUN fd (zero leak window).
        val existingTun = goEngineTun
        if (goEngineActive && existingTun != null && !inBlackholeLockdown && tunSettings.fitsLiveTun(goEngineTunSettings)) {
            val injected = injectTunFdIntoEngineJson(engineConfigJson, existingTun.fd)
            if (ShurikoEngineBridge.switchProtocol(injected)) {
                return true
            }
        }

        val builder = Builder()
            .setSession(TUNNEL_SESSION_NAME)
            .addAddress(tunSettings.localAddress, tunSettings.localPrefix)
            .setMtu(tunSettings.mtu)
            .setBlocking(true)

        for (app in tunSettings.excludedApplications) {
            runCatching { builder.addDisallowedApplication(app) }
        }
        for (app in tunSettings.includedApplications) {
            runCatching { builder.addAllowedApplication(app) }
        }
        for (dns in tunSettings.dnsServers) {
            val clean = dns.trim()
            if (clean.isNotEmpty()) runCatching { builder.addDnsServer(clean) }
        }
        for (cidr in tunSettings.routes) {
            val parts = cidr.split("/")
            val prefix = parts.getOrNull(1)?.toIntOrNull() ?: continue
            runCatching { builder.addRoute(parts[0], prefix) }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            builder.setMetered(false)
        }

        val newTun = builder.establish() ?: return false
        val injectedJson = injectTunFdIntoEngineJson(engineConfigJson, newTun.fd)
        val started = ShurikoEngineBridge.start(injectedJson) { fd ->
            runCatching { protect(fd) }.getOrDefault(false)
        }
        if (!started) {
            runCatching { newTun.close() }
            // The new TUN already replaced this one, so a retry must not swap protocols on it.
            goEngineTunSettings = null
            return false
        }

        val previousHandle = activeHandle
        val previousTun = goEngineTun
        activeHandle = -1
        goEngineActive = true
        goEngineTun = newTun
        goEngineTunSettings = tunSettings
        inBlackholeLockdown = false

        stopBlackholeSinkLocked()
        if (previousTun != null && previousTun !== newTun) {
            runCatching { previousTun.close() }
        }
        if (previousHandle >= 0) {
            runCatching { WireGuardGoBridge.turnOff(previousHandle) }
        }
        return true
    }

    private fun injectTunFdIntoEngineJson(configJson: String, tunFd: Int): String =
        configJson.replace(Regex("\"tun_fd\"\\s*:\\s*-?\\d+"), "\"tun_fd\":$tunFd")

    /**
     * Installs (or retains) a blackhole lockdown TUN that captures all device IPv4/IPv6 traffic
     * and DNS queries into a discard loop while keeping [protectSocket] available exclusively
     * for Shuriko's control-plane token recovery and exit-node session sockets.
     */
    fun enterBlackholeKillSwitch(lanBypass: Boolean): Boolean = synchronized(stateLock) {
        if (inBlackholeLockdown && blackholeTun != null) {
            return true
        }
        val builder = Builder()
            .setSession("$TUNNEL_SESSION_NAME-lockdown")
            .addAddress(BLACKHOLE_ADDRESS, 32)
            .addAddress(BLACKHOLE_ADDRESS_V6, 128)
            .addDnsServer(BLACKHOLE_DNS)
            .setMtu(1280)
            .setBlocking(false)

        if (lanBypass) {
            for (cidr in SHARED_LAN_BYPASS_ALLOWED_IPS) {
                val parts = cidr.split("/")
                val prefix = parts.getOrNull(1)?.toIntOrNull() ?: continue
                runCatching { builder.addRoute(parts[0], prefix) }
            }
            // Capture the sink DNS address inside the lockdown TUN even with LAN bypass enabled
            runCatching { builder.addRoute(BLACKHOLE_DNS, 32) }
        } else {
            builder.addRoute("0.0.0.0", 0)
            builder.addRoute("::", 0)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            builder.setMetered(false)
        }

        // Establish lockdown TUN BEFORE shutting down the broken handle / Go engine (zero gap)
        val lockdownTun = builder.establish() ?: return false
        val previousHandle = activeHandle
        val previousGoActive = goEngineActive
        val previousGoTun = goEngineTun
        activeHandle = -1
        goEngineActive = false
        goEngineTun = null
        stopBlackholeSinkLocked()

        blackholeTun = lockdownTun
        inBlackholeLockdown = true
        blackholeDrainThread = Thread({
            val buf = ByteArray(4096)
            runCatching {
                FileInputStream(lockdownTun.fileDescriptor).use { input ->
                    while (!Thread.currentThread().isInterrupted && inBlackholeLockdown) {
                        val read = input.read(buf)
                        if (read < 0) break
                        if (read == 0) Thread.sleep(25L)
                    }
                }
            }
        }, "shuriko-blackhole-drain").apply {
            isDaemon = true
            start()
        }

        if (previousGoActive) {
            runCatching { ShurikoEngineBridge.stop() }
            runCatching { previousGoTun?.close() }
        }
        if (previousHandle >= 0) {
            runCatching { WireGuardGoBridge.turnOff(previousHandle) }
        }
        return true
    }

    fun stopCompletely() = synchronized(stateLock) {
        val handle = activeHandle
        val wasGoActive = goEngineActive
        val prevGoTun = goEngineTun
        activeHandle = -1
        goEngineActive = false
        goEngineTun = null
        inBlackholeLockdown = false
        stopBlackholeSinkLocked()
        if (wasGoActive) {
            runCatching { ShurikoEngineBridge.stop() }
            runCatching { prevGoTun?.close() }
        }
        if (handle >= 0) {
            runCatching { WireGuardGoBridge.turnOff(handle) }
        }
    }

    fun isTunnelActive(): Boolean = activeHandle >= 0 || goEngineActive

    fun isBlackholeActive(): Boolean = inBlackholeLockdown && blackholeTun != null

    fun readStats(): WireGuardUapiParser.Stats? = synchronized(stateLock) {
        if (goEngineActive) {
            val s = ShurikoEngineBridge.stats() ?: return null
            return WireGuardUapiParser.Stats(
                rxBytes = s.rxBytes,
                txBytes = s.txBytes,
                latestHandshakeEpochMs = if (s.running) System.currentTimeMillis() else null,
            )
        }
        if (activeHandle < 0) return null
        WireGuardUapiParser.parseStats(WireGuardGoBridge.getConfig(activeHandle))
    }

    fun isSystemAlwaysOn(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && isAlwaysOn

    fun isSystemLockdown(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && isLockdownEnabled

    fun protectRecoverySocket(socket: Socket): Boolean = runCatching { protect(socket) }.getOrDefault(false)

    private fun stopBlackholeSinkLocked() {
        blackholeDrainThread?.interrupt()
        blackholeDrainThread = null
        runCatching { blackholeTun?.close() }
        blackholeTun = null
    }

    companion object {
        private const val TUNNEL_SESSION_NAME = "shuriko"
        private const val BLACKHOLE_ADDRESS = "10.8.0.254"
        private const val BLACKHOLE_ADDRESS_V6 = "fd00:7368:7572::fe"
        private const val BLACKHOLE_DNS = "10.8.0.1"

        @Volatile
        private var currentInstance: ShurikoVpnService? = null

        @Volatile
        private var serviceFuture: CompletableFuture<ShurikoVpnService> = CompletableFuture()

        @Volatile
        var onRevokedCallback: (() -> Unit)? = null

        fun current(): ShurikoVpnService? = currentInstance

        fun isBlackholeLockdownActive(): Boolean = currentInstance?.isBlackholeActive() == true

        /**
         * Returns a socket-protection callback when [ShurikoVpnService] is running so
         * `ControlApi` and `WireGuardSessionClient` can bypass a blackholed TUN exclusively
         * for control-plane token recovery and exit-node handshakes.
         */
        fun activeProtectCallback(): ((Socket) -> Boolean)? {
            val svc = currentInstance ?: return null
            return { socket -> svc.protectRecoverySocket(socket) }
        }

        fun ensureRunning(context: Context, timeoutMs: Long = 3_000L): ShurikoVpnService? {
            currentInstance?.let { return it }
            if (VpnService.prepare(context) != null) return null
            val intent = Intent(context, ShurikoVpnService::class.java)
            runCatching { context.startService(intent) }
            return runCatching {
                serviceFuture.get(timeoutMs, TimeUnit.MILLISECONDS)
            }.getOrNull() ?: currentInstance
        }
    }
}
