// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { CachingLimits, parseRemoteConfig, StaticLimits } from './limits'

const FALLBACK = {
  rewardSeconds: 21_600,
  paidTokenCapSeconds: 86_400,
  freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
}

describe('infra/limits', () => {
  test('StaticLimits returns configured limits', async () => {
    const limits = new StaticLimits(FALLBACK)
    expect(await limits.get()).toEqual(FALLBACK)
  })

  test('remote config falls back when a value is missing or non-positive', () => {
    expect(
      parseRemoteConfig(
        {
          parameters: {
            reward_seconds: { defaultValue: { value: '60' } },
            paid_token_cap_seconds: { defaultValue: { value: '-5' } },
            free_monthly_quota_bytes: { defaultValue: { value: 'not-a-number' } },
          },
        },
        FALLBACK,
      ),
    ).toEqual({
      rewardSeconds: 60,
      paidTokenCapSeconds: 86_400,
      freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
    })
  })

  test('CachingLimits caches for 5 minutes and falls back on fetch error', async () => {
    let now = 1_000_000
    let calls = 0
    let shouldFail = false
    const limits = new CachingLimits(
      FALLBACK,
      async () => {
        calls++
        if (shouldFail) {
          throw new Error('network down')
        }
        return {
          rewardSeconds: 1800 * calls,
          paidTokenCapSeconds: 86_400,
          freeMonthlyQuotaBytes: FALLBACK.freeMonthlyQuotaBytes,
        }
      },
      () => now,
    )

    expect((await limits.get()).rewardSeconds).toBe(1800)
    expect(calls).toBe(1)

    now += 299_999
    expect((await limits.get()).rewardSeconds).toBe(1800)
    expect(calls).toBe(1)

    now += 1
    expect((await limits.get()).rewardSeconds).toBe(3600)
    expect(calls).toBe(2)

    now += 300_000
    shouldFail = true
    expect(await limits.get()).toEqual(FALLBACK)
  })
})
