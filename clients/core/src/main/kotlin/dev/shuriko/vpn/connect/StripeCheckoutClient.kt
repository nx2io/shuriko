package dev.shuriko.vpn.connect

/**
 * Shared Web Billing / Stripe Checkout, Dynamic Pricing & Quota parser used across
 * Android, iOS, Windows, macOS, and Linux.
 * Works with `GET /v1/billing/plans`, `POST /v1/billing/web/checkout`,
 * `POST /v1/billing/revenuecat/sync`, `GET /v1/billing/status`,
 * `GET /v1/quota`, and `POST /v1/quota/report`.
 */
enum class BillingInterval(val wireValue: String) {
    MONTHLY("monthly"),
    YEARLY("yearly"),
}

data class DynamicPlanOffer(
    val id: String,
    val interval: BillingInterval,
    val unitAmount: Long,
    val currency: String,
    val formattedPrice: String,
    val equivalentMonthlyFormatted: String? = null,
    val packageId: String? = null,
    val introUnitAmount: Long? = null,
    val introFormattedPrice: String? = null,
    val introPeriodDuration: String? = null,
    val introCycleCount: Int? = null,
    val introDiscountPercent: Int? = null,
    val trialPeriodDuration: String? = null,
)

data class DynamicBillingCatalog(
    val available: Boolean,
    val monthly: DynamicPlanOffer? = null,
    val yearly: DynamicPlanOffer? = null,
    val discountPercent: Int? = null,
    val freeMonthlyQuotaBytes: Long = FREE_MONTHLY_QUOTA_BYTES,
)

data class QuotaSnapshot(
    val month: String,
    val usedBytes: Long,
    val limitBytes: Long?,
    val remainingBytes: Long?,
    val resetsAtMs: Long,
    val exceeded: Boolean,
)

data class StripeCheckoutSession(
    val sessionId: String,
    val checkoutUrl: String,
    val provider: String? = null,
)

data class BillingEntitlementStatus(
    val plan: String,
    val accessExpiresAtMs: Long?,
    val quota: QuotaSnapshot? = null,
    val billingAccountToken: String? = null,
    val managementUrl: String? = null,
) {
    val isPaid: Boolean get() = plan == "paid"
}

