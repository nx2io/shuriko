package dev.shuriko.vpn.desktop.feature.home.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopQuotaState
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.components.DesktopAnimatedModal
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopHankoSealBadge
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.format.formatQuotaBytes
import dev.shuriko.vpn.format.formatQuotaLimitGb
import dev.shuriko.vpn.format.formatUtcResetDate

/**
 * Quota Exceeded modal shown when the free 2 GB monthly cap is exhausted.
 */
@Composable
fun DesktopQuotaExceededModal(
    visible: Boolean,
    quota: DesktopQuotaState,
    onUpgradeToPro: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val limitStr = formatQuotaLimitGb(quota.limitBytes)
    val usedStr = formatQuotaBytes(quota.usedBytes)
    val resetDate = formatUtcResetDate(quota.resetsAtMs)

    DesktopAnimatedModal(
        visible = visible,
        onDismissRequest = onDismiss,
        maxWidth = 420.dp,
    ) {
        DesktopHankoSealBadge(glyph = "極", size = 44.dp)
        Spacer(Modifier.height(14.dp))
        Text(
            text = desktopString("quota_modal_title"),
            style = MaterialTheme.typography.headlineMedium,
            color = colors.textPrimary,
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = desktopString("quota_modal_message", limitStr),
            style = MaterialTheme.typography.bodyMedium,
            color = colors.textSecondary,
        )
        Spacer(Modifier.height(14.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(MaterialTheme.shapes.medium)
                .background(colors.surfaceLow)
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = desktopString("quota_modal_used_label"),
                    style = MaterialTheme.typography.labelLarge,
                    color = colors.textMuted,
                )
                Text(
                    text = "$usedStr / $limitStr",
                    style = MaterialTheme.typography.labelLarge,
                    color = colors.crimsonBright,
                )
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(colors.surfaceHigh),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(1f)
                        .height(6.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(colors.crimsonBright),
                )
            }
            Text(
                text = desktopString("quota_modal_reset_label", resetDate),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
            )
        }
        Spacer(Modifier.height(18.dp))
        DesktopActionButton(
            text = desktopString("quota_modal_upgrade_cta"),
            tier = DesktopButtonTier.HERO_PRIMARY,
            onClick = onUpgradeToPro,
            testTag = "quota_modal_upgrade_button",
        )
        Spacer(Modifier.height(6.dp))
        DesktopActionButton(
            text = desktopString("common_later"),
            tier = DesktopButtonTier.QUIET_TEXT,
            onClick = onDismiss,
            testTag = "quota_modal_later_button",
        )
    }
}
