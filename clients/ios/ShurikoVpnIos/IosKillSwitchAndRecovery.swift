import Foundation
#if canImport(Security)
import Security
#endif

// MARK: - iOS Spare Blind-Token Pool & UAPI Stats Parser (portable across iOS & Linux swiftc tests)

public struct IosUnusedBlindToken: Codable, Equatable, Sendable {
    public let prepared: String
    public let signature: String
    public let info: String
    public let expiresAtMs: Int64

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
