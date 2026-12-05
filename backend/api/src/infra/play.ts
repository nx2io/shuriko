import { BillingUnavailable } from '../shared/billing'

export type PlayDecision = {
  active: boolean
  expiresAt: number | null
}

export type PlayVerification = PlayDecision & {
  obfuscatedAccountId: string | null
}

const ENTITLED = new Set([
  'SUBSCRIPTION_STATE_ACTIVE',
  'SUBSCRIPTION_STATE_IN_GRACE_PERIOD',
  'SUBSCRIPTION_STATE_CANCELED',
])

type SubscriptionV2 = {
  subscriptionState?: string
  lineItems?: { productId?: string; expiryTime?: string }[]
}

export function parseSubscriptionV2(
  body: unknown,
  productId: string | null,
  now: number,
): PlayDecision {
  const subscription = body as SubscriptionV2
  if (!subscription || !ENTITLED.has(subscription.subscriptionState ?? '')) {
    return { active: false, expiresAt: null }
  }
  const expiries = (subscription.lineItems ?? [])
    .filter((item) => item.expiryTime && (productId === null || item.productId === productId))
    .map((item) => Date.parse(item.expiryTime ?? ''))
    .filter((time) => Number.isFinite(time))
  if (expiries.length === 0) {
    return { active: false, expiresAt: null }
  }
  const expiresAt = Math.max(...expiries)
  if (expiresAt <= now) {
    return { active: false, expiresAt }
  }
  return { active: true, expiresAt }
}

export type PlayVerifyInput = {
  packageName: string
  /** Null accepts any line item. Client verify passes the product the app bought. */
  productId: string | null
  purchaseToken: string
}

export type PlayVerifier = {
  verify(input: PlayVerifyInput): Promise<PlayVerification | null>
}

function obfuscatedAccountId(body: unknown): string | null {
  const identifiers = (
    body as {
      externalAccountIdentifiers?: {
        obfuscatedExternalAccountId?: unknown
      }
    }
  ).externalAccountIdentifiers
  const id = identifiers?.obfuscatedExternalAccountId
  return typeof id === 'string' && id.length > 0 ? id : null
}

function acknowledgementPending(body: unknown): boolean {
  return (
    (body as { acknowledgementState?: unknown }).acknowledgementState ===
    'ACKNOWLEDGEMENT_STATE_PENDING'
  )
}

export class StubPlayVerifier implements PlayVerifier {
  constructor(private readonly now: () => number) {}

  async verify(input: PlayVerifyInput): Promise<PlayVerification | null> {
    if (input.purchaseToken === 'dev-valid') {
      return {
        active: true,
        expiresAt: this.now() + 30 * 86_400_000,
        obfuscatedAccountId: null,
      }
    }
    if (input.purchaseToken === 'dev-expired') {
      return {
        active: false,
        expiresAt: this.now() - 1000,
        obfuscatedAccountId: null,
      }
    }
    return null
  }
}

export class GooglePlayVerifier implements PlayVerifier {
  constructor(
    private readonly token: () => Promise<string>,
    private readonly now: () => number,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async verify(input: PlayVerifyInput): Promise<PlayVerification | null> {
    const accessToken = await this.token()
    const tokenPath = encodeURIComponent(input.purchaseToken)
    const root =
      'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/' +
      `${encodeURIComponent(input.packageName)}/purchases/subscriptionsv2/tokens/` +
      tokenPath
    const response = await this.fetchImpl(root, {
      headers: { authorization: `Bearer ${accessToken}` },
      redirect: 'error',
    })
    if (response.status === 400 || response.status === 404) {
      return null
    }
    if (!response.ok) {
      throw new BillingUnavailable()
    }
    const body: unknown = await response.json()
    const decision = parseSubscriptionV2(body, input.productId, this.now())
    if (decision.active && acknowledgementPending(body)) {
      const acknowledged = await this.fetchImpl(`${root}:acknowledge`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json',
        },
        body: '{}',
        redirect: 'error',
      })
      if (!acknowledged.ok) {
        throw new BillingUnavailable()
      }
    }
    return {
      ...decision,
      obfuscatedAccountId: obfuscatedAccountId(body),
    }
  }
}
