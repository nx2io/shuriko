package dev.shuriko.vpn.desktop.testutil

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import dev.shuriko.vpn.connect.DesktopKillSwitchDriver
import dev.shuriko.vpn.connect.DesktopWgInstallResult
import dev.shuriko.vpn.connect.KillSwitchMode
import dev.shuriko.vpn.connect.KillSwitchPolicy
import dev.shuriko.vpn.connect.TargetOs
import dev.shuriko.vpn.connect.WgKeyPair
import dev.shuriko.vpn.desktop.app.model.DesktopServerNode
import dev.shuriko.vpn.desktop.core.DesktopVpnClient
import dev.shuriko.vpn.desktop.core.network.DesktopGoogleOAuthPurpose
import dev.shuriko.vpn.desktop.core.network.DesktopOAuthLoopbackListener
import dev.shuriko.vpn.desktop.core.network.JvmDesktopOAuthLoopbackListener
import dev.shuriko.vpn.desktop.core.platform.DesktopEngineHelper
import dev.shuriko.vpn.desktop.core.platform.DesktopNetworkProbe
import dev.shuriko.vpn.desktop.core.platform.DesktopPreferencesStore
import dev.shuriko.vpn.desktop.core.platform.DesktopSystemBridge
import dev.shuriko.vpn.desktop.core.platform.DesktopTunnelDriver
import dev.shuriko.vpn.desktop.core.platform.GoEngineFfi
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore
import dev.shuriko.vpn.desktop.core.storage.InMemoryDesktopSecretStore
import dev.shuriko.vpn.protocol.NodeProtocolCapabilities
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import java.io.File
import java.net.InetSocketAddress
import java.nio.charset.StandardCharsets
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.assertTrue

class InMemoryDesktopPreferencesStore : DesktopPreferencesStore {
    val rawMap = LinkedHashMap<String, String>()

    override fun getString(key: String, default: String?): String? = rawMap[key] ?: default
    override fun putString(key: String, value: String) { rawMap[key] = value }
    override fun getBoolean(key: String, default: Boolean): Boolean = rawMap[key]?.toBooleanStrictOrNull() ?: default
    override fun putBoolean(key: String, value: Boolean) { rawMap[key] = value.toString() }
    override fun getLong(key: String, default: Long): Long = rawMap[key]?.toLongOrNull() ?: default
    override fun putLong(key: String, value: Long) { rawMap[key] = value.toString() }
    override fun remove(key: String) { rawMap.remove(key) }
}

class RecordingDesktopTunnelDriver(
    override val hostOs: TargetOs = TargetOs.LINUX,
    initiallyActive: Boolean = false,
    val events: CopyOnWriteArrayList<String> = CopyOnWriteArrayList(),
    private val acceptPredicate: (String) -> Boolean = { true },
) : DesktopTunnelDriver {
    val startedConfigs = CopyOnWriteArrayList<String>()

    @Volatile
    var wireGuardInstalled: Boolean = true

    @Volatile
    var installResult: DesktopWgInstallResult = DesktopWgInstallResult(true, "mock", "Installed via mock")

    @Volatile
    var active: Boolean = initiallyActive

    @Volatile
    var stopSucceeds: Boolean = true

    @Volatile
    var reconfigureSucceeds: Boolean = true

    @Volatile
    var startDelayMs: Long = 0L

    @Volatile
    var lastConfigText: String? = null

    @Volatile
    var trafficPair: Pair<Long, Long>? = 2048L to 1024L

    @Volatile
    var handshakeEpochMs: Long? = null

    @Volatile
    var interfaceNameValue: String = "shuriko0"

    override fun isWireGuardInstalled(): Boolean = wireGuardInstalled

    override fun installWireGuard(): DesktopWgInstallResult = installResult

    override fun isTunnelActive(): Boolean = active

    override fun start(configText: String): Boolean {
        events += "start"
        startedConfigs += configText
        lastConfigText = configText
        if (startDelayMs > 0L) Thread.sleep(startDelayMs)
        val accepted = acceptPredicate(configText)
        active = accepted
        return accepted
    }

    override fun reconfigure(configText: String): Boolean {
        events += "reconfigure"
        startedConfigs += configText
        lastConfigText = configText
        if (!reconfigureSucceeds) {
            active = false
            return false
        }
        val accepted = acceptPredicate(configText)
        active = accepted
        return accepted
    }

    override fun stop(): Boolean {
        events += "stop"
        if (!stopSucceeds) return false
        active = false
        return true
    }

    override fun cleanupOrphanedTunnel(): Boolean {
        events += "cleanup"
        if (!active) return false
        return stop()
    }

    override fun trafficTotals(): Pair<Long, Long>? = if (active) trafficPair else null

    override fun latestHandshakeEpochMillis(): Long? = handshakeEpochMs

    override fun tunnelInterfaceName(): String = interfaceNameValue
}

