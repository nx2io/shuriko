import {
  type Account,
  type AccountStore,
  isBillingAccountToken,
  type ProviderExpiresAt,
} from '../../infra/store'
import type { Clock } from '../../shared/clock'
import type { EntitlementDecision } from './billing.provider'

export type CurrentEntitlement = {
  plan: 'free' | 'paid'
  accessExpiresAt: number | null
  billingAccountToken: string
}

/** The only writer of plan, expiry, and the per-store expiry map. */
export class AccountEntitlementRepository {
  constructor(
    private readonly accounts: AccountStore,
    private readonly clock: Clock,
  ) {}

  async ensureBillingToken(account: Account): Promise<Account> {
    if (isBillingAccountToken(account.billingAccountToken)) {
      return account
    }
    const billingAccountToken = crypto.randomUUID()
    await this.accounts.update(account.id, { billingAccountToken })
    return { ...account, billingAccountToken }
  }

  findByBillingToken(token: string): Promise<Account | null> {
    return this.accounts.findByBillingToken(token)
  }

  current(account: Account, now: number): CurrentEntitlement {
    const active =
      account.plan === 'paid' && (account.accessExpiresAt === null || account.accessExpiresAt > now)
    return {
      plan: active ? 'paid' : 'free',
      accessExpiresAt: active ? account.accessExpiresAt : null,
      billingAccountToken: account.billingAccountToken,
    }
  }

  async apply(
    accountId: string,
    decision: EntitlementDecision,
  ): Promise<{ plan: 'free' | 'paid'; accessExpiresAt: number | null } | null> {
    const account = await this.accounts.findById(accountId)
    if (!account) {
      return null
    }
    const now = this.clock.now()
    const key = decision.provider === 'app_store' ? 'appStore' : decision.provider
    const entitled = decision.active && decision.expiresAt !== null && decision.expiresAt > now
    const providerExpiresAt: ProviderExpiresAt = {
      ...account.providerExpiresAt,
      [key]: entitled ? decision.expiresAt : null,
    }
    // Paid access that no store entry currently explains is a grant issued directly on the
    // account (support or dev grant: plan "paid" with accessExpiresAt set, providerExpiresAt
    // empty). A store reporting itself inactive must not revoke that grant; it only owns the
    // expiry it previously recorded. When a store entry does explain the paid access, the
    // account expiry mirrors that store, so a revocation clears it as before.
    const unattributedGrant =
      bestExpiry(account.providerExpiresAt, now) === null &&
      account.plan === 'paid' &&
      account.accessExpiresAt !== null &&
      account.accessExpiresAt > now
        ? account.accessExpiresAt
        : null
    const storeExpiry = bestExpiry(providerExpiresAt, now)
    const candidates = [storeExpiry, unattributedGrant].filter(
      (value): value is number => value !== null,
    )
    const accessExpiresAt = candidates.length > 0 ? Math.max(...candidates) : null
    const plan = accessExpiresAt === null ? 'free' : 'paid'
    await this.accounts.update(accountId, {
      providerExpiresAt,
      plan,
      accessExpiresAt,
    })
    return { plan, accessExpiresAt }
  }

  async grantDev(
    accountId: string,
    accessExpiresAt: number,
  ): Promise<{ plan: 'paid'; accessExpiresAt: number }> {
    await this.accounts.update(accountId, { plan: 'paid', accessExpiresAt })
    return { plan: 'paid', accessExpiresAt }
  }
}

export function bestExpiry(expires: ProviderExpiresAt, now: number): number | null {
  const values = [expires.stripe, expires.play, expires.appStore, expires.revenuecat].filter(
    (value): value is number => typeof value === 'number' && value > now,
  )
  if (values.length === 0) {
    return null
  }
  return Math.max(...values)
}
