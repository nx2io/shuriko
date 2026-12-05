package dev.shuriko.vpn.feature.servers.ui

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextAlign
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

@Composable
internal fun ServersLoadingSkeleton(modifier: Modifier = Modifier) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val transition = rememberInfiniteTransition(label = "skeleton")
    val alpha by transition.animateFloat(
        initialValue = 0.45f,
        targetValue = 0.9f,
        animationSpec = infiniteRepeatable(tween(800), RepeatMode.Reverse),
        label = "skeleton-alpha",
    )

    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(dimens.cardGapCompact),
    ) {
        repeat(5) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(dimens.serverRowMinHeight)
                    .clip(MaterialTheme.shapes.large)
                    .background(colors.surface.copy(alpha = alpha))
                    .border(
                        width = dimens.hairlineBorder,
                        color = colors.cardHighlight.copy(alpha = alpha),
                        shape = MaterialTheme.shapes.large,
                    )
                    .padding(horizontal = dimens.cardPadding),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(
                    Modifier
                        .size(dimens.flagSizeLarge)
                        .clip(MaterialTheme.shapes.small)
                        .background(colors.surfaceHigh),
                )
                Spacer(Modifier.width(dimens.lg))
                Column(Modifier.weight(1f)) {
                    Box(
                        Modifier
                            .width(dimens.skeletonTitleWidth)
                            .height(dimens.skeletonTitleHeight)
                            .clip(MaterialTheme.shapes.extraSmall)
                            .background(colors.surfaceHigh),
                    )
                    Spacer(Modifier.height(dimens.sm))
                    Box(
                        Modifier
                            .width(dimens.skeletonSubtitleWidth)
                            .height(dimens.skeletonSubtitleHeight)
                            .clip(MaterialTheme.shapes.extraSmall)
                            .background(colors.surfaceLow),
                    )
                }
                Box(
                    Modifier
                        .width(dimens.skeletonMetricWidth)
                        .height(dimens.skeletonTitleHeight)
                        .clip(MaterialTheme.shapes.extraSmall)
                        .background(colors.surfaceHigh),
                )
            }
        }
    }
}

@Composable
internal fun ServersStateFeedback(
    icon: ImageVector,
    title: String,
    message: String,
    actionLabel: String,
    onAction: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Box(
            modifier = Modifier
                .size(dimens.emptyStateCircleSize)
                .clip(MaterialTheme.shapes.large)
                .background(colors.surface)
                .border(
                    width = dimens.hairlineBorder,
                    color = colors.cardHighlight,
                    shape = MaterialTheme.shapes.large,
                ),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = colors.crimson,
                modifier = Modifier.size(dimens.emptyStateIconSize),
            )
        }
        Spacer(Modifier.height(dimens.xxxl))
        Text(
            text = title,
            style = MaterialTheme.typography.titleLarge,
            color = colors.textPrimary,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(dimens.xs))
        Text(
            text = message,
            style = MaterialTheme.typography.bodyMedium,
            color = colors.textMuted,
            textAlign = TextAlign.Center,
            modifier = Modifier.widthIn(max = dimens.emptyStateTextMaxWidth),
        )
        Spacer(Modifier.height(dimens.sectionGap))
        Button(
            onClick = onAction,
            shape = MaterialTheme.shapes.medium,
            colors = ButtonDefaults.buttonColors(
                containerColor = colors.crimson,
                contentColor = Color.White,
            ),
            modifier = Modifier
                .defaultMinSize(minHeight = dimens.buttonMinHeight)
                .testTag("servers_retry_button"),
        ) {
            Text(
                text = actionLabel,
                style = MaterialTheme.typography.labelLarge,
            )
        }
    }
}
