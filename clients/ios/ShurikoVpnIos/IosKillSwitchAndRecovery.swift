import Foundation
#if canImport(Security)
import Security
#endif

// MARK: - Multi-Protocol Policy, v2 Blind Token Metadata, & Session Resume (portable Swift)

public enum IosBlindTokenTier: String, Codable, Equatable, Sendable {
    case freeV1 = "free"
    case free16m = "free_16m"
    case free256m = "free_256m"
    case paid = "paid"

    public var isFree: Bool { self != .paid }
}

public struct IosTokenInfoMetadata: Equatable, Sendable {
    public let version: Int
    public let expSeconds: Int64
    public let kid: String
    public let tier: IosBlindTokenTier

    public var expiresAtMs: Int64 { expSeconds * 1000 }
}

public func parseIosTokenInfoMetadata(_ infoBase64OrJson: String) -> IosTokenInfoMetadata? {
    let trimmed = infoBase64OrJson.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return nil }
    let data: Data
    if trimmed.hasPrefix("{") {
        guard let d = trimmed.data(using: .utf8) else { return nil }
        data = d
    } else {
        guard let d = Data(base64Encoded: trimmed) else { return nil }
        data = d
    }
    guard
        let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
        let v = (obj["v"] as? NSNumber)?.intValue,
        (v == 1 || v == 2),
        let exp = (obj["exp"] as? NSNumber)?.int64Value,
        let kid = obj["kid"] as? String,
        let tierRaw = obj["tier"] as? String,
        let tier = IosBlindTokenTier(rawValue: tierRaw)
    else {
        return nil
    }
    return IosTokenInfoMetadata(version: v, expSeconds: exp, kid: kid, tier: tier)
}

public enum IosVpnProtocol: String, Codable, Equatable, CaseIterable, Sendable {
    case wireguard
    case hysteria2
    case vless

    public var displayName: String {
        switch self {
        case .wireguard: return "WireGuard"
        case .hysteria2: return "Hysteria 2"
        case .vless: return "VLESS + REALITY"
        }
    }
}

public enum IosProtocolPreference: String, Codable, Equatable, CaseIterable, Sendable {
    case auto
    case wireguard
    case vless
    case hysteria2

    public var displayName: String {
        switch self {
        case .auto: return "Auto"
        case .wireguard: return "WireGuard"
        case .vless: return "VLESS + REALITY"
        case .hysteria2: return "Hysteria 2"
        }
    }
}

public enum IosAutoProtocolSelector {
    public static let defaultFallbackOrder: [IosVpnProtocol] = [.wireguard, .hysteria2, .vless]

    public static func buildAttemptOrder(
        preference: IosProtocolPreference,
        healthyProtocols: Set<IosVpnProtocol>,
        cachedFastest: IosVpnProtocol? = nil
    ) -> [IosVpnProtocol] {
        switch preference {
        case .wireguard:
            return healthyProtocols.contains(.wireguard) ? [.wireguard] : []
        case .vless:
            return healthyProtocols.contains(.vless) ? [.vless] : []
        case .hysteria2:
            return healthyProtocols.contains(.hysteria2) ? [.hysteria2] : []
        case .auto:
            var ordered: [IosVpnProtocol] = []
            if let fast = cachedFastest, healthyProtocols.contains(fast) {
                ordered.append(fast)
            }
            for proto in defaultFallbackOrder where healthyProtocols.contains(proto) {
                if !ordered.contains(proto) {
                    ordered.append(proto)
                }
            }
            return ordered
        }
    }
}

public struct IosSessionResumeState: Equatable, Sendable {
    public static let idleWindowMs: Int64 = 30 * 60 * 1000
    public static let freeHardCapMs: Int64 = 6 * 60 * 60 * 1000
    public static let paidHardCapMs: Int64 = 24 * 60 * 60 * 1000

    public let nodeId: String
    public let agentUrl: String
    public let sessionSecret: String
    public let activeProtocol: IosVpnProtocol
    public let tier: IosBlindTokenTier
    public let createdAtMs: Int64
    public let lastActiveAtMs: Int64
    public let expiresAtMs: Int64

