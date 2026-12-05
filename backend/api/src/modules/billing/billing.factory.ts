import type { AppConfig } from '../../config'
import {
  appleRootCertificates,
  type AppStoreClient,
  LiveAppStoreClient,
  StubAppStoreClient,
} from '../../infra/app-store'
import { googleAccessToken, type ServiceAccount } from '../../infra/google'
import { GooglePlayVerifier, type PlayVerifier, StubPlayVerifier } from '../../infra/play'
import {
  LiveRevenueCatVerifier,
  type RevenueCatVerifier,
  StubRevenueCatVerifier,
} from '../../infra/revenuecat'
import { LiveStripeVerifier, type StripeVerifier, StubStripeVerifier } from '../../infra/stripe'
import type { Logger } from '../../shared/log'
import type { Metrics } from '../../shared/metrics'
import { AppStoreBillingAdapter } from './app-store.adapter'
import { AuditedBillingProvider } from './billing.decorator'
import type { BillingGateway, BillingProvider } from './billing.provider'
import { PlayBillingAdapter } from './play.adapter'
import { RevenueCatBillingAdapter } from './revenuecat.adapter'
import { StripeBillingAdapter } from './stripe.adapter'

const PLAY_SCOPE = 'https://www.googleapis.com/auth/androidpublisher'

export type BillingFactoryHooks = {
  now: () => number
  serviceAccount: ServiceAccount | null
  applePrivateKeyPem: string | null
  accessToken?: (account: ServiceAccount, scope: string) => Promise<string>
  play?: PlayVerifier
  stripe?: StripeVerifier
  appStore?: AppStoreClient
  revenuecat?: RevenueCatVerifier
  fetchImpl?: typeof fetch
}

/**
 * Process-wide factory. It holds no request state. Each `gateway` call builds new providers so
 * tests can inject their own verifiers.
 */
export class BillingProviderFactory {
  private static instance: BillingProviderFactory | null = null

  private constructor() {}

  static getInstance(): BillingProviderFactory {
    BillingProviderFactory.instance ??= new BillingProviderFactory()
    return BillingProviderFactory.instance
  }

  gateway(
    config: AppConfig,
    hooks: BillingFactoryHooks,
    log: Logger,
    metrics: Metrics,
  ): BillingGateway {
    const wrap = (provider: BillingProvider) => new AuditedBillingProvider(provider, log, metrics)
    return {
      stripe: wrap(this.createStripe(config, hooks)),
      play: wrap(this.createPlay(config, hooks)),
      appStore: wrap(this.createAppStore(config, hooks)),
      revenuecat: wrap(this.createRevenueCat(config, hooks)),
    }
  }

  private createStripe(config: AppConfig, hooks: BillingFactoryHooks): BillingProvider {
    const priceIdMonthly = config.stripePriceIdMonthly ?? config.stripePriceId
    const stripe =
      hooks.stripe ??
      (config.stripeMode === 'live' &&
      config.stripeSecretKey &&
      config.stripeWebhookSecret &&
      priceIdMonthly
        ? new LiveStripeVerifier(
            {
              secretKey: config.stripeSecretKey,
              webhookSecret: config.stripeWebhookSecret,
              priceIdMonthly,
              priceIdYearly: config.stripePriceIdYearly,
              defaultSuccessUrl: config.stripeSuccessUrl,
              defaultCancelUrl: config.stripeCancelUrl,
            },
            hooks.now,
          )
        : new StubStripeVerifier(hooks.now, config.stripeWebhookSecret ?? 'whsec_test_secret'))
    return new StripeBillingAdapter(stripe)
  }

  private createPlay(config: AppConfig, hooks: BillingFactoryHooks): BillingProvider {
    const live = config.playMode === 'live' && hooks.serviceAccount !== null
    const play =
      hooks.play ??
      (live && hooks.serviceAccount
        ? new GooglePlayVerifier(
            () => {
              const account = hooks.serviceAccount
              if (!account) {
                throw new Error('play service account is missing')
              }
              return (hooks.accessToken ?? googleAccessToken)(account, PLAY_SCOPE)
            },
            hooks.now,
            hooks.fetchImpl,
          )
        : new StubPlayVerifier(hooks.now))
    return new PlayBillingAdapter(
      play,
      live && !hooks.play ? 'live' : 'stub',
      config.packageName,
      hooks.now,
    )
  }

  private createAppStore(config: AppConfig, hooks: BillingFactoryHooks): BillingProvider {
    const ready =
      config.appStoreMode === 'live' &&
      hooks.applePrivateKeyPem !== null &&
      Boolean(config.appleIssuerId && config.appleKeyId && config.appleBundleId)
    const client =
      hooks.appStore ??
      (ready && hooks.applePrivateKeyPem && config.appleIssuerId && config.appleKeyId
        ? new LiveAppStoreClient({
            bundleId: config.appleBundleId,
            productId: config.appleProductId,
            issuerId: config.appleIssuerId,
            keyId: config.appleKeyId,
            privateKeyPem: hooks.applePrivateKeyPem,
            roots: appleRootCertificates(),
            now: hooks.now,
            fetchImpl: hooks.fetchImpl,
          })
        : new StubAppStoreClient(hooks.now))
    return new AppStoreBillingAdapter(client)
  }

  private createRevenueCat(config: AppConfig, hooks: BillingFactoryHooks): BillingProvider {
    const hasLiveWebConfig = Boolean(
      config.revenueCatWebApiKey || config.revenueCatWebPurchaseLinkUrl,
    )
    const live =
      (config.revenueCatMode === 'live' && Boolean(config.revenueCatWebhookAuth)) ||
      hasLiveWebConfig
    const verifier =
      hooks.revenuecat ??
      (live
        ? new LiveRevenueCatVerifier({
            secretKey: config.revenueCatSecretKey,
            webhookAuth: config.revenueCatWebhookAuth ?? 'rc_test_webhook_secret',
            entitlementId: config.revenueCatEntitlementId,
            webAppId: config.revenueCatWebAppId,
            webApiKey: config.revenueCatWebApiKey,
            webPurchaseLinkUrl: config.revenueCatWebPurchaseLinkUrl,
            webOfferingId: config.revenueCatWebOfferingId,
            webPackageMonthly: config.revenueCatWebPackageMonthly,
            webPackageYearly: config.revenueCatWebPackageYearly,
            webCurrency: config.revenueCatWebCurrency,
            webCustomerPortalUrl: config.revenueCatWebCustomerPortalUrl,
            now: hooks.now,
            fetchImpl: hooks.fetchImpl,
          })
        : new StubRevenueCatVerifier(
            hooks.now,
            config.revenueCatWebhookAuth ?? 'rc_test_webhook_secret',
            config.revenueCatEntitlementId,
          ))
    return new RevenueCatBillingAdapter(verifier, hooks.now)
  }
}
