import Stripe from 'stripe'

export type BillingInterval = 'monthly' | 'yearly'

export type BillingPlanOffer = {
  id: string
  interval: 'month' | 'year'
  unitAmount: number
  currency: string
  formattedPrice: string
  equivalentMonthlyFormatted?: string
}

export type StripeCheckoutInput = {
  accountId: string
  email?: string
  interval?: BillingInterval
  successUrl?: string
  cancelUrl?: string
}

export type StripeCheckoutResult = {
  sessionId: string
  checkoutUrl: string
}

export type StripeWebhookDecision = {
  accountId: string
  active: boolean
  expiresAt: number | null
  eventType: string
}

export interface StripeVerifier {
  createCheckoutSession(input: StripeCheckoutInput): Promise<StripeCheckoutResult | null>
  listPlans?(): Promise<BillingPlanOffer[] | null>
  verifyWebhook(
    rawBody: string,
    signatureHeader: string | null,
  ): Promise<StripeWebhookDecision | { ignored: true } | null>
}

const DEFAULT_SUBSCRIPTION_TTL_MS = 30 * 86_400_000

function metadataAccountId(metadata: Stripe.Metadata | null | undefined): string | null {
  const accountId = metadata?.accountId
  return accountId && accountId.length > 0 ? accountId : null
}

function secondsToMs(seconds: number | null | undefined): number | null {
  return typeof seconds === 'number' && seconds > 0 ? seconds * 1000 : null
}

function sessionAccountId(session: Stripe.Checkout.Session): string | null {
  if (session.client_reference_id) {
    return session.client_reference_id
  }
  const fromSession = metadataAccountId(session.metadata)
  if (fromSession) {
    return fromSession
  }
  const subscription = session.subscription
  if (subscription && typeof subscription !== 'string') {
    return metadataAccountId(subscription.metadata)
  }
  return null
}

function sessionExpiresAt(session: Stripe.Checkout.Session, nowMs: number): number {
  const subscription = session.subscription
  if (subscription && typeof subscription !== 'string') {
    const periodEnd = secondsToMs(subscription.items.data[0]?.current_period_end)
    if (periodEnd !== null) {
      return periodEnd
    }
  }
  return nowMs + DEFAULT_SUBSCRIPTION_TTL_MS
}

function invoiceAccountId(invoice: Stripe.Invoice): string | null {
  return (
    metadataAccountId(invoice.metadata) ??
    metadataAccountId(invoice.parent?.subscription_details?.metadata) ??
    metadataAccountId(invoice.lines.data[0]?.metadata)
  )
}

function invoiceExpiresAt(invoice: Stripe.Invoice, nowMs: number): number {
  return (
    secondsToMs(invoice.lines.data[0]?.period?.end) ??
    secondsToMs(invoice.period_end) ??
    nowMs + DEFAULT_SUBSCRIPTION_TTL_MS
  )
}

function subscriptionAccountId(subscription: Stripe.Subscription): string | null {
  return metadataAccountId(subscription.metadata)
}

function subscriptionIsEntitled(status: Stripe.Subscription.Status): boolean {
  return status === 'active' || status === 'trialing'
}

function subscriptionDecision(
  subscription: Stripe.Subscription,
  eventType: Stripe.Event['type'],
  nowMs: number,
): StripeWebhookDecision | null {
  const accountId = subscriptionAccountId(subscription)
  if (!accountId) {
    return null
  }
  const entitled = subscriptionIsEntitled(subscription.status)
  const periodEnd = secondsToMs(subscription.items.data[0]?.current_period_end)
  const expiresAt = periodEnd ?? (entitled ? nowMs + DEFAULT_SUBSCRIPTION_TTL_MS : null)
  const active = entitled && expiresAt !== null && expiresAt > nowMs
  return {
    accountId,
    active,
    expiresAt: active ? expiresAt : null,
    eventType,
  }
}

export function decisionFromStripeEvent(
  event: Stripe.Event,
  nowMs: number,
): StripeWebhookDecision | { ignored: true } | null {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object
      const accountId = sessionAccountId(session)
      if (!accountId) {
        return null
      }
      return {
        accountId,
        active: true,
        expiresAt: sessionExpiresAt(session, nowMs),
        eventType: event.type,
      }
    }
    case 'invoice.paid': {
      const invoice = event.data.object
      const accountId = invoiceAccountId(invoice)
      if (!accountId) {
        return null
      }
      return {
        accountId,
        active: true,
        expiresAt: invoiceExpiresAt(invoice, nowMs),
        eventType: event.type,
      }
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
      return subscriptionDecision(event.data.object, event.type, nowMs)
    case 'customer.subscription.deleted': {
      const accountId = subscriptionAccountId(event.data.object)
      if (!accountId) {
        return null
      }
      return {
        accountId,
        active: false,
        expiresAt: null,
        eventType: event.type,
      }
    }
    case 'invoice.payment_failed': {
      const accountId = invoiceAccountId(event.data.object)
      if (!accountId) {
        return null
      }
      return {
        accountId,
        active: false,
        expiresAt: null,
        eventType: event.type,
      }
    }
    default:
      return { ignored: true }
  }
}

async function verifiedEvent(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
): Promise<Stripe.Event | null> {
  if (!signatureHeader) {
    return null
  }
  try {
    // Bun resolves Stripe's crypto provider to SubtleCrypto, which only
    // verifies signatures asynchronously.
    return await Stripe.webhooks.constructEventAsync(rawBody, signatureHeader, secret)
  } catch {
    return null
  }
}

