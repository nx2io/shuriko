package dev.shuriko.vpn.protocol

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ProtocolConfigBuilderTest {

    @Test
    fun `parses vless session assignment and builds engine start config json`() {
        val vlessAssignment = ProtocolConfigBuilder.parseSessionAssignment(
            """
            {
              "protocol": "vless",
              "uuid": "11111111-2222-3333-4444-555555555555",
              "flow": "xtls-rprx-vision",
              "endpoint": "203.0.113.10:443",
              "sni": "www.microsoft.com",
              "realityPublicKey": "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
              "shortId": "a1b2c3d4",
              "fingerprint": "chrome",
              "expiresAt": 1800000000,
              "sessionSecret": "secret-123456789012345678901234"
            }
            """.trimIndent(),
        )
        assertTrue(vlessAssignment is SessionAssignment.Vless)
        val engineJson = ProtocolConfigBuilder.buildEngineStartConfigJson(
            assignment = vlessAssignment,
            tunFd = 17,
            mobileMemoryMode = true,
        )
        assertTrue(engineJson.contains(""""protocol":"vless""""))
        assertTrue(engineJson.contains(""""tun_fd":17"""))
        assertTrue(engineJson.contains(""""mobile_memory_mode":true"""))
        assertTrue(engineJson.contains(""""flow":"xtls-rprx-vision""""))
        assertTrue(engineJson.contains(""""server_address":"203.0.113.10:443""""))
    }

    @Test
    fun `parses wireguard and hysteria2 assignments and builds engine start json`() {
        val wgAssignment = ProtocolConfigBuilder.parseSessionAssignment(
            """
            {
              "address": "10.8.0.2/32",
              "dns": "10.8.0.1, 1.1.1.1",
              "serverPublicKey": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
              "endpoint": "203.0.113.10:51820",
              "expiresAt": 1800000000
            }
            """.trimIndent(),
        ) as SessionAssignment.WireGuard
        assertEquals(VpnProtocol.WIREGUARD, wgAssignment.protocol)
        assertEquals(listOf("0.0.0.0/0", "::/0"), wgAssignment.allowedIps)
        assertEquals(25, wgAssignment.persistentKeepalive)
        assertNull(wgAssignment.sessionSecret)

        val wgJson = ProtocolConfigBuilder.buildEngineStartConfigJson(
            assignment = wgAssignment,
            tunFd = -1,
            tunName = "shuriko0",
            wgPrivateKey = "privKeyB64=",
        )
        assertTrue(wgJson.contains(""""protocol":"wireguard""""))
        assertTrue(wgJson.contains(""""private_key":"privKeyB64=""""))
        assertTrue(wgJson.contains(""""10.8.0.1""""))

        assertFailsWith<IllegalStateException> {
            ProtocolConfigBuilder.buildEngineStartConfigJson(
                assignment = wgAssignment,
                tunFd = -1,
                wgPrivateKey = null,
            )
        }

        val hy2Assignment = ProtocolConfigBuilder.parseSessionAssignment(
            """
            {
              "protocol": "hysteria2",
              "endpoint": "203.0.113.10:443",
              "auth": "sess:secret",
              "sni": "eu1.shuriko.dev",
              "certPinSha256": "sha256/pinvalue",
              "expiresAt": 1800000000,
              "sessionSecret": "secret"
            }
            """.trimIndent(),
        ) as SessionAssignment.Hysteria2
        val hy2Json = ProtocolConfigBuilder.buildEngineStartConfigJson(
            assignment = hy2Assignment,
            tunFd = 4,
            tunName = "",
        )
        assertTrue(hy2Json.contains(""""protocol":"hysteria2""""))
        assertTrue(hy2Json.contains(""""cert_pin_sha256":"sha256/pinvalue""""))
        assertFalse(hy2Json.contains(""""tun_name""""))
    }

    @Test
    fun `rejects missing required assignment fields`() {
        assertFailsWith<IllegalStateException> {
            ProtocolConfigBuilder.parseSessionAssignment("""{"protocol":"vless","endpoint":"1.2.3.4:443"}""")
        }
        assertFailsWith<IllegalStateException> {
            ProtocolConfigBuilder.parseSessionAssignment("""{"protocol":"hysteria2","endpoint":"1.2.3.4:443"}""")
        }
        assertFailsWith<IllegalStateException> {
            ProtocolConfigBuilder.parseSessionAssignment("""{"protocol":"wireguard","address":"10.8.0.2/32"}""")
        }
    }
}
