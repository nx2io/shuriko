import Foundation

#if canImport(NetworkExtension) && canImport(Combine) && canImport(CryptoKit)
import NetworkExtension
import Combine
import CryptoKit

// Apple-SDK test suite for ShurikoIosVpnManager.swift.
// Run on macOS via:
//   bun run clients/ios/run-tests.ts --apple

private final class InMemorySecretStorage: IosSecretStorage {
    var store: [String: String] = [:]

    func readString(forKey key: String) -> String? {
        store[key]
    }

    func writeString(_ value: String?, forKey key: String) {
        if let value {
            store[key] = value
        } else {
            store.removeValue(forKey: key)
        }
    }
}

private final class MockURLProtocol: URLProtocol {
    struct RecordedRequest {
        let method: String
        let url: String
        let headers: [String: String]
        let bodyJson: [String: Any]?
    }

    private static let lock = NSLock()
    private static var handler: ((RecordedRequest) -> (Int, Any))?
    private static var _recorded: [RecordedRequest] = []

    static func install(_ newHandler: @escaping (RecordedRequest) -> (Int, Any)) {
        lock.lock()
        handler = newHandler
        _recorded = []
        lock.unlock()
        URLProtocol.registerClass(MockURLProtocol.self)
    }

    static func uninstall() {
        URLProtocol.unregisterClass(MockURLProtocol.self)
        lock.lock()
        handler = nil
        _recorded = []
        lock.unlock()
    }

    static var recorded: [RecordedRequest] {
        lock.lock()
        defer { lock.unlock() }
        return _recorded
    }

    override class func canInit(with request: URLRequest) -> Bool {
        true
    }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest {
        request
    }

    override func startLoading() {
        let bodyData = readBody(from: request)
        let bodyJson = bodyData.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
        let rec = RecordedRequest(
            method: request.httpMethod ?? "GET",
            url: request.url?.absoluteString ?? "",
            headers: request.allHTTPHeaderFields ?? [:],
            bodyJson: bodyJson
        )

        Self.lock.lock()
        Self._recorded.append(rec)
        let activeHandler = Self.handler
        Self.lock.unlock()

        let (status, payload) = activeHandler?(rec) ?? (500, ["error": "unhandled"])
        let data = (try? JSONSerialization.data(withJSONObject: payload)) ?? Data("{}".utf8)
        let response = HTTPURLResponse(
            url: request.url!,
            statusCode: status,
            httpVersion: "HTTP/1.1",
            headerFields: ["Content-Type": "application/json"]
        )!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: data)
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}

    private func readBody(from request: URLRequest) -> Data? {
        if let body = request.httpBody {
            return body
        }
        guard let stream = request.httpBodyStream else { return nil }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 4096)
        while stream.hasBytesAvailable {
            let read = stream.read(&buffer, maxLength: buffer.count)
            if read > 0 {
                data.append(buffer, count: read)
            } else {
                break
            }
        }
        return data.isEmpty ? nil : data
    }
}

private func currentUtcMonthKeyForTest() -> String {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
    let comps = calendar.dateComponents([.year, .month], from: Date())
    return String(format: "%04d-%02d", comps.year ?? 1970, comps.month ?? 1)
}

