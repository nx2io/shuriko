import { extractBillingTokenFromEvent, type RevenueCatVerifier } from '../../infra/revenuecat'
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

const GRANT_EVENT_TYPES = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'UNCANCELLATION',
  'PRODUCT_CHANGE',
  'NON_RENEWING_PURCHASE',
  'SUBSCRIPTION_EXTENDED',
  'TEMPORARY_ENTITLEMENT_GRANT',
  'TRANSFER',
])

const REVOKE_EVENT_TYPES = new Set(['EXPIRATION'])

const PRESERVE_UNTIL_EXPIRY_EVENT_TYPES = new Set(['CANCELLATION', 'BILLING_ISSUE'])

export class RevenueCatBillingAdapter implements BillingProvider {
  readonly id = 'revenuecat' as const

  constructor(
    private readonly verifier: RevenueCatVerifier,
    private readonly now: () => number,
  ) {}

  async verifyClient(input: ClientProof): Promise<EntitlementDecision | null> {
    if (input.kind !== 'revenuecat') {
      return null
    }
    const status = await this.verifier.verifySubscriber(input.billingAccountToken)
    const active = status.active && status.expiresAt !== null && status.expiresAt > this.now()
    return {
      provider: this.id,
      active,
      expiresAt: active ? status.expiresAt : null,
      accountId: input.accountId,
      billingAccountToken: input.billingAccountToken,
      eventType: active ? 'SUBSCRIBER_SYNC_ACTIVE' : 'SUBSCRIBER_SYNC_INACTIVE',
      managementUrl: status.managementUrl ?? null,
    }
  }

  startCheckout(input: CheckoutInput): Promise<CheckoutResult | null> {
    if (!input.billingAccountToken || !this.verifier.createWebCheckoutSession) {
      return Promise.resolve(null)
    }
    return this.verifier.createWebCheckoutSession({
      billingAccountToken: input.billingAccountToken,
      interval: input.interval,
      packageId: input.packageId,
    })
  }

  listPlans(): Promise<BillingPlanOffer[] | null> {
    return this.verifier.listWebPlans ? this.verifier.listWebPlans() : Promise.resolve(null)
  }

  async verifyNotification(input: NotificationProof): Promise<NotificationResult> {
    if (!this.verifier.verifyWebhookAuth(input.signature)) {
      return null
    }
    const event = this.verifier.parseWebhook(input.rawBody)
    if (!event) {
      return null
    }
    if (event.type === 'TEST' || event.type === 'SUBSCRIBER_ALIAS') {
      return { ignored: true }
    }

    // Ignore events for unrelated entitlements when entitlement IDs are provided.
    if (
      event.entitlementIds.length > 0 &&
      !event.entitlementIds.includes(this.verifier.entitlementId)
    ) {
      return { ignored: true }
    }

    const billingAccountToken = extractBillingTokenFromEvent(event)
    if (!billingAccountToken) {
      return { ignored: true }
    }

    const nowMs = this.now()

    if (REVOKE_EVENT_TYPES.has(event.type)) {
      return {
        provider: this.id,
        active: false,
        expiresAt: null,
        billingAccountToken,
        eventType: event.type,
      }
    }

    if (PRESERVE_UNTIL_EXPIRY_EVENT_TYPES.has(event.type)) {
      // Immediate refund / customer support revocation ends access right away.
      if (event.cancelReason === 'CUSTOMER_SUPPORT') {
        return {
          provider: this.id,
          active: false,
          expiresAt: null,
          billingAccountToken,
          eventType: event.type,
        }
      }
      const stillActive = event.expirationAtMs !== null && event.expirationAtMs > nowMs
      return {
        provider: this.id,
        active: stillActive,
        expiresAt: stillActive ? event.expirationAtMs : null,
        billingAccountToken,
        eventType: event.type,
      }
    }

    if (GRANT_EVENT_TYPES.has(event.type)) {
      const active = event.expirationAtMs !== null && event.expirationAtMs > nowMs
      return {
        provider: this.id,
        active,
        expiresAt: active ? event.expirationAtMs : null,
        billingAccountToken,
        eventType: event.type,
      }
    }

    return { ignored: true }
  }
}
