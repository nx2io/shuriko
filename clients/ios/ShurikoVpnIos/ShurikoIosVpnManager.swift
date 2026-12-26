import Foundation
import NetworkExtension
import Combine
import CryptoKit

// MARK: - Domain Models for Shuriko VPN iOS (SwiftUI)

public struct IosServerNode: Identifiable, Equatable, Codable {
    public let id: String
    public let label: String
    public let region: String
    public let country: String
    public let endpoint: String
    public let publicKey: String
    public let agentUrl: String
    public let load: Int
    public let freeTier: Bool
    public let healthyProtocols: [IosVpnProtocol]

    public init(
        id: String,
        label: String = "",
        region: String,
        country: String,
        endpoint: String,
        publicKey: String,
        agentUrl: String,
        load: Int,
        freeTier: Bool,
        healthyProtocols: [IosVpnProtocol] = [.wireguard]
    ) {
        self.id = id
        self.label = label
        self.region = region
        self.country = country
        self.endpoint = endpoint
        self.publicKey = publicKey
        self.agentUrl = agentUrl
        self.load = load
        self.freeTier = freeTier
        self.healthyProtocols = healthyProtocols
    }

    public var countryName: String {
        let upper = country.uppercased()
        if upper == "ZZ" || upper.isEmpty { return "Local Relay" }
        return Locale.current.localizedString(forRegionCode: upper) ?? upper
    }

    public var displayName: String {
        let clean = label.trimmingCharacters(in: .whitespacesAndNewlines)
        return clean.isEmpty ? id : clean
    }

    public var regionLabel: String {
        let clean = region.trimmingCharacters(in: .whitespacesAndNewlines)
        if clean.isEmpty || clean.lowercased() == "local" { return displayName }
        return clean.capitalized
    }
}

public enum IosTunnelPhase: String, Equatable {
    case disconnected = "DISCONNECTED"
    case preparing = "PREPARING TUNNEL"
    case connecting = "STARTING"
    case connected = "PROTECTED"
    case error = "ATTENTION REQUIRED"
}

public struct IosDnsPreset: Identifiable, Equatable {
    public let id: String
    public let label: String
    public let servers: String

    public static let all: [IosDnsPreset] = [
        IosDnsPreset(id: "cf", label: "Cloudflare (1.1.1.1)", servers: "1.1.1.1, 1.0.0.1"),
        IosDnsPreset(id: "cf_shield", label: "Cloudflare Shield (Malware Block)", servers: "1.1.1.2, 1.0.0.2"),
        IosDnsPreset(id: "cf_family", label: "Cloudflare Family", servers: "1.1.1.3, 1.0.0.3"),
        IosDnsPreset(id: "google", label: "Google Public DNS", servers: "8.8.8.8, 8.8.4.4"),
        IosDnsPreset(id: "quad9", label: "Quad9 Security", servers: "9.9.9.9, 149.112.112.112")
    ]
}

@MainActor
public final class ShurikoIosVpnManager: ObservableObject {
    public static let defaultFreeQuotaLimitBytes: Int64 = 5_368_709_120 // 5 GiB
    private static let quotaFlushIntervalSeconds: TimeInterval = 15.0
    private static let quotaFlushMinBytes: Int64 = 512 * 1024 // 512 KiB
    private static let maxSingleReportBytes: Int64 = 5 * 1024 * 1024 * 1024 // 5 GiB
    private static let deviceIdDefaultsKey = "shuriko.vpn.ios.device_id"
    private static let offlineQuotaQueueDefaultsKey = "shuriko.vpn.ios.offline_pending_quota_queue"

    @Published public var apiBaseUrl: String = "https://api.shuriko.cc"
    @Published public var sessionToken: String? = nil
    @Published public var userEmail: String = ""
    @Published public var plan: String = "free"
    @Published public var isGuest: Bool = false

    @Published public var quotaMonth: String = ""
    @Published public var quotaUsedBytes: Int64 = 0
    @Published public var quotaLimitBytes: Int64 = ShurikoIosVpnManager.defaultFreeQuotaLimitBytes
    @Published public var quotaExceeded: Bool = false
    @Published public private(set) var pendingDeltaBytes: Int64 = 0

    @Published public var servers: [IosServerNode] = []
    @Published public var selectedServerId: String? = nil
    @Published public var searchQuery: String = ""
    @Published public var filterMode: String = "ALL" // ALL, FREE, OPTIMAL

    @Published public var phase: IosTunnelPhase = .disconnected
    @Published public var assignedIp: String? = nil
    @Published public var sessionSeconds: Int = 0
    @Published public var downMbps: Double = 0.0
    @Published public var upMbps: Double = 0.0
    @Published public var downHistory: [Double] = Array(repeating: 0.0, count: 60)
    @Published public var upHistory: [Double] = Array(repeating: 0.0, count: 60)

    @Published public var killSwitch: Bool = true
    @Published public var lanBypass: Bool = true
    @Published public var selectedDns: String = "1.1.1.1, 1.0.0.1"
    @Published public var protocolPreference: IosProtocolPreference = .auto
    @Published public var activeProtocol: IosVpnProtocol? = nil
    @Published public var themeMode: String = "OBSIDIAN" // OBSIDIAN, ALABASTER, SYSTEM
    @Published public var statusMessage: String? = nil
    @Published public var isBusy: Bool = false

    private let bundleId: String
    private let defaults: UserDefaults
    private let keychain: IosSecretStorage
    private let spareTokenPool: IosSpareTokenPool
    private let deviceId: String
    private var telemetryTask: Task<Void, Never>?
    private var activeResumeState: IosSessionResumeState?
    private var cachedFastestProtocol: IosVpnProtocol?
    private var lastWgPrivateKey: String?
    private var lastServerPubKey: String?
    private var lastEndpoint: String?
    private var lastAssignedAddress: String?

    private var lastMeasuredRx: UInt64 = 0
    private var lastMeasuredTx: UInt64 = 0
    private var unreportedDeltaBytes: Int64 = 0 {
        didSet { pendingDeltaBytes = unreportedDeltaBytes }
    }
    private var isFlushingQuota: Bool = false

