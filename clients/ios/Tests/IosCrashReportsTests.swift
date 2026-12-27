import Foundation

// Portable test suite for the opt-in crash report builder.
// Run via: bun run clients/ios/run-tests.ts --portable

@main
struct IosCrashReportsTests {
    static let key = String(repeating: "ab", count: 18)

    static func main() throws {
        for dsn in [nil, "", "nope", "http://\(key)@api.example.com/sentry/1", "https://short@api.example.com/sentry/1", "https://\(key)@api.example.com/sentry/x"] {
            assertTrue(IosCrashReportTarget(dsn: dsn) == nil, "rejects \(dsn ?? "nil")")
        }
        let target = IosCrashReportTarget(dsn: "https://\(key)@api.example.com/sentry/1")
        assertEqual(target?.endpoint.absoluteString, "https://api.example.com/sentry/api/1/envelope/", "endpoint")
        assertEqual(target?.publicKey, key, "public key")

        let tree = """
        {"callStackPerThread":true,"callStacks":[
          {"threadAttributed":false,"callStackRootFrames":[{"binaryName":"other","offsetIntoBinaryTextSegment":1}]},
          {"threadAttributed":true,"callStackRootFrames":[
            {"binaryName":"ShurikoVpn","offsetIntoBinaryTextSegment":255,"address":123,
             "subFrames":[{"binaryName":"person@example.com","offsetIntoBinaryTextSegment":16}]}]}]}
        """
        guard let data = IosCrashReportBuilder.envelope(
            callStackTree: Data(tree.utf8),
            exceptionType: 1,
            exceptionCode: 0,
            signal: 11,
            appVersion: "2.0.0",
            osVersion: "iPhone OS 18.1 (22B83)",
            deviceType: "iPhone16,1"
        ) else { fatalError("no envelope") }
        let text = String(decoding: data, as: UTF8.self)
        assertTrue(!text.contains("person@"), "drops an unexpected binary name")

        let lines = text.split(separator: "\n")
        assertEqual(lines.count, 3, "envelope lines")
        let event = try JSONSerialization.jsonObject(with: Data(lines[2].utf8)) as? [String: Any] ?? [:]
        assertEqual(
            event.keys.sorted(),
            ["event_id", "exception", "level", "platform", "release", "tags", "timestamp"],
            "event fields"
        )
        let exception = event["exception"] as? [String: Any]
        let value = (exception?["values"] as? [[String: Any]])?.first
        assertEqual(value?["type"] as? String, "Signal 11", "type")
        let frames = (value?["stacktrace"] as? [String: Any])?["frames"] as? [[String: Any]] ?? []
        assertEqual(
            frames.compactMap { $0["function"] as? String },
            ["unknown + 0x10", "ShurikoVpn + 0xff"],
            "crashing call last"
        )

        assertTrue(
            IosCrashReportBuilder.envelope(
                callStackTree: Data("broken".utf8), exceptionType: nil, exceptionCode: nil, signal: nil,
                appVersion: "", osVersion: "", deviceType: ""
            ) != nil,
            "survives a broken call stack"
        )
        print("PASS: all iOS crash report tests succeeded!")
    }
}
