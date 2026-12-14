#if canImport(NetworkExtension)
import Foundation
import Network
import NetworkExtension
#if canImport(WireGuardKit)
import WireGuardKit
#endif
#if canImport(ShurikoEngine)
import ShurikoEngine
#endif

// MARK: - iOS NEPacketTunnelProvider Extension for Shuriko VPN (WireGuard + VLESS/REALITY + Hysteria 2 + Zero-Leak Kill Switch)

public final class PacketTunnelProvider: NEPacketTunnelProvider {
    private var activeWgConfig: String = ""
    private var usingGoEngine: Bool = false
    private var connectedAt: Date?
    private var killSwitchEnabled: Bool = true
    private var lanBypassEnabled: Bool = true
    private var inBlackholeLockdown: Bool = false

    #if canImport(WireGuardKit)
    private lazy var wgAdapter: WireGuardAdapter = {
        WireGuardAdapter(with: self) { _, _ in
            // Zero-log policy: do not log client IPs, destinations, or peer keys.
        }
    }()
    #endif

    public override func startTunnel(
        options: [String: NSObject]?,
        completionHandler: @escaping (Error?) -> Void
    ) {
        guard
            let proto = protocolConfiguration as? NETunnelProviderProtocol,
            let providerConfig = proto.providerConfiguration
        else {
            completionHandler(
                NSError(
                    domain: "dev.shuriko.vpn.ios",
                    code: 1001,
                    userInfo: [NSLocalizedDescriptionKey: "Missing providerConfiguration in NETunnelProviderProtocol"]
                )
            )
            return
        }

        killSwitchEnabled = (providerConfig["killSwitch"] as? Bool) ?? true
        lanBypassEnabled = (providerConfig["lanBypass"] as? Bool) ?? true
        inBlackholeLockdown = false

        // Multi-protocol Clean Pure Go engine path (VLESS + REALITY + Vision / Hysteria 2 / Go WG)
        // Enforces GOMEMLIMIT=28MiB & GOGC=20 inside clients/engine/pkg/mobile/mobile.go.
        if let engineConfigJson = providerConfig["engineConfigJson"] as? String {
            let remoteAddr = (providerConfig["remoteAddress"] as? String) ?? "10.0.0.1"
            let dnsServers = (providerConfig["dnsServers"] as? [String]) ?? ["1.1.1.1", "1.0.0.1"]
            startGoEngineTunnel(
                engineConfigJson: engineConfigJson,
                remoteAddress: remoteAddr,
                dnsServers: dnsServers,
                completionHandler: completionHandler
            )
            return
        }

        guard let wgQuickConfig = providerConfig["wgQuickConfig"] as? String else {
            completionHandler(
                NSError(
                    domain: "dev.shuriko.vpn.ios",
                    code: 1001,
                    userInfo: [NSLocalizedDescriptionKey: "Missing wgQuickConfig or engineConfigJson in NETunnelProviderProtocol"]
                )
            )
            return
        }

        #if canImport(WireGuardKit)
        do {
            let tunnelConfig = try TunnelConfiguration(fromWgQuickConfig: wgQuickConfig)
            wgAdapter.start(tunnelConfiguration: tunnelConfig) { [weak self] adapterError in
                if let adapterError {
                    completionHandler(adapterError)
                    return
                }
                self?.activeWgConfig = wgQuickConfig
                self?.connectedAt = Date()
                completionHandler(nil)
            }
        } catch {
            completionHandler(error)
        }
        #else
        // Compile-time guard: production Xcode builds MUST link WireGuardKit.
        completionHandler(
            NSError(
                domain: "dev.shuriko.vpn.ios",
                code: 1002,
                userInfo: [NSLocalizedDescriptionKey: "WireGuardKit framework is not linked into PacketTunnelProvider"]
            )
        )
        #endif
    }

    public override func stopTunnel(
        with reason: NEProviderStopReason,
        completionHandler: @escaping () -> Void
    ) {
        activeWgConfig = ""
        connectedAt = nil
        inBlackholeLockdown = false
        if usingGoEngine {
            usingGoEngine = false
            #if canImport(ShurikoEngine)
            var stopErr: NSError?
            ShurikoMobileStop(&stopErr)
            #endif
            completionHandler()
            return
        }
        #if canImport(WireGuardKit)
        wgAdapter.stop { _ in
            completionHandler()
        }
        #else
        completionHandler()
        #endif
    }

