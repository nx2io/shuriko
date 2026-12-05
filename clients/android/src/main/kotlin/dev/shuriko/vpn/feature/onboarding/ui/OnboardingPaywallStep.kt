package dev.shuriko.vpn.feature.onboarding.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.revenuecat.purchases.CustomerInfo
import com.revenuecat.purchases.Offering
import com.revenuecat.purchases.Package
import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.models.StoreTransaction
import com.revenuecat.purchases.ui.revenuecatui.Paywall
import com.revenuecat.purchases.ui.revenuecatui.PaywallListener
import com.revenuecat.purchases.ui.revenuecatui.PaywallOptions
import com.revenuecat.purchases.ui.revenuecatui.fonts.CustomFontProvider
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.ShurikoActionButton
import dev.shuriko.vpn.core.ui.components.ShurikoButtonStyle
import dev.shuriko.vpn.core.ui.theme.LocalShurikoLocale
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.core.ui.theme.uiFontFamilyForLanguage
import dev.shuriko.vpn.feature.onboarding.model.OnboardingPaywallState
import dev.shuriko.vpn.feature.onboarding.model.OnboardingUiState

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun OnboardingPaywallStep(
    state: OnboardingUiState,
    onRetry: () -> Unit,
    onPurchaseStarted: (Package) -> Unit,
    onPurchaseCompleted: (CustomerInfo, StoreTransaction) -> Unit,
    onPurchaseCancelled: () -> Unit,
    onPurchaseError: (PurchasesError) -> Unit,
    onRestoreStarted: () -> Unit,
    onRestoreCompleted: (CustomerInfo) -> Unit,
    onRestoreError: (PurchasesError) -> Unit,
    onRestoreFallback: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    when (val paywallState = state.paywallState) {
        is OnboardingPaywallState.Loading -> {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = dimens.screenHorizontal, vertical = dimens.lg),
                contentAlignment = Alignment.Center,
            ) {
                PaywallLoadingSkeleton()
            }
        }

        is OnboardingPaywallState.Ready -> {
            val activeLocale = LocalShurikoLocale.current
            val fontProvider = remember(activeLocale) {
                CustomFontProvider(uiFontFamilyForLanguage(activeLocale.toLanguageTag()))
            }

            // Latch the resolved Offering so recompositions never restart or flicker the Paywall.
            var latchedOffering by remember { mutableStateOf<Offering>(paywallState.offering) }
            SideEffect {
                if (paywallState.offering.identifier != latchedOffering.identifier) {
                    latchedOffering = paywallState.offering
                }
            }

            val currentDismissible by rememberUpdatedState(state.paywallDismissible)
            val currentBusy by rememberUpdatedState(state.paywallBusy)
            val currentOnDismiss by rememberUpdatedState(onDismiss)
            val currentOnPurchaseStarted by rememberUpdatedState(onPurchaseStarted)
            val currentOnPurchaseCompleted by rememberUpdatedState(onPurchaseCompleted)
            val currentOnPurchaseCancelled by rememberUpdatedState(onPurchaseCancelled)
            val currentOnPurchaseError by rememberUpdatedState(onPurchaseError)
            val currentOnRestoreStarted by rememberUpdatedState(onRestoreStarted)
            val currentOnRestoreCompleted by rememberUpdatedState(onRestoreCompleted)
            val currentOnRestoreError by rememberUpdatedState(onRestoreError)

            val paywallOptions = remember(latchedOffering, fontProvider, state.paywallDismissible) {
                PaywallOptions.Builder(
                    dismissRequest = {
                        if (currentDismissible && !currentBusy) {
                            currentOnDismiss()
                        }
                    },
                )
                    .setOffering(latchedOffering)
                    .setShouldDisplayDismissButton(state.paywallDismissible)
                    .setFontProvider(fontProvider)
                    .setListener(
                        object : PaywallListener {
                            override fun onPurchaseStarted(rcPackage: Package) {
                                currentOnPurchaseStarted(rcPackage)
                            }

                            override fun onPurchaseCompleted(
                                customerInfo: CustomerInfo,
                                storeTransaction: StoreTransaction,
                            ) {
                                currentOnPurchaseCompleted(customerInfo, storeTransaction)
                            }

                            override fun onPurchaseCancelled() {
                                currentOnPurchaseCancelled()
                            }

                            override fun onPurchaseError(error: PurchasesError) {
                                currentOnPurchaseError(error)
                            }

                            override fun onRestoreStarted() {
                                currentOnRestoreStarted()
                            }

                            override fun onRestoreCompleted(customerInfo: CustomerInfo) {
                                currentOnRestoreCompleted(customerInfo)
                            }

                            override fun onRestoreError(error: PurchasesError) {
                                currentOnRestoreError(error)
                            }
                        },
                    )
                    .build()
            }

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .testTag("onboarding_revenuecat_paywall_container"),
            ) {
                AnimatedVisibility(
                    visible = !state.paywallStatusMessage.isNullOrBlank(),
                    enter = fadeIn(tween(180)) + expandVertically(tween(200)),
                    exit = fadeOut(tween(140)) + shrinkVertically(tween(160)),
                ) {
                    val message = state.paywallStatusMessage.orEmpty()
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = dimens.screenHorizontal, vertical = dimens.xs)
                            .clip(MaterialTheme.shapes.small)
                            .background(
                                if (state.paywallStatusIsError) {
                                    colors.amberContainer
                                } else {
                                    colors.emeraldContainer
                                },
                            )
                            .border(
                                width = dimens.hairlineBorder,
                                color = if (state.paywallStatusIsError) {
                                    colors.amber.copy(alpha = 0.45f)
                                } else {
                                    colors.emerald.copy(alpha = 0.45f)
                                },
                                shape = MaterialTheme.shapes.small,
                            )
                            .padding(horizontal = dimens.md, vertical = dimens.sm),
                    ) {
                        Text(
                            text = message,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (state.paywallStatusIsError) colors.amber else colors.emerald,
                            modifier = Modifier.testTag("onboarding_paywall_status_message"),
                        )
                    }
                }

                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .testTag("onboarding_revenuecat_paywall"),
                ) {
                    Paywall(options = paywallOptions)
                }
            }
        }

        is OnboardingPaywallState.Error -> {
            val uriHandler = LocalUriHandler.current
            val legalBaseUrl = BuildConfig.LEGAL_BASE_URL.trimEnd('/')

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = dimens.screenHorizontal, vertical = dimens.lg),
                verticalArrangement = Arrangement.spacedBy(dimens.md),
            ) {
                PaywallRetryErrorCard(
                    diagnostic = paywallState.diagnostic,
                    busy = state.paywallBusy,
                    onRetry = onRetry,
                )

                if (!state.paywallStatusMessage.isNullOrBlank()) {
                    Text(
                        text = state.paywallStatusMessage,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (state.paywallStatusIsError) colors.amber else colors.emerald,
                        modifier = Modifier.testTag("onboarding_paywall_status_message"),
                    )
                }

                Column(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterHorizontally),
                        verticalArrangement = Arrangement.Center,
                        itemVerticalAlignment = Alignment.CenterVertically,
                    ) {
                        ShurikoActionButton(
                            text = stringResource(R.string.onboarding_paywall_restore_short),
                            onClick = onRestoreFallback,
                            style = ShurikoButtonStyle.QUIET_TEXT,
                            enabled = !state.paywallBusy,
                            fullWidth = false,
                            modifier = Modifier.testTag("onboarding_paywall_restore_button"),
                        )
                        FooterDividerDot()
                        ShurikoActionButton(
                            text = stringResource(R.string.legal_terms_of_use),
                            onClick = { runCatching { uriHandler.openUri("$legalBaseUrl/terms") } },
                            style = ShurikoButtonStyle.QUIET_TEXT,
                            fullWidth = false,
                            modifier = Modifier.testTag("onboarding_paywall_terms_link"),
                        )
                        FooterDividerDot()
                        ShurikoActionButton(
                            text = stringResource(R.string.legal_privacy_policy),
                            onClick = { runCatching { uriHandler.openUri("$legalBaseUrl/privacy") } },
                            style = ShurikoButtonStyle.QUIET_TEXT,
                            fullWidth = false,
                            modifier = Modifier.testTag("onboarding_paywall_privacy_link"),
                        )
                    }

                    if (state.paywallDismissible) {
                        ShurikoActionButton(
                            text = stringResource(R.string.onboarding_paywall_dismiss_free),
                            onClick = onDismiss,
                            style = ShurikoButtonStyle.QUIET_TEXT,
                            enabled = !state.paywallBusy,
                            fullWidth = false,
                            modifier = Modifier.testTag("onboarding_paywall_dismiss_button"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun FooterDividerDot() {
    Text(
        text = "·",
        style = MaterialTheme.typography.bodySmall,
        color = ShurikoTheme.colors.textFaint,
    )
}

@Composable
private fun PaywallLoadingSkeleton() {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val transition = rememberInfiniteTransition(label = "onboarding-paywall-skeleton")
    val alpha by transition.animateFloat(
        initialValue = 0.45f,
        targetValue = 0.85f,
        animationSpec = infiniteRepeatable(tween(750), RepeatMode.Reverse),
        label = "onboarding-paywall-skeleton-alpha",
    )

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .testTag("onboarding_paywall_loading"),
        verticalArrangement = Arrangement.spacedBy(dimens.md),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(148.dp)
                .clip(MaterialTheme.shapes.large)
                .background(colors.surfaceHigh.copy(alpha = alpha))
                .border(
                    width = dimens.hairlineBorder,
                    color = colors.borderSubtle,
                    shape = MaterialTheme.shapes.large,
                ),
        )
        repeat(2) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(64.dp)
                    .clip(MaterialTheme.shapes.small)
                    .background(colors.surfaceHigh.copy(alpha = alpha))
                    .border(
                        width = dimens.hairlineBorder,
                        color = colors.borderSubtle,
                        shape = MaterialTheme.shapes.small,
                    ),
            )
        }
        Spacer(Modifier.height(dimens.xs))
        Text(
            text = stringResource(R.string.onboarding_paywall_loading),
            style = MaterialTheme.typography.bodySmall,
            color = colors.textMuted,
            textAlign = TextAlign.Center,
        )
    }
}