@main
struct ShurikoIosVpnManagerTestRunner {
    @MainActor
    static func main() async throws {
        let suiteName = "dev.shuriko.vpn.ios.tests.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defer { defaults.removePersistentDomain(forName: suiteName) }

        let offlineQueueKey = "shuriko.vpn.ios.offline_pending_quota_queue"
        let currentMonth = currentUtcMonthKeyForTest()

        // Test 1: Offline quota queue pruning (stale months, invalid entries, non-positive) & account/month scoping
        defaults.set([
            "alice@example.com|\(currentMonth)": NSNumber(value: 1_500_000),
            "alice@example.com|1999-01": NSNumber(value: 9_999_999),
            "bob@example.com|\(currentMonth)": NSNumber(value: 2_500_000),
            "guest|\(currentMonth)": NSNumber(value: 500_000),
            "zero@example.com|\(currentMonth)": NSNumber(value: 0),
            "negative@example.com|\(currentMonth)": NSNumber(value: -100),
            "malformed_no_pipe": NSNumber(value: 1234),
            "badtype|\(currentMonth)": "not-a-number"
        ], forKey: offlineQueueKey)

        let keychain = InMemorySecretStorage()
        let manager = ShurikoIosVpnManager(
            bundleId: "dev.shuriko.vpn.ios.tunnel.test",
            defaults: defaults,
            keychain: keychain
        )
        manager.apiBaseUrl = "http://127.0.0.1:19999"

        manager.userEmail = "  Alice@Example.COM "
        manager.isGuest = false
        manager.quotaUsedBytes = 100_000
        assertEqual(manager.effectiveQuotaUsedBytes, 1_600_000, "Account-scoped effectiveQuotaUsedBytes for Alice")

        // Stale & malformed entries must have been pruned from UserDefaults
        let prunedDict = defaults.dictionary(forKey: offlineQueueKey) ?? [:]
        assertEqual(Set(prunedDict.keys), [
            "alice@example.com|\(currentMonth)",
            "bob@example.com|\(currentMonth)",
            "guest|\(currentMonth)"
        ], "Pruned offline quota queue retains only valid current-month positive entries")

        manager.userEmail = "bob@example.com"
        assertEqual(manager.effectiveQuotaUsedBytes, 2_600_000, "Account-scoped effectiveQuotaUsedBytes for Bob")

        manager.isGuest = true
        assertEqual(manager.effectiveQuotaUsedBytes, 600_000, "Guest-scoped effectiveQuotaUsedBytes ignores email")

        manager.isGuest = false
        manager.userEmail = ""
        assertEqual(manager.effectiveQuotaUsedBytes, 600_000, "Empty email falls back to guest scope")

        // Test 2: Server filtering, sorting (OPTIMAL), and selectedServer fallback
        let sDe = IosServerNode(
            id: "de-fra-01",
            label: "Frankfurt 1",
            region: "europe",
            country: "DE",
            endpoint: "198.51.100.10:51820",
            publicKey: "pk1",
            agentUrl: "http://127.0.0.1:3001",
            load: 65,
            freeTier: false,
            healthyProtocols: [.wireguard, .hysteria2]
        )
        let sUs = IosServerNode(
            id: "us-nyc-01",
            label: "New York 1",
            region: "north america",
            country: "US",
            endpoint: "198.51.100.11:51820",
            publicKey: "pk2",
            agentUrl: "http://127.0.0.1:3002",
            load: 12,
            freeTier: true,
            healthyProtocols: [.wireguard, .hysteria2, .vless]
        )
        let sLocal = IosServerNode(
            id: "local-01",
            label: "",
            region: "local",
            country: "ZZ",
            endpoint: "127.0.0.1:51820",
            publicKey: "pk3",
            agentUrl: "http://127.0.0.1:3003",
            load: 30,
            freeTier: true,
            healthyProtocols: [.vless]
        )
        assertEqual(sLocal.countryName, "Local Relay", "ZZ country maps to Local Relay")
        assertEqual(sLocal.displayName, "local-01", "Empty label falls back to id")
        assertEqual(sLocal.regionLabel, "local-01", "Local region falls back to displayName")

        manager.servers = [sDe, sUs, sLocal]
        assertEqual(manager.selectedServer?.id, "de-fra-01", "selectedServer defaults to first server")

        manager.filterMode = "FREE"
        assertEqual(manager.filteredServers.map { $0.id }, ["us-nyc-01", "local-01"], "FREE filter excludes Pro servers")

        manager.filterMode = "OPTIMAL"
        assertEqual(manager.filteredServers.map { $0.id }, ["us-nyc-01", "local-01", "de-fra-01"], "OPTIMAL filter sorts by load ascending")

        manager.filterMode = "ALL"
        manager.searchQuery = "  frankfurt "
        assertEqual(manager.filteredServers.map { $0.id }, ["de-fra-01"], "searchQuery trims and matches displayName case-insensitively")
        manager.searchQuery = "US"
        assertEqual(manager.filteredServers.map { $0.id }, ["us-nyc-01"], "searchQuery matches country code")
        manager.searchQuery = ""

        // Test 3: Connect pre-flight guards (unauthenticated, pro server on free plan, quotaExceeded)
        manager.sessionToken = nil
        await manager.connect()
        assertEqual(manager.statusMessage, "Please sign in first.", "connect requires sessionToken")

        manager.sessionToken = "tok-alice"
        manager.plan = "free"
        manager.selectedServerId = "de-fra-01"
        await manager.connect()
        assertEqual(manager.statusMessage, "This exit location requires Shuriko Pro.", "free plan blocked from paid server")

        manager.selectedServerId = "us-nyc-01"
        manager.quotaExceeded = true
        await manager.connect()
        assertEqual(
            manager.statusMessage,
            "Monthly free bandwidth limit reached. Upgrade to Shuriko Pro to continue.",
            "quotaExceeded blocks connect for free user"
        )
        manager.quotaExceeded = false

        // Test 4: Logout delta flush (pre-disconnect /v1/quota/report + fallback DELETE /v1/sessions)
        MockURLProtocol.install { req in
            if req.url.hasSuffix("/v1/quota/report") {
                return (200, ["usedBytes": 1_500_000, "limitBytes": 5_368_709_120, "exceeded": false])
            }
            if req.method == "DELETE" && req.url.hasSuffix("/v1/sessions") {
                return (200, ["ok": true])
            }
            return (404, ["error": "not_found"])
        }
        defer { MockURLProtocol.uninstall() }

        manager.userEmail = "alice@example.com"
        manager.isGuest = false
        manager.plan = "free"
        manager.sessionToken = "tok-alice"
        keychain.writeString("tok-alice", forKey: "session_token")

        await manager.logout()

        let reportReqs = MockURLProtocol.recorded.filter { $0.url.hasSuffix("/v1/quota/report") }
        let deleteReqs = MockURLProtocol.recorded.filter { $0.method == "DELETE" && $0.url.hasSuffix("/v1/sessions") }
        assertEqual(reportReqs.count, 1, "logout flushes offline pending quota via /v1/quota/report")
        assertEqual((reportReqs.first?.bodyJson?["deltaBytes"] as? NSNumber)?.int64Value, 1_500_000, "logout flushed exact Alice offline bytes")
        assertEqual(deleteReqs.count, 1, "logout revokes session")
        assertTrue(deleteReqs.first?.bodyJson?["deltaBytes"] == nil, "DELETE /v1/sessions omits deltaBytes after successful pre-flush")
        assertEqual(manager.sessionToken, nil, "logout clears sessionToken")
        assertEqual(keychain.readString(forKey: "session_token"), nil, "logout removes session_token from keychain")
        assertEqual(manager.effectiveQuotaUsedBytes, 0, "Alice offline pending queue cleared after logout flush")

        // Verify Bob's queue entry remained untouched by Alice's logout
        let postLogoutDict = defaults.dictionary(forKey: offlineQueueKey) ?? [:]
        assertEqual((postLogoutDict["bob@example.com|\(currentMonth)"] as? NSNumber)?.int64Value, 2_500_000, "Bob offline queue unaffected by Alice logout")

        // Test 5: refreshServers parses multi-protocol capabilities
        MockURLProtocol.install { req in
            if req.url.contains("/v1/servers") {
                return (200, [
                    "servers": [
                        [
                            "id": "nl-ams-01",
                            "label": "Amsterdam",
                            "region": "europe",
                            "country": "NL",
                            "endpoint": "198.51.100.77:51820",
                            "publicKey": "nl-pk",
                            "agentUrl": "http://127.0.0.1:3010",
                            "load": 22,
                            "freeTier": true,
                            "protocols": [
                                "wireguard": ["enabled": true, "healthy": false],
                                "hysteria2": ["enabled": true, "healthy": true],
                                "vless": ["enabled": true, "healthy": true]
                            ]
                        ]
                    ]
                ])
            }
            return (404, ["error": "not_found"])
        }
        manager.selectedServerId = nil
        await manager.refreshServers()
        assertEqual(manager.servers.count, 1, "refreshServers decoded 1 server")
        assertEqual(manager.servers.first?.healthyProtocols, [.hysteria2, .vless], "refreshServers kept only enabled+healthy protocols")
        assertEqual(manager.selectedServerId, "nl-ams-01", "refreshServers auto-selects first server when nil")

        // Test 6: Protocol fallback order on connect() when exit node rejects protocols
        let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
        let infoB64 = Data("{\"exp\":\((nowMs / 1000) + 3600),\"kid\":\"k1\",\"tier\":\"free_16m\",\"v\":2}".utf8).base64EncodedString()
        let seededPool = IosSpareTokenPool(initialTokens: [
            IosUnusedBlindToken(prepared: "prep-1", signature: "sig-1", info: infoB64, expiresAtMs: nowMs + 3_600_000)
        ])
        let fallbackKeychain = InMemorySecretStorage()
        fallbackKeychain.writeString(seededPool.serialize(), forKey: "spare_token_pool")
        let fallbackMgr = ShurikoIosVpnManager(
            bundleId: "dev.shuriko.vpn.ios.tunnel.fallback",
            defaults: defaults,
            keychain: fallbackKeychain
        )
        fallbackMgr.apiBaseUrl = "http://127.0.0.1:19999"
        fallbackMgr.sessionToken = "tok-fallback"
        fallbackMgr.plan = "free"
        fallbackMgr.protocolPreference = .auto
        fallbackMgr.servers = [
            IosServerNode(
                id: "multi-01",
                label: "Multi Node",
                region: "europe",
                country: "DE",
                endpoint: "198.51.100.88:51820",
                publicKey: "pk-multi",
                agentUrl: "http://127.0.0.1:3011",
                load: 10,
                freeTier: true,
                healthyProtocols: [.wireguard, .hysteria2, .vless]
            )
        ]
        fallbackMgr.selectedServerId = "multi-01"

        MockURLProtocol.install { req in
            if req.url.hasSuffix("/v1/session") {
                return (503, ["error": "protocol_unavailable"])
            }
            return (404, ["error": "unexpected"])
        }

        await fallbackMgr.connect()
        let sessionReqs = MockURLProtocol.recorded.filter { $0.url.hasSuffix("/v1/session") }
        let attemptedProtocols = sessionReqs.compactMap { $0.bodyJson?["protocol"] as? String }
        assertEqual(attemptedProtocols, ["wireguard", "hysteria2", "vless"], "Auto fallback tries WG -> Hy2 -> VLESS in order")
        assertEqual(fallbackMgr.phase, .error, "All protocols failing sets phase = .error")
        assertTrue(sessionReqs.allSatisfy { ($0.bodyJson?["message"] as? String) == "prep-1" }, "Fallback reuses same spare token when sessionSecret not yet issued")

        // [STAGING] Live NetworkExtension tunnel start/stop test (requires macOS/iOS VPN entitlement)
        if ProcessInfo.processInfo.environment["SHURIKO_STAGING_DEVICE"] == "1" {
            print("[STAGING] Running live NETunnelProviderManager smoke test...")
            let _ = try await NETunnelProviderManager.loadAllFromPreferences()
        } else {
            print("SKIP [STAGING]: live NETunnelProviderManager tests skipped (set SHURIKO_STAGING_DEVICE=1)")
        }

        print("PASS: all ShurikoIosVpnManager Apple-SDK tests succeeded!")
    }
}
#else
@main
struct ShurikoIosVpnManagerTestUnsupported {
    static func main() {
        fputs("SKIP/UNSUPPORTED: ShurikoIosVpnManagerTests requires Apple SDK (NetworkExtension, Combine, CryptoKit).\n", stderr)
        exit(1)
    }
}
#endif