    public override func handleAppMessage(
        _ messageData: Data,
        completionHandler: ((Data?) -> Void)?
    ) {
        guard let command = String(data: messageData, encoding: .utf8) else {
            completionHandler?(nil)
            return
        }

        if command == "GET_STATS" {
            if usingGoEngine {
                #if canImport(ShurikoEngine)
                let raw = ShurikoMobileGetStatsJSON()
                completionHandler?(raw.data(using: .utf8))
                #else
                completionHandler?(nil)
                #endif
                return
            }
            #if canImport(WireGuardKit)
            wgAdapter.getRuntimeConfiguration { uapi in
                let stats = IosWireGuardUapiParser.parse(uapi)
                let payload: [String: Any] = [
                    "rxBytes": stats?.rxBytes ?? 0,
                    "txBytes": stats?.txBytes ?? 0,
                    "latestHandshakeEpochMs": stats?.latestHandshakeEpochMs ?? 0,
                    "blackholeLockdown": self.inBlackholeLockdown
                ]
                let responseData = try? JSONSerialization.data(withJSONObject: payload)
                completionHandler?(responseData)
            }
            #else
            let payload: [String: Any] = [
                "rxBytes": 0,
                "txBytes": 0,
                "latestHandshakeEpochMs": 0,
                "blackholeLockdown": inBlackholeLockdown
            ]
            completionHandler?(try? JSONSerialization.data(withJSONObject: payload))
            #endif
            return
        }

        if command.hasPrefix("RECONFIGURE:") {
            let newConfig = String(command.dropFirst("RECONFIGURE:".count))
            #if canImport(WireGuardKit)
            do {
                let tunnelConfig = try TunnelConfiguration(fromWgQuickConfig: newConfig)
                // In-place live WireGuard update — NEVER calls stop(), eliminating leak gaps.
                wgAdapter.update(tunnelConfiguration: tunnelConfig) { [weak self] adapterError in
                    if adapterError == nil {
                        self?.activeWgConfig = newConfig
                        self?.inBlackholeLockdown = false
                    }
                    let reply = (adapterError == nil) ? "OK" : "ERR"
                    completionHandler?(reply.data(using: .utf8))
                }
            } catch {
                completionHandler?("ERR".data(using: .utf8))
            }
            #else
            completionHandler?("ERR".data(using: .utf8))
            #endif
            return
        }

        if command.hasPrefix("SWITCH_PROTOCOL:") {
            let nextEngineJson = String(command.dropFirst("SWITCH_PROTOCOL:".count))
            #if canImport(ShurikoEngine)
            if usingGoEngine {
                var switchErr: NSError?
                ShurikoMobileSwitch(nextEngineJson, &switchErr)
                let ok = (switchErr == nil)
                if ok { inBlackholeLockdown = false }
                completionHandler?((ok ? "OK" : "ERR").data(using: .utf8))
                return
            }
            #endif
            completionHandler?("ERR".data(using: .utf8))
            return
        }

        if command == "ENTER_BLACKHOLE_LOCKDOWN" {
            enterBlackholeLockdown { ok in
                completionHandler?((ok ? "OK" : "ERR").data(using: .utf8))
            }
            return
        }

        completionHandler?(nil)
    }

