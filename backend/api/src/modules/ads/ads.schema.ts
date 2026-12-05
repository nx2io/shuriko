import { t } from 'elysia'
import { z } from 'zod'

import { errorResponseTypeBox } from '../accounts/accounts.schema'
import { bearerAppCheckHeadersTypeBox, bearerHeadersTypeBox } from '../billing/billing.schema'

export { bearerAppCheckHeadersTypeBox, bearerHeadersTypeBox, errorResponseTypeBox }

export const nonceSchema = z.object({ nonce: z.string().min(16).max(200) }).strict()

export const nonceIssuedResponseTypeBox = t.NoValidate(
  t.Object(
    {
      nonce: t.String({
        description: 'Unlinkable ad reward nonce (not bound to account ID in storage)',
      }),
      expiresIn: t.Number({
        description: 'Time-to-live of the nonce in seconds',
      }),
    },
    { description: 'Nonce with no account id' },
  ),
)

export const nonceIdParamsTypeBox = t.NoValidate(
  t.Object({
    id: t.String({ description: 'Ad reward nonce identifier' }),
  }),
)

export const nonceStatusResponseTypeBox = t.NoValidate(
  t.Object(
    {
      status: t.Union([t.Literal('pending'), t.Literal('earned')], {
        description: 'Current reward verification status of the nonce',
      }),
      rewardStartedAt: t.Optional(
        t.Number({
          description:
            'Unix timestamp in milliseconds when the reward was earned (present when status is earned)',
        }),
      ),
    },
    { description: 'pending or earned' },
  ),
)

export const devEarnBodyTypeBox = t.NoValidate(
  t.Object(
    {
      nonce: t.String({
        minLength: 16,
        maxLength: 200,
        description: 'Previously issued ad nonce to mark as earned',
      }),
    },
    { description: 'Development ad reward claim request' },
  ),
)

export const devEarnResponseTypeBox = t.NoValidate(
  t.Object(
    {
      status: t.Literal('earned'),
      rewardStartedAt: t.Number({
        description: 'Unix timestamp in milliseconds when the reward was marked earned',
      }),
    },
    { description: 'Development reward' },
  ),
)

export const ssvQueryTypeBox = t.NoValidate(
  t.Object({
    ad_network: t.Optional(t.String({ description: 'AdMob ad network identifier' })),
    ad_unit: t.Optional(t.String({ description: 'AdMob ad unit identifier' })),
    custom_data: t.Optional(
      t.String({ description: 'Unlinkable nonce passed as custom_data to AdMob SSV' }),
    ),
    reward_amount: t.Optional(t.String({ description: 'Reward amount configured in AdMob' })),
    reward_item: t.Optional(t.String({ description: 'Reward item name configured in AdMob' })),
    timestamp: t.Optional(t.String({ description: 'AdMob callback timestamp' })),
    transaction_id: t.Optional(
      t.String({ description: 'Unique AdMob SSV transaction identifier' }),
    ),
    user_id: t.Optional(t.String({ description: 'Optional AdMob user identifier' })),
    signature: t.Optional(
      t.String({ description: 'ECDSA P-256 signature over the query parameters' }),
    ),
    key_id: t.Optional(t.String({ description: 'AdMob public key identifier' })),
  }),
)

export const ssvResponseTypeBox = t.NoValidate(
  t.Object(
    {
      status: t.Union([t.Literal('ok'), t.Literal('duplicate')], {
        description: 'Callback processing outcome',
      }),
    },
    { description: 'AdMob callback' },
  ),
)
