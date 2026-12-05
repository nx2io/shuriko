package dev.shuriko.vpn.core.billing

import android.util.Log
import com.revenuecat.purchases.Offering
import com.revenuecat.purchases.Offerings
import com.revenuecat.purchases.Purchases
import com.revenuecat.purchases.PurchasesError
import com.revenuecat.purchases.getOfferingsWith
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

sealed interface PaywallPreloadState {
    data object Idle : PaywallPreloadState
    data object Loading : PaywallPreloadState
    data class Ready(val offering: Offering) : PaywallPreloadState
    data object Unavailable : PaywallPreloadState
}

/**
 * Process-scoped RevenueCat Offerings preloader started during [android.app.Application.onCreate].
 *
 * Fetching Offerings at process startup lets RevenueCat warm both product metadata and remote
 * Paywall v2 assets in parallel with session restore, so opening the Paywall from Home is
 * synchronous and immediate.
 */
object RevenueCatPreloadCache {
    private val mutableState = MutableStateFlow<PaywallPreloadState>(PaywallPreloadState.Idle)
    val state: StateFlow<PaywallPreloadState> = mutableState.asStateFlow()

    val cachedOffering: Offering?
        get() = (mutableState.value as? PaywallPreloadState.Ready)?.offering

    fun startPreload() {
        if (!Purchases.isConfigured) {
            mutableState.value = PaywallPreloadState.Unavailable
            return
        }
        val current = mutableState.value
        if (current is PaywallPreloadState.Loading || current is PaywallPreloadState.Ready) {
            return
        }
        mutableState.value = PaywallPreloadState.Loading
        runCatching {
            Purchases.sharedInstance.getOfferingsWith(
                onError = { error: PurchasesError ->
                    Log.w("ShurikoBilling", "Launch preload offerings failed: ${error.code} (${error.message})")
                    mutableState.value = PaywallPreloadState.Unavailable
                },
                onSuccess = { offerings: Offerings ->
                    val resolved = resolveCurrentOffering(offerings)
                    if (resolved != null && resolved.availablePackages.isNotEmpty()) {
                        mutableState.value = PaywallPreloadState.Ready(resolved)
                    } else {
                        Log.w("ShurikoBilling", "Launch preload returned no offerings with available packages.")
                        mutableState.value = PaywallPreloadState.Unavailable
                    }
                },
            )
        }.onFailure { err ->
            Log.w("ShurikoBilling", "Launch preload threw: ${err.message}")
            mutableState.value = PaywallPreloadState.Unavailable
        }
    }

    fun markUnavailable() {
        if (mutableState.value !is PaywallPreloadState.Ready) {
            mutableState.value = PaywallPreloadState.Unavailable
        }
    }

    fun publishOffering(offering: Offering) {
        if (offering.availablePackages.isNotEmpty()) {
            mutableState.value = PaywallPreloadState.Ready(offering)
        }
    }

    internal fun resolveCurrentOffering(offerings: Offerings): Offering? =
        offerings.current
            ?: offerings.all.values.firstOrNull { it.availablePackages.isNotEmpty() }
            ?: offerings.all.values.firstOrNull()
}