    /// Keeps the Network Extension TUN active routing all IPv4/IPv6 + DNS traffic into the
    /// extension packet sink while the extension recovers an expired blind token directly over
    /// a pinned control-plane IP (zero OS DNS queries, zero leaks from other apps).
    private func enterBlackholeLockdown(completion: @escaping (Bool) -> Void) {
        let settings = NEPacketTunnelNetworkSettings(tunnelRemoteAddress: "10.8.0.1")
        let ipv4 = NEIPv4Settings(addresses: ["10.8.0.254"], subnetMasks: ["255.255.255.255"])
        ipv4.includedRoutes = [NEIPv4Route.default()]
        if lanBypassEnabled {
            ipv4.excludedRoutes = [
                NEIPv4Route(destinationAddress: "10.0.0.0", subnetMask: "255.0.0.0"),
                NEIPv4Route(destinationAddress: "172.16.0.0", subnetMask: "255.240.0.0"),
                NEIPv4Route(destinationAddress: "192.168.0.0", subnetMask: "255.255.0.0"),
                NEIPv4Route(destinationAddress: "169.254.0.0", subnetMask: "255.255.0.0")
            ]
            // Keep sink DNS captured inside the lockdown TUN
            ipv4.includedRoutes?.append(NEIPv4Route(destinationAddress: "10.8.0.1", subnetMask: "255.255.255.255"))
        }
        let ipv6 = NEIPv6Settings(addresses: ["fd00:7368:7572::fe"], networkPrefixLengths: [128])
        ipv6.includedRoutes = [NEIPv6Route.default()]
        settings.ipv4Settings = ipv4
        settings.ipv6Settings = ipv6
        let dns = NEDNSSettings(servers: ["10.8.0.1"])
        dns.matchDomains = [""]
        settings.dnsSettings = dns
        settings.mtu = 1280

        setTunnelNetworkSettings(settings) { [weak self] error in
            self?.inBlackholeLockdown = (error == nil)
            completion(error == nil)
        }
    }

    private func startGoEngineTunnel(
        engineConfigJson: String,
        remoteAddress: String,
        dnsServers: [String],
        completionHandler: @escaping (Error?) -> Void
    ) {
        let settings = NEPacketTunnelNetworkSettings(tunnelRemoteAddress: remoteAddress)
        let ipv4 = NEIPv4Settings(addresses: ["10.0.0.2"], subnetMasks: ["255.255.255.255"])
        ipv4.includedRoutes = [NEIPv4Route.default()]
        if lanBypassEnabled {
            ipv4.excludedRoutes = [
                NEIPv4Route(destinationAddress: "10.0.0.0", subnetMask: "255.0.0.0"),
                NEIPv4Route(destinationAddress: "172.16.0.0", subnetMask: "255.240.0.0"),
                NEIPv4Route(destinationAddress: "192.168.0.0", subnetMask: "255.255.0.0"),
                NEIPv4Route(destinationAddress: "169.254.0.0", subnetMask: "255.255.0.0")
            ]
        }
        let ipv6 = NEIPv6Settings(addresses: ["fd00:7368:7572::2"], networkPrefixLengths: [128])
        ipv6.includedRoutes = [NEIPv6Route.default()]
        settings.ipv4Settings = ipv4
        settings.ipv6Settings = ipv6
        let dns = NEDNSSettings(servers: dnsServers)
        dns.matchDomains = [""]
        settings.dnsSettings = dns
        settings.mtu = 1280

        setTunnelNetworkSettings(settings) { [weak self] error in
            if let error {
                completionHandler(error)
                return
            }
            guard let self else { return }
            #if canImport(ShurikoEngine)
            let tunFd = self.resolveUtunFileDescriptor()
            guard tunFd >= 0 else {
                completionHandler(
                    NSError(
                        domain: "dev.shuriko.vpn.ios",
                        code: 1003,
                        userInfo: [NSLocalizedDescriptionKey: "Could not obtain iOS utun file descriptor"]
                    )
                )
                return
            }
            let injectedJson = engineConfigJson.replacingOccurrences(
                of: "\"tun_fd\":-1",
                with: "\"tun_fd\":\(tunFd)"
            )
            var startErr: NSError?
            ShurikoMobileStart(injectedJson, nil, &startErr)
            if let startErr {
                completionHandler(startErr)
                return
            }
            self.usingGoEngine = true
            self.connectedAt = Date()
            completionHandler(nil)
            #else
            completionHandler(
                NSError(
                    domain: "dev.shuriko.vpn.ios",
                    code: 1004,
                    userInfo: [NSLocalizedDescriptionKey: "ShurikoEngine.xcframework is not linked (build via `cd clients/engine && make ios-xcframework`)"]
                )
            )
            #endif
        }
    }

    private func resolveUtunFileDescriptor() -> Int32 {
        if let fd = packetFlow.value(forKeyPath: "socket.fileDescriptor") as? Int32, fd >= 0 {
            return fd
        }
        return -1
    }
}
#endif
