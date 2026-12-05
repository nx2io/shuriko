import { parseSubscriptionV2, type PlayVerifier } from '../../infra/play'
import { BillingUnavailable } from '../../shared/billing'
import type {
  BillingProvider,
  ClientProof,
  EntitlementDecision,
  NotificationProof,
  NotificationResult,
} from './billing.provider'

type RtdnSubscription = {
  kind: 'subscription'
  packageName: string
  purchaseToken: string
  decoded: Record<string, unknown>
}

/** Adapts Play subscriptionsv2, including acknowledge, to the shared billing port. */
export class PlayBillingAdapter implements BillingProvider {
  readonly id = 'play' as const

  constructor(
    private readonly play: PlayVerifier,
    private readonly mode: 'stub' | 'live',
    private readonly packageName: string,
    private readonly now: () => number,
  ) {}

  async verifyClient(input: ClientProof): Promise<EntitlementDecision | null> {
    if (input.kind !== 'play') {
      return null
    }
    const purchase = await this.play.verify({
      packageName: input.packageName,
      productId: input.productId,
      purchaseToken: input.purchaseToken,
    })
    if (!purchase) {
      return null
    }
    if (
      purchase.obfuscatedAccountId &&
      purchase.obfuscatedAccountId.toLowerCase() !== input.billingAccountToken.toLowerCase()
    ) {
      return null
    }
    return {
      provider: 'play',
      accountId: input.accountId,
      active: purchase.active,
      expiresAt: purchase.active ? purchase.expiresAt : null,
    }
  }

  async verifyNotification(input: NotificationProof): Promise<NotificationResult> {
    const notice = parseRtdn(input.rawBody)
    if (!notice) {
      return null
    }
    if (notice.kind === 'ignored') {
      return { ignored: true }
    }
    if (notice.packageName !== this.packageName) {
      return { ignored: true }
    }
    if (this.mode === 'stub') {
      return stubDecision(notice, this.now())
    }
    let purchase: Awaited<ReturnType<PlayVerifier['verify']>>
    try {
      purchase = await this.play.verify({
        packageName: notice.packageName,
        productId: null,
        purchaseToken: notice.purchaseToken,
      })
    } catch (error) {
      if (error instanceof BillingUnavailable) {
        throw error
      }
      throw new BillingUnavailable()
    }
    if (!purchase?.obfuscatedAccountId) {
      return { ignored: true }
    }
    return {
      provider: 'play',
      billingAccountToken: purchase.obfuscatedAccountId.toLowerCase(),
      active: purchase.active,
      expiresAt: purchase.active ? purchase.expiresAt : null,
    }
  }
}

function stubDecision(notice: RtdnSubscription, now: number): NotificationResult {
  const token = notice.decoded.obfuscatedExternalAccountId
  if (typeof token !== 'string' || token.length === 0) {
    return { ignored: true }
  }
  const decision = parseSubscriptionV2(notice.decoded, null, now)
  return {
    provider: 'play',
    billingAccountToken: token.toLowerCase(),
    active: decision.active,
    expiresAt: decision.active ? decision.expiresAt : null,
  }
}

export function parseRtdn(rawBody: string): { kind: 'ignored' } | RtdnSubscription | null {
  let body: unknown
  try {
    body = JSON.parse(rawBody)
  } catch {
    return null
  }
  if (body === null || typeof body !== 'object') {
    return null
  }
  const data = (body as { message?: { data?: unknown } }).message?.data
  if (typeof data !== 'string' || data.length === 0) {
    return null
  }
  let decoded: unknown
  try {
    decoded = JSON.parse(Buffer.from(data, 'base64').toString())
  } catch {
    return null
  }
  if (decoded === null || typeof decoded !== 'object') {
    return null
  }
  const record = decoded as Record<string, unknown>
  const note = record.subscriptionNotification
  if (note === null || typeof note !== 'object') {
    return { kind: 'ignored' }
  }
  const purchaseToken = (note as { purchaseToken?: unknown }).purchaseToken
  const packageName = record.packageName
  if (typeof purchaseToken !== 'string' || purchaseToken.length === 0) {
    return { kind: 'ignored' }
  }
  if (typeof packageName !== 'string' || packageName.length === 0) {
    return null
  }
  return { kind: 'subscription', packageName, purchaseToken, decoded: record }
}
