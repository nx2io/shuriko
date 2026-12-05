package dev.shuriko.vpn.desktop.feature.onboarding.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopHankoSealBadge
import dev.shuriko.vpn.desktop.core.ui.craft.drawBrushedEnsoRing
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun OnboardingValuePropStep(
    onGetStarted: () -> Unit,
    onOpenLogin: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    Spacer(Modifier.height(12.dp))

    Box(
        modifier = Modifier.size(136.dp),
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.matchParentSize()) {
            val c = Offset(size.width * 0.5f, size.height * 0.5f)
            drawBrushedEnsoRing(
                center = c,
                radius = size.minDimension * 0.43f,
                startAngleDeg = -126f,
                sweepAngleDeg = 315f,
                baseStrokePx = 7.dp.toPx(),
                primaryColor = colors.crimson,
                highlightColor = colors.crimsonBright,
            )
        }
        DesktopHankoSealBadge(glyph = "護", size = 54.dp)
    }

    Spacer(Modifier.height(22.dp))

    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(colors.crimsonContainer)
            .padding(horizontal = 12.dp, vertical = 5.dp),
    ) {
        Text(
            text = desktopString("onboarding_value_badge"),
            style = MaterialTheme.typography.labelSmall,
            color = colors.onCrimsonContainer,
        )
    }

    Spacer(Modifier.height(14.dp))

    Text(
        text = desktopString("onboarding_value_title"),
        style = MaterialTheme.typography.displayMedium,
        color = colors.textPrimary,
        textAlign = TextAlign.Center,
    )

    Spacer(Modifier.height(10.dp))

    Text(
        text = desktopString("onboarding_value_subtitle"),
        style = MaterialTheme.typography.bodyLarge,
        color = colors.textSecondary,
        textAlign = TextAlign.Center,
    )

    Spacer(Modifier.height(20.dp))

    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        ValuePill(desktopString("onboarding_value_pill_speed"))
        ValuePill(desktopString("onboarding_value_pill_private"))
        ValuePill(desktopString("onboarding_value_pill_no_account"))
    }

    Spacer(Modifier.height(30.dp))

    DesktopActionButton(
        text = desktopString("onboarding_value_cta"),
        tier = DesktopButtonTier.HERO_PRIMARY,
        onClick = onGetStarted,
        testTag = "onboarding_get_started_button",
    )

    Spacer(Modifier.height(14.dp))

    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
        modifier = Modifier
            .clip(MaterialTheme.shapes.small)
            .clickable(role = Role.Button, onClick = onOpenLogin)
            .padding(horizontal = 12.dp, vertical = 10.dp)
            .testTag("onboarding_login_button"),
    ) {
        Text(
            text = desktopString("onboarding_value_login_prefix"),
            style = MaterialTheme.typography.bodyMedium,
            color = colors.textMuted,
        )
        Text(
            text = desktopString("onboarding_value_login_action"),
            style = MaterialTheme.typography.titleSmall,
            color = colors.crimsonBright,
        )
    }
}

@Composable
private fun ValuePill(text: String) {
    val colors = ShurikoDesktopThemeTokens.colors
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(colors.surface)
            .border(1.dp, colors.border, RoundedCornerShape(999.dp))
            .padding(horizontal = 12.dp, vertical = 6.dp),
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelLarge,
            color = colors.textSecondary,
        )
    }
}
