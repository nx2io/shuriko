import Foundation

// Shared lightweight test helpers and doubles for Shuriko iOS Swift test suites.
// Portable across Linux and macOS/iOS; pass alongside portable core files in `swiftc`.

func assertEqual<T: Equatable>(_ actual: T, _ expected: T, _ label: String) {
    if actual != expected {
        fputs("FAIL [\(label)]:\n  actual:   \(actual)\n  expected: \(expected)\n", stderr)
        exit(1)
    }
}

func assertTrue(_ condition: Bool, _ label: String) {
    if !condition {
        fputs("FAIL [\(label)]: expected true\n", stderr)
        exit(1)
    }
}

func assertThrows(_ label: String, _ block: () throws -> Void) {
    do {
        try block()
        fputs("FAIL [\(label)]: expected error to be thrown\n", stderr)
        exit(1)
    } catch {
        // Expected error thrown
    }
}

func assertThrowsError<E: Error & Equatable>(_ expected: E, _ label: String, _ block: () throws -> Void) {
    do {
        try block()
        fputs("FAIL [\(label)]: expected \(expected), but no error was thrown\n", stderr)
        exit(1)
    } catch let actual as E {
        assertEqual(actual, expected, label)
    } catch {
        fputs("FAIL [\(label)]: expected \(expected), got \(error)\n", stderr)
        exit(1)
    }
}

func hexToBytes(_ hex: String) -> [UInt8] {
    let chars = Array(hex)
    precondition(chars.count % 2 == 0, "Odd hex length")
    var out = [UInt8]()
    out.reserveCapacity(chars.count / 2)
    for i in stride(from: 0, to: chars.count, by: 2) {
        let byteStr = String(chars[i...i + 1])
        guard let byte = UInt8(byteStr, radix: 16) else {
            fatalError("Invalid hex byte: \(byteStr)")
        }
        out.append(byte)
    }
    return out
}

func bytesToHex(_ bytes: [UInt8]) -> String {
    bytes.map { String(format: "%02x", $0) }.joined()
}

final class RecordingIosEngine: IosWireGuardEngineProtocol {
    var state: IosTunnelEngineState = .stopped
    var events: [String] = []
    var runtimeUapi: String? = nil
    var shouldFailStart = false
    var shouldFailUpdate = false
    var shouldFailBlackhole = false

    func start(wgQuickConfig: String) throws {
        events.append("start")
        if shouldFailStart {
            throw NSError(domain: "test.engine", code: 1, userInfo: nil)
        }
        state = .active(wgQuick: wgQuickConfig)
    }

    func update(wgQuickConfig: String) throws {
        events.append("update")
        if shouldFailUpdate {
            throw NSError(domain: "test.engine", code: 2, userInfo: nil)
        }
        state = .active(wgQuick: wgQuickConfig)
    }

    func enterBlackholeLockdown(lanBypass: Bool) throws {
        events.append("blackhole:\(lanBypass)")
        if shouldFailBlackhole {
            throw NSError(domain: "test.engine", code: 3, userInfo: nil)
        }
        state = .blackholeLockdown(lanBypass: lanBypass)
    }

    func stop() {
        events.append("stop")
        state = .stopped
    }

    func runtimeConfiguration() -> String? { runtimeUapi }
}

final class StubRecoveryTransport: IosRecoveryTransportProtocol {
    var controlPlaneCalls = 0
    var sessionCalls = 0
    var seenPinnedApiIps: [String] = []
    var seenPublicKeys: [String] = []
    var seenTokens: [IosUnusedBlindToken] = []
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
        seenTokens.append(token)
        if shouldFailSession {
            throw NSError(domain: "test", code: 2, userInfo: nil)
        }
        return "[Interface]\nPrivateKey = \(ephemeralPrivateKey)\nAddress = 10.8.0.7/32\nDNS = 10.8.0.1\n\n[Peer]\nPublicKey = srv\nEndpoint = \(target.agentPinnedIp):51820\nAllowedIPs = 0.0.0.0/0, ::/0"
    }
}