    public init(
        nodeId: String,
        agentUrl: String,
        sessionSecret: String,
        activeProtocol: IosVpnProtocol,
        tier: IosBlindTokenTier,
        createdAtMs: Int64,
        lastActiveAtMs: Int64,
        expiresAtMs: Int64
    ) {
        self.nodeId = nodeId
        self.agentUrl = agentUrl
        self.sessionSecret = sessionSecret
        self.activeProtocol = activeProtocol
        self.tier = tier
        self.createdAtMs = createdAtMs
        self.lastActiveAtMs = lastActiveAtMs
        self.expiresAtMs = expiresAtMs
    }

    public func canResume(on targetNodeId: String, at nowMs: Int64) -> Bool {
        guard nodeId == targetNodeId, !sessionSecret.isEmpty else { return false }
        guard (expiresAtMs - nowMs) > 30_000 else { return false }
        let capMs = (tier == .paid) ? Self.paidHardCapMs : Self.freeHardCapMs
        guard (nowMs - createdAtMs) < capMs else { return false }
        guard (nowMs - lastActiveAtMs) <= Self.idleWindowMs else { return false }
        return true
    }
}

public enum IosEngineConfigBuilder {
    /// Builds a sanitized `clients/engine` JSON config with `mobile_memory_mode: true`
    /// (`GOMEMLIMIT=28MiB`, `GOGC=20` for iOS 50 MiB Jetsam compliance).
    public static func buildVlessConfigJson(
        tunFd: Int32,
        endpoint: String,
        uuid: String,
        flow: String = "xtls-rprx-vision",
        sni: String,
        publicKey: String,
        shortId: String,
        fingerprint: String = "ios",
        dns: [String] = ["1.1.1.1", "1.0.0.1"],
        mtu: Int = 1280
    ) -> String? {
        let payload: [String: Any] = [
            "protocol": "vless",
            "tun_fd": Int(tunFd),
            "local_address": "10.0.0.2/32",
            "dns": dns,
            "mtu": mtu,
            "mobile_memory_mode": true,
            "vless": [
                "server_address": endpoint,
                "uuid": uuid,
                "flow": flow,
                "server_name": sni,
                "public_key": publicKey,
                "short_id": shortId,
                "fingerprint": fingerprint
            ]
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    public static func buildHysteria2ConfigJson(
        tunFd: Int32,
        endpoint: String,
        auth: String,
        sni: String,
        certPinSha256: String? = nil,
        dns: [String] = ["1.1.1.1", "1.0.0.1"],
        mtu: Int = 1280
    ) -> String? {
        var hy2: [String: Any] = [
            "server_address": endpoint,
            "auth": auth,
            "server_name": sni
        ]
        if let pin = certPinSha256, !pin.isEmpty {
            hy2["cert_pin_sha256"] = pin
        }
        let payload: [String: Any] = [
            "protocol": "hysteria2",
            "tun_fd": Int(tunFd),
            "local_address": "10.0.0.2/32",
            "dns": dns,
            "mtu": mtu,
            "mobile_memory_mode": true,
            "hysteria2": hy2
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload) else { return nil }
        return String(data: data, encoding: .utf8)
    }
}

// MARK: - iOS Spare Blind-Token Pool & UAPI Stats Parser (portable across iOS & Linux swiftc tests)

public struct IosUnusedBlindToken: Codable, Equatable, Sendable {
    public let prepared: String
    public let signature: String
    public let info: String
    public let expiresAtMs: Int64

    public var metadata: IosTokenInfoMetadata? { parseIosTokenInfoMetadata(info) }
    public var tier: IosBlindTokenTier? { metadata?.tier }

    public init(prepared: String, signature: String, info: String, expiresAtMs: Int64) {
        self.prepared = prepared
        self.signature = signature
        self.info = info
        self.expiresAtMs = expiresAtMs
    }

    public func isValid(at nowMs: Int64, minRemainingMs: Int64 = 60_000) -> Bool {
        !prepared.isEmpty && !signature.isEmpty && !info.isEmpty && (expiresAtMs - nowMs) > minRemainingMs
    }
}

public final class IosSpareTokenPool {
    private let lock = NSLock()
    private var tokens: [IosUnusedBlindToken]

    public init(initialTokens: [IosUnusedBlindToken] = []) {
        self.tokens = initialTokens
    }

    public func count(at nowMs: Int64, minRemainingMs: Int64 = 60_000) -> Int {
        lock.lock()
        defer { lock.unlock() }
        pruneExpiredLocked(at: nowMs, minRemainingMs: minRemainingMs)
        return tokens.count
    }

    public func hasValidSpare(at nowMs: Int64, minRemainingMs: Int64 = 60_000) -> Bool {
        count(at: nowMs, minRemainingMs: minRemainingMs) > 0
    }

    /// Atomically prunes expired tokens and pops the earliest-expiring still-valid spare token.
    /// Returns `nil` when the pool is empty or all spares have expired.
    public func popValid(at nowMs: Int64, minRemainingMs: Int64 = 60_000) -> IosUnusedBlindToken? {
        lock.lock()
        defer { lock.unlock() }
        pruneExpiredLocked(at: nowMs, minRemainingMs: minRemainingMs)
        guard !tokens.isEmpty else { return nil }
        var earliestIdx = 0
        for i in 1..<tokens.count {
            if tokens[i].expiresAtMs < tokens[earliestIdx].expiresAtMs {
                earliestIdx = i
            }
        }
        return tokens.remove(at: earliestIdx)
    }

    public func popValid(
        preferredTier: IosBlindTokenTier,
        at nowMs: Int64,
        minRemainingMs: Int64 = 60_000,
        fallbackToAny: Bool = true
    ) -> IosUnusedBlindToken? {
        lock.lock()
        defer { lock.unlock() }
        pruneExpiredLocked(at: nowMs, minRemainingMs: minRemainingMs)
        guard !tokens.isEmpty else { return nil }
        let matching = tokens.indices.filter { tokens[$0].tier == preferredTier }
        let chosenIdx: Int?
        if !matching.isEmpty {
            chosenIdx = matching.min(by: { tokens[$0].expiresAtMs < tokens[$1].expiresAtMs })
        } else if fallbackToAny {
            chosenIdx = tokens.indices.min(by: { tokens[$0].expiresAtMs < tokens[$1].expiresAtMs })
        } else {
            chosenIdx = nil
        }
        guard let idx = chosenIdx else { return nil }
        return tokens.remove(at: idx)
    }

    public func add(_ token: IosUnusedBlindToken, at nowMs: Int64, maxCapacity: Int = 4) {
        lock.lock()
        defer { lock.unlock() }
        pruneExpiredLocked(at: nowMs, minRemainingMs: 60_000)
        guard token.isValid(at: nowMs) else { return }
        if !tokens.contains(where: { $0.prepared == token.prepared }) {
            tokens.append(token)
        }
        if tokens.count > maxCapacity {
            tokens = Array(tokens.sorted { $0.expiresAtMs > $1.expiresAtMs }.prefix(maxCapacity))
                .sorted { $0.expiresAtMs < $1.expiresAtMs }
        }
    }

    public func clear() {
        lock.lock()
        defer { lock.unlock() }
        tokens.removeAll()
    }

    public func serialize() -> String {
        lock.lock()
        let copy = tokens
        lock.unlock()
        guard let data = try? JSONEncoder().encode(copy),
              let text = String(data: data, encoding: .utf8) else {
            return "[]"
        }
        return text
    }

    public static func deserialize(_ raw: String?) -> IosSpareTokenPool {
        guard let raw, !raw.isEmpty, let data = raw.data(using: .utf8),
              let decoded = try? JSONDecoder().decode([IosUnusedBlindToken].self, from: data) else {
            return IosSpareTokenPool()
        }
        return IosSpareTokenPool(initialTokens: decoded)
    }

    private func pruneExpiredLocked(at nowMs: Int64, minRemainingMs: Int64) {
        tokens.removeAll { !$0.isValid(at: nowMs, minRemainingMs: minRemainingMs) }
    }
}

// MARK: - WireGuard UAPI Runtime Config Parser

public struct IosWireGuardRuntimeStats: Equatable, Sendable {
    public let rxBytes: UInt64
    public let txBytes: UInt64
    public let latestHandshakeEpochMs: Int64?

    public init(rxBytes: UInt64, txBytes: UInt64, latestHandshakeEpochMs: Int64?) {
        self.rxBytes = rxBytes
        self.txBytes = txBytes
        self.latestHandshakeEpochMs = latestHandshakeEpochMs
    }
}

public enum IosWireGuardUapiParser {
    /// Parses `WireGuardAdapter.getRuntimeConfiguration()` UAPI lines without retaining peer IPs.
    public static func parse(_ uapi: String?) -> IosWireGuardRuntimeStats? {
        guard let uapi, !uapi.isEmpty else { return nil }
        var rx: UInt64 = 0
        var tx: UInt64 = 0
        var maxHandshakeSec: Int64 = 0
        var sawMetric = false

        for rawLine in uapi.split(separator: "\n") {
            let line = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
            guard let eq = line.firstIndex(of: "=") else { continue }
            let key = String(line[..<eq]).trimmingCharacters(in: .whitespaces)
            let val = String(line[line.index(after: eq)...]).trimmingCharacters(in: .whitespaces)
            switch key {
            case "rx_bytes":
                if let n = UInt64(val) { rx &+= n; sawMetric = true }
            case "tx_bytes":
                if let n = UInt64(val) { tx &+= n; sawMetric = true }
            case "last_handshake_time_sec":
                if let n = Int64(val) {
                    if n > maxHandshakeSec { maxHandshakeSec = n }
                    sawMetric = true
                }
            default:
                continue
            }
        }
        guard sawMetric else { return nil }
        return IosWireGuardRuntimeStats(
            rxBytes: rx,
            txBytes: tx,
            latestHandshakeEpochMs: maxHandshakeSec > 0 ? maxHandshakeSec * 1000 : nil
        )
    }
}

// MARK: - App Group Keychain Store (Shared Between iOS App & PacketTunnelProvider)

public protocol IosSecretStorage {
    func readString(forKey key: String) -> String?
    func writeString(_ value: String?, forKey key: String)
}

public final class IosKeychainStore: IosSecretStorage {
    private let service: String
    private let accessGroup: String?

    public init(service: String = "dev.shuriko.vpn.ios", accessGroup: String? = "group.dev.shuriko.vpn") {
        self.service = service
        self.accessGroup = accessGroup
    }

    public func readString(forKey key: String) -> String? {
        #if canImport(Security)
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        if let accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
        #else
        return nil
        #endif
    }

    public func writeString(_ value: String?, forKey key: String) {
        #if canImport(Security)
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key
        ]
        if let accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }
        SecItemDelete(query as CFDictionary)
        guard let value, let data = value.data(using: .utf8) else { return }
        var insert = query
        insert[kSecValueData as String] = data
        insert[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(insert as CFDictionary, nil)
        #endif
    }
}

// MARK: - iOS Kill-Switch & Expired-Spare Recovery Coordinator (Testable State Machine)

public enum IosTunnelEngineState: Equatable, Sendable {
    case stopped
    case active(wgQuick: String)
    case blackholeLockdown(lanBypass: Bool)
}

public protocol IosWireGuardEngineProtocol: AnyObject {
    var state: IosTunnelEngineState { get }
    func start(wgQuickConfig: String) throws
    /// In-place WireGuard update without tearing down the OS TUN interface.
    func update(wgQuickConfig: String) throws
    /// Installs a blackhole lockdown TUN so all non-extension traffic and OS DNS are blocked.
    func enterBlackholeLockdown(lanBypass: Bool) throws
    func stop()
    func runtimeConfiguration() -> String?
}

public struct IosPinnedControlPlaneTarget: Equatable, Sendable {
    public let apiHost: String
    public let apiPinnedIp: String
    public let apiPort: Int
    public let agentHost: String
    public let agentPinnedIp: String
    public let agentPort: Int

