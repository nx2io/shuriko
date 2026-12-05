package dev.shuriko.vpn.core.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Centralized dimension, spacing, control sizing, and layout scale tokens.
 * Eliminates magic numbers across all composables while preserving 48dp minimum touch targets.
 */
@Immutable
data class ShurikoDimens(
    // Core spacing scale
    val xxs: Dp = 2.dp,
    val xs: Dp = 4.dp,
    val sm: Dp = 6.dp,
    val md: Dp = 8.dp,
    val lg: Dp = 10.dp,
    val xl: Dp = 12.dp,
    val xxl: Dp = 14.dp,
    val xxxl: Dp = 16.dp,
    val sectionGap: Dp = 16.dp,
    val blockGap: Dp = 20.dp,

    // Screen & container geometry
    val screenHorizontal: Dp = 16.dp,
    val screenVertical: Dp = 12.dp,
    val compactHeightThreshold: Dp = 700.dp,
    val maxContentWidth: Dp = 520.dp,
    val authMaxContentWidth: Dp = 420.dp,
    val emptyStateTextMaxWidth: Dp = 280.dp,

    // Card & surface tokens
    val cardPaddingCompact: Dp = 12.dp,
    val cardPadding: Dp = 14.dp,
    val cardPaddingLarge: Dp = 16.dp,
    val cardGapCompact: Dp = 8.dp,
    val cardGap: Dp = 10.dp,
    val hairlineBorder: Dp = 1.dp,
    val activeBorder: Dp = 1.5.dp,
    val dividerHeight: Dp = 1.dp,
    val telemetryDividerHeight: Dp = 28.dp,

    // Top bar & header controls (40dp visual container with 48dp accessible hit target)
    val topBarHeight: Dp = 52.dp,
    val topBarVerticalPadding: Dp = 8.dp,
    val headerIconSize: Dp = 40.dp,
    val headerIconGlyph: Dp = 18.dp,
    val minTouchTarget: Dp = 48.dp,

    // Wordmark & Quiet Top-Bar Pro Pill
    val wordmarkTagSpacing: Dp = 6.dp,
    val wordmarkTagHorizontalPadding: Dp = 6.dp,
    val wordmarkTagVerticalPadding: Dp = 2.dp,
    val proPillMinHeight: Dp = 32.dp,
    val proPillHorizontalPadding: Dp = 12.dp,
    val proPillVerticalPadding: Dp = 7.dp,
    val proPillIconSize: Dp = 13.dp,
    val proPillDotSize: Dp = 5.dp,

    // Status chips, badges & filter chips
    val statusChipHorizontalPadding: Dp = 14.dp,
    val statusChipVerticalPadding: Dp = 6.dp,
    val statusDotSize: Dp = 7.dp,
    val badgeHorizontalPadding: Dp = 8.dp,
    val badgeVerticalPadding: Dp = 2.dp,
    val latencyBadgeHorizontalPadding: Dp = 8.dp,
    val latencyBadgeVerticalPadding: Dp = 4.dp,
    val signalIconSize: Dp = 11.dp,
    val filterChipMinHeight: Dp = 34.dp,
    val filterChipHorizontalPadding: Dp = 14.dp,
    val filterChipVerticalPadding: Dp = 6.dp,
    val segmentedControlPadding: Dp = 4.dp,
    val segmentedTabMinHeight: Dp = 38.dp,
    val segmentedTabHorizontalPadding: Dp = 10.dp,
    val segmentedTabVerticalPadding: Dp = 9.dp,
    val trustPillHorizontalPadding: Dp = 10.dp,
    val trustPillVerticalPadding: Dp = 6.dp,

    // Unified Shuriko button scale (anchored to Map Quick Connect proportions)
    val actionButtonMinHeight: Dp = 40.dp,
    val actionButtonHorizontalPadding: Dp = 14.dp,
    val actionButtonVerticalPadding: Dp = 10.dp,
    val actionButtonIconSize: Dp = 16.dp,
    val heroCtaMinHeight: Dp = 46.dp,
    val heroCtaHorizontalPadding: Dp = 16.dp,
    val heroCtaVerticalPadding: Dp = 12.dp,
    val heroCtaIconSize: Dp = 18.dp,
    val modalButtonMinHeight: Dp = 38.dp,
    val modalButtonHorizontalPadding: Dp = 16.dp,
    val modalButtonVerticalPadding: Dp = 9.dp,
    val quietButtonHorizontalPadding: Dp = 12.dp,
    val quietButtonVerticalPadding: Dp = 8.dp,

    // Compact Locations Search Input
    val searchBarHeight: Dp = 44.dp,
    val searchBarHorizontalPadding: Dp = 14.dp,
    val searchBarVerticalPadding: Dp = 8.dp,
    val searchBarIconSize: Dp = 20.dp,
    val searchBarIconGap: Dp = 8.dp,
    val searchBarClearButtonSize: Dp = 24.dp,
    val searchBarClearIconSize: Dp = 16.dp,

    // Connect dial (tactical notched ring + Shuriken core)
    val dialMinSize: Dp = 176.dp,
    val dialMaxSize: Dp = 228.dp,
    val dialViewportAllowance: Dp = 356.dp,
    val connectHintMinHeight: Dp = 24.dp,
    val statusMessageMinHeight: Dp = 24.dp,
    val dialOuterHairlineInset: Dp = 4.dp,
    val dialOuterHairlineStroke: Dp = 1.dp,
    val dialRingInset: Dp = 20.dp,
    val dialDisconnectedStroke: Dp = 2.dp,
    val dialConnectingStroke: Dp = 4.5.dp,
    val dialConnectedStroke: Dp = 6.dp,
    val dialBeadLargeRadius: Dp = 3.dp,
    val dialBeadSmallRadius: Dp = 1.8.dp,
    val dialInnerShadowStroke: Dp = 8.dp,
    val dialDropShadowOffsetY: Dp = 6.dp,
    val dialDropShadowSpread: Dp = 12.dp,
    val dialCoreRatio: Float = 0.70f,
    val dialEmblemRatio: Float = 0.33f,

    // Server rows, flags & load bars
    val currentServerMinHeight: Dp = 60.dp,
    val serverRowMinHeight: Dp = 60.dp,
    val settingsRowMinHeight: Dp = 48.dp,
    val settingsIconBadgeSize: Dp = 34.dp,
    val buttonMinHeight: Dp = 46.dp,
    val flagSize: Dp = 34.dp,
    val flagSizeLarge: Dp = 36.dp,
    val flagFallbackIconSize: Dp = 17.dp,
    val loadBarWidth: Dp = 32.dp,
    val loadBarHeight: Dp = 4.dp,
    val checkCircleSize: Dp = 20.dp,
    val checkIconSize: Dp = 12.dp,
    val inlineIconSmall: Dp = 14.dp,
    val inlineIconMedium: Dp = 17.dp,
    val inlineIconLarge: Dp = 18.dp,
    val heroBadgeSize: Dp = 38.dp,
    val emptyStateCircleSize: Dp = 56.dp,
    val emptyStateIconSize: Dp = 24.dp,
    val skeletonTitleWidth: Dp = 116.dp,
    val skeletonSubtitleWidth: Dp = 76.dp,
    val skeletonMetricWidth: Dp = 42.dp,
    val skeletonTitleHeight: Dp = 12.dp,
    val skeletonSubtitleHeight: Dp = 9.dp,
    val listBottomPadding: Dp = 24.dp,

    // Split tunneling app picker tokens
    val appIconSize: Dp = 36.dp,
    val checkboxSize: Dp = 20.dp,
    val countBadgeHorizontalPadding: Dp = 7.dp,
    val countBadgeVerticalPadding: Dp = 2.dp,
    val splitAppListMaxHeight: Dp = 320.dp,

    // Compact form input & confirmation button tokens
    val compactInputHeight: Dp = 44.dp,
    val compactInputHorizontalPadding: Dp = 14.dp,
    val compactInputVerticalPadding: Dp = 9.dp,
    val compactPrimaryButtonHeight: Dp = 42.dp,
    val compactPrimaryButtonHorizontalPadding: Dp = 14.dp,
    val compactPrimaryButtonVerticalPadding: Dp = 6.dp,
    val speedChartHeight: Dp = 54.dp,
    val speedChartCompactHeight: Dp = 44.dp,

    // Compact switch scale factor
    val switchScale: Float = 0.84f,
)

typealias ShurikoSpacing = ShurikoDimens

val LocalShurikoDimens = staticCompositionLocalOf { ShurikoDimens() }
val LocalShurikoSpacing = LocalShurikoDimens
