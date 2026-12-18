package dev.shuriko.vpn.desktop.app.model

import dev.shuriko.vpn.protocol.ProtocolPreference
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class DesktopSettingsModelsTest {

    @Test
    fun dnsDefaultsToShurikoPrivateUnboundAndModesParseCorrectly() {
        assertEquals(DesktopDnsServerOption.NODE_UNBOUND, DesktopDnsServerOption.fromKey(null))
        assertEquals("", DesktopDnsServerOption.NODE_UNBOUND.dnsValue)
        assertEquals(DesktopDnsServerOption.NODE_UNBOUND, DesktopDnsServerOption.fromDnsValue(""))
        assertEquals(DesktopDnsServerOption.CLOUDFLARE, DesktopDnsServerOption.fromDnsValue("1.1.1.1, 1.0.0.1"))

        assertEquals(DesktopHomeViewMode.MAP, DesktopHomeViewMode.fromKey(null))
        assertEquals(DesktopHomeViewMode.SIMPLE, DesktopHomeViewMode.fromKey("simple"))
    }

    @Test
    fun parsesThemeProtocolLocalNetworkAndDnsOptionsWithFallbacks() {
        assertEquals(DesktopThemeMode.SYSTEM, DesktopThemeMode.fromKey(null))
        assertEquals(DesktopThemeMode.DARK, DesktopThemeMode.fromKey("dark"))
        assertEquals(DesktopThemeMode.LIGHT, DesktopThemeMode.fromKey("light"))
        assertEquals(DesktopThemeMode.SYSTEM, DesktopThemeMode.fromKey("unknown"))

        assertEquals(DesktopVpnProtocolOption.AUTOMATIC, DesktopVpnProtocolOption.fromKey("bogus"))
        // VLESS can be loaded from storage (for backend compatibility) but is hidden from UI
        assertEquals(DesktopVpnProtocolOption.VLESS, DesktopVpnProtocolOption.fromKey("vless"))
        assertEquals(DesktopVpnProtocolOption.HYSTERIA2, DesktopVpnProtocolOption.fromKey("hysteria2"))
        // AUTOMATIC and WIREGUARD are enabled; VLESS and HYSTERIA2 are shown disabled as unstable
        assertEquals(
            listOf(DesktopVpnProtocolOption.AUTOMATIC, DesktopVpnProtocolOption.WIREGUARD),
            DesktopVpnProtocolOption.enabledEntries(),
        )
        assertTrue(DesktopVpnProtocolOption.WIREGUARD.enabled)
        assertFalse(DesktopVpnProtocolOption.VLESS.enabled)
        assertFalse(DesktopVpnProtocolOption.HYSTERIA2.enabled)
        assertEquals(ProtocolPreference.AUTO, DesktopVpnProtocolOption.AUTOMATIC.toProtocolPreference())
        assertEquals(ProtocolPreference.WIREGUARD, DesktopVpnProtocolOption.WIREGUARD.toProtocolPreference())
        // VLESS enum still exists for protocol conversion even though disabled in UI
        assertEquals(ProtocolPreference.VLESS, DesktopVpnProtocolOption.VLESS.toProtocolPreference())
        assertEquals(ProtocolPreference.HYSTERIA2, DesktopVpnProtocolOption.HYSTERIA2.toProtocolPreference())

        assertEquals(DesktopLocalNetworkOption.REACHABLE, DesktopLocalNetworkOption.fromKey(null))
        assertTrue(DesktopLocalNetworkOption.REACHABLE.lanBypassEnabled)
        assertEquals(DesktopLocalNetworkOption.BLOCK, DesktopLocalNetworkOption.fromKey("block"))
        assertFalse(DesktopLocalNetworkOption.BLOCK.lanBypassEnabled)

        assertEquals(DesktopDnsServerOption.QUAD9, DesktopDnsServerOption.fromKey("quad9"))
        assertEquals(DesktopDnsServerOption.GOOGLE, DesktopDnsServerOption.fromDnsValue("8.8.8.8, 8.8.4.4"))
        assertEquals(DesktopDnsServerOption.CLOUDFLARE_FAMILY, DesktopDnsServerOption.fromDnsValue("1.1.1.3"))
        assertEquals(DesktopDnsServerOption.NODE_UNBOUND, DesktopDnsServerOption.fromDnsValue("203.0.113.53"))
    }
}