class RecordingKillSwitchDriver(
    initialSystemBlockActive: Boolean = false,
    val events: CopyOnWriteArrayList<String> = CopyOnWriteArrayList(),
) : DesktopKillSwitchDriver {
    val appliedPolicies = CopyOnWriteArrayList<KillSwitchPolicy>()

    @Volatile
    var applySucceeds: Boolean = true

    @Volatile
    var disarmSucceeds: Boolean = true

    @Volatile
    var systemBlockActive: Boolean = initialSystemBlockActive
        private set

    @Volatile
    override var currentPolicy: KillSwitchPolicy = KillSwitchPolicy(mode = KillSwitchMode.DISARMED)
        private set

    override fun hasActiveRules(): Boolean = systemBlockActive || currentPolicy.mode != KillSwitchMode.DISARMED

    override fun apply(policy: KillSwitchPolicy): Boolean {
        events += "kill-switch:${policy.mode}"
        appliedPolicies += policy
        val succeeded = if (policy.mode == KillSwitchMode.DISARMED) disarmSucceeds else applySucceeds
        if (succeeded) {
            currentPolicy = policy
            systemBlockActive = policy.mode != KillSwitchMode.DISARMED
        }
        return succeeded
    }
}

class FakeDesktopSystemBridge(
    override val hostOs: TargetOs = TargetOs.LINUX,
    var openSucceeds: Boolean = true,
    var darkTheme: Boolean = true,
) : DesktopSystemBridge {
    val openedUrls = CopyOnWriteArrayList<String>()
    val copiedTexts = CopyOnWriteArrayList<String>()

    override fun openUrlInBrowser(url: String): Boolean {
        openedUrls += url
        return openSucceeds
    }

    override fun copyToClipboard(text: String): Boolean {
        copiedTexts += text
        return true
    }

    override fun isSystemDarkTheme(): Boolean = darkTheme
}

class FakeDesktopNetworkProbe(
    private val latencyByEndpoint: MutableMap<String, Int?> = LinkedHashMap(),
    private val defaultLatency: Int? = 28,
) : DesktopNetworkProbe {
    val probedEndpoints = CopyOnWriteArrayList<String>()

    override fun measureLatencyMs(endpoint: String, agentUrl: String): Int? {
        probedEndpoints += endpoint
        return if (endpoint in latencyByEndpoint) latencyByEndpoint[endpoint] else defaultLatency
    }
}

class FakeGoEngineFfi(
    var loaded: Boolean = true,
) : GoEngineFfi {
    val calls = CopyOnWriteArrayList<String>()
    var startError: String? = null
    var switchError: String? = null
    var stopError: String? = null
    var nextStatsJson: String? = """{"running":true,"protocol":"vless","rx_bytes":100,"tx_bytes":50,"switches":0}"""

    override fun isLibraryLoaded(): Boolean = loaded

    override fun start(configJson: String): String? {
        calls += "start:$configJson"
        return startError
    }

    override fun switchProtocol(configJson: String): String? {
        calls += "switch:$configJson"
        return switchError
    }

    override fun stop(): String? {
        calls += "stop"
        return stopError
    }

    override fun getStatsJson(): String? {
        calls += "stats"
        return nextStatsJson
    }
}

class FakeDesktopEngineHelper(
    override val hostOs: TargetOs = TargetOs.LINUX,
    var available: Boolean = true,
) : DesktopEngineHelper {
    val calls = CopyOnWriteArrayList<String>()
    var startError: String? = null
    var switchError: String? = null
    var stopError: String? = null
    var nextStatsJson: String? = """{"running":true,"protocol":"wireguard","tun_name":"shuriko0","rx_bytes":100,"tx_bytes":50,"switches":0}"""

    override fun isAvailable(): Boolean = available
    override fun startEngine(configJson: String): String? {
        calls += "start:$configJson"
        return startError
    }
    override fun switchEngine(configJson: String): String? {
        calls += "switch:$configJson"
        return switchError
    }
    override fun stopEngine(): String? {
        calls += "stop"
        return stopError
    }
    override fun getStatsJson(): String? {
        calls += "stats"
        return nextStatsJson
    }
    override fun applyNftables(rules: String): Boolean? = true
    override fun shutdown() { calls += "shutdown" }
}

