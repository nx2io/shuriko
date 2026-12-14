const LABEL = /^[a-z0-9_]{1,32}$/
const REDEEM_BUCKETS_MS = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000]

export class Metrics {
  private readonly counts = new Map<string, number>()
  private readonly billing = new Map<string, number>()
  private readonly redeemOutcomes = new Map<string, number>()
  private readonly redeemBuckets = new Array<number>(REDEEM_BUCKETS_MS.length + 1).fill(0)
  private redeemCount = 0
  private redeemDurationSumMs = 0

  inc(route: string, status: number) {
    const key = `${route}|${Math.floor(status / 100)}xx`
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1)
  }

  incBilling(provider: string, outcome: string) {
    if (!LABEL.test(provider) || !LABEL.test(outcome)) {
      return
    }
    const key = `${provider}|${outcome}`
    this.billing.set(key, (this.billing.get(key) ?? 0) + 1)
  }

  observeRedeem(outcome: string, durationMs: number) {
    if (LABEL.test(outcome)) {
      this.redeemOutcomes.set(outcome, (this.redeemOutcomes.get(outcome) ?? 0) + 1)
    }
    const safeMs = Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : 0
    this.redeemCount += 1
    this.redeemDurationSumMs += safeMs
    for (let i = 0; i < REDEEM_BUCKETS_MS.length; i++) {
      if (safeMs <= REDEEM_BUCKETS_MS[i]) {
        this.redeemBuckets[i] += 1
      }
    }
    this.redeemBuckets[REDEEM_BUCKETS_MS.length] += 1
  }

  text(): string {
    let body =
      '# HELP http_requests_total Requests by route template and status class\n# TYPE http_requests_total counter\n'
    for (const [key, value] of this.counts) {
      const splitAt = key.lastIndexOf('|')
      const route = key.slice(0, splitAt).replaceAll('\\', '\\\\').replaceAll('"', '\\"')
      const status = key.slice(splitAt + 1)
      body += `http_requests_total{route="${route}",status="${status}"} ${value}\n`
    }
    if (this.billing.size > 0) {
      body +=
        '# HELP billing_events_total Billing provider outcomes\n# TYPE billing_events_total counter\n'
      for (const [key, value] of this.billing) {
        const splitAt = key.indexOf('|')
        const provider = key.slice(0, splitAt)
        const outcome = key.slice(splitAt + 1)
        body += `billing_events_total{provider="${provider}",outcome="${outcome}"} ${value}\n`
      }
    }
    if (this.redeemCount > 0) {
      body +=
        '# HELP token_redeem_outcomes_total Central blind-token redemption outcomes\n# TYPE token_redeem_outcomes_total counter\n'
      for (const [outcome, value] of this.redeemOutcomes) {
        body += `token_redeem_outcomes_total{outcome="${outcome}"} ${value}\n`
      }
      body +=
        '# HELP token_redeem_duration_ms Central atomic token redemption latency in milliseconds\n# TYPE token_redeem_duration_ms histogram\n'
      for (let i = 0; i < REDEEM_BUCKETS_MS.length; i++) {
        body += `token_redeem_duration_ms_bucket{le="${REDEEM_BUCKETS_MS[i]}"} ${this.redeemBuckets[i]}\n`
      }
      body += `token_redeem_duration_ms_bucket{le="+Inf"} ${this.redeemBuckets[REDEEM_BUCKETS_MS.length]}\n`
      body += `token_redeem_duration_ms_sum ${this.redeemDurationSumMs.toFixed(3)}\n`
      body += `token_redeem_duration_ms_count ${this.redeemCount}\n`
    }
    return body
  }
}
