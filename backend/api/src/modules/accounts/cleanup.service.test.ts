// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test'

import { isUnusedGuest, unusedGuestCutoffMs } from './cleanup.service'

const NOW = Date.parse('2026-12-26T12:00:00Z')
const CUTOFF = unusedGuestCutoffMs(NOW)
const OLD = Date.parse('2026-06-10T00:00:00Z')

const guest = {
  email: '',
  passwordHash: null,
  hasPassword: false,
  isGuest: true,
  plan: 'free',
  accessExpiresAt: null,
  billingAccountToken: '',
  providerExpiresAt: {},
  freeQuotaMonth: '2026-06',
  freeQuotaUsedBytes: 10,
  createdAt: OLD,
}

const unused = (patch: Record<string, unknown> = {}, updateTimeMs = OLD) =>
  isUnusedGuest('g', { ...guest, ...patch }, updateTimeMs, CUTOFF)

describe('modules/accounts cleanup', () => {
  test('the cutoff is the same day three months earlier, clamped to the month length', () => {
    expect(new Date(CUTOFF).toISOString()).toBe('2026-09-26T12:00:00.000Z')
    expect(new Date(unusedGuestCutoffMs(Date.parse('2026-05-31T00:00:00Z'))).toISOString()).toBe(
      '2026-02-28T00:00:00.000Z',
    )
    expect(new Date(unusedGuestCutoffMs(Date.parse('2027-01-15T00:00:00Z'))).toISOString()).toBe(
      '2026-10-15T00:00:00.000Z',
    )
  })

  test('selects a free guest with no use for three months', () => {
    expect(unused()).toBe(true)
    expect(unused({ freeQuotaMonth: undefined })).toBe(true)
  })

  test('keeps email, password, and Google accounts', () => {
    expect(unused({ email: 'a@example.com' })).toBe(false)
    expect(unused({ googleSub: 'sub-1' })).toBe(false)
    expect(unused({ passwordHash: 'hash' })).toBe(false)
    expect(unused({ hasPassword: true })).toBe(false)
    expect(unused({ isGuest: false })).toBe(false)
    expect(unused({ isGuest: undefined })).toBe(false)
  })

  test('keeps accounts that pay or paid before', () => {
    expect(unused({ plan: 'paid' })).toBe(false)
    expect(unused({ plan: undefined })).toBe(false)
    expect(unused({ providerExpiresAt: { revenuecat: null } })).toBe(false)
    expect(unused({ providerExpiresAt: { stripe: OLD } })).toBe(false)
    expect(unused({ providerExpiresAt: undefined })).toBe(false)
    expect(unused({ accessExpiresAt: OLD })).toBe(false)
  })

  test('keeps guests with recent or unclear use', () => {
    expect(unused({}, CUTOFF)).toBe(false)
    expect(unused({}, Number.NaN)).toBe(false)
    expect(unused({ createdAt: CUTOFF })).toBe(false)
    expect(unused({ createdAt: undefined })).toBe(false)
    expect(unused({ freeQuotaMonth: '2026-09' })).toBe(false)
    expect(unused({ freeQuotaMonth: '2026-08' })).toBe(true)
    expect(unused({ freeQuotaMonth: 'bad' })).toBe(false)
  })
})
