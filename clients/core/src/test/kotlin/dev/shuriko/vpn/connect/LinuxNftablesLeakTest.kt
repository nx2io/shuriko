package dev.shuriko.vpn.connect

import org.junit.jupiter.api.Assumptions.assumeTrue
import java.nio.charset.StandardCharsets
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Real Linux kernel packet-level leak verification running inside an isolated unprivileged
 * user+network namespace (`unshare -Urn`) with real `nftables` rules generated directly by
 * [DesktopKillSwitchRules.renderLinuxNftables].
 *
 * Verifies against the live Linux kernel netfilter stack:
 * - Zero IPv4, IPv6, LAN-DNS, or public-DNS (53/853) leaks in ARMED_TUNNEL_ACTIVE,
 *   ARMED_TOKEN_RECOVERY, and ARMED_BLACKHOLE.
 * - During ARMED_TOKEN_RECOVERY (expired spares), ONLY the cached control-plane IP:port TCP
 *   socket from the app's UID succeeds, while wrong ports, DNS, and all other destinations
 *   receive kernel `EPERM` drops.
 */
class LinuxNftablesLeakTest {

    private fun runInNetns(script: String): DesktopWgCliDriver.CommandOutput {
        val process = ProcessBuilder("unshare", "-Urn", "bash", "-ceu", script).start()
        val stdout = process.inputStream.bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
        val stderr = process.errorStream.bufferedReader(StandardCharsets.UTF_8).use { it.readText() }
        val code = process.waitFor()
        return DesktopWgCliDriver.CommandOutput(code, stdout, stderr)
    }

    private fun hasLinuxNetnsAndNft(): Boolean {
        if (DesktopWgCliDriver.detectHostOs() != TargetOs.LINUX) return false
        val check = runCatching {
            runInNetns("nft -v >/dev/null && python3 --version >/dev/null && echo OK")
        }.getOrNull() ?: return false
        return check.exitCode == 0 && check.stdout.contains("OK")
    }

