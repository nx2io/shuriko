// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
import { reportCrashes } from '@vpn/error-report'

import { createTelemetry } from './infra/telemetry'
import { buildApi } from './runtime'

const telemetry = createTelemetry(process.env)
if (telemetry) {
  reportCrashes(telemetry)
}

try {
  const { app, publicKeyPem, config } = await buildApi(process.env, telemetry)
  const port = Number(process.env.PORT ?? 3000)
  const hostname = process.env.HOST ?? '0.0.0.0'
  app.listen({ port, hostname })
  console.log(
    JSON.stringify({
      level: 'info',
      event: 'api_listening',
      port,
      env: config.appEnv,
      adsSsvBypass: config.adsSsvBypass,
    }),
  )
  if (config.adsSsvBypass) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        event: 'ads_ssv_bypass_enabled',
        message:
          'ADS_SSV_BYPASS=true: issued ad nonces are accepted without AdMob SSV callbacks. Disable once production AdMob SSV units are active.',
      }),
    )
  }
  if (config.appEnv === 'development') {
    console.log(`api listening on ${port}`)
    console.log(publicKeyPem)
  }
} catch (error) {
  console.error(
    JSON.stringify({
      level: 'error',
      event: 'api_boot_failed',
      reason: error instanceof Error ? error.message : 'unknown_error',
    }),
  )
  telemetry?.capture(error, { fatal: true })
  await telemetry?.flush(2_000)
  process.exit(1)
}
