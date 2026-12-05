package dev.shuriko.vpn.feature.pro.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.BuildConfig
import dev.shuriko.vpn.R
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.DynamicPlanOffer
import dev.shuriko.vpn.connect.FREE_MONTHLY_QUOTA_BYTES
import dev.shuriko.vpn.core.ui.components.HankoSealBadge
import dev.shuriko.vpn.core.ui.components.ScreenTopBar
import dev.shuriko.vpn.core.ui.components.ShurikoActionButton
import dev.shuriko.vpn.core.ui.components.ShurikoButtonStyle
import dev.shuriko.vpn.core.ui.components.WagaraMask
import dev.shuriko.vpn.core.ui.components.WagaraPattern
import dev.shuriko.vpn.core.ui.components.wagaraBackground
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme
import dev.shuriko.vpn.core.ui.theme.SpaceGroteskFontFamily
import dev.shuriko.vpn.feature.pro.model.ProPlansUiState
import dev.shuriko.vpn.format.formatQuotaLimitGb

@Composable
fun ProScreen(
    plan: String,
    isGuest: Boolean = false,
    isActivating: Boolean,
    statusMessage: String?,
    selectedInterval: BillingInterval = BillingInterval.YEARLY,
    plansState: ProPlansUiState = ProPlansUiState.Loading,
    freeMonthlyQuotaBytes: Long = FREE_MONTHLY_QUOTA_BYTES,
    onSelectInterval: (BillingInterval) -> Unit = {},
    onRetryPricing: () -> Unit = {},
    onSubscribe: () -> Unit,
    onVerifySubscription: () -> Unit = {},
    revenueCatConfigured: Boolean = false,
    stripeCheckoutPending: Boolean = false,
    onManageSubscription: () -> Unit = {},
    onRestorePurchases: () -> Unit = {},
    onStripeFallback: (() -> Unit)? = null,
    onBack: () -> Unit,
) {
    BackHandler(onBack = onBack)

    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val isPaid = plan == "paid"
    val loadedPlans = plansState as? ProPlansUiState.Loaded
    val selectedOffer: DynamicPlanOffer? = when (selectedInterval) {
        BillingInterval.YEARLY -> loadedPlans?.yearly ?: loadedPlans?.monthly
        BillingInterval.MONTHLY -> loadedPlans?.monthly ?: loadedPlans?.yearly
    }
    val canSubscribe = !isActivating && !isPaid && (isGuest || revenueCatConfigured || selectedOffer != null)
    val freeQuotaLabel = formatQuotaLimitGb(freeMonthlyQuotaBytes)
    var showPrivateBillingModal by rememberSaveable { mutableStateOf(false) }
    val uriHandler = LocalUriHandler.current
    val legalBaseUrl = BuildConfig.LEGAL_BASE_URL.trimEnd('/')

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.canvas)
            .windowInsetsPadding(WindowInsets.safeDrawing),
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = dimens.maxContentWidth)
                .verticalScroll(rememberScrollState()),
        ) {
            ScreenTopBar(
                title = stringResource(R.string.pro_title),
                subtitle = stringResource(R.string.pro_subtitle),
                onBack = onBack,
            )

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        horizontal = dimens.screenHorizontal,
                        vertical = dimens.md,
                    ),
                verticalArrangement = Arrangement.spacedBy(dimens.cardGap),
            ) {
                val heroAccent = if (isPaid) colors.emerald else colors.crimson
                val heroSheen = if (isPaid) colors.emeraldContainer else colors.crimsonContainer
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(MaterialTheme.shapes.large)
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(
                                    heroSheen.copy(alpha = if (colors.isDark) 0.42f else 0.55f),
                                    colors.surface,
                                ),
                            ),
                        )
                        .wagaraBackground(
                            pattern = WagaraPattern.ASANOHA,
                            strokeColor = colors.wagaraStroke,
                            mask = WagaraMask.TOP_FADE,
                            maxAlpha = if (colors.isDark) 0.048f else 0.056f,
                            tileSize = 36.dp,
                        )
                        .border(
                            width = dimens.hairlineBorder,
                            color = heroAccent.copy(alpha = 0.52f),
                            shape = MaterialTheme.shapes.large,
                        )
                        .padding(dimens.cardPaddingLarge),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        HankoSealBadge(
                            glyph = "極",
                            tint = heroAccent,
                            containerColor = heroSheen,
                            size = 38.dp,
                            filled = true,
                        )
                        Spacer(Modifier.width(dimens.lg))
                        Column {
                            Text(
                                text = if (isPaid) stringResource(R.string.pro_badge_active) else stringResource(R.string.pro_badge_default),
                                style = MaterialTheme.typography.labelMedium,
                                color = if (isPaid) colors.emerald else colors.crimson,
                            )
                            Text(
                                text = if (isPaid) stringResource(R.string.pro_headline_active) else stringResource(R.string.pro_headline_default),
                                style = MaterialTheme.typography.titleLarge,
                                color = colors.textPrimary,
                            )
                        }
                    }

                    Spacer(Modifier.height(dimens.xl))

                    ProBenefitRow(stringResource(R.string.pro_benefit_1))
                    ProBenefitRow(stringResource(R.string.pro_benefit_2))
                    ProBenefitRow(stringResource(R.string.pro_benefit_3))
                    ProBenefitRow(stringResource(R.string.pro_benefit_4))

                    if (!isPaid) {
                        Spacer(Modifier.height(dimens.xl))
                        when (plansState) {
                            is ProPlansUiState.Loading -> {
                                ProPricingSkeleton()
                            }

                            is ProPlansUiState.Loaded -> {
                                DynamicPlanSelector(
                                    monthly = plansState.monthly,
                                    yearly = plansState.yearly,
                                    discountPercent = plansState.discountPercent,
                                    selectedInterval = selectedInterval,
                                    onSelectInterval = onSelectInterval,
                                )
                            }

                            is ProPlansUiState.Unavailable -> {
                                ProPricingUnavailableCard(
                                    message = plansState.reason,
                                    onRetry = onRetryPricing,
                                )
                            }
                        }
                    }

                    if (!statusMessage.isNullOrBlank()) {
                        Spacer(Modifier.height(dimens.lg))
                        Text(
                            text = statusMessage,
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.emerald,
                        )
                    }

                    Spacer(Modifier.height(dimens.xl))

                    val ctaLabel = when {
                        isPaid -> stringResource(R.string.pro_cta_active)
                        isGuest -> stringResource(R.string.pro_cta_guest)
                        selectedOffer != null -> {
                            if (selectedOffer.interval == BillingInterval.YEARLY) {
                                stringResource(R.string.pro_subscribe_yearly_cta, selectedOffer.formattedPrice)
                            } else {
                                stringResource(R.string.pro_subscribe_monthly_cta, selectedOffer.formattedPrice)
                            }
                        }
                        revenueCatConfigured -> stringResource(R.string.pro_cta_subscribe)
                        plansState is ProPlansUiState.Loading -> stringResource(R.string.pro_pricing_loading)
                        else -> stringResource(R.string.pro_pricing_unavailable_cta)
                    }
                    val useTabularPricingFont = !isPaid && !isGuest && selectedOffer != null

                    ShurikoActionButton(
                        text = ctaLabel,
                        onClick = onSubscribe,
                        style = ShurikoButtonStyle.HERO_PRIMARY,
                        enabled = canSubscribe,
                        loading = isActivating,
                        loadingText = stringResource(R.string.pro_verifying),
                        containerColorOverride = if (isPaid) colors.emerald else colors.crimson,
                        contentColorOverride = Color.White,
                        disabledContainerColorOverride = if (isPaid) colors.emeraldContainer else colors.surfaceHigh,
                        disabledContentColorOverride = if (isPaid) colors.emerald else colors.textMuted,
                        textStyleOverride = if (useTabularPricingFont) {
                            MaterialTheme.typography.titleMedium.copy(
                                fontFamily = SpaceGroteskFontFamily,
                                fontFeatureSettings = "tnum",
                            )
                        } else {
                            MaterialTheme.typography.titleMedium
                        },
                        modifier = Modifier.testTag("subscribe_cta_button"),
                    )

                    if (isPaid && revenueCatConfigured && !isGuest) {
                        Spacer(Modifier.height(dimens.lg))
                        ShurikoActionButton(
                            text = stringResource(R.string.pro_manage_subscription),
                            onClick = onManageSubscription,
                            style = ShurikoButtonStyle.SECONDARY_OUTLINED,
                            enabled = !isActivating,
                            modifier = Modifier.testTag("pro_manage_subscription_button"),
                        )
                    }

                    if (!isPaid && !isGuest) {
                        Spacer(Modifier.height(dimens.lg))
                        if (revenueCatConfigured) {
                            ShurikoActionButton(
                                text = stringResource(R.string.pro_restore_purchases),
                                onClick = onRestorePurchases,
                                style = ShurikoButtonStyle.SECONDARY_OUTLINED,
                                enabled = !isActivating,
                                contentColorOverride = colors.textPrimary,
                                modifier = Modifier.testTag("pro_restore_purchases_button"),
                            )
                        } else {
                            ShurikoActionButton(
                                text = stringResource(R.string.pro_check_status),
                                onClick = onVerifySubscription,
                                style = ShurikoButtonStyle.SECONDARY_OUTLINED,
                                enabled = !isActivating,
                                contentColorOverride = colors.textPrimary,
                                modifier = Modifier.testTag("verify_subscription_status_button"),
                            )
                        }
                    }
                }

                ProFreeTierComparisonCard(freeQuotaLabel = freeQuotaLabel)

                ProPrivacyFootnoteCard(
                    onHowPrivateBillingWorks = { showPrivateBillingModal = true },
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(dimens.md, Alignment.CenterHorizontally),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ShurikoActionButton(
                        text = stringResource(R.string.legal_terms_of_use),
                        onClick = { runCatching { uriHandler.openUri("$legalBaseUrl/terms") } },
                        style = ShurikoButtonStyle.QUIET_TEXT,
                        fullWidth = false,
                        modifier = Modifier.testTag("pro_terms_link"),
                    )
                    ShurikoActionButton(
                        text = stringResource(R.string.legal_privacy_policy),
                        onClick = { runCatching { uriHandler.openUri("$legalBaseUrl/privacy") } },
                        style = ShurikoButtonStyle.QUIET_TEXT,
                        fullWidth = false,
                        modifier = Modifier.testTag("pro_privacy_link"),
                    )
                }

                Spacer(Modifier.height(dimens.sectionGap))
            }
        }
    }

    PrivateBillingInfoModal(
        visible = showPrivateBillingModal,
        onOpenPrivacyPolicy = {
            showPrivateBillingModal = false
            runCatching { uriHandler.openUri("$legalBaseUrl/privacy") }
        },
        onDismiss = { showPrivateBillingModal = false },
    )
}
