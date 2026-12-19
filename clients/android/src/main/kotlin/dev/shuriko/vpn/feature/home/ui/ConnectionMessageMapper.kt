package dev.shuriko.vpn.feature.home.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.tunnel.ConnectionFailureReason
import dev.shuriko.vpn.core.tunnel.ConnectionPhase
import dev.shuriko.vpn.core.tunnel.ConnectionState

@Composable
internal fun localizedTroubleshootingGuide(connection: ConnectionState): String? {
    if (connection.phase != ConnectionPhase.ERROR) return null
    val rawGuide = connection.troubleshootingGuide
    return when (connection.failureReason) {
        ConnectionFailureReason.QUOTA_EXCEEDED -> stringResource(R.string.home_troubleshoot_quota_exceeded)
        else -> when {
            rawGuide.isNullOrBlank() -> null
            rawGuide.startsWith("Your encrypted session token is ready") ->
                stringResource(R.string.home_troubleshoot_session_token_ready)
            else -> rawGuide
        }
    }
}

@Composable
internal fun localizedFailureHint(connection: ConnectionState): String? {
    if (connection.phase != ConnectionPhase.ERROR) return connection.failureHint
    val raw = connection.failureHint.orEmpty()
    return when (connection.failureReason) {
        ConnectionFailureReason.QUOTA_EXCEEDED -> stringResource(R.string.connect_hint_quota_exceeded)
        ConnectionFailureReason.VPN_SERVER_UNREACHABLE -> when {
            raw.startsWith("insecure endpoint") -> stringResource(R.string.connect_hint_insecure_endpoint)
            raw.startsWith("protocol unavailable") -> stringResource(R.string.connect_hint_protocol_unavailable)
            raw.startsWith("all protocols failed") -> stringResource(R.string.connect_hint_all_protocols_failed)
            raw.startsWith("server busy") -> stringResource(R.string.connect_hint_server_busy)
            else -> stringResource(R.string.connect_hint_server_unreachable)
        }
        ConnectionFailureReason.CONTROL_SERVER_UNREACHABLE -> when {
            raw.startsWith("token request failed") -> stringResource(R.string.connect_hint_token_request_failed)
            raw.startsWith("network or firewall blocked") -> stringResource(R.string.connect_hint_network_firewall)
            else -> stringResource(R.string.connect_hint_server_unreachable)
        }
        ConnectionFailureReason.TOKEN_EXPIRED -> stringResource(R.string.connect_hint_token_expired)
        ConnectionFailureReason.TUNNEL_START_FAILED -> when {
            raw.startsWith("server switch failed") -> stringResource(R.string.connect_hint_server_switch_failed)
            raw.contains("blocked · falling back") -> {
                val protocol = raw.substringBefore(" blocked · falling back").trim()
                if (protocol.isNotEmpty()) {
                    stringResource(R.string.connect_hint_protocol_blocked, protocol)
                } else {
                    stringResource(R.string.connect_hint_tunnel_failed)
                }
            }
            else -> stringResource(R.string.connect_hint_tunnel_failed)
        }
        ConnectionFailureReason.TUNNEL_STALE -> stringResource(R.string.connect_hint_tunnel_stale)
        else -> connection.failureHint
    }
}

