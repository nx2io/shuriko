import Foundation

// Stage 0 iOS unit test suite verifying zero-gap WireGuard reconfigure, UAPI stats parsing,
// spare token pool expiry pruning, and expired-spare recovery under kill-switch lockdown.
// Run on Linux or macOS:
//   swiftc clients/ios/ShurikoVpnIos/IosKillSwitchAndRecovery.swift clients/ios/Tests/IosKillSwitchAndRecoveryTests.swift -o /tmp/ios-ks-tests && /tmp/ios-ks-tests

private func assertEqual<T: Equatable>(_ actual: T, _ expected: T, _ label: String) {
    if actual != expected {
        fputs("FAIL [\(label)]:\n  actual:   \(actual)\n  expected: \(expected)\n", stderr)
        exit(1)
    }
}

private func assertTrue(_ condition: Bool, _ label: String) {
    if !condition {
        fputs("FAIL [\(label)]: expected true\n", stderr)
        exit(1)
    }
}

private final class RecordingIosEngine: IosWireGuardEngineProtocol {
    var state: IosTunnelEngineState = .stopped
    var events: [String] = []
    var runtimeUapi: String? = nil

    func start(wgQuickConfig: String) throws {
        events.append("start")
        state = .active(wgQuick: wgQuickConfig)
    }

    func update(wgQuickConfig: String) throws {
        events.append("update")
        state = .active(wgQuick: wgQuickConfig)
    }

    func enterBlackholeLockdown(lanBypass: Bool) throws {
        events.append("blackhole:\(lanBypass)")
        state = .blackholeLockdown(lanBypass: lanBypass)
    }

    func stop() {
        events.append("stop")
        state = .stopped
    }

    func runtimeConfiguration() -> String? { runtimeUapi }
}

private final class StubRecoveryTransport: IosRecoveryTransportProtocol {
    var controlPlaneCalls = 0
    var sessionCalls = 0
    var seenPinnedApiIps: [String] = []
    var seenPublicKeys: [String] = []
    var shouldFailControlPlane = false
    var shouldFailSession = false

    func fetchFreshTokenPinned(target: IosPinnedControlPlaneTarget) throws -> IosUnusedBlindToken {
        controlPlaneCalls += 1
        seenPinnedApiIps.append(target.apiPinnedIp)
        if shouldFailControlPlane {
            throw NSError(domain: "test", code: 1, userInfo: nil)
        }
        return IosUnusedBlindToken(
            prepared: "fresh-prepared-\(controlPlaneCalls)",
            signature: "fresh-sig-\(controlPlaneCalls)",
            info: "fresh-info",
            expiresAtMs: 1_900_000_000_000
        )
    }

    func negotiateWireGuardSessionPinned(
        target: IosPinnedControlPlaneTarget,
        token: IosUnusedBlindToken,
        ephemeralPublicKey: String,
        ephemeralPrivateKey: String
    ) throws -> String {
        sessionCalls += 1
        seenPublicKeys.append(ephemeralPublicKey)
        if shouldFailSession {
            throw NSError(domain: "test", code: 2, userInfo: nil)
        }
        return "[Interface]\nPrivateKey = \(ephemeralPrivateKey)\nAddress = 10.8.0.7/32\nDNS = 10.8.0.1\n\n[Peer]\nPublicKey = srv\nEndpoint = \(target.agentPinnedIp):51820\nAllowedIPs = 0.0.0.0/0, ::/0"
    }
}

