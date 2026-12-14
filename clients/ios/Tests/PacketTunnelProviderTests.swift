import Foundation

#if canImport(NetworkExtension)
import NetworkExtension

// Apple-SDK test suite for PacketTunnelProvider.swift.
// Exercises providerConfiguration validation, handleAppMessage command parsing,
// engineConfigJson placeholder contract, and [STAGING]-gated live NEPacketTunnelProvider calls.
// Run on macOS via:
//   bun run clients/ios/run-tests.ts --apple

private func dispatchSync<T>(_ block: (@escaping (T) -> Void) -> Void) -> T {
    let sem = DispatchSemaphore(value: 0)
    var captured: T!
    block { value in
        captured = value
        sem.signal()
    }
    sem.wait()
    return captured
}

@main
struct PacketTunnelProviderTestRunner {
    static func main() throws {
        // Test 1: startTunnel rejects missing protocolConfiguration / providerConfiguration (code 1001)
        let provider = PacketTunnelProvider()
        let startErr: Error? = dispatchSync { done in
            provider.startTunnel(options: nil, completionHandler: done)
        }
        let nsErr = startErr as NSError?
        assertEqual(nsErr?.domain, "dev.shuriko.vpn.ios", "Missing providerConfiguration error domain")
        assertEqual(nsErr?.code, 1001, "Missing providerConfiguration error code")

        // Test 2: handleAppMessage rejects non-UTF8 payloads and unknown commands with nil
        let invalidUtf8Reply: Data? = dispatchSync { done in
            provider.handleAppMessage(Data([0xFF, 0xFE, 0xFD]), completionHandler: done)
        }
        assertTrue(invalidUtf8Reply == nil, "Invalid UTF-8 app message yields nil")

        let unknownReply: Data? = dispatchSync { done in
            provider.handleAppMessage(Data("UNKNOWN_COMMAND".utf8), completionHandler: done)
        }
        assertTrue(unknownReply == nil, "Unknown app message yields nil")

        // Test 3: handleAppMessage GET_STATS returns valid JSON stats payload
        let statsReply: Data? = dispatchSync { done in
            provider.handleAppMessage(Data("GET_STATS".utf8), completionHandler: done)
        }
        assertTrue(statsReply != nil, "GET_STATS returns non-nil JSON data")
        let statsJson = try JSONSerialization.jsonObject(with: statsReply!) as? [String: Any]
        assertEqual((statsJson?["rxBytes"] as? NSNumber)?.intValue, 0, "GET_STATS initial rxBytes == 0")
        assertEqual((statsJson?["txBytes"] as? NSNumber)?.intValue, 0, "GET_STATS initial txBytes == 0")
        assertEqual((statsJson?["latestHandshakeEpochMs"] as? NSNumber)?.intValue, 0, "GET_STATS initial handshake == 0")
        assertEqual(statsJson?["blackholeLockdown"] as? Bool, false, "GET_STATS initial blackholeLockdown == false")

        // Test 4: handleAppMessage RECONFIGURE: and SWITCH_PROTOCOL: fail closed ("ERR") without linked engines
        let reconfigReply: Data? = dispatchSync { done in
            provider.handleAppMessage(Data("RECONFIGURE:[Interface]\nPrivateKey = abc".utf8), completionHandler: done)
        }
        assertEqual(String(data: reconfigReply ?? Data(), encoding: .utf8), "ERR", "RECONFIGURE without WireGuardKit returns ERR")

        let switchReply: Data? = dispatchSync { done in
            provider.handleAppMessage(Data("SWITCH_PROTOCOL:{\"protocol\":\"hysteria2\"}".utf8), completionHandler: done)
        }
        assertEqual(String(data: switchReply ?? Data(), encoding: .utf8), "ERR", "SWITCH_PROTOCOL without ShurikoEngine returns ERR")

        // Test 5: engineConfigJson placeholder contract (-1 tun_fd replaced by utun fd in PacketTunnelProvider)
        let builtVless = IosEngineConfigBuilder.buildVlessConfigJson(
            tunFd: -1,
            endpoint: "198.51.100.10:443",
            uuid: "11111111-2222-3333-4444-555555555555",
            sni: "www.microsoft.com",
            publicKey: "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
            shortId: "a1b2c3d4"
        )
        assertTrue(builtVless?.contains("\"tun_fd\":-1") == true, "Builder emits tun_fd:-1 placeholder expected by PacketTunnelProvider")

        let builtHy2 = IosEngineConfigBuilder.buildHysteria2ConfigJson(
            tunFd: -1,
            endpoint: "198.51.100.10:443",
            auth: "secret-auth",
            sni: "cdn.example.com"
        )
        assertTrue(builtHy2?.contains("\"tun_fd\":-1") == true, "Hy2 builder emits tun_fd:-1 placeholder expected by PacketTunnelProvider")

        // [STAGING] Live NEPacketTunnelProvider extension lifecycle (setTunnelNetworkSettings + utun fd)
        if ProcessInfo.processInfo.environment["SHURIKO_STAGING_DEVICE"] == "1" {
            print("[STAGING] Running live PacketTunnelProvider ENTER_BLACKHOLE_LOCKDOWN & stopTunnel...")
            let lockdownReply: Data? = dispatchSync { done in
                provider.handleAppMessage(Data("ENTER_BLACKHOLE_LOCKDOWN".utf8), completionHandler: done)
            }
            assertEqual(String(data: lockdownReply ?? Data(), encoding: .utf8), "OK", "[STAGING] ENTER_BLACKHOLE_LOCKDOWN")
            let _: Void = dispatchSync { done in
                provider.stopTunnel(with: .userInitiated, completionHandler: done)
            }
        } else {
            print("SKIP [STAGING]: live NEPacketTunnelProvider extension tests skipped (set SHURIKO_STAGING_DEVICE=1)")
        }

        print("PASS: all PacketTunnelProvider mocked tests succeeded!")
    }
}
#else
@main
struct PacketTunnelProviderTestUnsupported {
    static func main() {
        fputs("SKIP/UNSUPPORTED: PacketTunnelProviderTests requires Apple SDK (NetworkExtension).\n", stderr)
        exit(1)
    }
}
#endif