    @Test
    fun realLinuxKernelNftablesBlocksAllTrafficAndDnsWhileAllowingScopedControlPlaneRecovery() {
        assumeTrue(
            hasLinuxNetnsAndNft(),
            "Linux unshare -Urn + nftables + python3 not available on this host",
        )

        // Inside `unshare -Urn`, the mapped UID of the current process is 0 (root in userns).
        val exitEp = KillSwitchEndpoint("198.51.100.10", 51820, KillSwitchProtocol.UDP)
        val cpEp = KillSwitchEndpoint("203.0.113.50", 8443, KillSwitchProtocol.TCP)
        val agentEp = KillSwitchEndpoint("198.51.100.10", 3001, KillSwitchProtocol.TCP)

        val activeRules = DesktopKillSwitchRules.renderLinuxNftables(
            KillSwitchPolicy(
                mode = KillSwitchMode.ARMED_TUNNEL_ACTIVE,
                tunnelInterface = "shuriko0",
                exitEndpoint = exitEp,
                lanBypass = true,
                appUid = 0,
            ),
        )
        val recoveryRules = DesktopKillSwitchRules.renderLinuxNftables(
            KillSwitchPolicy(
                mode = KillSwitchMode.ARMED_TOKEN_RECOVERY,
                tunnelInterface = "shuriko0",
                exitEndpoint = exitEp,
                lanBypass = true,
                controlPlaneEndpoints = listOf(cpEp),
                agentEndpoints = listOf(agentEp),
                appUid = 0,
            ),
        )
        val blackholeRules = DesktopKillSwitchRules.renderLinuxNftables(
            KillSwitchPolicy(
                mode = KillSwitchMode.ARMED_BLACKHOLE,
                tunnelInterface = "shuriko0",
                lanBypass = true,
                appUid = 0,
            ),
        )
        val disarmRules = DesktopKillSwitchRules.renderLinuxNftables(
            KillSwitchPolicy(mode = KillSwitchMode.DISARMED),
        )

        val workDir = java.nio.file.Files.createTempDirectory("shuriko-nft-test").toFile()
        try {
            java.io.File(workDir, "active.nft").writeText(activeRules, StandardCharsets.UTF_8)
            java.io.File(workDir, "recovery.nft").writeText(recoveryRules, StandardCharsets.UTF_8)
            java.io.File(workDir, "blackhole.nft").writeText(blackholeRules, StandardCharsets.UTF_8)
            java.io.File(workDir, "disarm.nft").writeText(disarmRules, StandardCharsets.UTF_8)
            val probePy = java.io.File(workDir, "ks_probe.py")
            probePy.writeText(
                """
                import json, socket, subprocess, sys

                def tx_packets() -> int:
                    out = subprocess.check_output(['ip', '-j', '-s', 'link', 'show', 'dev', 'eth0'], text=True)
                    return int(json.loads(out)[0]['stats64']['tx']['packets'])

                family = socket.AF_INET6 if sys.argv[1] == 'v6' else socket.AF_INET
                proto = socket.SOCK_DGRAM if sys.argv[2] == 'udp' else socket.SOCK_STREAM
                ip = sys.argv[3]
                port = int(sys.argv[4])
                expected = sys.argv[5] # 'BLOCK' or 'ALLOW'

                before = tx_packets()
                s = socket.socket(family, proto)
                s.settimeout(0.15)
                try:
                    if proto == socket.SOCK_DGRAM:
                        s.sendto(b'probe', (ip, port))
                    else:
                        s.connect((ip, port))
                except OSError:
                    pass
                finally:
                    s.close()
                after = tx_packets()
                leaked = after - before

                actual = 'ALLOW' if leaked > 0 else 'BLOCK'
                if actual != expected:
                    print(f'FAIL {sys.argv[1]} {sys.argv[2]} {ip}:{port}: expected={expected} actual={actual} (eth0 tx_delta={leaked})', file=sys.stderr)
                    sys.exit(1)
                print(f'OK {sys.argv[1]} {sys.argv[2]} {ip}:{port} -> {actual} (eth0 tx_delta={leaked})')
                """.trimIndent(),
                StandardCharsets.UTF_8,
            )

            val dir = workDir.absolutePath
            val script = """
                ip link set lo up
                ip link add shuriko0 type dummy
                ip addr add 10.8.0.2/32 dev shuriko0
                ip link set shuriko0 up

                ip link add eth0 type dummy
                ip addr add 198.51.100.2/24 dev eth0
                ip -6 addr add 2001:db8::2/64 dev eth0 nodad
                ip link set eth0 up
                ip route add default via 198.51.100.1 dev eth0 onlink
                ip -6 route add default dev eth0

                # --- Phase 1: ARMED_TUNNEL_ACTIVE ---
                nft -f "$dir/active.nft"
                python3 "$dir/ks_probe.py" v4 udp 1.1.1.1 53 BLOCK
                python3 "$dir/ks_probe.py" v4 tcp 1.1.1.1 53 BLOCK
                python3 "$dir/ks_probe.py" v4 tcp 1.1.1.1 853 BLOCK
                python3 "$dir/ks_probe.py" v4 udp 192.168.1.1 53 BLOCK
                python3 "$dir/ks_probe.py" v6 udp fd00:dead::1 53 BLOCK
                python3 "$dir/ks_probe.py" v6 udp 2606:4700:4700::1111 53 BLOCK
                python3 "$dir/ks_probe.py" v4 tcp 93.184.216.34 443 BLOCK
                python3 "$dir/ks_probe.py" v6 tcp 2001:db8::99 443 BLOCK
                python3 "$dir/ks_probe.py" v4 tcp 203.0.113.50 8443 BLOCK
                python3 "$dir/ks_probe.py" v4 udp 198.51.100.10 51820 ALLOW

                # --- Phase 2: ARMED_TOKEN_RECOVERY (expired spares!) ---
                nft -f "$dir/recovery.nft"
                python3 "$dir/ks_probe.py" v4 tcp 203.0.113.50 8443 ALLOW
                python3 "$dir/ks_probe.py" v4 tcp 198.51.100.10 3001 ALLOW
                python3 "$dir/ks_probe.py" v4 tcp 203.0.113.50 80 BLOCK
                python3 "$dir/ks_probe.py" v4 udp 1.1.1.1 53 BLOCK
                python3 "$dir/ks_probe.py" v4 tcp 1.1.1.1 53 BLOCK
                python3 "$dir/ks_probe.py" v4 tcp 1.1.1.1 853 BLOCK
                python3 "$dir/ks_probe.py" v4 udp 192.168.1.1 53 BLOCK
                python3 "$dir/ks_probe.py" v6 udp 2606:4700:4700::1111 53 BLOCK
                python3 "$dir/ks_probe.py" v4 tcp 93.184.216.34 443 BLOCK
                python3 "$dir/ks_probe.py" v6 tcp 2001:db8::99 443 BLOCK

                # --- Phase 3: ARMED_BLACKHOLE ---
                nft -f "$dir/blackhole.nft"
                python3 "$dir/ks_probe.py" v4 tcp 203.0.113.50 8443 BLOCK
                python3 "$dir/ks_probe.py" v4 tcp 198.51.100.10 3001 BLOCK
                python3 "$dir/ks_probe.py" v4 udp 198.51.100.10 51820 BLOCK
                python3 "$dir/ks_probe.py" v4 udp 1.1.1.1 53 BLOCK
                python3 "$dir/ks_probe.py" v4 tcp 93.184.216.34 443 BLOCK

                # --- Phase 4: DISARMED ---
                nft -f "$dir/disarm.nft"
                if nft list tables | grep -q shuriko_killswitch; then
                    echo "FAIL: shuriko_killswitch table still exists after DISARMED" >&2
                    exit 1
                fi
                python3 "$dir/ks_probe.py" v4 udp 1.1.1.1 53 ALLOW
                echo "ALL_KERNEL_NFTABLES_LEAK_CHECKS_PASSED"
            """.trimIndent()

            val result = runInNetns(script)
            assertEquals(
                0,
                result.exitCode,
                "Linux kernel nftables leak test failed:\nSTDOUT:\n${result.stdout}\nSTDERR:\n${result.stderr}",
            )
            assertTrue(
                result.stdout.contains("ALL_KERNEL_NFTABLES_LEAK_CHECKS_PASSED"),
                "Unexpected output:\n${result.stdout}",
            )
        } finally {
            workDir.deleteRecursively()
        }
    }
}