const PLANS_CACHE_TTL_MS = 5 * 60_000
const ZERO_DECIMAL_CURRENCIES = new Set([
  'bif',
  'clp',
  'djf',
  'gnf',
  'jpy',
  'kmf',
  'krw',
  'mga',
  'pyg',
  'rwf',
  'ugx',
  'vnd',
  'vuv',
  'xaf',
  'xof',
  'xpf',
])

function formatStripeAmount(unitAmount: number, currency: string): string {
  const lower = currency.toLowerCase()
  const divisor = ZERO_DECIMAL_CURRENCIES.has(lower) ? 1 : 100
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(unitAmount / divisor)
}

function toPlanOffer(price: Stripe.Price): BillingPlanOffer | null {
  if (!price.active || typeof price.unit_amount !== 'number' || !price.recurring) {
    return null
  }
  const interval = price.recurring.interval
  if (interval !== 'month' && interval !== 'year') {
    return null
  }
  const offer: BillingPlanOffer = {
    id: price.id,
    interval,
    unitAmount: price.unit_amount,
    currency: price.currency.toLowerCase(),
    formattedPrice: formatStripeAmount(price.unit_amount, price.currency),
  }
  if (interval === 'year') {
    offer.equivalentMonthlyFormatted = formatStripeAmount(
      Math.round(price.unit_amount / 12),
      price.currency,
    )
  }
  return offer
}

export class LiveStripeVerifier implements StripeVerifier {
  private readonly client: Stripe
  private cachedPlans: { expiresAt: number; offers: BillingPlanOffer[] } | null = null

  constructor(
    private readonly options: {
      secretKey: string
      webhookSecret: string
      priceIdMonthly: string
      priceIdYearly?: string
      defaultSuccessUrl: string
      defaultCancelUrl: string
    },
    private readonly now: () => number,
  ) {
    this.client = new Stripe(options.secretKey)
  }

  async createCheckoutSession(input: StripeCheckoutInput): Promise<StripeCheckoutResult | null> {
    const selectedPriceId =
      input.interval === 'yearly' ? this.options.priceIdYearly : this.options.priceIdMonthly
    if (!selectedPriceId) {
      return null
    }
    try {
      const params: Stripe.Checkout.SessionCreateParams = {
        mode: 'subscription',
        client_reference_id: input.accountId,
        metadata: {
          accountId: input.accountId,
          interval: input.interval ?? 'monthly',
        },
        subscription_data: {
          metadata: {
            accountId: input.accountId,
            interval: input.interval ?? 'monthly',
          },
        },
        line_items: [{ price: selectedPriceId, quantity: 1 }],
        success_url: input.successUrl ?? this.options.defaultSuccessUrl,
        cancel_url: input.cancelUrl ?? this.options.defaultCancelUrl,
      }
      const session: Stripe.Checkout.Session = await this.client.checkout.sessions.create(params)
      if (!session.url) {
        return null
      }
      return {
        sessionId: session.id,
        checkoutUrl: session.url,
      }
    } catch {
      return null
    }
  }

  async listPlans(): Promise<BillingPlanOffer[] | null> {
    const currentNow = this.now()
    if (this.cachedPlans && this.cachedPlans.expiresAt > currentNow) {
      return this.cachedPlans.offers
    }
    const ids = [
      this.options.priceIdMonthly,
      ...(this.options.priceIdYearly ? [this.options.priceIdYearly] : []),
    ].filter((id) => id.length > 0)
    if (ids.length === 0) {
      return null
    }
    try {
      const retrieved = await Promise.all(ids.map((id) => this.client.prices.retrieve(id)))
      const offers = retrieved
        .map(toPlanOffer)
        .filter((offer): offer is BillingPlanOffer => offer !== null)
      if (offers.length === 0) {
        return null
      }
      this.cachedPlans = {
        expiresAt: currentNow + PLANS_CACHE_TTL_MS,
        offers,
      }
      return offers
    } catch {
      return null
    }
  }

  async verifyWebhook(
    rawBody: string,
    signatureHeader: string | null,
  ): Promise<StripeWebhookDecision | { ignored: true } | null> {
    const event = await verifiedEvent(rawBody, signatureHeader, this.options.webhookSecret)
    if (!event) {
      return null
    }
    return decisionFromStripeEvent(event, this.now())
  }
}

export class StubStripeVerifier implements StripeVerifier {
  constructor(
    private readonly now: () => number,
    private readonly webhookSecret: string = 'whsec_test_secret',
    private readonly plans: BillingPlanOffer[] | null = null,
  ) {}

  async createCheckoutSession(input: StripeCheckoutInput): Promise<StripeCheckoutResult | null> {
    const suffix = input.interval === 'yearly' ? '_yearly' : ''
    return {
      sessionId: `cs_test_${input.accountId}${suffix}`,
      checkoutUrl: `https://checkout.stripe.com/c/pay/cs_test_${encodeURIComponent(input.accountId)}${suffix}`,
    }
  }

  async listPlans(): Promise<BillingPlanOffer[] | null> {
    return this.plans
  }

  async verifyWebhook(
    rawBody: string,
    signatureHeader: string | null,
  ): Promise<StripeWebhookDecision | { ignored: true } | null> {
    const event = await verifiedEvent(rawBody, signatureHeader, this.webhookSecret)
    if (!event) {
      return null
    }
    return decisionFromStripeEvent(event, this.now())
  }
}
