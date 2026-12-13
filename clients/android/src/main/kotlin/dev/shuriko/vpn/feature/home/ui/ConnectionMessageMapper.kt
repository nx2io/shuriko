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
        else -> rawGuide?.takeIf { it.isNotBlank() }
    }
}

@Composable
internal fun localizedFailureHint(connection: ConnectionState): String? {
    if (connection.phase != ConnectionPhase.ERROR) return connection.failureHint
    return when (connection.failureReason) {
        ConnectionFailureReason.QUOTA_EXCEEDED -> stringResource(R.string.connect_hint_quota_exceeded)
        ConnectionFailureReason.VPN_SERVER_UNREACHABLE -> stringResource(R.string.connect_hint_server_unreachable)
        ConnectionFailureReason.CONTROL_SERVER_UNREACHABLE -> {
            val raw = connection.failureHint.orEmpty()
            when {
                raw.startsWith("token request failed") -> stringResource(R.string.connect_hint_token_request_failed)
                raw.startsWith("network or firewall blocked") -> stringResource(R.string.connect_hint_network_firewall)
                else -> stringResource(R.string.connect_hint_server_unreachable)
            }
        }
        ConnectionFailureReason.TOKEN_EXPIRED -> stringResource(R.string.connect_hint_token_expired)
        ConnectionFailureReason.TUNNEL_START_FAILED -> stringResource(R.string.connect_hint_tunnel_failed)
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
            ConnectionFailureReason.VPN_SERVER_UNREACHABLE -> stringResource(R.string.home_msg_server_unreachable_error)
            ConnectionFailureReason.CONTROL_SERVER_UNREACHABLE -> {
                if (raw.startsWith("Could not obtain a connection token")) {
                    stringResource(R.string.home_msg_token_request_failed)
                } else {
                    stringResource(R.string.home_msg_control_unreachable_error)
                }
            }
            ConnectionFailureReason.TOKEN_EXPIRED -> stringResource(R.string.home_msg_token_expired_error)
            ConnectionFailureReason.TUNNEL_START_FAILED -> stringResource(R.string.home_msg_tunnel_failed_error)
            ConnectionFailureReason.TUNNEL_STALE -> stringResource(R.string.home_msg_tunnel_stale_error)
            else -> when {
                raw.startsWith("Could not start the VPN tunnel") -> stringResource(R.string.home_msg_tunnel_start_generic_error)
                raw.startsWith("Could not prepare the connection") -> stringResource(R.string.home_msg_prepare_failed_error)
                raw.startsWith("Session expired, but could not stop") -> stringResource(R.string.home_msg_session_expired_stop_failed)
                raw.startsWith("Could not stop the VPN tunnel") -> stringResource(R.string.home_msg_disconnect_failed)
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
