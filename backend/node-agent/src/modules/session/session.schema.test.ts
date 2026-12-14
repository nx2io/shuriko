import { describe, expect, test } from 'bun:test'

import {
  closeSessionSchema,
  hysteriaAuthSchema,
  resumeSessionSchema,
  sessionSchema,
  wireGuardKeySchema,
} from './session.schema'

const VALID_WG_KEY = `${'A'.repeat(43)}=`
const VALID_MSG = 'm'.repeat(24)
const VALID_SIG = 's'.repeat(24)
const VALID_INFO = 'i'.repeat(12)
const VALID_SECRET = 'sec_'.padEnd(32, 'x')

describe('session schemas', () => {
  test('wireGuardKeySchema enforces standard 44-char base64 Curve25519 key format', () => {
    expect(wireGuardKeySchema.safeParse(VALID_WG_KEY).success).toBe(true)
    expect(wireGuardKeySchema.safeParse('short=').success).toBe(false)
    expect(wireGuardKeySchema.safeParse(`${'A'.repeat(43)}a`).success).toBe(false)
    expect(wireGuardKeySchema.safeParse(`${'-'.repeat(43)}=`).success).toBe(false)
  })

  test('sessionSchema requires wgPublicKey for default/wireguard and allows omitting it for vless/hysteria2', () => {
    // Default (omitted protocol) -> requires wgPublicKey
    expect(
      sessionSchema.safeParse({
        message: VALID_MSG,
        signature: VALID_SIG,
        info: VALID_INFO,
      }).success,
    ).toBe(false)

    expect(
      sessionSchema.safeParse({
        message: VALID_MSG,
        signature: VALID_SIG,
        info: VALID_INFO,
        wgPublicKey: VALID_WG_KEY,
      }).success,
    ).toBe(true)

    expect(
      sessionSchema.safeParse({
        message: VALID_MSG,
        signature: VALID_SIG,
        info: VALID_INFO,
        protocol: 'vless',
      }).success,
    ).toBe(true)

    expect(
      sessionSchema.safeParse({
        message: VALID_MSG,
        signature: VALID_SIG,
        info: VALID_INFO,
        protocol: 'hysteria2',
      }).success,
    ).toBe(true)

    // .strict() rejects extra fields and out-of-bounds strings
    expect(
      sessionSchema.safeParse({
        message: VALID_MSG,
        signature: VALID_SIG,
        info: VALID_INFO,
        protocol: 'vless',
        extra: true,
      }).success,
    ).toBe(false)

    expect(
      sessionSchema.safeParse({
        message: 'short',
        signature: VALID_SIG,
        info: VALID_INFO,
        protocol: 'vless',
      }).success,
    ).toBe(false)
  })

  test('resumeSessionSchema requires wgPublicKey only when resuming wireguard', () => {
    expect(
      resumeSessionSchema.safeParse({
        sessionSecret: VALID_SECRET,
        protocol: 'wireguard',
      }).success,
    ).toBe(false)

    expect(
      resumeSessionSchema.safeParse({
        sessionSecret: VALID_SECRET,
        protocol: 'wireguard',
        wgPublicKey: VALID_WG_KEY,
      }).success,
    ).toBe(true)

    expect(
      resumeSessionSchema.safeParse({
        sessionSecret: VALID_SECRET,
        protocol: 'vless',
      }).success,
    ).toBe(true)

    expect(
      resumeSessionSchema.safeParse({
        sessionSecret: 'too-short',
        protocol: 'hysteria2',
      }).success,
    ).toBe(false)

    expect(
      resumeSessionSchema.safeParse({
        sessionSecret: VALID_SECRET,
        protocol: 'hysteria2',
        unknown: 1,
      }).success,
    ).toBe(false)
  })

  test('closeSessionSchema is strict and enforces secret bounds', () => {
    expect(closeSessionSchema.safeParse({ sessionSecret: VALID_SECRET }).success).toBe(true)
    expect(closeSessionSchema.safeParse({ sessionSecret: 'short' }).success).toBe(false)
    expect(
      closeSessionSchema.safeParse({ sessionSecret: VALID_SECRET, extra: 'no' }).success,
    ).toBe(false)
  })

  test('hysteriaAuthSchema accepts Hysteria HTTP auth payload with addr and extra fields', () => {
    expect(
      hysteriaAuthSchema.safeParse({
        addr: '198.51.100.88:44321',
        auth: 's_123:secret',
        tx: 0,
        recv: 1024,
        customField: 'ok',
      }).success,
    ).toBe(true)

    expect(hysteriaAuthSchema.safeParse({ addr: '1.2.3.4:5', auth: '' }).success).toBe(false)
    expect(hysteriaAuthSchema.safeParse({ auth: 'ok', tx: -1 }).success).toBe(false)
  })
})
