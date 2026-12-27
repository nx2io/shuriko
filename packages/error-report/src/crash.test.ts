import { expect, test } from 'bun:test'

const MODULE = new URL('./index.ts', import.meta.url).href

test.each([
  ['thrown', "setTimeout(() => { throw new Error('boom') }, 1)"],
  ['rejected', "setTimeout(() => { Promise.reject(new Error('boom')) }, 1)"],
])('sends one fatal report for a %s error and exits with status 1', async (_name, crash) => {
  const bodies: string[] = []
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      bodies.push(await request.text())
      return new Response('{}')
    },
  })
  const dsn = `http://${'ab'.repeat(18)}@127.0.0.1:${server.port}/sentry/1`
  const child = Bun.spawn(
    [
      process.execPath,
      '-e',
      `import { createErrorSender, reportCrashes } from ${JSON.stringify(MODULE)}
       reportCrashes(createErrorSender({ dsn: ${JSON.stringify(dsn)}, service: 'svc' }))
       setTimeout(() => {}, 10_000)
       ${crash}`,
    ],
    { stdout: 'pipe', stderr: 'pipe' },
  )
  expect(await child.exited).toBe(1)
  await server.stop(true)
  expect(bodies).toHaveLength(1)
  expect(JSON.parse(bodies[0]?.split('\n')[2] ?? '').level).toBe('fatal')
})
