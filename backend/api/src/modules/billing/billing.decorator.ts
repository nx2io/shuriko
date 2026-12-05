import type { Logger } from '../../shared/log'
import type { Metrics } from '../../shared/metrics'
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

/**
 * Records provider, operation, and outcome. The proof, token, and raw body are not passed to the
 * logger.
 */
export class AuditedBillingProvider implements BillingProvider {
  readonly id: BillingProvider['id']

  constructor(
    private readonly inner: BillingProvider,
    private readonly log: Logger,
    private readonly metrics: Metrics,
  ) {
    this.id = inner.id
  }

  verifyClient(input: ClientProof): Promise<EntitlementDecision | null> {
    return this.record(
      'verify_client',
      () => this.inner.verifyClient(input),
      (result) => (result === null ? 'invalid' : result.active ? 'paid' : 'free'),
    )
  }

  verifyNotification(input: NotificationProof): Promise<NotificationResult> {
    return this.record(
      'verify_notification',
      () => this.inner.verifyNotification(input),
      (result) => {
        if (result === null) {
          return 'invalid'
        }
        if ('ignored' in result) {
          return 'ignored'
        }
        return result.active ? 'paid' : 'free'
      },
    )
  }

  startCheckout(input: CheckoutInput): Promise<CheckoutResult | null> {
    const checkout = this.inner.startCheckout
    if (!checkout) {
      return Promise.resolve(null)
    }
    return this.record(
      'checkout',
      () => checkout.call(this.inner, input),
      (result) => (result === null ? 'invalid' : 'checkout'),
    )
  }

  listPlans(): Promise<BillingPlanOffer[] | null> {
    const list = this.inner.listPlans
    if (!list) {
      return Promise.resolve(null)
    }
    return this.record(
      'list_plans',
      () => list.call(this.inner),
      (result) => (result && result.length > 0 ? 'plans' : 'unavailable'),
    )
  }

  private async record<T>(
    operation: string,
    run: () => Promise<T>,
    classify: (result: T) => string,
  ): Promise<T> {
    const started = performance.now()
    try {
      const result = await run()
      this.finish(operation, classify(result), started)
      return result
    } catch (error) {
      this.finish(operation, 'error', started)
      throw error
    }
  }

  private finish(operation: string, outcome: string, started: number): void {
    this.metrics.incBilling(this.id, outcome)
    this.log.info({
      msg: 'billing',
      provider: this.id,
      operation,
      outcome,
      durationMs: Math.max(0, Math.round(performance.now() - started)),
    })
  }
}
