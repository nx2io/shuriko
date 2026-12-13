import { t } from 'elysia'
import { z } from 'zod'

const wireGuardKeySchema = z.string().regex(/^[A-Za-z0-9+/]{43}=$/)

// Display names such as "North America" and slugs such as "us-central".
const regionPattern = /^[A-Za-z0-9](?:[A-Za-z0-9]|[ -][A-Za-z0-9]){0,31}$/

export const heartbeatSchema = z
  .object({
    nodeId: z.string().regex(/^[a-z0-9-]{1,64}$/),
    label: z
      .string()
      .trim()
      .min(1)
      .max(48)
      .refine((value) => !/[\u0000-\u001F\u007F]/.test(value), 'control_character')
      .optional(),
    region: z.string().regex(regionPattern),
    country: z.string().regex(/^[A-Z]{2}$/),
    hostname: z.string().min(1).max(255),
    port: z.number().int().min(1).max(65535),
    publicKey: wireGuardKeySchema,
    load: z.number().min(0).max(100),
    activePeers: z.number().int().min(0).max(1_000_000),
    freeTier: z.boolean(),
    agentUrl: z.string().min(8).max(200),
  })
  .strict()

export const serverNodeTypeBox = t.Object({
  id: t.String(),
  label: t.Optional(t.String()),
  region: t.String(),
  country: t.String(),
  endpoint: t.String(),
  publicKey: t.String(),
  load: t.Number(),
  freeTier: t.Boolean(),
  agentUrl: t.String(),
})

export const serversListResponseTypeBox = t.NoValidate(
  t.Object({
    servers: t.Array(serverNodeTypeBox),
  }),
)

export const nodeSecretHeadersTypeBox = t.NoValidate(
  t.Object({
    authorization: t.Optional(
      t.String({
        description: 'Shared node secret header (`Bearer <NODE_SECRET>`)',
      }),
    ),
  }),
)

export const heartbeatBodyTypeBox = t.NoValidate(
  t.Object({
    nodeId: t.String({ pattern: '^[a-z0-9-]{1,64}$' }),
    label: t.Optional(
      t.String({
        minLength: 1,
        maxLength: 48,
        description: 'Human-readable label shown in the apps instead of the node id. Example: No-Log',
      }),
    ),
    region: t.String({ pattern: '^[A-Za-z0-9](?:[A-Za-z0-9]|[ -][A-Za-z0-9]){0,31}$' }),
    country: t.String({ pattern: '^[A-Z]{2}$' }),
    hostname: t.String({ minLength: 1, maxLength: 255 }),
    port: t.Integer({ minimum: 1, maximum: 65535 }),
    publicKey: t.String({ pattern: '^[A-Za-z0-9+/]{43}=$' }),
    load: t.Number({ minimum: 0, maximum: 100 }),
    activePeers: t.Integer({ minimum: 0, maximum: 1_000_000 }),
    freeTier: t.Boolean(),
    agentUrl: t.String({ minLength: 8, maxLength: 200 }),
  }),
)

export const heartbeatResponseTypeBox = t.NoValidate(
  t.Object({
    ok: t.Boolean(),
  }),
)
