const LABEL = /^[a-z0-9_]{1,32}$/

export class Metrics {
  private readonly counts = new Map<string, number>()
  private readonly billing = new Map<string, number>()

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
    return body
  }
}
