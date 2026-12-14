// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { Metrics } from './metrics'

describe('shared/metrics', () => {
  test('inc records HTTP request status classes and escapes route quotes/backslashes', () => {
    const metrics = new Metrics()
    metrics.inc('/v1/tokens/sign', 200)
    metrics.inc('/v1/tokens/sign', 201)
    metrics.inc('/v1/"weird\\path"', 404)

    const text = metrics.text()
    expect(text).toContain('http_requests_total{route="/v1/tokens/sign",status="2xx"} 2')
    expect(text).toContain('http_requests_total{route="/v1/\\"weird\\\\path\\"",status="4xx"} 1')
  })

  test('incBilling accepts valid label tokens and drops invalid labels', () => {
    const metrics = new Metrics()
    metrics.incBilling('stripe', 'paid')
    metrics.incBilling('stripe', 'paid')
    metrics.incBilling('bad-provider!', 'paid')
    metrics.incBilling('stripe', 'BAD_OUTCOME')

    const text = metrics.text()
    expect(text).toContain('billing_events_total{provider="stripe",outcome="paid"} 2')
    expect(text).not.toContain('bad-provider')
    expect(text).not.toContain('BAD_OUTCOME')
  })

  test('observeRedeem records outcome counters, histogram buckets, sum, and count', () => {
    const metrics = new Metrics()
    metrics.observeRedeem('admitted', 0.5)
    metrics.observeRedeem('replayed', 12)
    metrics.observeRedeem('invalid_label!', -5)

    const text = metrics.text()
    expect(text).toContain('token_redeem_outcomes_total{outcome="admitted"} 1')
    expect(text).toContain('token_redeem_outcomes_total{outcome="replayed"} 1')
    expect(text).not.toContain('invalid_label!')
    expect(text).toContain('token_redeem_duration_ms_bucket{le="1"} 2')
    expect(text).toContain('token_redeem_duration_ms_bucket{le="10"} 2')
    expect(text).toContain('token_redeem_duration_ms_bucket{le="25"} 3')
    expect(text).toContain('token_redeem_duration_ms_bucket{le="+Inf"} 3')
    expect(text).toContain('token_redeem_duration_ms_sum 12.500')
    expect(text).toContain('token_redeem_duration_ms_count 3')
  })
})
