import Foundation
#if canImport(MetricKit) && canImport(Combine) && os(iOS)
import Combine
import MetricKit
#endif

// MARK: - Opt-in crash reports to Instatus

public struct IosCrashReportTarget: Equatable {
    public let endpoint: URL
    public let publicKey: String

    /// Returns nil for an empty or malformed DSN, which keeps crash reports off.
    public init?(dsn: String?) {
        guard
            let text = dsn?.trimmingCharacters(in: .whitespacesAndNewlines),
            let parts = URLComponents(string: text),
            parts.scheme == "https",
            let host = parts.host, !host.isEmpty,
            let key = parts.user,
            key.range(of: "^[0-9a-f]{36}$", options: .regularExpression) != nil
        else { return nil }
        var path = parts.path.split(separator: "/").map(String.init)
        guard let project = path.popLast(), !project.isEmpty, project.allSatisfy({ $0.isASCII && $0.isNumber }) else {
            return nil
        }
        var target = URLComponents()
        target.scheme = "https"
        target.host = host
        target.port = parts.port
        target.path = "/" + (path + ["api", project, "envelope"]).joined(separator: "/") + "/"
        guard let url = target.url else { return nil }
        endpoint = url
        publicKey = key
    }
}

/// Builds the report from chosen fields only. The crash reason text, region, and memory details
/// that Apple also provides are left out.
public enum IosCrashReportBuilder {
    private static let maxFrames = 60

    public static func envelope(
        callStackTree: Data,
        exceptionType: Int?,
        exceptionCode: Int?,
        signal: Int?,
        appVersion: String,
        osVersion: String,
        deviceType: String,
        eventId: String = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased(),
        now: Date = Date()
    ) -> Data? {
        var tags = ["service": "shuriko-ios"]
        tags["os"] = safe(osVersion)
        tags["device"] = safe(deviceType)
        tags["exception_code"] = exceptionCode.map(String.init)
        var event: [String: Any] = [
            "event_id": eventId,
            "timestamp": Int(now.timeIntervalSince1970),
            "platform": "native",
            "level": "fatal",
            "tags": tags,
            "exception": [
                "values": [
                    [
                        "type": signal.map { "Signal \($0)" } ?? "Crash",
                        "value": exceptionType.map { "Mach exception \($0)" } ?? "Crash",
                        "mechanism": ["type": "generic", "handled": false],
                        "stacktrace": ["frames": frames(from: callStackTree)],
                    ] as [String: Any],
                ],
            ],
        ]
        if let release = safe(appVersion) {
            event["release"] = release
        }
        guard
            let header = try? JSONSerialization.data(withJSONObject: ["event_id": eventId]),
            let body = try? JSONSerialization.data(withJSONObject: event)
        else { return nil }
        let newline = Data("\n".utf8)
        return header + newline + Data("{\"type\":\"event\"}".utf8) + newline + body + newline
    }

    /// Reads the crashed thread. Apple lists the crashing call first, the report lists it last.
    private static func frames(from tree: Data) -> [[String: Any]] {
        guard let root = try? JSONSerialization.jsonObject(with: tree) as? [String: Any] else { return [] }
        let body = root["callStackTree"] as? [String: Any] ?? root
        let stacks = body["callStacks"] as? [[String: Any]] ?? []
        let crashed = stacks.first { $0["threadAttributed"] as? Bool == true } ?? stacks.first
        var frame = (crashed?["callStackRootFrames"] as? [[String: Any]])?.first
        var frames: [[String: Any]] = []
        while let current = frame, frames.count < maxFrames {
            let binary = safe(current["binaryName"] as? String ?? "") ?? "unknown"
            let offset = (current["offsetIntoBinaryTextSegment"] as? NSNumber)?.uint64Value ?? 0
            frames.append([
                "package": binary,
                "filename": binary,
                "function": "\(binary) + 0x\(String(offset, radix: 16))",
            ])
            frame = (current["subFrames"] as? [[String: Any]])?.first
        }
        return frames.reversed()
    }

    private static func safe(_ text: String) -> String? {
        text.range(of: "^[A-Za-z0-9 ._,()-]{1,64}$", options: .regularExpression) != nil ? text : nil
    }
}

#if canImport(MetricKit) && canImport(Combine) && os(iOS)
/// Holds the opt-in switch and receives crash details from Apple's MetricKit. Off by default.
public final class IosCrashReports: NSObject, ObservableObject, MXMetricManagerSubscriber {
    private static let enabledAtKey = "shuriko.vpn.ios.crash_reports_enabled_at"

    private let target: IosCrashReportTarget?
    private let defaults: UserDefaults
    @Published public private(set) var isEnabled: Bool

    /// False when the build has no DSN. The switch is hidden then.
    public var isAvailable: Bool { target != nil }

    public init(
        dsn: String? = Bundle.main.object(forInfoDictionaryKey: "InstatusDSN") as? String,
        defaults: UserDefaults = .standard
    ) {
        self.target = IosCrashReportTarget(dsn: dsn)
        self.defaults = defaults
        self.isEnabled = defaults.object(forKey: Self.enabledAtKey) != nil
        super.init()
        if isAvailable && isEnabled {
            MXMetricManager.shared.add(self)
        }
    }

    public func setEnabled(_ enabled: Bool) {
        guard isAvailable, enabled != isEnabled else { return }
        isEnabled = enabled
        if enabled {
            defaults.set(Date(), forKey: Self.enabledAtKey)
            MXMetricManager.shared.add(self)
        } else {
            defaults.removeObject(forKey: Self.enabledAtKey)
            MXMetricManager.shared.remove(self)
        }
    }

    public func didReceive(_ payloads: [MXDiagnosticPayload]) {
        // MetricKit can deliver a crash from before the user turned the switch on.
        guard let target, let enabledAt = defaults.object(forKey: Self.enabledAtKey) as? Date else { return }
        for payload in payloads where payload.timeStampEnd >= enabledAt {
            for crash in payload.crashDiagnostics ?? [] {
                guard let body = IosCrashReportBuilder.envelope(
                    callStackTree: crash.callStackTree.jsonRepresentation(),
                    exceptionType: crash.exceptionType?.intValue,
                    exceptionCode: crash.exceptionCode?.intValue,
                    signal: crash.signal?.intValue,
                    appVersion: crash.applicationVersion,
                    osVersion: crash.metaData.osVersion,
                    deviceType: crash.metaData.deviceType
                ) else { continue }
                send(body, to: target)
            }
        }
    }

    private func send(_ body: Data, to target: IosCrashReportTarget) {
        var request = URLRequest(url: target.endpoint, timeoutInterval: 15)
        request.httpMethod = "POST"
        request.httpBody = body
        request.setValue("application/x-sentry-envelope", forHTTPHeaderField: "Content-Type")
        request.setValue(
            "Sentry sentry_version=7, sentry_client=shuriko-ios/1.0, sentry_key=\(target.publicKey)",
            forHTTPHeaderField: "X-Sentry-Auth"
        )
        let session = URLSession(configuration: .ephemeral)
        session.dataTask(with: request).resume()
        session.finishTasksAndInvalidate()
    }
}
#endif
