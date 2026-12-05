import { z } from 'zod'

export const sessionSchema = z
  .object({
    message: z.string().min(16).max(512),
    signature: z.string().min(16).max(1024),
    info: z.string().min(8).max(512),
    wgPublicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
  })
  .strict()