@main
struct IosKillSwitchAndRecoveryTestRunner {
    static func main() throws {
        let nowMs: Int64 = 1_800_000_000_000
        let target = IosPinnedControlPlaneTarget(
            apiHost: "api.shuriko.cc",
            apiPinnedIp: "203.0.113.50",
            apiPort: 443,
            agentHost: "de-fra-01.shuriko.cc",
            agentPinnedIp: "198.51.100.20",
            agentPort: 3001
        )

        // Test 1: UAPI runtime stats parser extracts real rx/tx/handshake and drops peer IPs
        let uapi = """
        private_key=secret
        endpoint=198.51.100.20:51820
        rx_bytes=2097152
        tx_bytes=1048576
        last_handshake_time_sec=1760000888
        """
        let stats = IosWireGuardUapiParser.parse(uapi)
        assertEqual(stats?.rxBytes, 2_097_152, "UAPI rx_bytes")
        assertEqual(stats?.txBytes, 1_048_576, "UAPI tx_bytes")
        assertEqual(stats?.latestHandshakeEpochMs, 1_760_000_888_000, "UAPI handshake")

        // Test 2: Reconfigure in-place NEVER calls stop()
        let engine = RecordingIosEngine()
        let transport = StubRecoveryTransport()
        var keyCounter = 0
        let nextKeys: () -> (String, String) = {
            keyCounter += 1
            return ("ephemeral-priv-\(keyCounter)", "ephemeral-pub-\(keyCounter)")
        }

        try engine.start(wgQuickConfig: "initial")
        let pool = IosSpareTokenPool()
        let coordinator = IosTunnelRecoveryCoordinator(
            engine: engine,
            sparePool: pool,
            transport: transport,
            generateEphemeralKeyPair: nextKeys
        )
        try coordinator.reconfigureInPlace(wgQuickConfig: "updated-dns")
        assertEqual(engine.events, ["start", "update"], "reconfigureInPlace must not stop TUN")

        // Test 3: Recovery with a VALID spare skips control plane, rotates ephemeral key, stays zero-gap
        pool.add(
            IosUnusedBlindToken(prepared: "spare-1", signature: "sig-1", info: "info-1", expiresAtMs: nowMs + 600_000),
            at: nowMs
        )
        let spareOutcome = coordinator.recover(target: target, killSwitch: true, lanBypass: false, nowMs: nowMs)
        if case .reconnectedWithSpare = spareOutcome {
            // ok
        } else {
            assertTrue(false, "Expected reconnectedWithSpare, got \(spareOutcome)")
        }
        assertEqual(transport.controlPlaneCalls, 0, "Valid spare must skip control plane")
        assertEqual(transport.sessionCalls, 1, "Session negotiated once")
        assertTrue(!engine.events.contains("stop"), "Kill-switched recovery must never stop TUN")

        // Test 4: Recovery when ALL spares are EXPIRED locks into blackhole, dials ONLY pinned CP IP, and recovers
        let expiredPool = IosSpareTokenPool(initialTokens: [
            IosUnusedBlindToken(prepared: "old-1", signature: "s1", info: "i1", expiresAtMs: nowMs - 5_000),
            IosUnusedBlindToken(prepared: "old-2", signature: "s2", info: "i2", expiresAtMs: nowMs + 20_000) // < 60s margin
        ])
        let expiredEngine = RecordingIosEngine()
        let expiredTransport = StubRecoveryTransport()
        let expiredCoordinator = IosTunnelRecoveryCoordinator(
            engine: expiredEngine,
            sparePool: expiredPool,
            transport: expiredTransport,
            generateEphemeralKeyPair: nextKeys
        )
        let recovered = expiredCoordinator.recover(target: target, killSwitch: true, lanBypass: false, nowMs: nowMs)
        if case .reconnectedViaControlPlaneRecovery = recovered {
            // ok
        } else {
            assertTrue(false, "Expected reconnectedViaControlPlaneRecovery, got \(recovered)")
        }
        assertEqual(expiredEngine.events, ["blackhole:false", "update"], "Must lock in blackhole before pinned CP fetch and update in-place")
        assertEqual(expiredTransport.controlPlaneCalls, 1, "Must fetch fresh token from control plane when spares expired")
        assertEqual(expiredTransport.seenPinnedApiIps, ["203.0.113.50"], "Must dial pinned control-plane IP directly")
        assertTrue(!expiredEngine.events.contains("stop"), "Must never drop TUN while kill switch is enabled")

        // Test 5: Ephemeral WireGuard keys must never repeat
        assertTrue(transport.seenPublicKeys.first != expiredTransport.seenPublicKeys.first, "Ephemeral WG keys must rotate")

        // Test 6: Control-plane failure during expired-spare recovery with killSwitch=true stays locked in blackhole!
        let failEngine = RecordingIosEngine()
        let failTransport = StubRecoveryTransport()
        failTransport.shouldFailControlPlane = true
        let failCoordinator = IosTunnelRecoveryCoordinator(
            engine: failEngine,
            sparePool: IosSpareTokenPool(),
            transport: failTransport,
            generateEphemeralKeyPair: nextKeys
        )
        let failOutcome = failCoordinator.recover(target: target, killSwitch: true, lanBypass: true, nowMs: nowMs)
        assertEqual(failOutcome, .lockedDownWaitingForRetry(reason: "control_plane_unreachable"), "Kill switch must stay locked on failure")
        assertEqual(failEngine.state, .blackholeLockdown(lanBypass: true), "Engine must remain in blackhole lockdown")
        assertTrue(!failEngine.events.contains("stop"), "Engine must NOT call stop() on failure when killSwitch=true")

        // Test 7: Same failure with killSwitch=false stops cleanly
        let noKsEngine = RecordingIosEngine()
        let noKsCoordinator = IosTunnelRecoveryCoordinator(
            engine: noKsEngine,
            sparePool: IosSpareTokenPool(),
            transport: failTransport,
            generateEphemeralKeyPair: nextKeys
        )
        let noKsOutcome = noKsCoordinator.recover(target: target, killSwitch: false, lanBypass: true, nowMs: nowMs)
        assertEqual(noKsOutcome, .stoppedWithoutKillSwitch(reason: "control_plane_unreachable"), "Without kill switch, stop cleanly")
        assertEqual(noKsEngine.state, .stopped, "Engine stopped without kill switch")

        // Test 8 (Stage 3): v2 blind token metadata parsing & tier-prioritized spare pool pop
        let expSec = (nowMs / 1000) + 3600
        let info16m = Data("{\"exp\":\(expSec),\"kid\":\"k1\",\"tier\":\"free_16m\",\"v\":2}".utf8).base64EncodedString()
        let info256m = Data("{\"exp\":\(expSec + 60),\"kid\":\"k1\",\"tier\":\"free_256m\",\"v\":2}".utf8).base64EncodedString()
        let parsed16m = parseIosTokenInfoMetadata(info16m)
        assertEqual(parsed16m?.version, 2, "v2 token version")
        assertEqual(parsed16m?.tier, .free16m, "v2 free_16m tier")

        let v2Pool = IosSpareTokenPool(initialTokens: [
            IosUnusedBlindToken(prepared: "p-256", signature: "s-256", info: info256m, expiresAtMs: (expSec + 60) * 1000),
            IosUnusedBlindToken(prepared: "p-16", signature: "s-16", info: info16m, expiresAtMs: expSec * 1000)
        ])
        assertEqual(v2Pool.popValid(preferredTier: .free16m, at: nowMs)?.prepared, "p-16", "prefer free_16m spare first")
        assertEqual(v2Pool.popValid(preferredTier: .free256m, at: nowMs)?.prepared, "p-256", "upgrade to free_256m spare")
        assertEqual(v2Pool.count(at: nowMs), 0, "pool empty after atomic pops")

        // Test 9 (Stage 3): AutoProtocolSelector & SessionResumeState (30m idle / 6h free cap)
        let allHealthy: Set<IosVpnProtocol> = [.wireguard, .hysteria2, .vless]
        assertEqual(
            IosAutoProtocolSelector.buildAttemptOrder(preference: .auto, healthyProtocols: allHealthy, cachedFastest: .vless),
            [.vless, .wireguard, .hysteria2],
            "Auto puts cached fastest first then WG -> Hy2 -> VLESS"
        )
        assertEqual(
            IosAutoProtocolSelector.buildAttemptOrder(preference: .hysteria2, healthyProtocols: [.wireguard, .vless], cachedFastest: nil),
            [],
            "Forced unhealthy protocol yields empty attempts"
        )
        let resume = IosSessionResumeState(
            nodeId: "eu-1",
            agentUrl: "https://203.0.113.10:3001",
            sessionSecret: "ios-secret-12345678901234567890",
            activeProtocol: .wireguard,
            tier: .free16m,
            createdAtMs: nowMs - 60_000,
            lastActiveAtMs: nowMs - 10_000,
            expiresAtMs: expSec * 1000
        )
        assertTrue(resume.canResume(on: "eu-1", at: nowMs), "Same-node active session can resume with 0 extra tokens")
        assertTrue(!resume.canResume(on: "us-1", at: nowMs), "Different node cannot resume")
        assertTrue(!resume.canResume(on: "eu-1", at: nowMs + 31 * 60 * 1000), "Idle > 30m expires resume")

        // Test 10 (Stage 3): iOS engine config builder enforces mobile_memory_mode=true for 50 MiB Jetsam
        let vlessJson = IosEngineConfigBuilder.buildVlessConfigJson(
            tunFd: 9,
            endpoint: "203.0.113.10:443",
            uuid: "11111111-2222-3333-4444-555555555555",
            sni: "www.microsoft.com",
            publicKey: "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
            shortId: "a1b2c3d4"
        )
        assertTrue(vlessJson?.contains("\"mobile_memory_mode\":true") == true, "iOS engine JSON must enable mobile_memory_mode")
        assertTrue(vlessJson?.contains("\"xtls-rprx-vision\"") == true, "iOS VLESS JSON must set Vision flow")

        print("PASS: all Stage 0 + Stage 3 iOS multi-protocol & kill-switch recovery tests succeeded!")
    }
}
