package dev.shuriko.vpn.feature.auth.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.LegalAgreementText
import dev.shuriko.vpn.core.ui.components.ShurikoWordmark
import dev.shuriko.vpn.core.ui.components.WagaraMask
import dev.shuriko.vpn.core.ui.components.WagaraPattern
import dev.shuriko.vpn.core.ui.components.wagaraBackground
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.feature.auth.model.AuthMode

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AuthScreen(
    email: String,
    password: String,
    isLoading: Boolean,
    errorMessage: String?,
    onEmailChange: (String) -> Unit,
    onPasswordChange: (String) -> Unit,
    onSubmit: () -> Unit,
    authMode: AuthMode = AuthMode.SIGN_IN,
    onAuthModeChange: (AuthMode) -> Unit = {},
    isGoogleLoading: Boolean = false,
    onContinueWithGoogle: () -> Unit = {},
    isGuestLoading: Boolean = false,
    onContinueAsGuest: () -> Unit = {},
    onBack: (() -> Unit)? = null,
) {
    if (onBack != null) {
        BackHandler(onBack = onBack)
    }
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val legalBaseUrl = BuildConfig.LEGAL_BASE_URL.trimEnd('/')

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.canvas)
            .wagaraBackground(
                pattern = WagaraPattern.ASANOHA,
                strokeColor = colors.wagaraStroke,
                mask = WagaraMask.TOP_FADE,
                maxAlpha = if (colors.isDark) 0.042f else 0.050f,
                tileSize = 42.dp,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .widthIn(max = dimens.authMaxContentWidth)
                .verticalScroll(rememberScrollState())
                .padding(
                    horizontal = dimens.screenHorizontal,
                    vertical = dimens.sectionGap,
                ),
            verticalArrangement = Arrangement.Center,
        ) {
            if (onBack != null) {
                val backCd = stringResource(R.string.cd_navigate_back)
                Box(
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .size(dimens.headerIconSize)
                        .clip(MaterialTheme.shapes.small)
                        .background(colors.surface)
                        .border(
                            width = dimens.hairlineBorder,
                            color = colors.cardHighlight,
                            shape = MaterialTheme.shapes.small,
                        )
                        .clickable(
                            role = Role.Button,
                            onClickLabel = backCd,
                            onClick = onBack,
                        )
                        .testTag("auth_back_to_onboarding_button"),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                        contentDescription = backCd,
                        tint = colors.textPrimary,
                        modifier = Modifier.size(dimens.headerIconGlyph),
                    )
                }
                Spacer(Modifier.height(dimens.lg))
            }

            ShurikoWordmark(large = true)

            Spacer(Modifier.height(dimens.lg))

            Text(
                text = stringResource(R.string.auth_hero_title),
                style = MaterialTheme.typography.headlineMedium,
                color = colors.textPrimary,
            )

            Spacer(Modifier.height(dimens.sm))

            Text(
                text = stringResource(R.string.auth_hero_subtitle),
                style = MaterialTheme.typography.bodyMedium,
                color = colors.textSecondary,
            )

            Spacer(Modifier.height(dimens.xl))

            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(dimens.sm),
                verticalArrangement = Arrangement.spacedBy(dimens.sm),
            ) {
                TrustFeaturePill(icon = Icons.Outlined.Key, label = stringResource(R.string.auth_pill_blind_tokens))
                TrustFeaturePill(icon = Icons.Outlined.VisibilityOff, label = stringResource(R.string.auth_pill_unlinkable_nodes))
                TrustFeaturePill(icon = Icons.Outlined.Lock, label = stringResource(R.string.auth_pill_wireguard))
            }

            Spacer(Modifier.height(dimens.sectionGap))

            AuthFormCard(
                email = email,
                password = password,
                isLoading = isLoading,
                isGoogleLoading = isGoogleLoading,
                isGuestLoading = isGuestLoading,
                errorMessage = errorMessage,
                onEmailChange = onEmailChange,
                onPasswordChange = onPasswordChange,
                onSubmit = onSubmit,
                onContinueWithGoogle = onContinueWithGoogle,
                onContinueAsGuest = onContinueAsGuest,
            )

            Spacer(Modifier.height(dimens.md))

            LegalAgreementText(
                legalBaseUrl = legalBaseUrl,
                legalPrefix = stringResource(R.string.vpn_disclosure_legal_prefix),
                style = MaterialTheme.typography.bodySmall,
                color = colors.textMuted,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .testTag("auth_legal_notice_text"),
            )
        }
    }
}

@Composable
private fun TrustFeaturePill(
    icon: ImageVector,
    label: String,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    Row(
        modifier = Modifier
            .clip(MaterialTheme.shapes.small)
            .background(colors.glassSurface)
            .border(
                width = dimens.hairlineBorder,
                color = colors.cardHighlight,
                shape = MaterialTheme.shapes.small,
            )
            .padding(
                horizontal = dimens.trustPillHorizontalPadding,
                vertical = dimens.trustPillVerticalPadding,
            ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = colors.crimson,
            modifier = Modifier.size(dimens.inlineIconSmall),
        )
        Spacer(Modifier.width(dimens.xs))
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = colors.textSecondary,
            maxLines = 1,
            softWrap = false,
        )
    }
}
