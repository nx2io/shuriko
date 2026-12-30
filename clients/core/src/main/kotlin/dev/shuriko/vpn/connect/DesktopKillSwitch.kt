package dev.shuriko.vpn.connect

import dev.shuriko.vpn.protocol.VpnProtocol
import java.io.File
import java.nio.charset.StandardCharsets

enum class KillSwitchMode {
    /** Kill switch is not active (explicit user disconnect or feature disabled). */
    DISARMED,

    /**
     * Tunnel is active. Only loopback, the active tunnel interface, optional RFC1918 LAN,
     * and the active VPN exit endpoint are permitted. All other IPv4/IPv6 and non-tunnel
     * DNS (53/853) are dropped.
     */
    ARMED_TUNNEL_ACTIVE,

    /**
     * Tunnel is down/reconnecting and NO valid spare token exists locally.
     * All other traffic and ALL DNS (53/853) stay dropped, while ONLY the app's own process
     * (UID / executable) is temporarily permitted to reach the cached control-plane IP:port
     * (and exit-node agent IP:port) over TCP to fetch a fresh blind token.
     */
    ARMED_TOKEN_RECOVERY,

    /**
     * Tunnel is down and kill switch remains locked closed (no non-loopback/non-LAN egress,
     * no DNS, no control-plane exception).
     */
    ARMED_BLACKHOLE,
}

enum class KillSwitchProtocol(val wireName: String) {
    TCP("tcp"),
    UDP("udp"),
}

data class KillSwitchEndpoint(
    val ip: String,
    val port: Int,
    val protocol: KillSwitchProtocol,
) {
    init {
        require(ControlPlaneAddressCache.normalizeIpLiteral(ip) != null) {
            "KillSwitchEndpoint requires a valid IPv4 or IPv6 literal, got: $ip"
        }
        require(port in 1..65535) { "Invalid port: $port" }
    }

    val isIpv6: Boolean get() = ip.contains(':')
}

data class KillSwitchPolicy(
    val mode: KillSwitchMode,
    val tunnelInterface: String = "shuriko0",
    val exitEndpoint: KillSwitchEndpoint? = null,
    val lanBypass: Boolean = true,
    val controlPlaneEndpoints: List<KillSwitchEndpoint> = emptyList(),
    val agentEndpoints: List<KillSwitchEndpoint> = emptyList(),
    val appUid: Int? = null,
    val appExecutablePath: String? = null,
) {
    init {
        require(INTERFACE_REGEX.matches(tunnelInterface)) {
            "Invalid tunnel interface name: $tunnelInterface"
        }
    }

    companion object {
        private val INTERFACE_REGEX = Regex("^[a-zA-Z0-9_.-]{1,32}$")
    }
}

/**
 * Pure, deterministic OS firewall rule renderers for the Desktop OS-level kill switch:
 * - Linux: atomic `nftables` (`table inet shuriko_killswitch`)
 * - macOS: atomic `pf` anchor (`dev.shuriko.vpn`)
 * - Windows: atomic Windows Filtering Platform / AdvFirewall policy script (`ShurikoKillSwitch`)
 *
 * Security invariants enforced across all three OS renderers:
 * 1. Default outbound policy is DROP whenever mode != DISARMED.
 * 2. Non-tunnel DNS (UDP/TCP 53, TCP 853) is NEVER permitted in any armed mode —
 *    even during [KillSwitchMode.ARMED_TOKEN_RECOVERY], because token recovery dials the
 *    cached control-plane IP directly with TLS SNI.
 * 3. Control-plane and node-agent TCP allow rules appear ONLY in [KillSwitchMode.ARMED_TOKEN_RECOVERY]
 *    and are scoped to the Shuriko process UID / executable path when provided.
 */
object DesktopKillSwitchRules {
    const val LINUX_TABLE_NAME = "shuriko_killswitch"
    const val MACOS_ANCHOR_NAME = "dev.shuriko.vpn"
    const val WINDOWS_RULE_GROUP = "ShurikoVpnKillSwitch"

    private val LAN_IPV4_CIDRS = listOf(
        "10.0.0.0/8",
        "172.16.0.0/12",
        "192.168.0.0/16",
        "169.254.0.0/16",
    )

    private val LAN_IPV6_CIDRS = listOf(
        "fe80::/10",
        "fc00::/7",
    )

