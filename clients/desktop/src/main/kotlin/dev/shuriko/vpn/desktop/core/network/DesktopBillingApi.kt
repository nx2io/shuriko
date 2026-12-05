package dev.shuriko.vpn.desktop.core.network

import dev.shuriko.vpn.connect.BillingEntitlementStatus
import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.connect.DynamicBillingCatalog
import dev.shuriko.vpn.connect.QuotaSnapshot
import dev.shuriko.vpn.connect.StripeBillingParser
import dev.shuriko.vpn.connect.StripeCheckoutSession
import dev.shuriko.vpn.desktop.core.platform.DesktopSystemBridge
import dev.shuriko.vpn.desktop.core.storage.DesktopSettingsStore

/**
 * RevenueCat Web Billing catalog, hosted Web Purchase Link checkout,
 * entitlement sync, customer portal, and monthly data quota API client.
 */
class DesktopBillingApi(
    private val http: DesktopHttpClient,
    private val settingsStore: DesktopSettingsStore,
    private val systemBridge: DesktopSystemBridge,
) {
    private val safePackageIdRegex = Regex("""^[a-zA-Z0-9_$.-]{1,128}$""")

    fun fetchBillingPlans(): DynamicBillingCatalog? {
        val response = http.get("/v1/billing/plans", includeAuth = false)
        if (response.status != 200) return null
        return StripeBillingParser.parseBillingPlans(response.body)
    }

    fun fetchWebCheckoutSession(
        interval: BillingInterval = BillingInterval.YEARLY,
        packageId: String? = null,
    ): StripeCheckoutSession? {
        val cleanPkg = packageId?.trim()?.takeIf { safePackageIdRegex.matches(it) }
        val body = if (cleanPkg != null) {
            """{"interval":"${interval.wireValue}","packageId":"$cleanPkg"}"""
        } else {
            """{"interval":"${interval.wireValue}"}"""
        }
        val response = http.post("/v1/billing/web/checkout", body)
        if (response.status != 200) return null
        val checkout = StripeBillingParser.parseCheckoutSession(response.body) ?: return null
        if (!checkout.checkoutUrl.startsWith("https://")) return null
        return checkout
    }

    fun launchWebCheckout(
        interval: BillingInterval = BillingInterval.YEARLY,
        packageId: String? = null,
    ): StripeCheckoutSession? {
        val checkout = fetchWebCheckoutSession(interval = interval, packageId = packageId) ?: return null
        systemBridge.openUrlInBrowser(checkout.checkoutUrl)
        return checkout
    }

    /**
     * Immediately reconciles the account's RevenueCat entitlement via `POST /v1/billing/revenuecat/sync`
     * and enriches with the latest quota snapshot from `GET /v1/billing/status`.
     */
    fun verifyWebSubscription(): BillingEntitlementStatus? {
        val syncResponse = http.post("/v1/billing/revenuecat/sync", "{}")
        if (syncResponse.status != 200) return null
        val synced = StripeBillingParser.parseEntitlementStatus(syncResponse.body) ?: return null
        val statusResponse = http.get("/v1/billing/status")
        val statusSnapshot = if (statusResponse.status == 200) {
            StripeBillingParser.parseEntitlementStatus(statusResponse.body)
        } else {
            null
        }
        val merged = BillingEntitlementStatus(
            plan = synced.plan,
            accessExpiresAtMs = synced.accessExpiresAtMs ?: statusSnapshot?.accessExpiresAtMs,
            quota = statusSnapshot?.quota ?: synced.quota,
            billingAccountToken = statusSnapshot?.billingAccountToken ?: synced.billingAccountToken,
            managementUrl = synced.managementUrl ?: statusSnapshot?.managementUrl,
        )
        settingsStore.plan = merged.plan
        return merged
    }

    /**
     * Passive startup / resume sync: attempts live RevenueCat reconciliation first and falls back
     * gracefully to `/v1/billing/status` if RevenueCat is transiently unavailable.
     */
    fun fetchBillingStatus(): BillingEntitlementStatus? {
        val synced = runCatching {
            val res = http.post("/v1/billing/revenuecat/sync", "{}")
            if (res.status == 200) StripeBillingParser.parseEntitlementStatus(res.body) else null
        }.getOrNull()

        val statusResponse = http.get("/v1/billing/status")
        val statusSnapshot = if (statusResponse.status == 200) {
            StripeBillingParser.parseEntitlementStatus(statusResponse.body)
        } else {
            null
        }

        val effectivePlan = synced?.plan ?: statusSnapshot?.plan ?: return null
        val merged = BillingEntitlementStatus(
            plan = effectivePlan,
            accessExpiresAtMs = synced?.accessExpiresAtMs ?: statusSnapshot?.accessExpiresAtMs,
            quota = statusSnapshot?.quota ?: synced?.quota,
            billingAccountToken = statusSnapshot?.billingAccountToken ?: synced?.billingAccountToken,
            managementUrl = synced?.managementUrl ?: statusSnapshot?.managementUrl,
        )
        settingsStore.plan = merged.plan
        return merged
    }

    fun openManagementPortal(url: String): Boolean {
        val trimmed = url.trim()
        if (!trimmed.startsWith("https://")) return false
        return systemBridge.openUrlInBrowser(trimmed)
    }

    fun fetchQuota(): QuotaSnapshot? {
        val response = http.get("/v1/quota")
        if (response.status != 200) return null
        return StripeBillingParser.parseQuotaSnapshot(response.body)
    }

    fun reportQuotaUsage(deltaBytes: Long): QuotaSnapshot? {
        val clamped = deltaBytes.coerceAtLeast(0L)
        if (clamped == 0L) return fetchQuota()
        val response = http.post("/v1/quota/report", """{"deltaBytes":$clamped}""")
        if (response.status != 200) return null
        return StripeBillingParser.parseQuotaSnapshot(response.body)
    }
}
