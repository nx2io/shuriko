package dev.shuriko.vpn.protocol

import dev.shuriko.vpn.connect.KillSwitchProtocol
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class VpnProtocolTest {

    @Test
    fun fromWireNameResolvesAllProtocolsAndAliases() {
        assertEquals(VpnProtocol.WIREGUARD, VpnProtocol.fromWireName("wireguard"))
        assertEquals(VpnProtocol.WIREGUARD, VpnProtocol.fromWireName(" WG "))
        assertEquals(VpnProtocol.HYSTERIA2, VpnProtocol.fromWireName("hysteria2"))
        assertEquals(VpnProtocol.HYSTERIA2, VpnProtocol.fromWireName("hysteria_2"))
        assertEquals(VpnProtocol.HYSTERIA2, VpnProtocol.fromWireName("hy2"))
        assertEquals(VpnProtocol.VLESS, VpnProtocol.fromWireName("vless"))
        assertEquals(VpnProtocol.VLESS, VpnProtocol.fromWireName("VLESS_REALITY"))
        assertNull(VpnProtocol.fromWireName("openvpn"))
        assertNull(VpnProtocol.fromWireName(null))

        assertEquals(51820 to KillSwitchProtocol.UDP, VpnProtocol.WIREGUARD.defaultPort to VpnProtocol.WIREGUARD.transport)
        assertEquals(443 to KillSwitchProtocol.UDP, VpnProtocol.HYSTERIA2.defaultPort to VpnProtocol.HYSTERIA2.transport)
        assertEquals(443 to KillSwitchProtocol.TCP, VpnProtocol.VLESS.defaultPort to VpnProtocol.VLESS.transport)
    }

    @Test
    fun protocolPreferenceParsesWireNamesAndMapsForcedProtocols() {
        assertEquals(ProtocolPreference.AUTO, ProtocolPreference.fromWireName(null))
        assertEquals(ProtocolPreference.AUTO, ProtocolPreference.fromWireName("unknown"))
        assertEquals(ProtocolPreference.WIREGUARD, ProtocolPreference.fromWireName("wg"))
        assertEquals(ProtocolPreference.VLESS, ProtocolPreference.fromWireName("vless_reality"))
        assertEquals(ProtocolPreference.HYSTERIA2, ProtocolPreference.fromWireName("hy2"))

        assertNull(ProtocolPreference.AUTO.toForcedProtocolOrNull())
        assertEquals(VpnProtocol.WIREGUARD, ProtocolPreference.WIREGUARD.toForcedProtocolOrNull())
        assertEquals(VpnProtocol.VLESS, ProtocolPreference.VLESS.toForcedProtocolOrNull())
        assertEquals(VpnProtocol.HYSTERIA2, ProtocolPreference.HYSTERIA2.toForcedProtocolOrNull())
    }
}