    public init(
        apiHost: String,
        apiPinnedIp: String,
        apiPort: Int = 443,
        agentHost: String,
        agentPinnedIp: String,
        agentPort: Int = 3001
    ) {
        self.apiHost = apiHost
        self.apiPinnedIp = apiPinnedIp
        self.apiPort = apiPort
        self.agentHost = agentHost
        self.agentPinnedIp = agentPinnedIp
        self.agentPort = agentPort
    }
}

public protocol IosRecoveryTransportProtocol {
    /// Fetches a fresh blind token directly from the pinned control-plane IP (zero OS DNS)
    /// while the extension keeps the blackhole TUN blocking all other traffic and DNS.
    func fetchFreshTokenPinned(target: IosPinnedControlPlaneTarget) throws -> IosUnusedBlindToken
    /// Exchanges an unused blind token + ephemeral public key for a WireGuard config over pinned IP.
    func negotiateWireGuardSessionPinned(
        target: IosPinnedControlPlaneTarget,
        token: IosUnusedBlindToken,
        ephemeralPublicKey: String,
        ephemeralPrivateKey: String
    ) throws -> String
}

public enum IosRecoveryOutcome: Equatable, Sendable {
    case reconnectedWithSpare(wgQuick: String)
    case reconnectedViaControlPlaneRecovery(wgQuick: String)
    case lockedDownWaitingForRetry(reason: String)
    case stoppedWithoutKillSwitch(reason: String)
}

/// Coordinates zero-leak iOS tunnel reconfiguration and reconnects (both with valid spares
/// and when all spares have expired while the OS-level kill switch is engaged).
public final class IosTunnelRecoveryCoordinator {
    private let engine: IosWireGuardEngineProtocol
    private let sparePool: IosSpareTokenPool
    private let transport: IosRecoveryTransportProtocol
    private let generateEphemeralKeyPair: () -> (privateKey: String, publicKey: String)

