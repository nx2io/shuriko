package dev.shuriko.vpn.feature.settings.model

import dev.shuriko.vpn.protocol.ProtocolPreference
import kotlin.test.Test
import kotlin.test.assertEquals

class SettingsModelsTest {

    @Test
    fun vpnProtocolOptionMapsKeysAndProtocolPreferences() {
        assertEquals(VpnProtocolOption.AUTOMATIC, VpnProtocolOption.fromKey(null))
        assertEquals(VpnProtocolOption.AUTOMATIC, VpnProtocolOption.fromKey("stealth"))
        assertEquals(VpnProtocolOption.WIREGUARD, VpnProtocolOption.fromKey("wireguard"))
        assertEquals(VpnProtocolOption.VLESS, VpnProtocolOption.fromKey("vless"))
        assertEquals(VpnProtocolOption.HYSTERIA2, VpnProtocolOption.fromKey("hysteria2"))

        assertEquals(ProtocolPreference.AUTO, VpnProtocolOption.AUTOMATIC.toProtocolPreference())
        assertEquals(ProtocolPreference.WIREGUARD, VpnProtocolOption.WIREGUARD.toProtocolPreference())
        assertEquals(ProtocolPreference.VLESS, VpnProtocolOption.VLESS.toProtocolPreference())
        assertEquals(ProtocolPreference.HYSTERIA2, VpnProtocolOption.HYSTERIA2.toProtocolPreference())
    }

    @Test
    fun localNetworkDnsServerAndSplitTunnelingOptionsParseKeysWithSafeDefaults() {
        assertEquals(LocalNetworkOption.REACHABLE, LocalNetworkOption.fromKey(null))
        assertEquals(LocalNetworkOption.BLOCK, LocalNetworkOption.fromKey("block"))

        assertEquals(DnsServerOption.NODE_UNBOUND, DnsServerOption.fromKey(null))
        assertEquals("", DnsServerOption.NODE_UNBOUND.dnsValue)
        assertEquals(DnsServerOption.CLOUDFLARE, DnsServerOption.fromKey("cloudflare"))
        assertEquals(DnsServerOption.CLOUDFLARE_SHIELD, DnsServerOption.fromKey("cloudflare_shield"))
        assertEquals(DnsServerOption.CLOUDFLARE_FAMILY, DnsServerOption.fromKey("cloudflare_family"))
        assertEquals(DnsServerOption.GOOGLE, DnsServerOption.fromKey("google"))
        assertEquals(DnsServerOption.QUAD9, DnsServerOption.fromKey("quad9"))

        assertEquals(SplitTunnelingMode.DISABLED, SplitTunnelingMode.fromKey(null))
        assertEquals(SplitTunnelingMode.INCLUDE, SplitTunnelingMode.fromKey("include"))
        assertEquals(SplitTunnelingMode.EXCLUDE, SplitTunnelingMode.fromKey("exclude"))
    }
}
