package dev.shuriko.vpn.desktop.feature.onboarding.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.VerifiedUser
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@Composable
internal fun OnboardingTrustStep(
    onContinue: () -> Unit,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    Text(
        text = desktopString("onboarding_trust_title"),
        style = MaterialTheme.typography.headlineLarge,
        color = colors.textPrimary,
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(8.dp))
    Text(
        text = desktopString("onboarding_trust_subtitle"),
        style = MaterialTheme.typography.bodyMedium,
        color = colors.textSecondary,
        textAlign = TextAlign.Center,
    )
    Spacer(Modifier.height(18.dp))

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        OnboardingTrustCard(
            icon = Icons.Outlined.Shield,
            title = desktopString("onboarding_trust_nologs_title"),
            body = desktopString("onboarding_trust_nologs_body"),
        )
        OnboardingTrustCard(
            icon = Icons.Outlined.VerifiedUser,
            title = desktopString("onboarding_trust_audit_title"),
            body = desktopString("onboarding_trust_audit_body"),
        )
        OnboardingTrustCard(
            icon = Icons.Outlined.Public,
            title = desktopString("onboarding_trust_jurisdiction_title"),
            body = desktopString("onboarding_trust_jurisdiction_body"),
        )
    }

    Spacer(Modifier.height(24.dp))

    DesktopActionButton(
        text = desktopString("onboarding_continue"),
        tier = DesktopButtonTier.HERO_PRIMARY,
        onClick = onContinue,
        testTag = "onboarding_trust_continue_button",
    )
}

@Composable
internal fun OnboardingTrustCard(
    icon: ImageVector,
    title: String,
    body: String,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(colors.surface)
            .border(1.dp, colors.borderSubtle, MaterialTheme.shapes.large)
            .padding(16.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Box(
            modifier = Modifier
                .size(38.dp)
                .clip(CircleShape)
                .background(colors.crimsonContainer),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = colors.crimsonBright,
                modifier = Modifier.size(20.dp),
            )
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = colors.textPrimary,
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = body,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary,
            )
        }
    }
}
