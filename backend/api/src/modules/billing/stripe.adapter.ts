import type { StripeVerifier } from '../../infra/stripe'
import type {
  BillingPlanOffer,
  BillingProvider,
  CheckoutInput,
  CheckoutResult,
  ClientProof,
  EntitlementDecision,
  NotificationProof,
  NotificationResult,
} from './billing.provider'

/** Adapts the Stripe SDK client to the shared billing port. */
export class StripeBillingAdapter implements BillingProvider {
  readonly id = 'stripe' as const

  constructor(private readonly stripe: StripeVerifier) {}

  async verifyClient(_input: ClientProof): Promise<EntitlementDecision | null> {
    return null
  }

  async verifyNotification(input: NotificationProof): Promise<NotificationResult> {
    const decision = await this.stripe.verifyWebhook(input.rawBody, input.signature)
    if (!decision) {
      return null
    }
    if ('ignored' in decision) {
      return { ignored: true }
    }
    return {
      provider: 'stripe',
      accountId: decision.accountId,
      active: decision.active,
      expiresAt: decision.expiresAt,
      eventType: decision.eventType,
    }
  }

  startCheckout(input: CheckoutInput): Promise<CheckoutResult | null> {
    return this.stripe.createCheckoutSession(input)
  }

  listPlans(): Promise<BillingPlanOffer[] | null> {
    return this.stripe.listPlans ? this.stripe.listPlans() : Promise.resolve(null)
  }
}