    public init(
        bundleId: String = "dev.shuriko.vpn.ios.tunnel",
        defaults: UserDefaults = .standard,
        keychain: IosSecretStorage = IosKeychainStore()
    ) {
        self.bundleId = bundleId
        self.defaults = defaults
        self.keychain = keychain
        self.spareTokenPool = IosSpareTokenPool.deserialize(keychain.readString(forKey: "spare_token_pool"))
        self.deviceId = Self.loadOrCreateDeviceId(defaults: defaults)
        self.sessionToken = keychain.readString(forKey: "session_token")
    }

    public var effectiveQuotaUsedBytes: Int64 {
        let offline = peekOfflinePendingQuotaBytes(accountKey: currentAccountKey())
        return max(0, quotaUsedBytes) + max(0, pendingDeltaBytes) + max(0, offline)
    }

    public var selectedServer: IosServerNode? {
        servers.first(where: { $0.id == selectedServerId }) ?? servers.first
    }

    public var filteredServers: [IosServerNode] {
        let base = servers.filter { srv in
            let matchesTier: Bool
            switch filterMode {
            case "FREE": matchesTier = srv.freeTier
            default: matchesTier = true
            }
            let q = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let matchesQuery = q.isEmpty
                || srv.countryName.lowercased().contains(q)
                || srv.regionLabel.lowercased().contains(q)
                || srv.displayName.lowercased().contains(q)
                || srv.country.lowercased().contains(q)
            return matchesTier && matchesQuery
        }
        if filterMode == "OPTIMAL" {
            return base.sorted(by: { $0.load < $1.load })
        }
        return base
    }

    // MARK: - Device Identity & Account/Month-Scoped Offline Pending Queue

    private static func loadOrCreateDeviceId(defaults: UserDefaults) -> String {
        if let existing = defaults.string(forKey: deviceIdDefaultsKey),
           existing.count >= 16, existing.count <= 128 {
            return existing
        }
        let seed = "\(UUID().uuidString):\(UUID().uuidString):ios"
        let digest = SHA256.hash(data: Data(seed.utf8))
        let hex = digest.map { String(format: "%02x", $0) }.joined()
        defaults.set(hex, forKey: deviceIdDefaultsKey)
        return hex
    }

