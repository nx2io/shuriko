package dev.shuriko.vpn.desktop.core.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.connect.QUOTA_WARNING_RATIO
import dev.shuriko.vpn.desktop.app.model.DesktopQuotaState
import dev.shuriko.vpn.desktop.app.model.DesktopTelemetryState
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import dev.shuriko.vpn.format.formatBytesCompact
import dev.shuriko.vpn.format.formatQuotaBytes
import dev.shuriko.vpn.format.formatQuotaLimitGb
import java.util.Locale

@Composable
fun DesktopMonthlyQuotaPill(
    quota: DesktopQuotaState,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val usedStr = formatQuotaBytes(quota.usedBytes)
    val limitStr = formatQuotaLimitGb(quota.limitBytes)
    val isWarning = quota.usageRatio >= QUOTA_WARNING_RATIO.toFloat()
    val accent = when {
        quota.exceeded -> colors.crimsonBright
        isWarning -> colors.amber
        else -> colors.emerald
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.medium)
            .background(colors.glassSurface)
            .border(1.dp, accent.copy(alpha = 0.42f), MaterialTheme.shapes.medium)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 10.dp)
            .testTag("monthly_quota_pill"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = desktopString("home_quota_usage_label", usedStr, limitStr),
                style = MaterialTheme.typography.labelLarge,
                color = colors.textPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.width(8.dp))
            Box(
                modifier = Modifier
                    .clip(MaterialTheme.shapes.extraSmall)
                    .background(if (quota.exceeded) colors.crimsonContainer else colors.surfaceHigh)
                    .padding(horizontal = 8.dp, vertical = 2.dp),
            ) {
                Text(
                    text = if (quota.exceeded) {
                        desktopString("home_quota_limit_reached_tag")
                    } else {
                        desktopString("home_quota_upgrade_tag")
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = if (quota.exceeded) colors.crimsonBright else colors.textSecondary,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
        Spacer(Modifier.height(6.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(4.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(colors.surfaceHigh),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(quota.usageRatio.coerceIn(0.02f, 1f))
                    .height(4.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(accent),
            )
        }
    }
}

fun formatDesktopSpeed(bytesPerSec: Double): String {
    val safe = bytesPerSec.coerceAtLeast(0.0)
    return when {
        safe < 1024.0 -> String.format(Locale.US, "%.0f B/s", safe)
        safe < 1024.0 * 1024.0 -> String.format(Locale.US, "%.1f KB/s", safe / 1024.0)
        else -> String.format(Locale.US, "%.2f MB/s", safe / (1024.0 * 1024.0))
    }
}

@Composable
fun DesktopTelemetryStrip(
    telemetry: DesktopTelemetryState,
    active: Boolean,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val dimens = ShurikoDesktopThemeTokens.dimens
    val totalSessionBytes = telemetry.rxBytes + telemetry.txBytes

    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface)
            .border(dimens.hairlineBorder, colors.borderSubtle, MaterialTheme.shapes.large)
            .padding(horizontal = 16.dp, vertical = 12.dp)
            .testTag("telemetry_strip"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(
                    imageVector = Icons.Filled.ArrowDownward,
                    contentDescription = null,
                    tint = if (active) colors.emerald else colors.textFaint,
                    modifier = Modifier.size(13.dp),
                )
                Text(
                    text = desktopString("home_downstream_label"),
                    style = MaterialTheme.typography.labelSmall,
                    color = colors.textMuted,
                    maxLines = 1,
                )
            }
            Spacer(Modifier.height(3.dp))
            Text(
                text = if (active) formatDesktopSpeed(telemetry.downloadBps) else "0 B/s",
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
                maxLines = 1,
            )
            Text(
                text = if (totalSessionBytes > 0L) formatBytesCompact(telemetry.rxBytes) else desktopString("home_zero_bytes_session"),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
            )
        }

        Box(
            modifier = Modifier
                .width(dimens.dividerHeight)
                .height(38.dp)
                .background(colors.borderSubtle),
        )

        Column(
            modifier = Modifier
                .weight(1f)
                .padding(start = 16.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(
                    imageVector = Icons.Filled.ArrowUpward,
                    contentDescription = null,
                    tint = if (active) colors.crimsonBright else colors.textFaint,
                    modifier = Modifier.size(13.dp),
                )
                Text(
                    text = desktopString("home_upstream_label"),
                    style = MaterialTheme.typography.labelSmall,
                    color = colors.textMuted,
                    maxLines = 1,
                )
            }
            Spacer(Modifier.height(3.dp))
            Text(
                text = if (active) formatDesktopSpeed(telemetry.uploadBps) else "0 B/s",
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
                maxLines = 1,
            )
            Text(
                text = if (totalSessionBytes > 0L) formatBytesCompact(telemetry.txBytes) else desktopString("home_zero_bytes_session"),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                maxLines = 1,
            )
        }
    }
}
