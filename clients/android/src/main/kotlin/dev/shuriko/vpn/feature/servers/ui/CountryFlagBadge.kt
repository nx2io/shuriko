package dev.shuriko.vpn.feature.servers.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.Dp
import coil.compose.SubcomposeAsyncImage
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import java.util.Locale

/**
 * Displays a bundled SVG country flag clipped into a crisp square rounded-corner badge with a hairline rim,
 * falling back cleanly to a globe glyph.
 */
@Composable
fun CountryFlagBadge(
    countryCode: String?,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    size: Dp = ShurikoTheme.dimens.flagSize,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val validCode = countryCode
        ?.lowercase(Locale.US)
        ?.takeIf { code -> code.length == 2 && code != "zz" && code.all { it in 'a'..'z' } }

    Box(
        modifier = modifier
            .size(size)
            .clip(MaterialTheme.shapes.small)
            .background(colors.surfaceHigh),
        contentAlignment = Alignment.Center,
    ) {
        if (validCode == null) {
            FlagFallbackIcon()
        } else {
            SubcomposeAsyncImage(
                model = SquareFlag(validCode),
                contentDescription = contentDescription,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
                loading = { FlagFallbackIcon() },
                error = { FlagFallbackIcon() },
            )
        }
        // Subtle inner rim so white or dark flag edges stay distinct against any surface
        Box(
            modifier = Modifier
                .fillMaxSize()
                .border(
                    width = dimens.hairlineBorder,
                    color = colors.border,
                    shape = MaterialTheme.shapes.small,
                ),
        )
    }
}

@Composable
private fun FlagFallbackIcon() {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    Icon(
        imageVector = Icons.Outlined.Public,
        contentDescription = null,
        tint = colors.textSecondary,
        modifier = Modifier.size(dimens.flagFallbackIconSize),
    )
}