class LocalFakeControlServer : AutoCloseable {
    val server: HttpServer = HttpServer.create(InetSocketAddress("127.0.0.1", 0), 0)
    val baseUrl: String get() = "http://127.0.0.1:${server.address.port}"
    val port: Int get() = server.address.port

    fun handle(path: String, handler: (HttpExchange) -> Pair<Int, String>) {
        server.createContext(path) { exchange ->
            val (status, body) = handler(exchange)
            val bytes = body.toByteArray(StandardCharsets.UTF_8)
            exchange.responseHeaders.add("Content-Type", "application/json")
            exchange.sendResponseHeaders(status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
    }

    fun start(): LocalFakeControlServer {
        server.start()
        return this
    }

    override fun close() {
        runCatching { server.stop(0) }
    }
}

object DesktopTestFixtures {
    fun loadSharedVectorJson(): JsonObject {
        val vectorFile = listOf(
            File("../core/src/test/resources/vector.json"),
            File("core/src/test/resources/vector.json"),
            File("clients/core/src/test/resources/vector.json"),
        ).first { it.isFile }
        return Json.parseToJsonElement(vectorFile.readText()).jsonObject
    }

    fun sampleNode(
        id: String = "jp-tyo-1",
        label: String = "",
        region: String = "tokyo",
        country: String = "JP",
        endpoint: String = "198.51.100.1:51820",
        load: Int = 10,
        freeTier: Boolean = true,
        agentUrl: String = "http://127.0.0.1:3001",
        pingMs: Int? = null,
        protocols: NodeProtocolCapabilities = NodeProtocolCapabilities.LEGACY_WIREGUARD_ONLY,
    ): DesktopServerNode = DesktopServerNode(
        id = id,
        label = label,
        region = region,
        country = country,
        endpoint = endpoint,
        publicKey = "pub",
        load = load,
        freeTier = freeTier,
        agentUrl = agentUrl,
        pingMs = pingMs,
        protocols = protocols,
    )

    fun createSettingsStore(
        prefs: InMemoryDesktopPreferencesStore = InMemoryDesktopPreferencesStore(),
        seedValidCachedToken: Boolean = false,
        tokenExpiresAtMs: Long = System.currentTimeMillis() + 3_600_000L,
    ): DesktopSettingsStore {
        val store = DesktopSettingsStore(prefs, InMemoryDesktopSecretStore())
        if (seedValidCachedToken) {
            val wgKeys = WgKeyPair.generate()
            store.saveCachedBlindToken(
                prepared = "cHJlcGFyZWQ=",
                signature = "c2lnbmF0dXJl",
                info = "aW5mbw==",
                wgPrivateKey = wgKeys.privateKeyBase64,
                expiresAtMs = tokenExpiresAtMs,
            )
        }
        return store
    }

    fun createTestVpnClient(
        apiBase: String = "http://127.0.0.1:1",
        webBaseUrl: String = "https://shuriko.cc",
        settingsStore: DesktopSettingsStore = createSettingsStore(),
        tunnelDriver: DesktopTunnelDriver = RecordingDesktopTunnelDriver(),
        killSwitchDriver: DesktopKillSwitchDriver = RecordingKillSwitchDriver(),
        systemBridge: DesktopSystemBridge = FakeDesktopSystemBridge(),
        networkProbe: DesktopNetworkProbe = FakeDesktopNetworkProbe(),
        googleLoopbackFactory: (expectedState: String, purpose: DesktopGoogleOAuthPurpose) -> DesktopOAuthLoopbackListener =
            { state, purpose -> JvmDesktopOAuthLoopbackListener(state, purpose) },
    ): DesktopVpnClient = DesktopVpnClient(
        apiBase = apiBase,
        webBaseUrl = webBaseUrl,
        settingsStore = settingsStore,
        tunnelDriver = tunnelDriver,
        killSwitchDriver = killSwitchDriver,
        systemBridge = systemBridge,
        networkProbe = networkProbe,
        googleLoopbackFactory = googleLoopbackFactory,
    )

    suspend fun awaitCondition(timeoutMs: Long = 3_000L, predicate: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            if (predicate()) return
            delay(15L)
        }
        assertTrue(predicate(), "Condition was not met within ${timeoutMs}ms")
    }
}
