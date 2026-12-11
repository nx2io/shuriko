export type BillingProviderId = 'stripe' | 'play' | 'app_store' | 'revenuecat'

export type EntitlementDecision = {
  provider: BillingProviderId
  active: boolean
  expiresAt: number | null
  accountId?: string
  billingAccountToken?: string
  eventType?: string
  managementUrl?: string | null
}

export type NotificationResult = EntitlementDecision | { ignored: true } | null

export type BillingInterval = 'monthly' | 'yearly'

export type BillingPlanOffer = {
  id: string
  packageId?: string
  interval: 'month' | 'year'
  unitAmount: number
  currency: string
  formattedPrice: string
  equivalentMonthlyFormatted?: string
  introUnitAmount?: number
  introFormattedPrice?: string
  introPeriodDuration?: string
  introCycleCount?: number
  introDiscountPercent?: number
  trialPeriodDuration?: string
}

export type CheckoutInput = {
  accountId: string
  billingAccountToken?: string
  email?: string
  interval?: BillingInterval
  packageId?: string
  successUrl?: string
  cancelUrl?: string
}

export type CheckoutResult = {
  sessionId: string
  checkoutUrl: string
  provider?: 'revenuecat_web' | 'stripe'
}

export type ClientProof =
  | {
      kind: 'play'
      accountId: string
      billingAccountToken: string
      packageName: string
      productId: string
      purchaseToken: string
    }
  | {
      kind: 'app_store'
      accountId: string
      billingAccountToken: string
      signedTransaction: string
    }
  | {
      kind: 'revenuecat'
      accountId: string
      billingAccountToken: string
    }

export type NotificationProof = {
  rawBody: string
  signature: string | null
}

/** One store, translated to the entitlement decision the repository stores. */
export interface BillingProvider {
  readonly id: BillingProviderId
  verifyClient(input: ClientProof): Promise<EntitlementDecision | null>
  verifyNotification(input: NotificationProof): Promise<NotificationResult>
  startCheckout?(input: CheckoutInput): Promise<CheckoutResult | null>
  listPlans?(): Promise<BillingPlanOffer[] | null>
}

export type BillingGateway = {
  stripe: BillingProvider
  play: BillingProvider
  appStore: BillingProvider
  revenuecat: BillingProvider
}
