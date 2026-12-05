package dev.shuriko.vpn.desktop.feature.auth.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.app.model.DesktopAuthMode
import dev.shuriko.vpn.desktop.app.model.DesktopGoogleBrowserState
import dev.shuriko.vpn.desktop.core.i18n.desktopString
import dev.shuriko.vpn.desktop.core.i18n.desktopStringOrLiteral
import dev.shuriko.vpn.desktop.core.ui.components.DesktopLegalAgreementText
import dev.shuriko.vpn.desktop.core.ui.components.DesktopScreenTopBar
import dev.shuriko.vpn.desktop.core.ui.components.DesktopStatusWarningBanner
import dev.shuriko.vpn.desktop.core.ui.components.DesktopTextField
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopActionButton
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopButtonTier
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopHankoSealBadge
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopWagaraMask
import dev.shuriko.vpn.desktop.core.ui.craft.DesktopWagaraPattern
import dev.shuriko.vpn.desktop.core.ui.craft.desktopWagaraBackground
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DesktopAuthScreen(
    initialEmail: String,
    authMode: DesktopAuthMode,
    loading: Boolean,
    googleBrowserState: DesktopGoogleBrowserState?,
    errorKeyOrMessage: String?,
    canGoBackToOnboarding: Boolean,
    onAuthModeChange: (DesktopAuthMode) -> Unit,
    onSubmitEmail: (String, String, DesktopAuthMode) -> Unit,
    onContinueWithGoogle: () -> Unit,
    onCopyGoogleAuthLink: () -> Boolean,
    onCancelGoogleAuth: () -> Unit,
    onContinueAsGuest: () -> Unit,
    onBackToOnboarding: () -> Unit,
    onOpenTerms: () -> Unit,
    onOpenPrivacy: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    var email by remember(initialEmail) { mutableStateOf(initialEmail) }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    val googleActive = googleBrowserState != null
    val anyLoading = loading || googleActive

    val resolvedError = errorKeyOrMessage?.let { desktopStringOrLiteral(it) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(colors.canvas)
            .desktopWagaraBackground(
                pattern = DesktopWagaraPattern.ASANOHA,
                strokeColor = colors.wagaraStroke,
                mask = DesktopWagaraMask.TOP_FADE,
                maxAlpha = if (colors.isDark) 0.038f else 0.045f,
                tileSize = 44.dp,
            ),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (canGoBackToOnboarding) {
            DesktopScreenTopBar(
                title = desktopString("app_name"),
                onBack = onBackToOnboarding,
                modifier = Modifier.widthIn(max = 520.dp),
            )
        } else {
            Spacer(Modifier.height(16.dp))
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .widthIn(max = 460.dp)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            DesktopHankoSealBadge(glyph = "護", size = 48.dp)
            Spacer(Modifier.height(14.dp))
            Text(
                text = desktopString("auth_hero_title"),
                style = MaterialTheme.typography.headlineLarge,
                color = colors.textPrimary,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(8.dp))
            Text(
                text = desktopString("auth_hero_subtitle"),
                style = MaterialTheme.typography.bodyMedium,
                color = colors.textSecondary,
                textAlign = TextAlign.Center,
            )

            Spacer(Modifier.height(14.dp))

            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                AuthFeaturePill(desktopString("auth_pill_blind_tokens"))
                AuthFeaturePill(desktopString("auth_pill_unlinkable_nodes"))
                AuthFeaturePill(desktopString("auth_pill_wireguard"))
            }

            Spacer(Modifier.height(20.dp))

            // Mode segmented switcher: Sign In vs Create Account
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MaterialTheme.shapes.medium)
                    .background(colors.surfaceLow)
                    .border(1.dp, colors.borderSubtle, MaterialTheme.shapes.medium)
                    .padding(4.dp),
            ) {
                AuthModeTab(
                    label = desktopString("onboarding_value_login_action"),
                    selected = authMode == DesktopAuthMode.SIGN_IN,
                    onClick = { onAuthModeChange(DesktopAuthMode.SIGN_IN) },
                    testTag = "auth_mode_signin_tab",
                    modifier = Modifier.weight(1f),
                )
                AuthModeTab(
                    label = desktopString("settings_save_account"),
                    selected = authMode == DesktopAuthMode.CREATE_ACCOUNT,
                    onClick = { onAuthModeChange(DesktopAuthMode.CREATE_ACCOUNT) },
                    testTag = "auth_mode_create_tab",
                    modifier = Modifier.weight(1f),
                )
            }

            Spacer(Modifier.height(14.dp))

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(MaterialTheme.shapes.large)
                    .background(colors.surface)
                    .border(1.dp, colors.borderSubtle, MaterialTheme.shapes.large)
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = desktopString("auth_card_title"),
                    style = MaterialTheme.typography.titleLarge,
                    color = colors.textPrimary,
                )
                Text(
                    text = desktopString("auth_card_subtitle"),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textMuted,
                )

                DesktopTextField(
                    value = email,
                    onValueChange = { email = it },
                    label = desktopString("auth_email_label"),
                    placeholder = desktopString("auth_email_placeholder"),
                    enabled = !anyLoading,
                    inputTestTag = "auth_email_input",
                )

                DesktopTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = desktopString("auth_password_label"),
                    placeholder = desktopString("auth_password_placeholder"),
                    enabled = !anyLoading,
                    visualTransformation = if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                    trailingIcon = {
                        IconButton(
                            onClick = { passwordVisible = !passwordVisible },
                            modifier = Modifier.size(28.dp),
                        ) {
                            Icon(
                                imageVector = if (passwordVisible) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                                contentDescription = if (passwordVisible) {
                                    desktopString("auth_hide_password")
                                } else {
                                    desktopString("auth_show_password")
                                },
                                tint = colors.textMuted,
                                modifier = Modifier.size(17.dp),
                            )
                        }
                    },
                    inputTestTag = "auth_password_input",
                )

                if (!resolvedError.isNullOrBlank()) {
                    DesktopStatusWarningBanner(message = resolvedError, isError = true)
                }

                DesktopActionButton(
                    text = if (loading) desktopString("auth_submitting_button") else desktopString("auth_submit_button"),
                    tier = DesktopButtonTier.HERO_PRIMARY,
                    enabled = !anyLoading,
                    loading = loading,
                    onClick = { onSubmitEmail(email, password, authMode) },
                    testTag = "auth_submit_button",
                )
            }

            Spacer(Modifier.height(14.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(Modifier.weight(1f).height(1.dp).background(colors.borderSubtle))
                Text(
                    text = desktopString("auth_or_divider"),
                    style = MaterialTheme.typography.labelSmall,
                    color = colors.textMuted,
                )
                Box(Modifier.weight(1f).height(1.dp).background(colors.borderSubtle))
            }

            Spacer(Modifier.height(14.dp))

            DesktopGoogleSignInButton(
                text = desktopString("auth_google_button"),
                loadingText = desktopString("auth_google_submitting_button"),
                loading = googleActive,
                enabled = !anyLoading,
                onClick = onContinueWithGoogle,
                testTag = "auth_google_button",
            )

            DesktopGoogleBrowserWaitingBanner(
                browserState = googleBrowserState,
                onCopyLink = onCopyGoogleAuthLink,
                onCancel = onCancelGoogleAuth,
                modifier = Modifier.padding(top = 10.dp),
            )

            Spacer(Modifier.height(10.dp))

            DesktopActionButton(
                text = if (loading) desktopString("auth_guest_submitting_button") else desktopString("auth_guest_button"),
                tier = DesktopButtonTier.SECONDARY_OUTLINED,
                enabled = !anyLoading,
                onClick = onContinueAsGuest,
                testTag = "auth_guest_button",
            )

            Spacer(Modifier.height(16.dp))

            DesktopLegalAgreementText(
                onOpenTerms = onOpenTerms,
                onOpenPrivacy = onOpenPrivacy,
            )
            Spacer(Modifier.height(16.dp))
        }
    }
}
