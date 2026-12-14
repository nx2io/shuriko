package dev.shuriko.vpn.testutil

import dev.shuriko.vpn.connect.DesktopWgCliDriver
import dev.shuriko.vpn.protocol.Hysteria2Capability
import dev.shuriko.vpn.protocol.MultiProtocolServerNode
import dev.shuriko.vpn.protocol.NodeProtocolCapabilities
import dev.shuriko.vpn.protocol.SessionAssignment
import dev.shuriko.vpn.protocol.SessionResumeState
import dev.shuriko.vpn.protocol.VlessCapability
import dev.shuriko.vpn.protocol.VpnProtocol
import dev.shuriko.vpn.protocol.WireGuardCapability
import dev.shuriko.vpn.token.BlindTokenTier
import dev.shuriko.vpn.token.UnusedBlindToken
import dev.shuriko.vpn.token.encodeCanonicalInfoV2
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList

object CoreTestFixtures {
    const val DEFAULT_NOW_MS: Long = 1_700_000_000_000L

    fun loadSharedVectorJson(): JsonObject {
        val text = checkNotNull(CoreTestFixtures::class.java.getResource("/vector.json")) {
            "vector.json missing from core test resources"
        }.readText()
        return Json.parseToJsonElement(text).jsonObject
    }

    fun makeV2Token(
        prepared: String,
        tier: BlindTokenTier,
        expSeconds: Long = (DEFAULT_NOW_MS / 1000L) + 3600L,
        kid: String = "kid-2026",
    ): UnusedBlindToken {
        val infoBytes = encodeCanonicalInfoV2(expSeconds, kid, tier)
        val infoB64 = Base64.getEncoder().encodeToString(infoBytes)
        return UnusedBlindToken(
            prepared = prepared,
            signature = "sig-$prepared",
            info = infoB64,
            expiresAtMs = expSeconds * 1000L,
        )
    }

    fun sampleMultiProtocolServerNode(
        id: String = "de-fra-1",
        label: String? = "No-Log",
        region: String = "Frankfurt",
        country: String = "DE",
        endpoint: String = "203.0.113.10:51820",
        load: Int = 18,
        freeTier: Boolean = true,
        wgHealthy: Boolean = true,
        vlessHealthy: Boolean = true,
        hy2Healthy: Boolean = true,
    ): MultiProtocolServerNode = MultiProtocolServerNode(
        id = id,
        label = label,
        region = region,
        country = country,
        endpoint = endpoint,
        publicKey = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        load = load,
        freeTier = freeTier,
        agentUrl = "https://203.0.113.10:3001",
        protocols = NodeProtocolCapabilities(
            wireguard = WireGuardCapability(enabled = true, healthy = wgHealthy, port = 51820),
            vless = VlessCapability(
                enabled = true,
                healthy = vlessHealthy,
                port = 443,
                flow = "xtls-rprx-vision",
                realityPublicKey = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
                shortIds = listOf("a1b2c3d4"),
                sni = "www.microsoft.com",
                fingerprint = "chrome",
            ),
            hysteria2 = Hysteria2Capability(
                enabled = true,
                healthy = hy2Healthy,
                port = 443,
                sni = "de-fra-1.shuriko.dev",
                certMode = "acme",
            ),
        ),
    )

    fun sampleWireGuardAssignment(
        endpoint: String = "203.0.113.10:51820",
        expiresAtSeconds: Long = 1_800_000_000L,
        sessionSecret: String? = "secret-123456789012345678901234",
    ): SessionAssignment.WireGuard = SessionAssignment.WireGuard(
        address = "10.8.0.2/32",
        dns = "10.8.0.1",
        serverPublicKey = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        endpoint = endpoint,
        allowedIps = listOf("0.0.0.0/0", "::/0"),
        persistentKeepalive = 25,
        expiresAtSeconds = expiresAtSeconds,
        sessionSecret = sessionSecret,
    )

    fun sampleVlessAssignment(
        endpoint: String = "203.0.113.10:443",
        expiresAtSeconds: Long = 1_800_000_000L,
        sessionSecret: String? = "secret-123456789012345678901234",
    ): SessionAssignment.Vless = SessionAssignment.Vless(
        uuid = "11111111-2222-3333-4444-555555555555",
        flow = "xtls-rprx-vision",
        endpoint = endpoint,
        sni = "www.microsoft.com",
        realityPublicKey = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
        shortId = "a1b2c3d4",
        fingerprint = "chrome",
        expiresAtSeconds = expiresAtSeconds,
        sessionSecret = sessionSecret,
    )

    fun sampleHysteria2Assignment(
        endpoint: String = "203.0.113.10:443",
        expiresAtSeconds: Long = 1_800_000_000L,
        sessionSecret: String? = "secret-123456789012345678901234",
        certPinSha256: String? = "sha256/abcdef",
    ): SessionAssignment.Hysteria2 = SessionAssignment.Hysteria2(
        endpoint = endpoint,
        auth = "sess:secret-123456789012345678901234",
        sni = "de-fra-1.shuriko.dev",
        obfs = "none",
        certMode = "acme",
        certPinSha256 = certPinSha256,
        expiresAtSeconds = expiresAtSeconds,
        sessionSecret = sessionSecret,
    )

    fun sampleSessionResumeState(
        nodeId: String = "eu-frankfurt-1",
        tier: BlindTokenTier = BlindTokenTier.FREE_16M,
        activeProtocol: VpnProtocol = VpnProtocol.WIREGUARD,
        nowMs: Long = DEFAULT_NOW_MS,
        createdAtMs: Long = nowMs - 60_000L,
        lastActiveAtMs: Long = nowMs - 5_000L,
        expiresAtMs: Long = nowMs + 6L * 3600L * 1000L,
        transferredBytes: Long = 1024L,
    ): SessionResumeState = SessionResumeState(
        nodeId = nodeId,
        agentUrl = "https://203.0.113.10:3001",
        sessionSecret = "ephemeral-secret-32-bytes-minimum",
        activeProtocol = activeProtocol,
        tier = tier,
        createdAtMs = createdAtMs,
        lastActiveAtMs = lastActiveAtMs,
        expiresAtMs = expiresAtMs,
        transferredBytes = transferredBytes,
    )
}

class FakeClock(initialMs: Long = CoreTestFixtures.DEFAULT_NOW_MS) {
    @Volatile
    var nowMs: Long = initialMs

    fun advanceBy(deltaMs: Long): Long {
        nowMs += deltaMs
        return nowMs
    }
}

class FakeCommandRunner(
    private val handler: (List<String>, String?) -> DesktopWgCliDriver.CommandOutput = { _, _ ->
        DesktopWgCliDriver.CommandOutput(0, "", "")
    },
) {
    data class Invocation(val command: List<String>, val stdin: String?)

    val invocations = CopyOnWriteArrayList<Invocation>()

    val commands: List<List<String>>
        get() = invocations.map { it.command }

    fun run(command: List<String>): DesktopWgCliDriver.CommandOutput {
        invocations += Invocation(command, null)
        return handler(command, null)
    }

    fun runWithStdin(command: List<String>, stdin: String?): DesktopWgCliDriver.CommandOutput {
        invocations += Invocation(command, stdin)
        return handler(command, stdin)
    }
}