    fun renderLinuxNftables(policy: KillSwitchPolicy): String {
        if (policy.mode == KillSwitchMode.DISARMED) {
            return "delete table inet $LINUX_TABLE_NAME\n"
        }
        return buildString {
            appendLine("table inet $LINUX_TABLE_NAME")
            appendLine("delete table inet $LINUX_TABLE_NAME")
            appendLine("table inet $LINUX_TABLE_NAME {")
            appendLine("\tchain output {")
            appendLine("\t\ttype filter hook output priority 0; policy drop;")
            appendLine("\t\toifname \"lo\" accept")
            appendLine("\t\tct state established,related accept")
            if (policy.mode == KillSwitchMode.ARMED_TUNNEL_ACTIVE || policy.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY) {
                appendLine("\t\toifname \"${policy.tunnelInterface}\" accept")
            }
            // Explicitly block non-tunnel DNS (53 / 853) BEFORE any LAN bypass or recovery rules
            // so no DNS query can ever leak outside the tunnel interface, even to a local router
            // when the tunnel is down or recovering an expired spare token.
            appendLine("\t\tudp dport 53 drop")
            appendLine("\t\ttcp dport { 53, 853 } drop")
            if (policy.lanBypass) {
                appendLine("\t\tip daddr { ${LAN_IPV4_CIDRS.joinToString(", ")} } accept")
                appendLine("\t\tip6 daddr { ${LAN_IPV6_CIDRS.joinToString(", ")} } accept")
                // DHCP lease renewal on LAN
                appendLine("\t\tudp sport 68 udp dport 67 accept")
            }
            if (policy.mode == KillSwitchMode.ARMED_TUNNEL_ACTIVE || policy.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY) {
                policy.exitEndpoint?.let { ep ->
                    val family = if (ep.isIpv6) "ip6" else "ip"
                    appendLine("\t\t$family daddr ${ep.ip} ${ep.protocol.wireName} dport ${ep.port} accept")
                }
            }
            if (policy.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY) {
                val uidFilter = policy.appUid?.let { "meta skuid $it " } ?: ""
                val recoveryTargets = (policy.controlPlaneEndpoints + policy.agentEndpoints).distinct()
                for (target in recoveryTargets) {
                    if (target.port == 53 || target.port == 853) continue
                    val family = if (target.isIpv6) "ip6" else "ip"
                    appendLine("\t\t${uidFilter}$family daddr ${target.ip} ${target.protocol.wireName} dport ${target.port} accept")
                }
            }
            appendLine("\t}")
            appendLine("\tchain forward {")
            appendLine("\t\ttype filter hook forward priority 0; policy drop;")
            appendLine("\t}")
            appendLine("}")
        }
    }

    fun renderMacOsPfAnchor(policy: KillSwitchPolicy): String {
        if (policy.mode == KillSwitchMode.DISARMED) {
            return ""
        }
        return buildString {
            appendLine("# Managed by Shuriko VPN ($MACOS_ANCHOR_NAME) — mode=${policy.mode.name}")
            appendLine("block drop out quick all")
            appendLine("pass out quick on lo0 all")
            if (policy.mode == KillSwitchMode.ARMED_TUNNEL_ACTIVE || policy.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY) {
                appendLine("pass out quick on ${policy.tunnelInterface} all")
            }
            // Explicit non-tunnel DNS drop before LAN or recovery rules
            appendLine("block drop out quick proto udp to any port 53")
            appendLine("block drop out quick proto tcp to any port { 53, 853 }")
            if (policy.lanBypass) {
                for (cidr in LAN_IPV4_CIDRS) {
                    appendLine("pass out quick inet to $cidr")
                }
                for (cidr in LAN_IPV6_CIDRS) {
                    appendLine("pass out quick inet6 to $cidr")
                }
                appendLine("pass out quick inet proto udp from any port 68 to any port 67")
            }
            if (policy.mode == KillSwitchMode.ARMED_TUNNEL_ACTIVE || policy.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY) {
                policy.exitEndpoint?.let { ep ->
                    val af = if (ep.isIpv6) "inet6" else "inet"
                    appendLine("pass out quick $af proto ${ep.protocol.wireName} to ${ep.ip} port ${ep.port}")
                }
            }
            if (policy.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY) {
                val userClause = policy.appUid?.let { " user $it" } ?: ""
                val recoveryTargets = (policy.controlPlaneEndpoints + policy.agentEndpoints).distinct()
                for (target in recoveryTargets) {
                    if (target.port == 53 || target.port == 853) continue
                    val af = if (target.isIpv6) "inet6" else "inet"
                    appendLine(
                        "pass out quick $af proto ${target.protocol.wireName} to ${target.ip} port ${target.port}$userClause",
                    )
                }
            }
        }
    }

