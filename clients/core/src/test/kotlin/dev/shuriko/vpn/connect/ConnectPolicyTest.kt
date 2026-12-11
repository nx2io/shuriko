package dev.shuriko.vpn.connect

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ConnectPolicyTest {
    private val now = 1_700_000_000_000L

    @Test
    fun defaultSessionWindowIsSixHoursAndFreeMonthlyQuotaIsTwoGigabytes() {
        assertEquals(21_600L, DEFAULT_SESSION_SECONDS)
        assertEquals(2L * 1024L * 1024L * 1024L, FREE_MONTHLY_QUOTA_BYTES)
    }

    @Test
    fun freeUserWithoutATokenRefreshesDirectly() {
        assertEquals(ConnectStep.REFRESH_FREE, connectStep(ConnectInput("free", null, now)))
    }

    @Test
    fun freeUserWithExceededQuotaIsBlockedWithUpgradePrompt() {
        assertEquals(
            ConnectStep.QUOTA_EXCEEDED,
            connectStep(ConnectInput("free", now + 2 * 60 * 60 * 1000, now, quotaExceeded = true)),
        )
    }

    @Test
    fun freeUserInsideTheWindowConnectsDirectly() {
        val step = connectStep(ConnectInput("free", now + 2 * 60 * 60 * 1000, now))
        assertEquals(ConnectStep.CONNECT, step)
    }

    @Test
    fun freeUserIsWarnedFifteenMinutesBeforeExpiry() {
        val step = connectStep(ConnectInput("free", now + 10 * 60 * 1000, now))
        assertEquals(ConnectStep.WARN_SOON, step)
    }

    @Test
    fun paidUserRefreshesDirectlyWhenTokenMissingOrExpiring() {
        assertEquals(ConnectStep.REFRESH_PAID, connectStep(ConnectInput("paid", null, now)))
        assertEquals(ConnectStep.CONNECT, connectStep(ConnectInput("paid", now + 2 * 60 * 60 * 1000, now)))
        assertEquals(ConnectStep.REFRESH_PAID, connectStep(ConnectInput("paid", now + 10 * 60 * 1000, now)))
    }

    @Test
    fun killSwitchHoldsTheTunnelUntilTheUserOrTheTokenEndsIt() {
        assertFalse(shouldTearDown(userDisconnect = false, tokenExpired = false, killSwitch = true))
        assertTrue(shouldTearDown(userDisconnect = true, tokenExpired = false, killSwitch = true))
        assertTrue(shouldTearDown(userDisconnect = false, tokenExpired = true, killSwitch = true))
        assertTrue(shouldTearDown(userDisconnect = false, tokenExpired = false, killSwitch = false))
    }

    @Test
    fun x25519KeyPairDerivesRfc7748PublicKeyAndRoundTrips() {
        // RFC 7748 Section 6.1 scalar for base point 9:
        // a = 77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a
        // X25519(a, 9) = 8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a
        val scalarHex = "77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a"
        val expectedPubHex = "8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a"
        val scalarBytes = ByteArray(32) { i -> scalarHex.substring(i * 2, i * 2 + 2).toInt(16).toByte() }
        val privB64 = java.util.Base64.getEncoder().encodeToString(scalarBytes)
        val pair = WgKeyPair.fromPrivateKeyBase64(privB64)
        val actualPubHex = java.util.Base64.getDecoder().decode(pair.publicKeyBase64)
            .joinToString("") { "%02x".format(it) }
        assertEquals(expectedPubHex, actualPubHex)
    }

    @Test
    fun multiplatformWireGuardConfigOmitsAndroidAppFiltersOnDesktopAndIos() {
        val androidConf = buildMultiplatformWireGuardConfig(
            privateKey = "priv",
            address = "10.66.0.2/32",
            dns = "1.1.1.1",
            peerPublicKey = "pub",
            endpoint = "198.51.100.1:51820",
            targetOs = TargetOs.ANDROID,
            excludedApplications = setOf("com.example.browser"),
        )
        assertTrue(androidConf.contains("ExcludedApplications = com.example.browser"))

        for (os in listOf(TargetOs.WINDOWS, TargetOs.LINUX, TargetOs.MACOS, TargetOs.IOS)) {
            val conf = buildMultiplatformWireGuardConfig(
                privateKey = "priv",
                address = "10.66.0.2/32",
                dns = "1.1.1.1",
                peerPublicKey = "pub",
                endpoint = "198.51.100.1:51820",
                targetOs = os,
                excludedApplications = setOf("com.example.browser"),
            )
            assertFalse(conf.contains("ExcludedApplications"))
            assertFalse(conf.contains("IncludedApplications"))
            assertTrue(conf.contains("[Interface]"))
            assertTrue(conf.contains("[Peer]"))
        }
    }

    @Test
    fun desktopWgCliDriverExecutesLinuxWindowsAndMacosCommandsAndParsesTransfer() {
        val executed = mutableListOf<List<String>>()
        val linuxDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            os = TargetOs.LINUX,
            commandRunner = { cmd ->
                executed += cmd
                if (cmd.contains("transfer")) {
                    DesktopWgCliDriver.CommandOutput(0, "peerPubKey1\t1048576\t524288\n", "")
                } else {
                    DesktopWgCliDriver.CommandOutput(0, "", "")
                }
            },
        )
        assertTrue(linuxDriver.start("[Interface]\nPrivateKey = test\n"))
        assertEquals(1048576L to 524288L, linuxDriver.trafficTotals())
        linuxDriver.stop()
        assertTrue(executed.any { it.contains("wg-quick") && it.contains("up") })
        assertTrue(executed.any { it.contains("wg-quick") && it.contains("down") })

        val macExecuted = mutableListOf<List<String>>()
        val macDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            os = TargetOs.MACOS,
            commandRunner = { cmd ->
                macExecuted += cmd
                DesktopWgCliDriver.CommandOutput(0, "", "")
            },
        )
        assertTrue(macDriver.start("[Interface]\nPrivateKey = test\n"))
        macDriver.stop()
        assertTrue(macExecuted.any { it.any { arg -> arg.endsWith("wg-quick") } && it.contains("up") })
        assertTrue(macExecuted.any { it.any { arg -> arg.endsWith("wg-quick") } && it.contains("down") })

        val winExecuted = mutableListOf<List<String>>()
        val winDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            os = TargetOs.WINDOWS,
            commandRunner = { cmd ->
                winExecuted += cmd
                DesktopWgCliDriver.CommandOutput(0, "", "")
            },
        )
        assertTrue(winDriver.start("[Interface]\nPrivateKey = test\n"))
        assertTrue(winDriver.stop())
        assertTrue(winExecuted.any { it.any { arg -> arg.endsWith("wireguard.exe", ignoreCase = true) } && it.contains("/installtunnelservice") })
        assertTrue(winExecuted.any { it.any { arg -> arg.endsWith("wireguard.exe", ignoreCase = true) } && it.contains("/uninstalltunnelservice") })
    }

    @Test
    fun desktopWgCliDriverUsesPrivilegedStopFallbacksAndCleansOrphans() {
        var linuxUp = false
        val linuxCmds = mutableListOf<List<String>>()
        val linuxDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            os = TargetOs.LINUX,
            commandRunner = { cmd ->
                linuxCmds += cmd
                when {
                    cmd.firstOrNull() == "pkexec" && cmd.contains("up") -> {
                        linuxUp = true
                        DesktopWgCliDriver.CommandOutput(0, "", "")
                    }
                    cmd.firstOrNull() == "wg-quick" && cmd.contains("down") -> {
                        DesktopWgCliDriver.CommandOutput(1, "", "Operation not permitted")
                    }
                    cmd.firstOrNull() == "pkexec" && cmd.contains("down") -> {
                        linuxUp = false
                        DesktopWgCliDriver.CommandOutput(0, "", "")
                    }
                    else -> DesktopWgCliDriver.CommandOutput(1, "", "")
                }
            },
            linuxInterfaceExists = { linuxUp },
        )

        assertTrue(linuxDriver.start("[Interface]\nPrivateKey = test\n"))
        assertEquals(true, linuxDriver.isTunnelActive())
        assertTrue(linuxDriver.stop())
        assertEquals(false, linuxDriver.isTunnelActive())
        assertTrue(linuxCmds.any { it.firstOrNull() == "pkexec" && it.contains("down") })

        // Simulate orphaned interface from prior crash
        linuxUp = true
        assertTrue(linuxDriver.cleanupOrphanedTunnel())
        assertEquals(false, linuxDriver.isTunnelActive())

        // Simulate user cancelling pkexec while interface stays up -> stop() returns false
        linuxUp = true
        val failingStopDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            os = TargetOs.LINUX,
            commandRunner = { DesktopWgCliDriver.CommandOutput(126, "", "dismissed") },
            linuxInterfaceExists = { linuxUp },
        )
        assertFalse(failingStopDriver.stop())

        // macOS stop falls back to osascript when direct wg-quick down fails
        var macUp = true
        val macCmds = mutableListOf<List<String>>()
        val macDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            os = TargetOs.MACOS,
            commandRunner = { cmd ->
                macCmds += cmd
                when {
                    cmd.firstOrNull() == "osascript" -> {
                        macUp = false
                        DesktopWgCliDriver.CommandOutput(0, "", "")
                    }
                    cmd.contains("show") -> {
                        if (macUp) {
                            DesktopWgCliDriver.CommandOutput(0, "interface: shuriko0", "")
                        } else {
                            DesktopWgCliDriver.CommandOutput(1, "", "No such device")
                        }
                    }
                    else -> DesktopWgCliDriver.CommandOutput(1, "", "Operation not permitted")
                }
            },
        )
        assertTrue(macDriver.stop())
        assertTrue(macCmds.any { it.firstOrNull() == "osascript" })

        // Windows start & stop fall back to elevated PowerShell (Start-Process -Verb RunAs) when direct wireguard.exe fails
        var winUp = false
        val winCmds = mutableListOf<List<String>>()
        val winElevatedDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            os = TargetOs.WINDOWS,
            commandRunner = { cmd ->
                winCmds += cmd
                when {
                    cmd.firstOrNull() == "powershell.exe" && cmd.any { it.contains("/installtunnelservice") && it.contains("-Verb RunAs") } -> {
                        winUp = true
                        DesktopWgCliDriver.CommandOutput(0, "", "")
                    }
                    cmd.firstOrNull() == "powershell.exe" && cmd.any { it.contains("/uninstalltunnelservice") && it.contains("-Verb RunAs") } -> {
                        winUp = false
                        DesktopWgCliDriver.CommandOutput(0, "", "")
                    }
                    cmd.contains("show") -> {
                        if (winUp) {
                            DesktopWgCliDriver.CommandOutput(0, "interface: shuriko0", "")
                        } else {
                            DesktopWgCliDriver.CommandOutput(1, "", "Access is denied")
                        }
                    }
                    else -> DesktopWgCliDriver.CommandOutput(1, "", "Access is denied")
                }
            },
        )
        assertTrue(winElevatedDriver.start("[Interface]\nPrivateKey = test\n"))
        assertTrue(winElevatedDriver.stop())
        assertTrue(winCmds.any { it.firstOrNull() == "powershell.exe" && it.any { arg -> arg.contains("/installtunnelservice") } })
        assertTrue(winCmds.any { it.firstOrNull() == "powershell.exe" && it.any { arg -> arg.contains("/uninstalltunnelservice") } })

        // Unprivileged Windows traffic fallback via Get-NetAdapterStatistics when wg.exe show is denied
        val winTrafficDriver = DesktopWgCliDriver(
            interfaceName = "shuriko0",
            os = TargetOs.WINDOWS,
            commandRunner = { cmd ->
                if (cmd.firstOrNull() == "powershell.exe" && cmd.any { it.contains("Get-NetAdapterStatistics") }) {
                    DesktopWgCliDriver.CommandOutput(0, "9876543 1234567\r\n", "")
                } else {
                    DesktopWgCliDriver.CommandOutput(1, "", "Access is denied")
                }
            },
        )
        assertEquals(9876543L to 1234567L, winTrafficDriver.trafficTotals())

        // Unprivileged macOS traffic fallback via netstat -ibn when wg show is denied
        val macTrafficDriver = DesktopWgCliDriver(
            interfaceName = "utun4",
            os = TargetOs.MACOS,
            commandRunner = { cmd ->
                if (cmd.firstOrNull() == "netstat") {
                    val sample = """
                        Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll
                        utun4      1420  <Link#18>                          412     0     524288      310     0     262144     0
                        utun4      1420  10.66.0.2     10.66.0.2            412     -     524288      310     -     262144     -
                    """.trimIndent()
                    DesktopWgCliDriver.CommandOutput(0, sample, "")
                } else {
                    DesktopWgCliDriver.CommandOutput(1, "", "Operation not permitted")
                }
            },
        )
        assertEquals(524288L to 262144L, macTrafficDriver.trafficTotals())
    }

    @Test
    fun stripeBillingParserExtractsCheckoutSessionEntitlementQuotaAndDynamicPlans() {
        val session = StripeBillingParser.parseCheckoutSession(
            """{"sessionId":"cs_test_123","checkoutUrl":"https://checkout.stripe.com/c/pay/cs_test_123"}""",
        )
        assertEquals("cs_test_123", session?.sessionId)
        assertEquals("https://checkout.stripe.com/c/pay/cs_test_123", session?.checkoutUrl)

        val status = StripeBillingParser.parseEntitlementStatus(
            """{"plan":"free","accessExpiresAt":null,"quota":{"month":"2026-10","usedBytes":1073741824,"limitBytes":2147483648,"remainingBytes":1073741824,"resetsAt":1793491200000,"exceeded":false}}""",
        )
        assertEquals(false, status?.isPaid)
        assertEquals("2026-10", status?.quota?.month)
        assertEquals(1073741824L, status?.quota?.usedBytes)
        assertEquals(false, status?.quota?.exceeded)

        val catalog = StripeBillingParser.parseBillingPlans(
            """{"available":true,"discountPercent":40,"freeMonthlyQuotaBytes":2147483648,"plans":[{"id":"price_m","interval":"month","unitAmount":500,"currency":"usd","formattedPrice":"$5.00"},{"id":"price_y","interval":"year","unitAmount":3600,"currency":"usd","formattedPrice":"$36.00","equivalentMonthlyFormatted":"$3.00"}]}""",
        )
        assertTrue(catalog.available)
        assertEquals(40, catalog.discountPercent)
        assertEquals("$5.00", catalog.monthly?.formattedPrice)
        assertEquals("$36.00", catalog.yearly?.formattedPrice)
        assertEquals("$3.00", catalog.yearly?.equivalentMonthlyFormatted)
    }

    @Test
    fun autoServerSelectionPrioritizesLoadOverLatencyAndUsesLatencyForCloseLoads() {
        // Low load (15%) with moderate ping (60ms) vs high load (50%) with ultra-low ping (15ms)
        val lowLoadCandidate = AutoServerCandidate(
            server = "us-dal-01",
            id = "us-dal-01",
            load = 15,
            pingMs = 60,
            freeTier = true,
        )
        val highLoadLowPingCandidate = AutoServerCandidate(
            server = "de-fra-01",
            id = "de-fra-01",
            load = 50,
            pingMs = 15,
            freeTier = true,
        )

        val lowLoadScore = computeServerAutoScore(lowLoadCandidate.load, lowLoadCandidate.pingMs)
        val highLoadScore = computeServerAutoScore(highLoadLowPingCandidate.load, highLoadLowPingCandidate.pingMs)
        assertTrue(lowLoadScore < highLoadScore, "Expected lower load node to have a better (lower) score")

        val chosen = selectOptimalServer(listOf(highLoadLowPingCandidate, lowLoadCandidate), plan = "free")
        assertEquals("us-dal-01", chosen)

        // When loads are equal (20%), lower latency wins
        val fastPingSameLoad = AutoServerCandidate(
            server = "us-nyc-01",
            id = "us-nyc-01",
            load = 20,
            pingMs = 25,
            freeTier = true,
        )
        val slowPingSameLoad = AutoServerCandidate(
            server = "us-lax-01",
            id = "us-lax-01",
            load = 20,
            pingMs = 140,
            freeTier = true,
        )
        assertEquals(
            "us-nyc-01",
            selectOptimalServer(listOf(slowPingSameLoad, fastPingSameLoad), plan = "free"),
        )

        // Free tier filters out Pro-only servers when free-tier nodes exist
        val proUltraLowLoad = AutoServerCandidate(
            server = "ch-zrh-pro",
            id = "ch-zrh-pro",
            load = 2,
            pingMs = 10,
            freeTier = false,
        )
        assertEquals(
            "us-nyc-01",
            selectOptimalServer(listOf(proUltraLowLoad, fastPingSameLoad), plan = "free"),
        )
        assertEquals(
            "ch-zrh-pro",
            selectOptimalServer(listOf(proUltraLowLoad, fastPingSameLoad), plan = "paid"),
        )
    }
}

