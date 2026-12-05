package dev.shuriko.vpn.feature.pro.model

import dev.shuriko.vpn.connect.DynamicPlanOffer

enum class BillingProviderSource {
    REVENUECAT,
    STRIPE,
}

sealed interface ProPlansUiState {
    data object Loading : ProPlansUiState
    data class Loaded(
        val monthly: DynamicPlanOffer?,
        val yearly: DynamicPlanOffer?,
        val discountPercent: Int?,
        val provider: BillingProviderSource,
    ) : ProPlansUiState
    data class Unavailable(val reason: String) : ProPlansUiState
}