@Composable
internal fun localizedConnectionMessage(connection: ConnectionState): String {
    val raw = connection.message
    if (connection.phase == ConnectionPhase.ERROR) {
        return when (connection.failureReason) {
            ConnectionFailureReason.QUOTA_EXCEEDED -> stringResource(R.string.home_msg_quota_exceeded_error)
            ConnectionFailureReason.VPN_SERVER_UNREACHABLE -> when {
                raw.startsWith("Your session token is active, but") ->
                    stringResource(R.string.home_msg_session_active_server_unreachable)
                raw.startsWith("Refusing insecure VPN server endpoint") ->
                    stringResource(R.string.home_msg_insecure_endpoint)
                raw.startsWith("The selected VPN protocol is currently unavailable") ->
                    stringResource(R.string.home_msg_protocol_unavailable)
                raw.startsWith("Could not connect with any available protocol") ->
                    stringResource(R.string.home_msg_all_protocols_failed)
                raw.contains("refused the session handshake") -> {
                    val code = Regex("""\(HTTP (\d+)\)""")
                        .find(raw)?.groupValues?.getOrNull(1)?.toIntOrNull()
                    if (code != null) {
                        stringResource(R.string.home_msg_handshake_refused, code)
                    } else {
                        stringResource(R.string.home_msg_server_unreachable_error)
                    }
                }
                else -> stringResource(R.string.home_msg_server_unreachable_error)
            }
            ConnectionFailureReason.CONTROL_SERVER_UNREACHABLE -> when {
                raw.startsWith("Could not obtain a fresh connection token") ->
                    stringResource(R.string.home_msg_fresh_token_request_failed)
                raw.startsWith("Could not obtain a connection token") ->
                    stringResource(R.string.home_msg_token_request_failed)
                else -> stringResource(R.string.home_msg_control_unreachable_error)
            }
            ConnectionFailureReason.TOKEN_EXPIRED -> stringResource(R.string.home_msg_token_expired_error)
            ConnectionFailureReason.TUNNEL_START_FAILED -> when {
                raw.startsWith("Could not start the VPN tunnel") ->
                    stringResource(R.string.home_msg_tunnel_start_generic_error)
                raw.contains("could not switch to the selected server") -> {
                    val protocol = raw.substringBefore(" could not switch to the selected server").trim()
                    stringResource(R.string.home_msg_protocol_server_switch_failed, protocol)
                }
                raw.contains("could not start the VPN tunnel") -> {
                    val protocol = raw.substringBefore(" could not start the VPN tunnel").trim()
                    stringResource(R.string.home_msg_protocol_tunnel_start_failed, protocol)
                }
                raw.contains("appears blocked on this network") -> {
                    val protocol = raw.substringBefore(" appears blocked on this network").trim()
                    stringResource(R.string.home_msg_protocol_blocked_fallback, protocol)
                }
                else -> stringResource(R.string.home_msg_tunnel_failed_error)
            }
            ConnectionFailureReason.TUNNEL_STALE -> stringResource(R.string.home_msg_tunnel_stale_error)
            else -> when {
                raw.startsWith("Could not start the VPN tunnel") ->
                    stringResource(R.string.home_msg_tunnel_start_generic_error)
                raw.startsWith("Could not prepare the connection") ->
                    stringResource(R.string.home_msg_prepare_failed_error)
                raw.startsWith("Session expired, but could not stop") ->
                    stringResource(R.string.home_msg_session_expired_stop_failed)
                raw.startsWith("Could not stop the VPN tunnel") ->
                    stringResource(R.string.home_msg_disconnect_failed)
                raw.startsWith("Could not switch VPN servers") ->
                    stringResource(R.string.home_msg_switch_servers_failed)
                raw.startsWith("Session expired. Tap Connect") ->
                    stringResource(R.string.home_msg_session_expired)
                raw.startsWith("Monthly free data limit reached. Disconnecting") ->
                    stringResource(R.string.home_msg_quota_limit_disconnecting)
                raw.startsWith("Monthly free data limit reached, but could not stop") ->
                    stringResource(R.string.home_msg_quota_limit_stop_failed)
                raw.startsWith("Monthly free data limit reached") ->
                    stringResource(R.string.home_msg_quota_limit_reached)
                else -> raw
            }
        }
    }
    return when {
        raw.startsWith("Waiting for VPN permission") -> stringResource(R.string.home_msg_waiting_permission)
        raw.startsWith("VPN permission denied") -> stringResource(R.string.home_msg_permission_denied)
        raw.startsWith("Preparing VPN connection") -> stringResource(R.string.home_msg_preparing_connection)
        raw.startsWith("Issuing anonymous session token") -> stringResource(R.string.home_msg_issuing_free_token)
        raw.startsWith("Renewing session token") -> stringResource(R.string.home_msg_renewing_session_token)
        raw.startsWith("Refreshing Pro session token") -> stringResource(R.string.home_msg_refreshing_pro_token)
        raw.startsWith("Renewing Pro session token") -> stringResource(R.string.home_msg_renewing_pro_token)
        raw.startsWith("Refreshing session token") -> stringResource(R.string.home_msg_refreshing_session_token)
        raw.startsWith("Switching VPN server") -> stringResource(R.string.home_msg_switching_server)
        raw.startsWith("Connecting to new server") -> stringResource(R.string.home_msg_connecting_new_server)
        raw.startsWith("Connecting via ") -> {
            val protocol = raw.removePrefix("Connecting via ").trimEnd('…').trim()
            stringResource(R.string.home_msg_connecting_via_protocol, protocol)
        }
        raw.startsWith("Reconnecting to ") -> {
            val serverName = raw.removePrefix("Reconnecting to ").trimEnd('…').trim()
            stringResource(R.string.home_msg_reconnecting_to_server, serverName)
        }
        raw.startsWith("Connecting to VPN") -> stringResource(R.string.home_msg_connecting_server)
        raw.startsWith("Starting VPN tunnel") -> stringResource(R.string.home_msg_starting_tunnel)
        raw.startsWith("Reconnecting VPN") -> stringResource(R.string.home_msg_reconnecting)
        raw.startsWith("VPN tunnel active") -> stringResource(R.string.home_msg_tunnel_active)
        raw.startsWith("Session expired. Disconnecting") -> stringResource(R.string.home_msg_session_expired_disconnecting)
        raw.startsWith("Session window expired") -> stringResource(R.string.home_msg_session_expired)
        raw.startsWith("Disconnecting VPN") -> stringResource(R.string.home_msg_disconnecting)
        raw.startsWith("VPN disconnected") -> stringResource(R.string.home_msg_disconnected)
        raw.startsWith("VPN tunnel stopped") -> stringResource(R.string.home_msg_tunnel_stopped)
        else -> raw
    }
}