    fun renderWindowsFirewallScript(policy: KillSwitchPolicy): String {
        if (policy.mode == KillSwitchMode.DISARMED) {
            return buildString {
                appendLine("Remove-NetFirewallRule -Group '$WINDOWS_RULE_GROUP' -ErrorAction SilentlyContinue")
                appendLine("Set-NetFirewallProfile -Profile Domain,Public,Private -DefaultOutboundAction Allow")
            }
        }
        val escapedIf = policy.tunnelInterface.replace("'", "''")
        val escapedProgram = policy.appExecutablePath
            ?.takeIf { it.isNotBlank() }
            ?.replace("'", "''")
        return buildString {
            appendLine("\$ErrorActionPreference = 'Stop'")
            appendLine("Remove-NetFirewallRule -Group '$WINDOWS_RULE_GROUP' -ErrorAction SilentlyContinue")
            // Set default outbound block across all profiles (enforced atomically by Windows WFP)
            appendLine("Set-NetFirewallProfile -Profile Domain,Public,Private -DefaultOutboundAction Block")
            // Always allow loopback
            appendLine("New-NetFirewallRule -Group '$WINDOWS_RULE_GROUP' -DisplayName 'Shuriko KS Loopback' -Direction Outbound -Action Allow -RemoteAddress 127.0.0.0/8,::1 | Out-Null")
            if (policy.mode == KillSwitchMode.ARMED_TUNNEL_ACTIVE || policy.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY) {
                appendLine("New-NetFirewallRule -Group '$WINDOWS_RULE_GROUP' -DisplayName 'Shuriko KS Tunnel' -Direction Outbound -Action Allow -InterfaceAlias '$escapedIf' | Out-Null")
            }
            // Explicit block on non-tunnel DNS (53 / 853) — in Windows Firewall, explicit Block overrides Allow
            appendLine("New-NetFirewallRule -Group '$WINDOWS_RULE_GROUP' -DisplayName 'Shuriko KS Block Non-Tunnel DNS UDP' -Direction Outbound -Action Block -Protocol UDP -RemotePort 53 -RemoteAddress Any | Out-Null")
            appendLine("New-NetFirewallRule -Group '$WINDOWS_RULE_GROUP' -DisplayName 'Shuriko KS Block Non-Tunnel DNS TCP' -Direction Outbound -Action Block -Protocol TCP -RemotePort 53,853 -RemoteAddress Any | Out-Null")
            if (policy.lanBypass) {
                val lanCsv = (LAN_IPV4_CIDRS + LAN_IPV6_CIDRS).joinToString(",")
                appendLine("New-NetFirewallRule -Group '$WINDOWS_RULE_GROUP' -DisplayName 'Shuriko KS LAN' -Direction Outbound -Action Allow -RemoteAddress $lanCsv | Out-Null")
            }
            if (policy.mode == KillSwitchMode.ARMED_TUNNEL_ACTIVE || policy.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY) {
                policy.exitEndpoint?.let { ep ->
                    val proto = ep.protocol.wireName.uppercase()
                    appendLine("New-NetFirewallRule -Group '$WINDOWS_RULE_GROUP' -DisplayName 'Shuriko KS Exit' -Direction Outbound -Action Allow -Protocol $proto -RemoteAddress ${ep.ip} -RemotePort ${ep.port} | Out-Null")
                }
            }
            if (policy.mode == KillSwitchMode.ARMED_TOKEN_RECOVERY) {
                val programArg = if (escapedProgram != null) " -Program '$escapedProgram'" else ""
                val recoveryTargets = (policy.controlPlaneEndpoints + policy.agentEndpoints).distinct()
                recoveryTargets.forEachIndexed { idx, target ->
                    if (target.port == 53 || target.port == 853) return@forEachIndexed
                    val proto = target.protocol.wireName.uppercase()
                    appendLine(
                        "New-NetFirewallRule -Group '$WINDOWS_RULE_GROUP' -DisplayName 'Shuriko KS Control Recovery $idx' -Direction Outbound -Action Allow -Protocol $proto -RemoteAddress ${target.ip} -RemotePort ${target.port}$programArg | Out-Null",
                    )
                }
            }
        }
    }
}

