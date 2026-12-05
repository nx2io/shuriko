import type { AppStoreClient } from '../../infra/app-store'
import { BillingUnavailable } from '../../shared/billing'
import type {
  BillingProvider,
  ClientProof,
  EntitlementDecision,
  NotificationProof,
  NotificationResult,
} from './billing.provider'

/** Adapts StoreKit signed transactions and App Store notifications. */
export class AppStoreBillingAdapter implements BillingProvider {
  readonly id = 'app_store' as const

  constructor(private readonly appStore: AppStoreClient) {}

  async verifyClient(input: ClientProof): Promise<EntitlementDecision | null> {
    if (input.kind !== 'app_store') {
      return null
    }
    let purchase: Awaited<ReturnType<AppStoreClient['verifyTransaction']>>
    try {
      purchase = await this.appStore.verifyTransaction({
        signedTransaction: input.signedTransaction,
        billingAccountToken: input.billingAccountToken,
      })
    } catch (error) {
      if (error instanceof BillingUnavailable) {
        throw error
      }
      throw new BillingUnavailable()
    }
    if (!purchase) {
      return null
    }
    if (
      purchase.appAccountToken &&
      purchase.appAccountToken !== input.billingAccountToken.toLowerCase()
    ) {
      return null
    }
    return {
      provider: 'app_store',
      accountId: input.accountId,
      active: purchase.active,
      expiresAt: purchase.active ? purchase.expiresAt : null,
    }
  }

  async verifyNotification(input: NotificationProof): Promise<NotificationResult> {
    let notice: Awaited<ReturnType<AppStoreClient['verifyNotification']>>
    try {
      const payload = signedPayload(input.rawBody)
      if (!payload) {
        return null
      }
      notice = await this.appStore.verifyNotification(payload)
    } catch (error) {
      if (error instanceof BillingUnavailable) {
        throw error
      }
      throw new BillingUnavailable()
    }
    if (!notice) {
      return null
    }
    if (notice.ignored) {
      return { ignored: true }
    }
    return {
      provider: 'app_store',
      billingAccountToken: notice.appAccountToken,
      active: notice.active,
      expiresAt: notice.active ? notice.expiresAt : null,
    }
  }
}

function signedPayload(rawBody: string): string | null {
  try {
    const body = JSON.parse(rawBody) as { signedPayload?: unknown }
    return typeof body.signedPayload === 'string' && body.signedPayload.length > 0
      ? body.signedPayload
      : null
  } catch {
    return null
  }
}