@Composable
private fun PaywallRetryErrorCard(
    diagnostic: String?,
    busy: Boolean,
    onRetry: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val body = buildString {
        append(stringResource(R.string.onboarding_paywall_error_body))
        if ((BuildConfig.DEV || BuildConfig.DEBUG) && !diagnostic.isNullOrBlank()) {
            append("\n\nDebug: ")
            append(diagnostic)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.medium)
            .background(colors.surfaceLow)
            .border(
                width = dimens.hairlineBorder,
                color = colors.border,
                shape = MaterialTheme.shapes.medium,
            )
            .padding(dimens.cardPadding)
            .testTag("onboarding_paywall_error_card"),
        verticalArrangement = Arrangement.spacedBy(dimens.sm),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(dimens.sm),
        ) {
            Icon(
                imageVector = Icons.Outlined.CloudOff,
                contentDescription = null,
                tint = colors.amber,
                modifier = Modifier.size(dimens.inlineIconMedium),
            )
            Text(
                text = stringResource(R.string.onboarding_paywall_error_title),
                style = MaterialTheme.typography.titleSmall,
                color = colors.textPrimary,
            )
        }
        Text(
            text = body,
            style = MaterialTheme.typography.bodySmall,
            color = colors.textSecondary,
        )
        ShurikoActionButton(
            text = stringResource(R.string.onboarding_paywall_retry),
            onClick = onRetry,
            style = ShurikoButtonStyle.PRIMARY,
            enabled = !busy,
            leadingIcon = Icons.Outlined.Refresh,
            modifier = Modifier.testTag("onboarding_paywall_retry_button"),
        )
    }
}
