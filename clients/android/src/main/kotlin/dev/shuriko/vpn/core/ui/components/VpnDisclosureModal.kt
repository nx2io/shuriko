package dev.shuriko.vpn.core.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * Compact VPN Service & Zero-Log Agreement Modal with:
 * - Clean 16sp title with no leading logo icon.
 * - Summarized 12sp `VpnService` disclosure copy.
 * - Inline clickable "Terms of Use" and "Privacy Policy" links styled in the primary Crimson brand color.
 */
@Composable
fun ShurikoVpnDisclosureModal(
    visible: Boolean,
    legalBaseUrl: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    ShurikoAnimatedModal(
        visible = visible,
        onDismissRequest = onDismiss,
        title = stringResource(R.string.vpn_disclosure_title),
        actionsArrangement = Arrangement.spacedBy(dimens.sm, Alignment.End),
        content = {
            LegalAgreementText(
                legalBaseUrl = legalBaseUrl,
                leadingSummary = stringResource(R.string.vpn_disclosure_message),
                legalPrefix = stringResource(R.string.vpn_disclosure_legal_prefix),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary,
                modifier = Modifier.testTag("vpn_disclosure_message_text"),
            )
        },
        actions = {
            ShurikoModalActionButton(
                text = stringResource(R.string.vpn_disclosure_decline),
                onClick = onDismiss,
                style = ShurikoModalButtonStyle.OUTLINED,
                modifier = Modifier.testTag("vpn_disclosure_cancel_button"),
            )

            ShurikoModalActionButton(
                text = stringResource(R.string.vpn_disclosure_accept),
                onClick = onConfirm,
                style = ShurikoModalButtonStyle.PRIMARY,
                modifier = Modifier.testTag("vpn_disclosure_accept_button"),
            )
        },
    )
}