    public init(
        engine: IosWireGuardEngineProtocol,
        sparePool: IosSpareTokenPool,
        transport: IosRecoveryTransportProtocol,
        generateEphemeralKeyPair: @escaping () -> (privateKey: String, publicKey: String)
    ) {
        self.engine = engine
        self.sparePool = sparePool
        self.transport = transport
        self.generateEphemeralKeyPair = generateEphemeralKeyPair
    }

    /// Reconfigures an active WireGuard tunnel in-place without calling `stop()` first.
    public func reconfigureInPlace(wgQuickConfig: String) throws {
        try engine.update(wgQuickConfig: wgQuickConfig)
    }

    /// Recovers from a dropped/stale WireGuard tunnel without leaking any traffic or OS DNS:
    /// 1. When `killSwitch == true`, immediately locks the TUN into blackhole mode if not already locked.
    /// 2. Pops a valid spare token if available (zero control-plane round-trip).
    /// 3. If all spares are expired/missing, reaches ONLY the pinned control-plane IP (zero OS DNS)
    ///    while the blackhole TUN keeps every other app and DNS query blocked.
    /// 4. Generates a fresh ephemeral X25519 keypair, negotiates a new WireGuard peer, and updates
    ///    the tunnel in-place.
    /// 5. On failure with `killSwitch == true`, stays in blackhole lockdown (never drops TUN).
    public func recover(
        target: IosPinnedControlPlaneTarget,
        killSwitch: Bool,
        lanBypass: Bool,
        nowMs: Int64
    ) -> IosRecoveryOutcome {
        if killSwitch {
            do {
                try engine.enterBlackholeLockdown(lanBypass: lanBypass)
            } catch {
                return .lockedDownWaitingForRetry(reason: "blackhole_failed")
            }
        }

        let token: IosUnusedBlindToken
        let usedControlPlane: Bool
        if let spare = sparePool.popValid(at: nowMs) {
            token = spare
            usedControlPlane = false
        } else {
            do {
                token = try transport.fetchFreshTokenPinned(target: target)
                usedControlPlane = true
            } catch {
                if killSwitch {
                    return .lockedDownWaitingForRetry(reason: "control_plane_unreachable")
                } else {
                    engine.stop()
                    return .stoppedWithoutKillSwitch(reason: "control_plane_unreachable")
                }
            }
        }

        let keys = generateEphemeralKeyPair()
        do {
            let nextConfig = try transport.negotiateWireGuardSessionPinned(
                target: target,
                token: token,
                ephemeralPublicKey: keys.publicKey,
                ephemeralPrivateKey: keys.privateKey
            )
            try engine.update(wgQuickConfig: nextConfig)
            return usedControlPlane
                ? .reconnectedViaControlPlaneRecovery(wgQuick: nextConfig)
                : .reconnectedWithSpare(wgQuick: nextConfig)
        } catch {
            if killSwitch {
                // Keep blackhole lockdown engaged — zero traffic/DNS leak!
                return .lockedDownWaitingForRetry(reason: "session_or_tunnel_failed")
            } else {
                engine.stop()
                return .stoppedWithoutKillSwitch(reason: "session_or_tunnel_failed")
            }
        }
    }
}