object StripeBillingParser {
    private val sessionIdRegex = Regex(""""sessionId"\s*:\s*"([^"]+)"""")
    private val checkoutUrlRegex = Regex(""""checkoutUrl"\s*:\s*"([^"]+)"""")
    private val providerRegex = Regex(""""provider"\s*:\s*"([^"]+)"""")
    private val planRegex = Regex(""""plan"\s*:\s*"([^"]+)"""")
    private val expiryRegex = Regex(""""accessExpiresAt"\s*:\s*([0-9]+)""")
    private val billingTokenRegex = Regex(""""billingAccountToken"\s*:\s*"([^"]+)"""")
    private val managementUrlRegex = Regex(""""managementUrl"\s*:\s*"([^"]+)"""")
    private val quotaBlockRegex = Regex(""""quota"\s*:\s*(\{[^}]*\})""")

    private val monthRegex = Regex(""""month"\s*:\s*"([^"]+)"""")
    private val usedBytesRegex = Regex(""""usedBytes"\s*:\s*([0-9]+)""")
    private val limitBytesRegex = Regex(""""limitBytes"\s*:\s*([0-9]+)""")
    private val remainingBytesRegex = Regex(""""remainingBytes"\s*:\s*([0-9]+)""")
    private val resetsAtRegex = Regex(""""resetsAt"\s*:\s*([0-9]+)""")
    private val exceededRegex = Regex(""""exceeded"\s*:\s*(true|false)""")

    private val availableRegex = Regex(""""available"\s*:\s*(true|false)""")
    private val discountRegex = Regex(""""discountPercent"\s*:\s*([0-9]+)""")
    private val freeQuotaBytesRegex = Regex(""""freeMonthlyQuotaBytes"\s*:\s*([0-9]+)""")
    private val plansArrayRegex = Regex(""""plans"\s*:\s*\[([^\]]*)\]""")
    private val planObjectRegex = Regex("""\{[^{}]*\}""")
    private val offerIdRegex = Regex(""""id"\s*:\s*"([^"]+)"""")
    private val offerPackageIdRegex = Regex(""""packageId"\s*:\s*"([^"]+)"""")
    private val offerIntervalRegex = Regex(""""interval"\s*:\s*"(month|year)"""")
    private val offerAmountRegex = Regex(""""unitAmount"\s*:\s*([0-9]+)""")
    private val offerCurrencyRegex = Regex(""""currency"\s*:\s*"([^"]+)"""")
    private val offerFormattedRegex = Regex(""""formattedPrice"\s*:\s*"([^"]+)"""")
    private val offerEqMonthlyRegex = Regex(""""equivalentMonthlyFormatted"\s*:\s*"([^"]+)"""")
    private val offerIntroAmountRegex = Regex(""""introUnitAmount"\s*:\s*([0-9]+)""")
    private val offerIntroFormattedRegex = Regex(""""introFormattedPrice"\s*:\s*"([^"]+)"""")
    private val offerIntroPeriodRegex = Regex(""""introPeriodDuration"\s*:\s*"([^"]+)"""")
    private val offerIntroCyclesRegex = Regex(""""introCycleCount"\s*:\s*([0-9]+)""")
    private val offerIntroDiscountRegex = Regex(""""introDiscountPercent"\s*:\s*([0-9]+)""")
    private val offerTrialPeriodRegex = Regex(""""trialPeriodDuration"\s*:\s*"([^"]+)"""")

    fun parseCheckoutSession(json: String): StripeCheckoutSession? {
        val sessionId = sessionIdRegex.find(json)?.groupValues?.get(1) ?: return null
        val rawUrl = checkoutUrlRegex.find(json)?.groupValues?.get(1)?.replace("\\/", "/") ?: return null
        if (!rawUrl.startsWith("https://") && !rawUrl.startsWith("http://")) return null
        val provider = providerRegex.find(json)?.groupValues?.get(1)?.takeIf { it.isNotBlank() }
        return StripeCheckoutSession(sessionId = sessionId, checkoutUrl = rawUrl, provider = provider)
    }

    fun parseQuotaSnapshot(json: String): QuotaSnapshot? {
        val month = monthRegex.find(json)?.groupValues?.get(1) ?: return null
        val usedBytes = usedBytesRegex.find(json)?.groupValues?.get(1)?.toLongOrNull() ?: return null
        val limitBytes = limitBytesRegex.find(json)?.groupValues?.get(1)?.toLongOrNull()
        val remainingBytes = remainingBytesRegex.find(json)?.groupValues?.get(1)?.toLongOrNull()
        val resetsAtMs = resetsAtRegex.find(json)?.groupValues?.get(1)?.toLongOrNull() ?: 0L
        val exceeded = exceededRegex.find(json)?.groupValues?.get(1) == "true"
        return QuotaSnapshot(
            month = month,
            usedBytes = usedBytes,
            limitBytes = limitBytes,
            remainingBytes = remainingBytes,
            resetsAtMs = resetsAtMs,
            exceeded = exceeded,
        )
    }

    fun parseEntitlementStatus(json: String): BillingEntitlementStatus? {
        val plan = planRegex.find(json)?.groupValues?.get(1) ?: return null
        val expiry = expiryRegex.find(json)?.groupValues?.get(1)?.toLongOrNull()
        val billingToken = billingTokenRegex.find(json)?.groupValues?.get(1)?.takeIf { it.isNotBlank() }
        val managementUrl = managementUrlRegex.find(json)?.groupValues?.get(1)
            ?.replace("\\/", "/")
            ?.takeIf { it.startsWith("https://") }
        val quotaJson = quotaBlockRegex.find(json)?.groupValues?.get(1)
        val quota = quotaJson?.let { parseQuotaSnapshot(it) }
        return BillingEntitlementStatus(
            plan = if (plan == "paid") "paid" else "free",
            accessExpiresAtMs = expiry,
            quota = quota,
            billingAccountToken = billingToken,
            managementUrl = managementUrl,
        )
    }

    fun parseBillingPlans(json: String): DynamicBillingCatalog {
        val available = availableRegex.find(json)?.groupValues?.get(1) == "true"
        val discountPercent = discountRegex.find(json)?.groupValues?.get(1)?.toIntOrNull()
        val freeQuotaBytes = freeQuotaBytesRegex.find(json)?.groupValues?.get(1)?.toLongOrNull()
            ?: FREE_MONTHLY_QUOTA_BYTES
        val plansBlock = plansArrayRegex.find(json)?.groupValues?.get(1).orEmpty()
        var monthly: DynamicPlanOffer? = null
        var yearly: DynamicPlanOffer? = null
        for (match in planObjectRegex.findAll(plansBlock)) {
            val obj = match.value
            val id = offerIdRegex.find(obj)?.groupValues?.get(1) ?: continue
            val packageId = offerPackageIdRegex.find(obj)?.groupValues?.get(1)?.takeIf { it.isNotBlank() }
            val intervalRaw = offerIntervalRegex.find(obj)?.groupValues?.get(1) ?: continue
            val amount = offerAmountRegex.find(obj)?.groupValues?.get(1)?.toLongOrNull() ?: continue
            val currency = offerCurrencyRegex.find(obj)?.groupValues?.get(1) ?: continue
            val formatted = offerFormattedRegex.find(obj)?.groupValues?.get(1) ?: continue
            val eqMonthly = offerEqMonthlyRegex.find(obj)?.groupValues?.get(1)
            val introAmount = offerIntroAmountRegex.find(obj)?.groupValues?.get(1)?.toLongOrNull()
            val introFormatted = offerIntroFormattedRegex.find(obj)?.groupValues?.get(1)?.takeIf { it.isNotBlank() }
            val introPeriod = offerIntroPeriodRegex.find(obj)?.groupValues?.get(1)?.takeIf { it.isNotBlank() }
            val introCycles = offerIntroCyclesRegex.find(obj)?.groupValues?.get(1)?.toIntOrNull()
            val introDiscount = offerIntroDiscountRegex.find(obj)?.groupValues?.get(1)?.toIntOrNull()
            val trialPeriod = offerTrialPeriodRegex.find(obj)?.groupValues?.get(1)?.takeIf { it.isNotBlank() }
            val interval = if (intervalRaw == "year") BillingInterval.YEARLY else BillingInterval.MONTHLY
            val offer = DynamicPlanOffer(
                id = id,
                interval = interval,
                unitAmount = amount,
                currency = currency,
                formattedPrice = formatted,
                equivalentMonthlyFormatted = eqMonthly,
                packageId = packageId,
                introUnitAmount = introAmount,
                introFormattedPrice = introFormatted,
                introPeriodDuration = introPeriod,
                introCycleCount = introCycles,
                introDiscountPercent = introDiscount,
                trialPeriodDuration = trialPeriod,
            )
            if (interval == BillingInterval.MONTHLY) {
                monthly = offer
            } else {
                yearly = offer
            }
        }
        val hasPlans = available && (monthly != null || yearly != null)
        return DynamicBillingCatalog(
            available = hasPlans,
            monthly = monthly,
            yearly = yearly,
            discountPercent = discountPercent,
            freeMonthlyQuotaBytes = freeQuotaBytes,
        )
    }
}