    private func currentUtcMonthKey() -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        let comps = calendar.dateComponents([.year, .month], from: Date())
        let year = comps.year ?? 1970
        let month = comps.month ?? 1
        return String(format: "%04d-%02d", year, month)
    }

    private func currentAccountKey() -> String {
        if isGuest { return "guest" }
        let normalized = userEmail.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return normalized.isEmpty ? "guest" : normalized
    }

    private func loadOfflinePendingQueuePruned() -> [String: Int64] {
        let raw = defaults.dictionary(forKey: Self.offlineQuotaQueueDefaultsKey) ?? [:]
        let currentMonth = currentUtcMonthKey()
        var pruned: [String: Int64] = [:]
        var changed = false

        for (key, value) in raw {
            let bytes: Int64
            if let num = value as? NSNumber {
                bytes = num.int64Value
            } else if let str = value as? String, let parsed = Int64(str) {
                bytes = parsed
            } else {
                changed = true
                continue
            }
            let parts = key.split(separator: "|", maxSplits: 1)
            guard parts.count == 2, String(parts[1]) == currentMonth, bytes > 0 else {
                changed = true
                continue
            }
            pruned[key] = bytes
        }

        if changed {
            saveOfflinePendingQueue(pruned)
        }
        return pruned
    }

    private func saveOfflinePendingQueue(_ queue: [String: Int64]) {
        if queue.isEmpty {
            defaults.removeObject(forKey: Self.offlineQuotaQueueDefaultsKey)
        } else {
            let serialized = queue.mapValues { NSNumber(value: $0) }
            defaults.set(serialized, forKey: Self.offlineQuotaQueueDefaultsKey)
        }
    }

    private func addOfflinePendingQuotaBytes(accountKey: String, deltaBytes: Int64) {
        guard deltaBytes > 0 else { return }
        let key = "\(accountKey)|\(currentUtcMonthKey())"
        var queue = loadOfflinePendingQueuePruned()
        let existing = queue[key] ?? 0
        let next = existing > (Int64.max - deltaBytes) ? Int64.max : (existing + deltaBytes)
        queue[key] = next
        saveOfflinePendingQueue(queue)
    }

    private func peekOfflinePendingQuotaBytes(accountKey: String) -> Int64 {
        let key = "\(accountKey)|\(currentUtcMonthKey())"
        return loadOfflinePendingQueuePruned()[key] ?? 0
    }

    private func subtractOfflinePendingQuotaBytes(accountKey: String, acknowledgedBytes: Int64) {
        guard acknowledgedBytes > 0 else { return }
        let key = "\(accountKey)|\(currentUtcMonthKey())"
        var queue = loadOfflinePendingQueuePruned()
        guard let existing = queue[key], existing > 0 else { return }
        let remaining = existing - acknowledgedBytes
        if remaining <= 0 {
            queue.removeValue(forKey: key)
        } else {
            queue[key] = remaining
        }
        saveOfflinePendingQueue(queue)
    }

    private func clearOfflinePendingQuotaBytes(accountKey: String) {
        let key = "\(accountKey)|\(currentUtcMonthKey())"
        var queue = loadOfflinePendingQueuePruned()
        if queue.removeValue(forKey: key) != nil {
            saveOfflinePendingQueue(queue)
        }
    }

    // MARK: - Quota Parsing & Reporting

    private func applyAccountSnapshot(_ json: [String: Any], fallbackEmail: String?) {
        let accountObj = json["account"] as? [String: Any]
        let rawPlan = (accountObj?["plan"] as? String) ?? (json["plan"] as? String)
        if let p = rawPlan {
            self.plan = (p == "paid") ? "paid" : "free"
        }
        if let email = accountObj?["email"] as? String, !email.isEmpty {
            self.userEmail = email
        } else if let fallbackEmail, !fallbackEmail.isEmpty {
            self.userEmail = fallbackEmail
        }
        if let guestFlag = accountObj?["isGuest"] as? Bool {
            self.isGuest = guestFlag
        } else {
            self.isGuest = false
        }
    }

    private func applyQuotaSnapshot(_ quota: [String: Any]?) {
        guard let quota else { return }
        if let month = quota["month"] as? String {
            self.quotaMonth = month
        }
        if let used = (quota["usedBytes"] as? NSNumber)?.int64Value {
            self.quotaUsedBytes = max(0, used)
        }
        if let limit = (quota["limitBytes"] as? NSNumber)?.int64Value, limit > 0 {
            self.quotaLimitBytes = limit
        }
        let unlimited = (quota["unlimited"] as? Bool) ?? (self.plan == "paid")
        let exceeded = (quota["exceeded"] as? Bool) ?? false
        self.quotaExceeded = unlimited ? false : exceeded
    }

    private func reportQuotaDeltaWithRetries(
        deltaBytes: Int64,
        token: String,
        maxAttempts: Int = 3
    ) async -> (ok: Bool, exceeded: Bool) {
        guard deltaBytes > 0 else { return (true, quotaExceeded) }
        let clampedDelta = min(deltaBytes, Self.maxSingleReportBytes)
        var delayNs: UInt64 = 400_000_000

        for attempt in 1...max(1, maxAttempts) {
            do {
                let (status, json) = try await postJson(
                    url: apiBaseUrl + "/v1/quota/report",
                    body: ["deltaBytes": clampedDelta],
                    bearer: token
                )
                if status == 200 {
                    applyQuotaSnapshot(json)
                    let unlimited = (json["unlimited"] as? Bool) ?? (self.plan == "paid")
                    let exceeded = !unlimited && ((json["exceeded"] as? Bool) ?? self.quotaExceeded)
                    return (true, exceeded)
                }
                if status == 401 || status == 403 || status == 400 {
                    return (false, quotaExceeded)
                }
            } catch {
                // Transient network error — retry below
            }
            if attempt < maxAttempts {
                try? await Task.sleep(nanoseconds: delayNs)
                delayNs *= 2
            }
        }
        return (false, quotaExceeded)
    }

    private func flushPendingTelemetryDelta(
        token: String,
        maxAttempts: Int = 1,
        persistOfflineOnFailure: Bool = false
    ) async -> Bool {
        guard plan != "paid" else {
            unreportedDeltaBytes = 0
            return true
        }
        guard !isFlushingQuota else { return false }
        let snapshot = unreportedDeltaBytes
        guard snapshot > 0 else { return true }

        isFlushingQuota = true
        defer { isFlushingQuota = false }

        let result = await reportQuotaDeltaWithRetries(
            deltaBytes: snapshot,
            token: token,
            maxAttempts: maxAttempts
        )
        if result.ok {
            unreportedDeltaBytes = max(0, unreportedDeltaBytes - snapshot)
            if result.exceeded && phase == .connected {
                await disconnect(flushPending: false)
                statusMessage = "Monthly free bandwidth limit reached. Tunnel disconnected."
            }
            return true
        }

        if persistOfflineOnFailure {
            let remaining = unreportedDeltaBytes
            if remaining > 0 {
                addOfflinePendingQuotaBytes(accountKey: currentAccountKey(), deltaBytes: remaining)
                unreportedDeltaBytes = 0
            }
        }
        return false
    }

    // MARK: - Auth (/v1/sessions & /v1/accounts)

    public func authenticate(email: String, password: String) async {
        let trimmed = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.contains("@") else {
            statusMessage = "Please enter a valid email address."
            return
        }
        guard password.count >= 8 else {
            statusMessage = "Password must be at least 8 characters."
            return
        }
        isBusy = true
        statusMessage = nil
        defer { isBusy = false }

        do {
            let body: [String: Any] = ["email": trimmed, "password": password]
            let (status, json) = try await postJson(url: apiBaseUrl + "/v1/sessions", body: body, bearer: nil)
            let finalJson: [String: Any]
            if status == 401 {
                let (regStatus, regJson) = try await postJson(url: apiBaseUrl + "/v1/accounts", body: body, bearer: nil)
                guard regStatus == 200 || regStatus == 201 else {
                    throw NSError(domain: "ShurikoVpnIos", code: regStatus, userInfo: [NSLocalizedDescriptionKey: "Invalid email or password."])
                }
                finalJson = regJson
            } else if status == 200 || status == 201 {
                finalJson = json
            } else {
                throw NSError(domain: "ShurikoVpnIos", code: status, userInfo: [NSLocalizedDescriptionKey: "Could not sign in (HTTP \(status))."])
            }

            guard let token = finalJson["token"] as? String else {
                throw NSError(domain: "ShurikoVpnIos", code: 401, userInfo: [NSLocalizedDescriptionKey: "Session token missing in response."])
            }
            self.sessionToken = token
            self.keychain.writeString(token, forKey: "session_token")
            applyAccountSnapshot(finalJson, fallbackEmail: trimmed)
            applyQuotaSnapshot(finalJson["quota"] as? [String: Any])
            await syncBillingAndQuota(showStatusMessage: false)
            await refreshServers()
        } catch {
            self.statusMessage = error.localizedDescription
        }
    }

    public func logout() async {
        let activeToken = sessionToken
        let accountKey = currentAccountKey()
        let wasFreeTier = (plan != "paid")

        // Capture any trailing bytes from the active tunnel before tearing it down.
        telemetryTask?.cancel()
        telemetryTask = nil
        if phase == .connected {
            let stats = await queryProviderStats()
            let deltaRx = stats.rx >= lastMeasuredRx ? stats.rx - lastMeasuredRx : 0
            let deltaTx = stats.tx >= lastMeasuredTx ? stats.tx - lastMeasuredTx : 0
            lastMeasuredRx = stats.rx
            lastMeasuredTx = stats.tx
            if wasFreeTier {
                let trailing = Int64(clamping: deltaRx + deltaTx)
                if trailing > 0 {
                    unreportedDeltaBytes = unreportedDeltaBytes > (Int64.max - trailing)
                        ? Int64.max
                        : (unreportedDeltaBytes + trailing)
                }
            }
        }

        // Step 1: Flush pending + previously queued offline bandwidth BEFORE disconnecting VPN.
        var queuedOffline = wasFreeTier ? peekOfflinePendingQuotaBytes(accountKey: accountKey) : 0
        var totalPending = wasFreeTier ? (unreportedDeltaBytes + queuedOffline) : 0

        if let token = activeToken, wasFreeTier, totalPending > 0 {
            let flushed = await reportQuotaDeltaWithRetries(
                deltaBytes: totalPending,
                token: token,
                maxAttempts: 3
            )
            if flushed.ok {
                unreportedDeltaBytes = 0
                clearOfflinePendingQuotaBytes(accountKey: accountKey)
                queuedOffline = 0
                totalPending = 0
            }
        }

        // Step 2: Disconnect the VPN tunnel now that pre-disconnect flush has been attempted.
        await disconnect(flushPending: false)

        // Step 3: Revoke the server session, sending any still-unacknowledged deltaBytes.
        let remainingDelta = wasFreeTier ? (unreportedDeltaBytes + peekOfflinePendingQuotaBytes(accountKey: accountKey)) : 0
        var sessionRevokedWithDelta = false
        if let token = activeToken {
            let body: [String: Any]? = (wasFreeTier && remainingDelta > 0)
                ? ["deltaBytes": min(remainingDelta, Self.maxSingleReportBytes)]
                : nil
            if let (status, _) = try? await deleteJson(
                url: apiBaseUrl + "/v1/sessions",
                body: body,
                bearer: token
            ), status == 200 {
                sessionRevokedWithDelta = true
            }
        }

        if sessionRevokedWithDelta {
            unreportedDeltaBytes = 0
            clearOfflinePendingQuotaBytes(accountKey: accountKey)
        } else if wasFreeTier && unreportedDeltaBytes > 0 {
            addOfflinePendingQuotaBytes(accountKey: accountKey, deltaBytes: unreportedDeltaBytes)
            unreportedDeltaBytes = 0
        }

        // Step 4: Reset volatile session and quota state.
        sessionToken = nil
        keychain.writeString(nil, forKey: "session_token")
        spareTokenPool.clear()
        keychain.writeString(nil, forKey: "spare_token_pool")
        plan = "free"
        isGuest = false
        quotaMonth = ""
        quotaUsedBytes = 0
        quotaLimitBytes = Self.defaultFreeQuotaLimitBytes
        quotaExceeded = false
        unreportedDeltaBytes = 0
    }

    public func refreshServers() async {
        do {
            let (status, rawData) = try await rawGet(
                url: apiBaseUrl + "/v1/servers?includeMultiProtocol=true",
                bearer: sessionToken
            )
            guard status == 200 else { return }
            let list: [[String: Any]]
            if let arr = try? JSONSerialization.jsonObject(with: rawData) as? [[String: Any]] {
                list = arr
            } else if
                let obj = try? JSONSerialization.jsonObject(with: rawData) as? [String: Any],
                let arr = obj["servers"] as? [[String: Any]]
            {
                list = arr
            } else {
                list = []
            }
            let parsed: [IosServerNode] = list.compactMap { item in
                guard let id = item["id"] as? String else { return nil }
                var healthy: [IosVpnProtocol] = []
                if let protocols = item["protocols"] as? [String: Any] {
                    if let wg = protocols["wireguard"] as? [String: Any],
                       (wg["enabled"] as? Bool) == true, (wg["healthy"] as? Bool) == true {
                        healthy.append(.wireguard)
                    }
                    if let hy2 = protocols["hysteria2"] as? [String: Any],
                       (hy2["enabled"] as? Bool) == true, (hy2["healthy"] as? Bool) == true {
                        healthy.append(.hysteria2)
                    }
                    if let vless = protocols["vless"] as? [String: Any],
                       (vless["enabled"] as? Bool) == true, (vless["healthy"] as? Bool) == true {
                        healthy.append(.vless)
                    }
                }
                if healthy.isEmpty { healthy = [.wireguard] }
                return IosServerNode(
                    id: id,
                    label: (item["label"] as? String) ?? "",
                    region: (item["region"] as? String) ?? "local",
                    country: (item["country"] as? String) ?? "ZZ",
                    endpoint: (item["endpoint"] as? String) ?? "",
                    publicKey: (item["publicKey"] as? String) ?? "",
                    agentUrl: (item["agentUrl"] as? String) ?? "",
                    load: (item["load"] as? Int) ?? 15,
                    freeTier: (item["freeTier"] as? Bool) ?? true,
                    healthyProtocols: healthy
                )
            }
            self.servers = parsed
            if selectedServerId == nil {
                selectedServerId = parsed.first?.id
            }
        } catch {
            self.statusMessage = error.localizedDescription
        }
    }

    // MARK: - Blind Token + NetworkExtension Connect

    public func toggleConnect() async {
        if phase == .connected || phase == .connecting || phase == .preparing {
            await disconnect()
        } else {
            await connect()
        }
    }

    public func connect() async {
        guard let token = sessionToken else {
            statusMessage = "Please sign in first."
            return
        }
        guard let server = selectedServer else {
            statusMessage = "Select an exit location first."
            return
        }
        if !server.freeTier && plan != "paid" {
            statusMessage = "This exit location requires Shuriko Pro."
            return
        }
        if plan != "paid" && quotaExceeded {
            statusMessage = "Monthly free bandwidth limit reached. Upgrade to Shuriko Pro to continue."
            return
        }

        phase = .preparing
        statusMessage = "Negotiating RSAPBSSA-SHA384-PSS blind token…"

        do {
            let nowMs = Int64(Date().timeIntervalSince1970 * 1000)
            let attempts = IosAutoProtocolSelector.buildAttemptOrder(
                preference: protocolPreference,
                healthyProtocols: Set(server.healthyProtocols),
                cachedFastest: cachedFastestProtocol
            )
            guard !attempts.isEmpty else {
                throw NSError(
                    domain: "ShurikoVpnIos",
                    code: 400,
                    userInfo: [NSLocalizedDescriptionKey: "Selected protocol is unavailable on this server."]
                )
            }

            let reusableResume = activeResumeState?.canResume(on: server.id, at: nowMs) == true ? activeResumeState : nil
            var tokenMessageB64: String? = nil
            var tokenSigB64: String? = nil
            var tokenInfoB64: String? = nil

            if reusableResume == nil {
                let preferredTier: IosBlindTokenTier = (plan == "paid") ? .paid : .free16m
                if let spare = spareTokenPool.popValid(preferredTier: preferredTier, at: nowMs) {
                    keychain.writeString(spareTokenPool.serialize(), forKey: "spare_token_pool")
                    tokenMessageB64 = spare.prepared
                    tokenSigB64 = spare.signature
                    tokenInfoB64 = spare.info
                } else {
                    // 1. Request v2 Blind Token Batch Grant (/v1/tokens/grant)
                    var grantBody: [String: Any] = ["tokenVersion": 2, "count": 2]
                    if plan != "paid" {
                        grantBody["tierHint"] = "free_16m"
                    }
                    let (grantStatus, grantJson) = try await postJson(url: apiBaseUrl + "/v1/tokens/grant", body: grantBody, bearer: token)
                    if grantStatus == 403 {
                        applyQuotaSnapshot(grantJson["quota"] as? [String: Any])
                        if (grantJson["error"] as? String) == "quota_exceeded" {
                            self.quotaExceeded = true
                            spareTokenPool.clear()
                            keychain.writeString(nil, forKey: "spare_token_pool")
                            throw NSError(
                                domain: "ShurikoVpnIos",
                                code: 403,
                                userInfo: [NSLocalizedDescriptionKey: "Monthly free bandwidth limit reached. Upgrade to Shuriko Pro to continue."]
                            )
                        }
                    }
                    guard
                        grantStatus == 200,
                        let grantId = grantJson["grantId"] as? String,
                        let infoB64 = grantJson["info"] as? String,
                        let publicKeyPem = grantJson["publicKey"] as? String
                    else {
                        throw NSError(domain: "ShurikoVpnIos", code: grantStatus, userInfo: [NSLocalizedDescriptionKey: "Could not obtain token grant."])
                    }

                    // 2. Blind & Batch Sign (/v1/tokens/sign)
                    let grantCount = max(1, min((grantJson["count"] as? Int) ?? 1, 6))
                    let preparedItems = try BlindTokenIos.prepareBatch(
                        publicKeyPem: publicKeyPem,
                        infoBase64: infoB64,
                        count: grantCount
                    )
                    let signBody: [String: Any] = preparedItems.count == 1
                        ? ["grantId": grantId, "blindedMsg": preparedItems[0].blindedMsgBase64]
                        : ["grantId": grantId, "blindedMsgs": preparedItems.map { $0.blindedMsgBase64 }]
                    let (signStatus, signJson) = try await postJson(
                        url: apiBaseUrl + "/v1/tokens/sign",
                        body: signBody,
                        bearer: token
                    )
                    let sigList: [String]
                    if let arr = signJson["blindSigs"] as? [String], arr.count == preparedItems.count {
                        sigList = arr
                    } else if let single = signJson["blindSig"] as? String, preparedItems.count == 1 {
                        sigList = [single]
                    } else {
                        throw NSError(domain: "ShurikoVpnIos", code: signStatus, userInfo: [NSLocalizedDescriptionKey: "Blind signature issuance failed."])
                    }
                    let metaExpMs = parseIosTokenInfoMetadata(infoB64)?.expiresAtMs ?? (nowMs + 6 * 3600 * 1000)
                    for idx in 0..<preparedItems.count {
                        let unblinded = try preparedItems[idx].finalize(blindSigBase64: sigList[idx])
                        let msgB64 = preparedItems[idx].preparedMessage.base64EncodedString()
                        if idx == 0 {
                            tokenMessageB64 = msgB64
                            tokenSigB64 = unblinded
                            tokenInfoB64 = infoB64
                        } else {
                            spareTokenPool.add(
                                IosUnusedBlindToken(prepared: msgB64, signature: unblinded, info: infoB64, expiresAtMs: metaExpMs),
                                at: nowMs,
                                maxCapacity: 8
                            )
                        }
                    }
                    keychain.writeString(spareTokenPool.serialize(), forKey: "spare_token_pool")
                }
            }

            // 3. Negotiate with Exit Node across Auto fallback candidates, reusing sessionSecret
            //    via POST /v1/session/resume so fallback burns 0 extra blind tokens.
            phase = .connecting
            let baseAgent = server.agentUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            var currentSecret = reusableResume?.sessionSecret
            let wgKeys = IosWgKeyPair.generate()
            var lastError: Error? = nil

            for proto in attempts {
                do {
                    let isResume = (currentSecret != nil)
                    let nodeUrl = baseAgent + (isResume ? "/v1/session/resume" : "/v1/session")
                    var reqBody: [String: Any] = ["protocol": proto.rawValue]
                    if let secret = currentSecret {
                        reqBody["sessionSecret"] = secret
                    } else {
                        reqBody["message"] = tokenMessageB64 ?? ""
                        reqBody["signature"] = tokenSigB64 ?? ""
                        reqBody["info"] = tokenInfoB64 ?? ""
                    }
                    if proto == .wireguard {
                        reqBody["wgPublicKey"] = wgKeys.publicKeyBase64
                    }

                    let (nodeStatus, nodeJson) = try await postJson(url: nodeUrl, body: reqBody, bearer: nil)
                    guard nodeStatus == 200 else {
                        throw NSError(domain: "ShurikoVpnIos", code: nodeStatus, userInfo: [NSLocalizedDescriptionKey: "Exit node rejected \(proto.displayName) handshake (HTTP \(nodeStatus))."])
                    }
                    if let secret = nodeJson["sessionSecret"] as? String, !secret.isEmpty {
                        currentSecret = secret
                    }
                    let expSec = (nodeJson["expiresAt"] as? NSNumber)?.int64Value ?? ((nowMs / 1000) + 6 * 3600)
                    let dnsList = selectedDns.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }

                    switch proto {
                    case .wireguard:
                        guard
                            let address = nodeJson["address"] as? String,
                            let serverPubKey = nodeJson["serverPublicKey"] as? String,
                            let endpoint = nodeJson["endpoint"] as? String
                        else {
                            throw NSError(domain: "ShurikoVpnIos", code: 500, userInfo: [NSLocalizedDescriptionKey: "Malformed WireGuard assignment."])
                        }
                        self.lastWgPrivateKey = wgKeys.privateKeyBase64
                        self.lastAssignedAddress = address
                        self.lastServerPubKey = serverPubKey
                        self.lastEndpoint = endpoint
                        let wgQuickConfig = buildWgQuickConfig(
                            privateKey: wgKeys.privateKeyBase64,
                            address: address,
                            serverPubKey: serverPubKey,
                            endpoint: endpoint
                        )
                        try await startNetworkExtensionTunnel(wgQuickConfig: wgQuickConfig, endpoint: endpoint)
                        self.assignedIp = address

                    case .vless:
                        guard
                            let uuid = nodeJson["uuid"] as? String,
                            let endpoint = nodeJson["endpoint"] as? String,
                            let sni = nodeJson["sni"] as? String,
                            let realityPub = nodeJson["realityPublicKey"] as? String,
                            let engineJson = IosEngineConfigBuilder.buildVlessConfigJson(
                                tunFd: -1,
                                endpoint: endpoint,
                                uuid: uuid,
                                flow: (nodeJson["flow"] as? String) ?? "xtls-rprx-vision",
                                sni: sni,
                                publicKey: realityPub,
                                shortId: (nodeJson["shortId"] as? String) ?? "",
                                fingerprint: (nodeJson["fingerprint"] as? String) ?? "ios",
                                dns: dnsList.isEmpty ? ["1.1.1.1", "1.0.0.1"] : dnsList
                            )
                        else {
                            throw NSError(domain: "ShurikoVpnIos", code: 500, userInfo: [NSLocalizedDescriptionKey: "Malformed VLESS assignment."])
                        }
                        try await startGoEngineNetworkExtension(engineConfigJson: engineJson, endpoint: endpoint, dnsServers: dnsList)
                        self.assignedIp = "10.0.0.2/32"

                    case .hysteria2:
                        guard
                            let auth = nodeJson["auth"] as? String,
                            let endpoint = nodeJson["endpoint"] as? String,
                            let sni = nodeJson["sni"] as? String,
                            let engineJson = IosEngineConfigBuilder.buildHysteria2ConfigJson(
                                tunFd: -1,
                                endpoint: endpoint,
                                auth: auth,
                                sni: sni,
                                certPinSha256: nodeJson["certPinSha256"] as? String,
                                dns: dnsList.isEmpty ? ["1.1.1.1", "1.0.0.1"] : dnsList
                            )
                        else {
                            throw NSError(domain: "ShurikoVpnIos", code: 500, userInfo: [NSLocalizedDescriptionKey: "Malformed Hysteria 2 assignment."])
                        }
                        try await startGoEngineNetworkExtension(engineConfigJson: engineJson, endpoint: endpoint, dnsServers: dnsList)
                        self.assignedIp = "10.0.0.2/32"
                    }

                    self.activeProtocol = proto
                    self.cachedFastestProtocol = proto
                    if let secret = currentSecret {
                        let tier = tokenInfoB64.flatMap { parseIosTokenInfoMetadata($0)?.tier }
                            ?? reusableResume?.tier
                            ?? ((plan == "paid") ? .paid : .free16m)
                        self.activeResumeState = IosSessionResumeState(
                            nodeId: server.id,
                            agentUrl: server.agentUrl,
                            sessionSecret: secret,
                            activeProtocol: proto,
                            tier: tier,
                            createdAtMs: reusableResume?.createdAtMs ?? nowMs,
                            lastActiveAtMs: nowMs,
                            expiresAtMs: expSec * 1000
                        )
                    }
                    self.phase = .connected
                    self.statusMessage = "Protected via \(server.countryName) (\(proto.displayName))."
                    startTelemetryLoop()
                    return
                } catch {
                    lastError = error
                }
            }
            throw lastError ?? NSError(domain: "ShurikoVpnIos", code: 500, userInfo: [NSLocalizedDescriptionKey: "All VPN protocols failed."])
        } catch {
            self.phase = .error
            self.statusMessage = error.localizedDescription
        }
    }

    public func reconfigureActiveTunnelIfNeeded() async {
        guard
            phase == .connected,
            let priv = lastWgPrivateKey,
            let addr = lastAssignedAddress,
            let pub = lastServerPubKey,
            let ep = lastEndpoint
        else { return }

        let updatedConfig = buildWgQuickConfig(
            privateKey: priv,
            address: addr,
            serverPubKey: pub,
            endpoint: ep
        )
        guard
            let managers = try? await NETunnelProviderManager.loadAllFromPreferences(),
            let session = managers.first?.connection as? NETunnelProviderSession,
            let data = ("RECONFIGURE:" + updatedConfig).data(using: .utf8)
        else { return }

        try? session.sendProviderMessage(data) { _ in }
    }

    private func buildWgQuickConfig(
        privateKey: String,
        address: String,
        serverPubKey: String,
        endpoint: String
    ) -> String {
        let allowedIps = lanBypass
            ? "0.0.0.0/5, 8.0.0.0/7, 11.0.0.0/8, 12.0.0.0/6, 16.0.0.0/4, 32.0.0.0/3, 64.0.0.0/2, 128.0.0.0/3, 160.0.0.0/5, 168.0.0.0/6, 172.0.0.0/12, 172.32.0.0/11, 172.64.0.0/10, 172.128.0.0/9, 173.0.0.0/8, 174.0.0.0/7, 176.0.0.0/4, 192.0.0.0/9, 192.128.0.0/11, 192.160.0.0/13, 192.169.0.0/16, 192.170.0.0/15, 192.172.0.0/14, 192.176.0.0/12, 192.192.0.0/10, 193.0.0.0/8, 194.0.0.0/7, 196.0.0.0/6, 200.0.0.0/5, 208.0.0.0/4"
            : "0.0.0.0/0, ::/0"

        return """
        [Interface]
        PrivateKey = \(privateKey)
        Address = \(address)
        DNS = \(selectedDns)
        MTU = 1280

        [Peer]
        PublicKey = \(serverPubKey)
        Endpoint = \(endpoint)
        AllowedIPs = \(allowedIps)
        PersistentKeepalive = 25
        """
    }

    public func disconnect(flushPending: Bool = true) async {
        telemetryTask?.cancel()
        telemetryTask = nil

        if flushPending && phase == .connected {
            let stats = await queryProviderStats()
            let deltaRx = stats.rx >= lastMeasuredRx ? stats.rx - lastMeasuredRx : 0
            let deltaTx = stats.tx >= lastMeasuredTx ? stats.tx - lastMeasuredTx : 0
            lastMeasuredRx = stats.rx
            lastMeasuredTx = stats.tx
            if plan != "paid" {
                let trailing = Int64(clamping: deltaRx + deltaTx)
                if trailing > 0 {
                    unreportedDeltaBytes = unreportedDeltaBytes > (Int64.max - trailing)
                        ? Int64.max
                        : (unreportedDeltaBytes + trailing)
                }
            }
            if let token = sessionToken, plan != "paid", unreportedDeltaBytes > 0 {
                _ = await flushPendingTelemetryDelta(
                    token: token,
                    maxAttempts: 2,
                    persistOfflineOnFailure: true
                )
            }
        }

        do {
            let managers = try await NETunnelProviderManager.loadAllFromPreferences()
            managers.first(where: {
                ($0.protocolConfiguration as? NETunnelProviderProtocol)?.providerBundleIdentifier == bundleId
            })?.connection.stopVPNTunnel()
        } catch {}

        if let resume = activeResumeState {
            activeResumeState = nil
            let closeUrl = resume.agentUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/v1/session"
            _ = try? await deleteJson(url: closeUrl, body: ["sessionSecret": resume.sessionSecret], bearer: nil)
        }
        activeProtocol = nil
        phase = .disconnected
        assignedIp = nil
        sessionSeconds = 0
        downMbps = 0.0
        upMbps = 0.0
        lastMeasuredRx = 0
        lastMeasuredTx = 0
        statusMessage = "VPN disconnected."
    }

    private func startNetworkExtensionTunnel(wgQuickConfig: String, endpoint: String) async throws {
        let managers = try await NETunnelProviderManager.loadAllFromPreferences()
        let manager = managers.first(where: {
            ($0.protocolConfiguration as? NETunnelProviderProtocol)?.providerBundleIdentifier == bundleId
        }) ?? NETunnelProviderManager()

        let proto = NETunnelProviderProtocol()
        proto.providerBundleIdentifier = bundleId
        proto.serverAddress = endpoint
        proto.providerConfiguration = [
            "wgQuickConfig": wgQuickConfig,
            "killSwitch": killSwitch,
            "lanBypass": lanBypass
        ]
        proto.disconnectOnSleep = false
        proto.includeAllNetworks = killSwitch
        if #available(iOS 14.2, *) {
            proto.excludeLocalNetworks = lanBypass
            proto.enforceRoutes = killSwitch
        }

        manager.protocolConfiguration = proto
        manager.localizedDescription = "Shuriko VPN"
        manager.isEnabled = true

        try await manager.saveToPreferences()
        try await manager.loadFromPreferences()
        try manager.connection.startVPNTunnel()
    }

    private func startGoEngineNetworkExtension(
        engineConfigJson: String,
        endpoint: String,
        dnsServers: [String]
    ) async throws {
        let managers = try await NETunnelProviderManager.loadAllFromPreferences()
        let manager = managers.first(where: {
            ($0.protocolConfiguration as? NETunnelProviderProtocol)?.providerBundleIdentifier == bundleId
        }) ?? NETunnelProviderManager()

        let remoteHost = endpoint.split(separator: ":").first.map(String.init) ?? "10.0.0.1"
        let proto = NETunnelProviderProtocol()
        proto.providerBundleIdentifier = bundleId
        proto.serverAddress = endpoint
        proto.providerConfiguration = [
            "engineConfigJson": engineConfigJson,
            "remoteAddress": remoteHost,
            "dnsServers": dnsServers.isEmpty ? ["1.1.1.1", "1.0.0.1"] : dnsServers,
            "killSwitch": killSwitch,
            "lanBypass": lanBypass
        ]
        proto.disconnectOnSleep = false
        proto.includeAllNetworks = killSwitch
        if #available(iOS 14.2, *) {
            proto.excludeLocalNetworks = lanBypass
            proto.enforceRoutes = killSwitch
        }

        manager.protocolConfiguration = proto
        manager.localizedDescription = "Shuriko VPN"
        manager.isEnabled = true

        try await manager.saveToPreferences()
        try await manager.loadFromPreferences()
        try manager.connection.startVPNTunnel()
    }

    private func startTelemetryLoop() {
        telemetryTask?.cancel()
        sessionSeconds = 0
        lastMeasuredRx = 0
        lastMeasuredTx = 0
        telemetryTask = Task {
            var lastFlushUptime = ProcessInfo.processInfo.systemUptime
            while !Task.isCancelled && phase == .connected {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                if Task.isCancelled || phase != .connected { break }
                sessionSeconds += 1
                let stats = await queryProviderStats()
                let deltaRx = stats.rx >= lastMeasuredRx ? stats.rx - lastMeasuredRx : 0
                let deltaTx = stats.tx >= lastMeasuredTx ? stats.tx - lastMeasuredTx : 0
                lastMeasuredRx = stats.rx
                lastMeasuredTx = stats.tx

                let dMbps = (Double(deltaRx) * 8.0) / 1_000_000.0
                let uMbps = (Double(deltaTx) * 8.0) / 1_000_000.0
                self.downMbps = dMbps
                self.upMbps = uMbps

                var nextDown = self.downHistory
                if nextDown.count >= 60 { nextDown.removeFirst() }
                nextDown.append(dMbps)
                self.downHistory = nextDown

                var nextUp = self.upHistory
                if nextUp.count >= 60 { nextUp.removeFirst() }
                nextUp.append(uMbps)
                self.upHistory = nextUp

                if self.plan != "paid" {
                    let stepBytes = Int64(clamping: deltaRx + deltaTx)
                    if stepBytes > 0 {
                        self.unreportedDeltaBytes = self.unreportedDeltaBytes > (Int64.max - stepBytes)
                            ? Int64.max
                            : (self.unreportedDeltaBytes + stepBytes)
                    }
                    let nowUptime = ProcessInfo.processInfo.systemUptime
                    let shouldFlushByBytes = self.unreportedDeltaBytes >= Self.quotaFlushMinBytes
                    let shouldFlushByTime = self.unreportedDeltaBytes > 0
                        && (nowUptime - lastFlushUptime) >= Self.quotaFlushIntervalSeconds
                    if (shouldFlushByBytes || shouldFlushByTime), let token = self.sessionToken {
                        lastFlushUptime = nowUptime
                        _ = await self.flushPendingTelemetryDelta(
                            token: token,
                            maxAttempts: 1,
                            persistOfflineOnFailure: false
                        )
                    }
                }
            }
        }
    }

    private func queryProviderStats() async -> (rx: UInt64, tx: UInt64) {
        guard
            let managers = try? await NETunnelProviderManager.loadAllFromPreferences(),
            let session = managers.first?.connection as? NETunnelProviderSession,
            let msg = "GET_STATS".data(using: .utf8)
        else {
            return (0, 0)
        }
        return await withCheckedContinuation { continuation in
            do {
                try session.sendProviderMessage(msg) { response in
                    guard
                        let data = response,
                        let obj = try? JSONSerialization.jsonObject(with: data) as? [String: UInt64]
                    else {
                        continuation.resume(returning: (0, 0))
                        return
                    }
                    continuation.resume(returning: (obj["rxBytes"] ?? 0, obj["txBytes"] ?? 0))
                }
            } catch {
                continuation.resume(returning: (0, 0))
            }
        }
    }

    // MARK: - Unified Stripe Checkout, Billing & Quota Sync

    public func createStripeCheckoutUrl() async -> URL? {
        guard let token = sessionToken else {
            statusMessage = "Sign in before subscribing to Shuriko Pro."
            return nil
        }
        isBusy = true
        defer { isBusy = false }
        do {
            let (status, json) = try await postJson(url: apiBaseUrl + "/v1/billing/stripe/checkout", body: [:], bearer: token)
            guard status == 200, let checkoutUrlString = json["checkoutUrl"] as? String, let url = URL(string: checkoutUrlString) else {
                throw NSError(domain: "ShurikoVpnIos", code: status, userInfo: [NSLocalizedDescriptionKey: "Could not create Stripe Checkout session."])
            }
            statusMessage = "Opened Stripe Checkout in Safari. Tap Check Subscription Status once complete."
            return url
        } catch {
            self.statusMessage = error.localizedDescription
            return nil
        }
    }

    public func syncBillingAndQuota(showStatusMessage: Bool = false) async {
        guard let token = sessionToken else { return }

        // Drain any account+month-scoped offline pending quota bytes first.
        let accountKey = currentAccountKey()
        let queuedOffline = peekOfflinePendingQuotaBytes(accountKey: accountKey)
        if plan != "paid" && queuedOffline > 0 {
            let drainResult = await reportQuotaDeltaWithRetries(
                deltaBytes: queuedOffline,
                token: token,
                maxAttempts: 2
            )
            if drainResult.ok {
                subtractOfflinePendingQuotaBytes(accountKey: accountKey, acknowledgedBytes: queuedOffline)
            }
        }

        do {
            let (status, data) = try await rawGet(url: apiBaseUrl + "/v1/billing/status", bearer: token)
            guard status == 200, let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
            if let p = json["plan"] as? String {
                self.plan = (p == "paid") ? "paid" : "free"
            }
            applyQuotaSnapshot(json["quota"] as? [String: Any])
            if showStatusMessage {
                statusMessage = (self.plan == "paid")
                    ? "Stripe Pro entitlement verified!"
                    : "No active Pro subscription found yet."
            }
        } catch {
            if showStatusMessage {
                self.statusMessage = error.localizedDescription
            }
        }
    }

    public func verifyStripeSubscription() async {
        guard sessionToken != nil else { return }
        isBusy = true
        defer { isBusy = false }
        await syncBillingAndQuota(showStatusMessage: true)
    }

    // MARK: - HTTP Helpers

    private func applyStandardHeaders(_ req: inout URLRequest, bearer: String?) {
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("ios", forHTTPHeaderField: "X-Client-Platform")
        req.setValue(deviceId, forHTTPHeaderField: "X-Device-Id")
        if let bearer = bearer {
            req.setValue("Bearer \(bearer)", forHTTPHeaderField: "Authorization")
        }
    }

    private func rawGet(url: String, bearer: String?) async throws -> (Int, Data) {
        guard let requestUrl = URL(string: url) else { throw URLError(.badURL) }
        var req = URLRequest(url: requestUrl)
        req.httpMethod = "GET"
        applyStandardHeaders(&req, bearer: bearer)
        let (data, resp) = try await URLSession.shared.data(for: req)
        let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
        return (status, data)
    }

    private func postJson(url: String, body: [String: Any], bearer: String?) async throws -> (Int, [String: Any]) {
        guard let requestUrl = URL(string: url) else { throw URLError(.badURL) }
        var req = URLRequest(url: requestUrl)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        applyStandardHeaders(&req, bearer: bearer)
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, resp) = try await URLSession.shared.data(for: req)
        let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
        let parsed = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
        return (status, parsed)
    }

    private func deleteJson(url: String, body: [String: Any]?, bearer: String?) async throws -> (Int, [String: Any]) {
        guard let requestUrl = URL(string: url) else { throw URLError(.badURL) }
        var req = URLRequest(url: requestUrl)
        req.httpMethod = "DELETE"
        applyStandardHeaders(&req, bearer: bearer)
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, resp) = try await URLSession.shared.data(for: req)
        let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
        let parsed = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
        return (status, parsed)
    }
}

