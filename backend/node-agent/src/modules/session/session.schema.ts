import { z } from 'zod'

export const wireGuardKeySchema = z.string().regex(/^[A-Za-z0-9+/]{43}=$/)
export const protocolSchema = z.enum(['wireguard', 'vless', 'hysteria2'])

/**
 * Opens a new VPN session using a blind-signed single-use token.
 * Backward-compatible: omitting `protocol` defaults to `wireguard` (requiring `wgPublicKey`).
 */
export const sessionSchema = z
  .object({
    message: z.string().min(16).max(512),
    signature: z.string().min(16).max(1024),
    info: z.string().min(8).max(512),
    protocol: protocolSchema.optional(),
    wgPublicKey: wireGuardKeySchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const proto = data.protocol ?? 'wireguard'
    if (proto === 'wireguard' && !data.wgPublicKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'wgPublicKey is required for wireguard sessions',
        path: ['wgPublicKey'],
      })
    }
  })

/**
 * Same-node short session resume or mid-session protocol fallback within the 30-minute idle
 * window (and 6-hour free / 24-hour paid hard cap) without spending a new blind token.
 */
export const resumeSessionSchema = z
  .object({
    sessionSecret: z.string().min(24).max(128),
    protocol: protocolSchema,
    wgPublicKey: wireGuardKeySchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.protocol === 'wireguard' && !data.wgPublicKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'wgPublicKey is required when resuming WireGuard',
        path: ['wgPublicKey'],
      })
    }
  })

/**
 * Explicit voluntary disconnect teardown authenticated strictly by the ephemeral sessionSecret
 * so voluntary disconnects immediately purge ephemeral keys/UUIDs from RAM rather than lingering
 * for the 30-minute idle resume window.
 */
export const closeSessionSchema = z
  .object({
    sessionSecret: z.string().min(24).max(128),
  })
  .strict()

/**
 * Official Hysteria 2 `auth.type: http` callback payload (served strictly on loopback).
 * Note: `addr` is accepted so Zod doesn't reject Hysteria's standard JSON body, and is
 * immediately discarded — NEVER stored, logged, or forwarded anywhere.
 */
export const hysteriaAuthSchema = z
  .object({
    addr: z.string().max(256).optional(),
    auth: z.string().min(1).max(256),
    tx: z.number().nonnegative().optional(),
    recv: z.number().nonnegative().optional(),
  })
  .passthrough()
