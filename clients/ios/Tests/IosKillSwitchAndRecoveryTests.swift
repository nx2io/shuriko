import Foundation

// Stage 0 + Stage 3 iOS unit test suite verifying zero-gap WireGuard reconfigure, UAPI stats parsing,
// spare token pool expiry/capacity/serialization, protocol selection, session resume boundaries,
// engine JSON config builders, and expired-spare recovery under kill-switch lockdown.
// Run on Linux or macOS:
//   swiftc -O clients/ios/ShurikoVpnIos/IosKillSwitchAndRecovery.swift clients/ios/Tests/IosTestHelpers.swift clients/ios/Tests/IosKillSwitchAndRecoveryTests.swift -o /tmp/ios-ks-tests && /tmp/ios-ks-tests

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

        // Test 11: Token tier & metadata parser edge cases
        assertTrue(IosBlindTokenTier.freeV1.isFree, "freeV1.isFree")
        assertTrue(IosBlindTokenTier.free16m.isFree, "free16m.isFree")
        assertTrue(IosBlindTokenTier.free256m.isFree, "free256m.isFree")
        assertTrue(!IosBlindTokenTier.paid.isFree, "!paid.isFree")

        let rawV1Json = "  {\"exp\":\(expSec),\"kid\":\"k0\",\"tier\":\"free\",\"v\":1} \n"
        let parsedV1 = parseIosTokenInfoMetadata(rawV1Json)
        assertEqual(parsedV1?.version, 1, "raw JSON v1 version")
        assertEqual(parsedV1?.tier, .freeV1, "raw JSON v1 free tier")
        assertEqual(parsedV1?.kid, "k0", "raw JSON v1 kid")
        assertEqual(parsedV1?.expiresAtMs, expSec * 1000, "expiresAtMs conversion")

        let infoPaid = Data("{\"exp\":\(expSec),\"kid\":\"k2\",\"tier\":\"paid\",\"v\":2}".utf8).base64EncodedString()
        assertEqual(parseIosTokenInfoMetadata(infoPaid)?.tier, .paid, "v2 paid tier")
        assertEqual(parseIosTokenInfoMetadata(""), nil, "empty info returns nil")
        assertEqual(parseIosTokenInfoMetadata("   "), nil, "whitespace info returns nil")
        assertEqual(parseIosTokenInfoMetadata("not-base64!"), nil, "invalid base64 returns nil")
        assertEqual(parseIosTokenInfoMetadata("{\"exp\":\(expSec),\"kid\":\"k\",\"tier\":\"free\",\"v\":3}"), nil, "unsupported version v=3")
        assertEqual(parseIosTokenInfoMetadata("{\"exp\":\(expSec),\"kid\":\"k\",\"tier\":\"free\",\"v\":0}"), nil, "unsupported version v=0")
        assertEqual(parseIosTokenInfoMetadata("{\"exp\":\(expSec),\"kid\":\"k\",\"tier\":\"unknown\",\"v\":2}"), nil, "unknown tier rejected")
        assertEqual(parseIosTokenInfoMetadata("{\"exp\":\(expSec),\"tier\":\"free\",\"v\":1}"), nil, "missing kid rejected")

        // Test 12: Protocol & preference cases
        assertEqual(IosVpnProtocol.allCases, [.wireguard, .hysteria2, .vless], "IosVpnProtocol.allCases")
        assertEqual(IosVpnProtocol.wireguard.displayName, "WireGuard", "wireguard displayName")
        assertEqual(IosVpnProtocol.hysteria2.displayName, "Hysteria 2", "hysteria2 displayName")
        assertEqual(IosVpnProtocol.vless.displayName, "VLESS + REALITY", "vless displayName")

        assertEqual(IosProtocolPreference.allCases, [.auto, .wireguard, .vless, .hysteria2], "IosProtocolPreference.allCases")
        assertEqual(IosProtocolPreference.auto.displayName, "Auto", "auto displayName")
        assertEqual(IosProtocolPreference.wireguard.displayName, "WireGuard", "pref wireguard displayName")
        assertEqual(IosProtocolPreference.vless.displayName, "VLESS + REALITY", "pref vless displayName")
        assertEqual(IosProtocolPreference.hysteria2.displayName, "Hysteria 2", "pref hysteria2 displayName")

        // Test 13: AutoProtocolSelector edge cases
        assertEqual(
            IosAutoProtocolSelector.buildAttemptOrder(preference: .auto, healthyProtocols: allHealthy, cachedFastest: nil),
            [.wireguard, .hysteria2, .vless],
            "Auto default fallback order without cache"
        )
        assertEqual(
            IosAutoProtocolSelector.buildAttemptOrder(preference: .auto, healthyProtocols: [.hysteria2, .vless], cachedFastest: .wireguard),
            [.hysteria2, .vless],
            "Auto ignores unhealthy cachedFastest"
        )
        assertEqual(
            IosAutoProtocolSelector.buildAttemptOrder(preference: .auto, healthyProtocols: [], cachedFastest: .vless),
            [],
            "Auto with no healthy protocols returns empty"
        )
        assertEqual(
            IosAutoProtocolSelector.buildAttemptOrder(preference: .wireguard, healthyProtocols: allHealthy),
            [.wireguard],
            "Forced wireguard when healthy"
        )
        assertEqual(
            IosAutoProtocolSelector.buildAttemptOrder(preference: .vless, healthyProtocols: [.wireguard, .hysteria2]),
            [],
            "Forced vless when unhealthy returns empty"
        )

        // Test 14: SessionResumeState boundary edge cases (expiry margin, idle window, free 6h / paid 24h hard caps)
        let boundaryResume = IosSessionResumeState(
            nodeId: "node-1",
            agentUrl: "https://203.0.113.10:3001",
            sessionSecret: "secret-abc",
            activeProtocol: .hysteria2,
            tier: .free256m,
            createdAtMs: nowMs,
            lastActiveAtMs: nowMs,
            expiresAtMs: nowMs + 100_000_000
        )
        assertTrue(boundaryResume.canResume(on: "node-1", at: nowMs + IosSessionResumeState.idleWindowMs), "Exact 30m idle boundary allowed")
        assertTrue(!boundaryResume.canResume(on: "node-1", at: nowMs + IosSessionResumeState.idleWindowMs + 1), "30m + 1ms idle denied")

        let shortExpiryResume = IosSessionResumeState(
            nodeId: "node-1",
            agentUrl: "https://203.0.113.10:3001",
            sessionSecret: "secret-abc",
            activeProtocol: .wireguard,
            tier: .paid,
            createdAtMs: nowMs,
            lastActiveAtMs: nowMs,
            expiresAtMs: nowMs + 30_000
        )
        assertTrue(!shortExpiryResume.canResume(on: "node-1", at: nowMs), "Exact 30s remaining expiry denied")
        assertTrue(shortExpiryResume.canResume(on: "node-1", at: nowMs - 1), "30s + 1ms remaining expiry allowed")

        let emptySecretResume = IosSessionResumeState(
            nodeId: "node-1",
            agentUrl: "https://203.0.113.10:3001",
            sessionSecret: "",
            activeProtocol: .wireguard,
            tier: .paid,
            createdAtMs: nowMs,
            lastActiveAtMs: nowMs,
            expiresAtMs: nowMs + 1_000_000
        )
        assertTrue(!emptySecretResume.canResume(on: "node-1", at: nowMs), "Empty sessionSecret denied")

        let freeCapTime = nowMs + IosSessionResumeState.freeHardCapMs
        let freeAtCap = IosSessionResumeState(
            nodeId: "node-1",
            agentUrl: "https://203.0.113.10:3001",
            sessionSecret: "secret-free",
            activeProtocol: .wireguard,
            tier: .free16m,
            createdAtMs: nowMs,
            lastActiveAtMs: freeCapTime - 1000,
            expiresAtMs: freeCapTime + 1_000_000
        )
        assertTrue(freeAtCap.canResume(on: "node-1", at: freeCapTime - 1), "Free cap - 1ms allowed")
        assertTrue(!freeAtCap.canResume(on: "node-1", at: freeCapTime), "Free 6h hard cap denied")

        let paidCapTime = nowMs + IosSessionResumeState.paidHardCapMs
        let paidAtCap = IosSessionResumeState(
            nodeId: "node-1",
            agentUrl: "https://203.0.113.10:3001",
            sessionSecret: "secret-paid",
            activeProtocol: .vless,
            tier: .paid,
            createdAtMs: nowMs,
            lastActiveAtMs: paidCapTime - 1000,
            expiresAtMs: paidCapTime + 1_000_000
        )
        assertTrue(paidAtCap.canResume(on: "node-1", at: freeCapTime), "Paid session allowed past 6h free cap")
        assertTrue(paidAtCap.canResume(on: "node-1", at: paidCapTime - 1), "Paid cap - 1ms allowed")
        assertTrue(!paidAtCap.canResume(on: "node-1", at: paidCapTime), "Paid 24h hard cap denied")

        // Test 15: IosEngineConfigBuilder VLESS & Hysteria2 (with/without certPinSha256)
        let vlessObj = try JSONSerialization.jsonObject(with: Data(vlessJson!.utf8)) as! [String: Any]
        assertEqual(vlessObj["protocol"] as? String, "vless", "VLESS protocol field")
        assertEqual(vlessObj["tun_fd"] as? Int, 9, "VLESS tun_fd")
        assertEqual(vlessObj["mtu"] as? Int, 1280, "VLESS default mtu")
        assertEqual(vlessObj["mobile_memory_mode"] as? Bool, true, "VLESS mobile_memory_mode")
        let vlessInner = vlessObj["vless"] as? [String: Any]
        assertEqual(vlessInner?["server_address"] as? String, "203.0.113.10:443", "VLESS server_address")
        assertEqual(vlessInner?["fingerprint"] as? String, "ios", "VLESS default fingerprint")
        assertEqual(vlessInner?["short_id"] as? String, "a1b2c3d4", "VLESS short_id")

        let hy2PinnedJson = IosEngineConfigBuilder.buildHysteria2ConfigJson(
            tunFd: 12,
            endpoint: "198.51.100.40:443",
            auth: "token-xyz",
            sni: "cdn.example.com",
            certPinSha256: "deadbeef0123456789",
            dns: ["9.9.9.9"],
            mtu: 1360
        )!
        let hy2PinnedObj = try JSONSerialization.jsonObject(with: Data(hy2PinnedJson.utf8)) as! [String: Any]
        assertEqual(hy2PinnedObj["protocol"] as? String, "hysteria2", "Hy2 protocol field")
        assertEqual(hy2PinnedObj["tun_fd"] as? Int, 12, "Hy2 tun_fd")
        assertEqual(hy2PinnedObj["mtu"] as? Int, 1360, "Hy2 custom mtu")
        assertEqual(hy2PinnedObj["dns"] as? [String], ["9.9.9.9"], "Hy2 custom dns")
        assertEqual(hy2PinnedObj["mobile_memory_mode"] as? Bool, true, "Hy2 mobile_memory_mode")
        let hy2PinnedInner = hy2PinnedObj["hysteria2"] as? [String: Any]
        assertEqual(hy2PinnedInner?["server_address"] as? String, "198.51.100.40:443", "Hy2 server_address")
        assertEqual(hy2PinnedInner?["auth"] as? String, "token-xyz", "Hy2 auth")
        assertEqual(hy2PinnedInner?["server_name"] as? String, "cdn.example.com", "Hy2 server_name")
        assertEqual(hy2PinnedInner?["cert_pin_sha256"] as? String, "deadbeef0123456789", "Hy2 cert_pin_sha256 set")

        let hy2NoPinJson = IosEngineConfigBuilder.buildHysteria2ConfigJson(
            tunFd: -1,
            endpoint: "198.51.100.40:443",
            auth: "token-xyz",
            sni: "cdn.example.com",
            certPinSha256: nil
        )!
        let hy2NoPinObj = try JSONSerialization.jsonObject(with: Data(hy2NoPinJson.utf8)) as! [String: Any]
        let hy2NoPinInner = hy2NoPinObj["hysteria2"] as? [String: Any]
        assertTrue(hy2NoPinInner?["cert_pin_sha256"] == nil, "Hy2 nil certPinSha256 omits key")

        let hy2EmptyPinJson = IosEngineConfigBuilder.buildHysteria2ConfigJson(
            tunFd: -1,
            endpoint: "198.51.100.40:443",
            auth: "token-xyz",
            sni: "cdn.example.com",
            certPinSha256: ""
        )!
        let hy2EmptyPinObj = try JSONSerialization.jsonObject(with: Data(hy2EmptyPinJson.utf8)) as! [String: Any]
        let hy2EmptyPinInner = hy2EmptyPinObj["hysteria2"] as? [String: Any]
        assertTrue(hy2EmptyPinInner?["cert_pin_sha256"] == nil, "Hy2 empty certPinSha256 omits key")

        // Test 16: IosSpareTokenPool capacity, deduplication, fallbackToAny, & serialization
        let emptyFieldTok = IosUnusedBlindToken(prepared: "", signature: "s", info: info16m, expiresAtMs: nowMs + 300_000)
        assertTrue(!emptyFieldTok.isValid(at: nowMs), "Empty prepared token invalid")
        let boundaryTok = IosUnusedBlindToken(prepared: "b", signature: "s", info: info16m, expiresAtMs: nowMs + 60_000)
        assertTrue(!boundaryTok.isValid(at: nowMs), "Token at exact 60s remaining margin invalid")
        assertTrue(boundaryTok.isValid(at: nowMs - 1), "Token at 60s + 1ms valid")

        let capPool = IosSpareTokenPool()
        capPool.add(IosUnusedBlindToken(prepared: "t-expired", signature: "s", info: info16m, expiresAtMs: nowMs + 10_000), at: nowMs, maxCapacity: 2)
        assertEqual(capPool.count(at: nowMs), 0, "Pool ignores near-expiry token on add")

        let t1 = IosUnusedBlindToken(prepared: "t1", signature: "s1", info: info16m, expiresAtMs: nowMs + 100_000)
        let t2 = IosUnusedBlindToken(prepared: "t2", signature: "s2", info: info16m, expiresAtMs: nowMs + 200_000)
        let t3 = IosUnusedBlindToken(prepared: "t3", signature: "s3", info: info256m, expiresAtMs: nowMs + 300_000)
        capPool.add(t1, at: nowMs, maxCapacity: 2)
        capPool.add(t1, at: nowMs, maxCapacity: 2) // duplicate prepared
        assertEqual(capPool.count(at: nowMs), 1, "Pool deduplicates by prepared")
        capPool.add(t2, at: nowMs, maxCapacity: 2)
        capPool.add(t3, at: nowMs, maxCapacity: 2)
        assertEqual(capPool.count(at: nowMs), 2, "Pool enforces maxCapacity=2")
        assertTrue(capPool.hasValidSpare(at: nowMs), "hasValidSpare true")

        // t1 (earliest) should have been evicted; t2 and t3 remain
        assertEqual(
            capPool.popValid(preferredTier: .paid, at: nowMs, fallbackToAny: false),
            nil,
            "fallbackToAny=false returns nil when preferred tier absent"
        )
        assertEqual(
            capPool.popValid(preferredTier: .paid, at: nowMs, fallbackToAny: true)?.prepared,
            "t2",
            "fallbackToAny=true returns earliest remaining token"
        )
        // Re-test serialize & deserialize roundtrip
        let serialized = capPool.serialize()
        let restored = IosSpareTokenPool.deserialize(serialized)
        assertEqual(restored.count(at: nowMs), 1, "Deserialized pool preserves remaining token")
        assertEqual(restored.popValid(at: nowMs)?.prepared, "t3", "Deserialized pool pops t3")
        restored.add(t1, at: nowMs)
        restored.clear()
        assertEqual(restored.count(at: nowMs), 0, "clear() empties pool")
        assertTrue(!restored.hasValidSpare(at: nowMs), "hasValidSpare false after clear")
        assertEqual(IosSpareTokenPool.deserialize(nil).count(at: nowMs), 0, "deserialize(nil) empty")
        assertEqual(IosSpareTokenPool.deserialize("").count(at: nowMs), 0, "deserialize(\"\") empty")
        assertEqual(IosSpareTokenPool.deserialize("not-json").count(at: nowMs), 0, "deserialize invalid json empty")

        // Test 17: IosWireGuardUapiParser edge cases
        assertEqual(IosWireGuardUapiParser.parse(nil), nil, "UAPI nil returns nil")
        assertEqual(IosWireGuardUapiParser.parse(""), nil, "UAPI empty returns nil")
        assertEqual(IosWireGuardUapiParser.parse("private_key=abc\nlisten_port=51820"), nil, "UAPI without metrics returns nil")

        let multiPeerUapi = """
        public_key=peer1
        rx_bytes=100
        tx_bytes=200
        last_handshake_time_sec=0
        public_key=peer2
        rx_bytes=400
        tx_bytes=800
        last_handshake_time_sec=1760000500
        """
        let multiStats = IosWireGuardUapiParser.parse(multiPeerUapi)
        assertEqual(multiStats?.rxBytes, 500, "UAPI sums multi-peer rx_bytes")
        assertEqual(multiStats?.txBytes, 1000, "UAPI sums multi-peer tx_bytes")
        assertEqual(multiStats?.latestHandshakeEpochMs, 1_760_000_500_000, "UAPI chooses max handshake")

        let zeroHandshake = IosWireGuardUapiParser.parse("rx_bytes=10\ntx_bytes=20\nlast_handshake_time_sec=0")
        assertEqual(zeroHandshake?.rxBytes, 10, "UAPI zero handshake preserves rx")
        assertEqual(zeroHandshake?.latestHandshakeEpochMs, nil, "UAPI zero handshake -> nil epochMs")

        // Test 18: Additional IosTunnelRecoveryCoordinator failure & non-killSwitch branches
        let badUpdateEngine = RecordingIosEngine()
        badUpdateEngine.shouldFailUpdate = true
        let badUpdateCoordinator = IosTunnelRecoveryCoordinator(
            engine: badUpdateEngine,
            sparePool: IosSpareTokenPool(),
            transport: StubRecoveryTransport(),
            generateEphemeralKeyPair: nextKeys
        )
        assertThrows("reconfigureInPlace propagates engine.update error") {
            try badUpdateCoordinator.reconfigureInPlace(wgQuickConfig: "cfg")
        }

        let badBhEngine = RecordingIosEngine()
        badBhEngine.shouldFailBlackhole = true
        let badBhTransport = StubRecoveryTransport()
        let badBhCoordinator = IosTunnelRecoveryCoordinator(
            engine: badBhEngine,
            sparePool: IosSpareTokenPool(),
            transport: badBhTransport,
            generateEphemeralKeyPair: nextKeys
        )
        assertEqual(
            badBhCoordinator.recover(target: target, killSwitch: true, lanBypass: false, nowMs: nowMs),
            .lockedDownWaitingForRetry(reason: "blackhole_failed"),
            "Failed blackhole lockdown aborts before transport calls"
        )
        assertEqual(badBhTransport.controlPlaneCalls, 0, "No CP call on blackhole failure")

        let sessFailEngine = RecordingIosEngine()
        let sessFailTransport = StubRecoveryTransport()
        sessFailTransport.shouldFailSession = true
        let sessFailKsCoordinator = IosTunnelRecoveryCoordinator(
            engine: sessFailEngine,
            sparePool: IosSpareTokenPool(),
            transport: sessFailTransport,
            generateEphemeralKeyPair: nextKeys
        )
        assertEqual(
            sessFailKsCoordinator.recover(target: target, killSwitch: true, lanBypass: false, nowMs: nowMs),
            .lockedDownWaitingForRetry(reason: "session_or_tunnel_failed"),
            "Session failure with killSwitch=true stays locked down"
        )
        assertEqual(sessFailEngine.state, .blackholeLockdown(lanBypass: false), "Engine remains in blackhole")

        let sessFailNoKsEngine = RecordingIosEngine()
        let sessFailNoKsCoordinator = IosTunnelRecoveryCoordinator(
            engine: sessFailNoKsEngine,
            sparePool: IosSpareTokenPool(),
            transport: sessFailTransport,
            generateEphemeralKeyPair: nextKeys
        )
        assertEqual(
            sessFailNoKsCoordinator.recover(target: target, killSwitch: false, lanBypass: false, nowMs: nowMs),
            .stoppedWithoutKillSwitch(reason: "session_or_tunnel_failed"),
            "Session failure with killSwitch=false stops engine"
        )
        assertEqual(sessFailNoKsEngine.state, .stopped, "Engine stopped after session failure without killSwitch")

        let noKsSpareEngine = RecordingIosEngine()
        let noKsSparePool = IosSpareTokenPool(initialTokens: [t1])
        let noKsSpareTransport = StubRecoveryTransport()
        let noKsSpareCoordinator = IosTunnelRecoveryCoordinator(
            engine: noKsSpareEngine,
            sparePool: noKsSparePool,
            transport: noKsSpareTransport,
            generateEphemeralKeyPair: nextKeys
        )
        let noKsSpareOutcome = noKsSpareCoordinator.recover(target: target, killSwitch: false, lanBypass: false, nowMs: nowMs)
        if case .reconnectedWithSpare = noKsSpareOutcome {
            // ok
        } else {
            assertTrue(false, "Expected reconnectedWithSpare without killSwitch")
        }
        assertEqual(noKsSpareEngine.events, ["update"], "No blackhole lockdown when killSwitch=false")

        print("PASS: all Stage 0 + Stage 3 iOS multi-protocol & kill-switch recovery tests succeeded!")
    }
}
