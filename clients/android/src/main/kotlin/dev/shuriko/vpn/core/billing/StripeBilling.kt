package dev.shuriko.vpn.core.billing

import android.app.Activity
import android.content.Intent
import android.net.Uri
import dev.shuriko.vpn.connect.BillingEntitlementStatus
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.DynamicBillingCatalog
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.connect.StripeBillingParser
import dev.shuriko.vpn.connect.StripeCheckoutSession
import dev.shuriko.vpn.core.network.AppCheckTokenProvider
import dev.shuriko.vpn.core.network.ControlApi
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * Unified Stripe Checkout, Dynamic Pricing & Monthly Quota client.
 * Works across Android, iOS, Windows, and Linux via the Shuriko control API.
 */
class StripeBilling(
    private val api: ControlApi,
) {
    /**
     * Fetches live monthly/yearly subscription prices from `GET /v1/billing/plans`.
     * Returns `null` if unavailable (never returns hardcoded fallback prices).
     */
    fun fetchBillingPlans(): DynamicBillingCatalog? {
        val response = api.get("/v1/billing/plans")
        if (response.status != 200) return null
        val catalog = StripeBillingParser.parseBillingPlans(response.body)
        return if (catalog.available) catalog else null
    }

    /**
     * Requests a new Stripe Checkout session from `POST /v1/billing/stripe/checkout`
     * for the selected billing interval (`monthly` or `yearly`).
     */
    fun createCheckoutSession(interval: BillingInterval = BillingInterval.MONTHLY): StripeCheckoutSession? {
        val body = buildJsonObject { put("interval", interval.wireValue) }.toString()
        val response = api.post("/v1/billing/stripe/checkout", body)
        if (response.status != 200) return null
        return StripeBillingParser.parseCheckoutSession(response.body)
    }

    /**
     * Queries `GET /v1/billing/status` to check entitlement status and current monthly quota.
     */
    fun fetchEntitlementStatus(): BillingEntitlementStatus? {
        val response = api.get("/v1/billing/status")
        if (response.status != 200) return null
        return StripeBillingParser.parseEntitlementStatus(response.body)
    }

    /**
     * Queries `GET /v1/quota` for the current account's UTC monthly free-tier allowance.
     */
    fun fetchQuotaStatus(): QuotaSnapshot? {
        AppCheckTokenProvider.refresh(api, forceRefresh = api.appCheck.isNullOrBlank())
        var response = api.get("/v1/quota")
        if (response.status == 401 && response.body.contains("app_check_required")) {
            AppCheckTokenProvider.refresh(api, forceRefresh = true)
            response = api.get("/v1/quota")
        }
        if (response.status != 200) return null
        return StripeBillingParser.parseQuotaSnapshot(response.body)
    }

    /**
     * Reports aggregate encrypted bytes transferred since the last flush to `POST /v1/quota/report`.
     */
    fun reportQuotaDelta(deltaBytes: Long): QuotaSnapshot? {
        if (deltaBytes <= 0L) return fetchQuotaStatus()
        AppCheckTokenProvider.refresh(api, forceRefresh = api.appCheck.isNullOrBlank())
        val body = buildJsonObject { put("deltaBytes", deltaBytes) }.toString()
        var response = api.post("/v1/quota/report", body)
        if (response.status == 401 && response.body.contains("app_check_required")) {
            AppCheckTokenProvider.refresh(api, forceRefresh = true)
            response = api.post("/v1/quota/report", body)
        }
        if (response.status != 200) return null
        return StripeBillingParser.parseQuotaSnapshot(response.body)
    }

    /**
     * Opens the Stripe Checkout URL in the system browser.
     */
    fun openCheckoutUrl(activity: Activity, checkoutUrl: String): Boolean {
        return runCatching {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(checkoutUrl)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(intent)
            true
        }.getOrDefault(false)
    }
}
