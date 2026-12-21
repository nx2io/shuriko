package dev.shuriko.vpn.feature.servers.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.platform.CountryLocaleFormatter
import dev.shuriko.vpn.core.ui.components.LatencyBadge
import dev.shuriko.vpn.core.ui.components.localizedRegionLabel
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.home.model.HomeServer
import java.util.Locale

/**
 * Current server selector card displayed on the Home screen.
 * Shows crisp square flag, Country Name + optional AUTO tag on line 1, and Node ID + Load on line 2.
 */
@Composable
fun CurrentServerCard(
    server: HomeServer?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    isAutoSelected: Boolean = false,
    trailingIcon: ImageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
    showTopHandle: Boolean = false,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val config = LocalConfiguration.current
    val activeLocale = config.locales.takeIf { !it.isEmpty }?.get(0) ?: Locale.getDefault()
    val localRelayText = stringResource(R.string.home_local_relay)
    val countryCode = server?.country
    val countryName = countryCode?.let {
        CountryLocaleFormatter.resolveCountryName(
            countryCode = it,
            locale = activeLocale,
            localRelayLabel = localRelayText,
        )
    }

    val title = when {
        server == null -> stringResource(R.string.home_select_location_title)
        !countryName.isNullOrBlank() -> countryName
        server.region.isNotBlank() -> localizedRegionLabel(server.region, server.displayName)
        else -> server.displayName
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = dimens.currentServerMinHeight)
            .clip(MaterialTheme.shapes.large)
            .background(colors.glassSurface)
            .border(
                width = dimens.hairlineBorder,
                color = colors.cardHighlight,
                shape = MaterialTheme.shapes.large,
            )
            .clickable(
                role = Role.Button,
                onClickLabel = stringResource(R.string.home_select_location_title),
                onClick = onClick,
            )
            .padding(
                start = dimens.cardPadding,
                end = dimens.cardPadding,
                top = if (showTopHandle) dimens.sm else dimens.cardPaddingCompact,
                bottom = dimens.cardPaddingCompact,
            )
            .testTag("current_server_card"),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (showTopHandle) {
            Box(
                modifier = Modifier
                    .width(36.dp)
                    .height(3.5.dp)
                    .clip(MaterialTheme.shapes.extraSmall)
                    .background(colors.border),
            )
            Spacer(Modifier.height(dimens.sm))
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            CountryFlagBadge(
                countryCode = countryCode,
                contentDescription = stringResource(R.string.cd_country_flag, title),
                size = dimens.flagSize,
            )

            Spacer(Modifier.width(dimens.lg))

            Column(Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(dimens.sm),
                ) {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleMedium,
                        color = colors.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (isAutoSelected && server != null) {
                        Box(
                            modifier = Modifier
                                .clip(MaterialTheme.shapes.extraSmall)
                                .background(colors.crimsonContainer)
                                .border(
                                    width = dimens.hairlineBorder,
                                    color = colors.crimson.copy(alpha = 0.35f),
                                    shape = MaterialTheme.shapes.extraSmall,
                                )
                                .padding(horizontal = 6.dp, vertical = 1.dp),
                        ) {
                            Text(
                                text = stringResource(R.string.auto_server_badge),
                                style = MaterialTheme.typography.labelSmall,
                                color = colors.onCrimsonContainer,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                    }
                }
                Spacer(Modifier.height(dimens.xxs))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier
                            .size(dimens.statusDotSize)
                            .background(
                                color = if (server == null) colors.amber else colors.emerald,
                                shape = CircleShape,
                            ),
                    )
                    Spacer(Modifier.width(dimens.sm))
                    Text(
                        text = if (server == null) {
                            stringResource(R.string.home_select_location_subtitle)
                        } else {
                            stringResource(R.string.home_node_load_format, server.displayName, server.load)
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = colors.textMuted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            if (server != null) {
                Spacer(Modifier.width(dimens.md))
                LatencyBadge(pingMs = server.pingMs)
            }

            Spacer(Modifier.width(dimens.xs))
            Icon(
                imageVector = trailingIcon,
                contentDescription = null,
                tint = colors.textMuted,
                modifier = Modifier.size(dimens.inlineIconLarge),
            )
        }
    }
}
