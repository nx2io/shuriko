import { test } from 'bun:test'

// [STAGING] Opt-in. Bringing the stack up would pull Redis, Caddy, Unbound, and Prometheus.
test.skipIf(process.env.VPN_COMPOSE_SMOKE !== '1')('[STAGING] compose dev path', () => {
  throw new Error('set VPN_COMPOSE_SMOKE=1 only when the images are already local')
})