interface DesktopKillSwitchDriver {
    val currentPolicy: KillSwitchPolicy
    fun hasActiveRules(): Boolean = currentPolicy.mode != KillSwitchMode.DISARMED
    fun apply(policy: KillSwitchPolicy): Boolean
    fun disarm(): Boolean = apply(KillSwitchPolicy(mode = KillSwitchMode.DISARMED))
}

/**
 * OS-native desktop kill-switch driver enforcing [DesktopKillSwitchRules] via:
 * - Linux: `nft -f -` (with `pkexec` elevation fallback)
 * - macOS: `pfctl -a dev.shuriko.vpn -f -` (with `osascript` elevation fallback)
 * - Windows: PowerShell `NetFirewallRule` / WFP policy (with UAC fallback)
 */
class OsDesktopKillSwitchDriver(
    private val os: TargetOs = DesktopWgCliDriver.detectHostOs(),
    private val commandRunner: (List<String>, String?) -> DesktopWgCliDriver.CommandOutput = ::defaultRunWithStdin,
    private val linuxHelperNftApplier: ((String) -> Boolean?)? = null,
) : DesktopKillSwitchDriver {

    @Volatile
    override var currentPolicy: KillSwitchPolicy = KillSwitchPolicy(mode = KillSwitchMode.DISARMED)
        private set

    override fun hasActiveRules(): Boolean {
        if (currentPolicy.mode != KillSwitchMode.DISARMED) return true
        return when (os) {
            TargetOs.LINUX -> hasLinuxActiveRules()
            TargetOs.MACOS -> hasMacOsActiveRules()
            TargetOs.WINDOWS -> hasWindowsActiveRules()
            else -> false
        }
    }

    override fun apply(policy: KillSwitchPolicy): Boolean {
        val ok = when (os) {
            TargetOs.LINUX -> applyLinux(policy)
            TargetOs.MACOS -> applyMacOs(policy)
            TargetOs.WINDOWS -> applyWindows(policy)
            else -> false
        }
        if (ok) {
            currentPolicy = policy
        }
        return ok
    }

    private fun hasLinuxActiveRules(): Boolean {
        val query = "list table inet ${DesktopKillSwitchRules.LINUX_TABLE_NAME}\n"
        linuxHelperNftApplier?.invoke(query)?.let { return it }
        val direct = runCatching { commandRunner(listOf("nft", "-f", "-"), query) }.getOrNull()
        if (direct?.exitCode == 0) return true
        if (direct?.stderr?.contains("No such file or directory") == true) return false
        val elevated = runCatching { commandRunner(listOf("pkexec", "nft", "-f", "-"), query) }.getOrNull()
        return elevated?.exitCode == 0
    }

    private fun hasMacOsActiveRules(): Boolean {
        val cmd = listOf("pfctl", "-a", DesktopKillSwitchRules.MACOS_ANCHOR_NAME, "-s", "rules")
        val direct = runCatching { commandRunner(cmd, null) }.getOrNull()
        if (direct?.exitCode == 0) return direct.stdout.isNotBlank()
        if (direct?.stderr?.contains("No such file or directory") == true) return false
        val shellCmd = "/sbin/pfctl -a ${DesktopKillSwitchRules.MACOS_ANCHOR_NAME} -s rules"
        val elevated = runCatching {
            commandRunner(
                listOf("osascript", "-e", "do shell script \"$shellCmd\" with administrator privileges"),
                null,
            )
        }.getOrNull()
        return elevated?.exitCode == 0 && elevated.stdout.isNotBlank()
    }

    private fun hasWindowsActiveRules(): Boolean {
        val script = buildString {
            appendLine("\$rules = @(Get-NetFirewallRule -Group '${DesktopKillSwitchRules.WINDOWS_RULE_GROUP}' -ErrorAction SilentlyContinue)")
            appendLine("if (\$rules.Count -gt 0) { Write-Output 'ACTIVE' } else { Write-Output 'INACTIVE' }")
        }
        val output = runCatching {
            commandRunner(
                listOf(
                    "powershell.exe",
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-Command",
                    script,
                ),
                null,
            )
        }.getOrNull()
        return output?.exitCode == 0 && output.stdout.lineSequence().any { it.trim() == "ACTIVE" }
    }

    private fun applyLinux(policy: KillSwitchPolicy): Boolean {
        val rules = DesktopKillSwitchRules.renderLinuxNftables(policy)
        linuxHelperNftApplier?.invoke(rules)?.let { helperOk ->
            if (helperOk) return true
        }
        val direct = runCatching { commandRunner(listOf("nft", "-f", "-"), rules) }.getOrNull()
        if (direct != null && direct.exitCode == 0) return true
        if (policy.mode == KillSwitchMode.DISARMED && direct?.stderr?.contains("No such file or directory") == true) {
            return true
        }
        val elevated = runCatching { commandRunner(listOf("pkexec", "nft", "-f", "-"), rules) }.getOrNull()
        if (elevated != null && elevated.exitCode == 0) return true
        return policy.mode == KillSwitchMode.DISARMED &&
            elevated?.stderr?.contains("No such file or directory") == true
    }

    private fun applyMacOs(policy: KillSwitchPolicy): Boolean {
        val rules = DesktopKillSwitchRules.renderMacOsPfAnchor(policy)
        val cmd = if (policy.mode == KillSwitchMode.DISARMED) {
            listOf("pfctl", "-a", DesktopKillSwitchRules.MACOS_ANCHOR_NAME, "-F", "all")
        } else {
            listOf("pfctl", "-E", "-a", DesktopKillSwitchRules.MACOS_ANCHOR_NAME, "-f", "-")
        }
        val direct = runCatching { commandRunner(cmd, if (rules.isEmpty()) null else rules) }.getOrNull()
        if (direct != null && direct.exitCode == 0) return true

        val tmp = File(System.getProperty("java.io.tmpdir"), "shuriko-pf.conf")
        return try {
            val shellCmd = if (policy.mode == KillSwitchMode.DISARMED) {
                "/sbin/pfctl -a ${DesktopKillSwitchRules.MACOS_ANCHOR_NAME} -F all"
            } else {
                tmp.writeText(rules, StandardCharsets.UTF_8)
                "/sbin/pfctl -E -a ${DesktopKillSwitchRules.MACOS_ANCHOR_NAME} -f '${tmp.absolutePath}'"
            }
            val osa = runCatching {
                commandRunner(
                    listOf("osascript", "-e", "do shell script \"$shellCmd\" with administrator privileges"),
                    null,
                )
            }.getOrNull()
            osa != null && osa.exitCode == 0
        } finally {
            runCatching { if (tmp.exists()) tmp.delete() }
        }
    }

    private fun applyWindows(policy: KillSwitchPolicy): Boolean {
        val script = DesktopKillSwitchRules.renderWindowsFirewallScript(policy)
        val direct = runCatching {
            commandRunner(
                listOf(
                    "powershell.exe",
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-Command",
                    script,
                ),
                null,
            )
        }.getOrNull()
        return direct != null && direct.exitCode == 0
    }

    companion object {
        fun detectCurrentProcessUid(): Int? = runCatching {
            val proc = ProcessBuilder("id", "-u").start()
            val out = proc.inputStream.bufferedReader().use { it.readText() }.trim()
            if (proc.waitFor() == 0) out.toIntOrNull() else null
        }.getOrNull()

        fun detectCurrentExecutablePath(): String? = runCatching {
            // Use reflection so `:core` does not emit bytecode references to JDK 9+
            // `java.lang.ProcessHandle` (which is absent from Android SDK / R8 classpath).
            val processHandleClass = Class.forName("java.lang.ProcessHandle")
            val currentHandle = processHandleClass.getMethod("current").invoke(null) ?: return@runCatching null
            val info = processHandleClass.getMethod("info").invoke(currentHandle) ?: return@runCatching null
            val infoClass = Class.forName("java.lang.ProcessHandle\$Info")
            val commandOpt = infoClass.getMethod("command").invoke(info) as? java.util.Optional<*>
            commandOpt?.orElse(null) as? String
        }.getOrNull()

        fun parseEndpointString(endpoint: String, protocol: KillSwitchProtocol): KillSwitchEndpoint? {
            val trimmed = endpoint.trim()
            if (trimmed.isEmpty()) return null
            val (host, portStr) = if (trimmed.startsWith("[")) {
                val close = trimmed.indexOf(']')
                if (close <= 1 || close + 2 > trimmed.length || trimmed[close + 1] != ':') return null
                trimmed.substring(1, close) to trimmed.substring(close + 2)
            } else {
                val colon = trimmed.lastIndexOf(':')
                if (colon <= 0 || colon >= trimmed.lastIndex) return null
                trimmed.substring(0, colon) to trimmed.substring(colon + 1)
            }
            val port = portStr.toIntOrNull()?.takeIf { it in 1..65535 } ?: return null
            val ip = ControlPlaneAddressCache.normalizeIpLiteral(host) ?: return null
            return KillSwitchEndpoint(ip = ip, port = port, protocol = protocol)
        }

        /**
         * Builds the single active exit endpoint rule for [vpnProtocol]:
         * - WireGuard -> UDP 51820 (or node-configured WG port)
         * - Hysteria 2 -> UDP 443 (or node-configured Hy2 port)
         * - VLESS + REALITY -> TCP 443 (or node-configured VLESS port)
         */
        fun endpointForVpnProtocol(
            endpointOrIp: String,
            vpnProtocol: VpnProtocol,
            portOverride: Int? = null,
        ): KillSwitchEndpoint? {
            val parsed = parseEndpointString(endpointOrIp, vpnProtocol.transport)
            if (parsed != null) {
                return if (portOverride != null && portOverride in 1..65535) {
                    parsed.copy(port = portOverride)
                } else {
                    parsed
                }
            }
            val ip = ControlPlaneAddressCache.normalizeIpLiteral(endpointOrIp)
            if (ip != null) {
                return KillSwitchEndpoint(
                    ip = ip,
                    port = portOverride?.takeIf { it in 1..65535 } ?: vpnProtocol.defaultPort,
                    protocol = vpnProtocol.transport,
                )
            }
            val trimmed = endpointOrIp.trim()
            if (trimmed.isEmpty()) return null
            val (host, parsedPort) = if (trimmed.startsWith("[")) {
                val close = trimmed.indexOf(']')
                if (close <= 1 || close + 2 > trimmed.length || trimmed[close + 1] != ':') {
                    trimmed to null
                } else {
                    trimmed.substring(1, close) to trimmed.substring(close + 2).toIntOrNull()
                }
            } else {
                val colon = trimmed.lastIndexOf(':')
                if (colon <= 0 || colon >= trimmed.lastIndex) {
                    trimmed to null
                } else {
                    trimmed.substring(0, colon) to trimmed.substring(colon + 1).toIntOrNull()
                }
            }
            val resolvedIp = runCatching {
                val addrs = java.net.InetAddress.getAllByName(host)
                val preferred = addrs.firstOrNull { it is java.net.Inet4Address } ?: addrs.firstOrNull()
                preferred?.hostAddress?.let { ControlPlaneAddressCache.normalizeIpLiteral(it) }
            }.getOrNull() ?: return null
            val effectivePort = portOverride?.takeIf { it in 1..65535 }
                ?: parsedPort?.takeIf { it in 1..65535 }
                ?: vpnProtocol.defaultPort
            return KillSwitchEndpoint(
                ip = resolvedIp,
                port = effectivePort,
                protocol = vpnProtocol.transport,
            )
        }

        internal fun defaultRunWithStdin(
            command: List<String>,
            stdin: String?,
        ): DesktopWgCliDriver.CommandOutput {
            val process = ProcessBuilder(command).start()
            if (stdin != null) {
                process.outputStream.use { it.write(stdin.toByteArray(StandardCharsets.UTF_8)) }
            } else {
                runCatching { process.outputStream.close() }
            }
            val stdout = process.inputStream.bufferedReader().use { it.readText() }
            val stderr = process.errorStream.bufferedReader().use { it.readText() }
            val code = process.waitFor()
            return DesktopWgCliDriver.CommandOutput(code, stdout, stderr)
        }
    }
}
