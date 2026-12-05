import { watch } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { buildClientBundle, buildTailwindCss } from './scripts/build.mjs'
import { createWaitlistServer } from './server.mjs'

const CLIENT_ONLY_FILES = new Set([
  'hooks/useTheme.js',
  'features/simulator/useSimulator.js',
  'features/waitlist/useWaitlistForm.js',
  'features/trust-walkthrough/useBlindWalkthrough.js',
  'hooks/useTabs.js',
  'features/legal/useLegalCompliance.js',
  'hooks/useSmoothScrollNavigation.js',
  'client.js',
])

const srcDir = fileURLToPath(new URL('./src', import.meta.url))
const port = Number(process.env.PORT || 4000)

await buildTailwindCss()
await buildClientBundle()

const server = createWaitlistServer({
  port,
  hostname: '0.0.0.0',
  dev: true,
})

let timer: ReturnType<typeof setTimeout> | undefined
let building = false
let queued = false
const pending = new Set<string>()

function queuePath(filename: string | null) {
  if (!filename) {
    pending.add('*')
    return
  }
  const rel = filename.replaceAll('\\', '/').replace(/^\.?\//, '')
  if (rel.startsWith('..') || rel.includes('/../')) return
  pending.add(rel)
}

function takeBatch() {
  const batch = [...pending]
  pending.clear()
  return batch
}

function batchNeedsCss(batch: string[]) {
  return batch.some((file) => file === '*' || /\.(css|jsx|js)$/.test(file))
}

function batchNeedsClient(batch: string[]) {
  return batch.some((file) => file === '*' || file.endsWith('.js'))
}

function shouldNotify(batch: string[]) {
  return batch.every((file) => file === '*' || file.endsWith('.css') || CLIENT_ONLY_FILES.has(file))
}

async function flush() {
  const batch = takeBatch()
  if (!batchNeedsCss(batch) && !batchNeedsClient(batch)) return
  if (building) {
    for (const file of batch) pending.add(file)
    queued = true
    return
  }
  building = true
  try {
    if (batchNeedsCss(batch)) await buildTailwindCss()
    if (batchNeedsClient(batch)) await buildClientBundle()
    if (shouldNotify(batch)) server.notifyReload()
  } catch (error) {
    console.error('[Shuriko Waitlist] Dev rebuild failed:', error)
  } finally {
    building = false
    if (queued || pending.size > 0) {
      queued = false
      await flush()
    }
  }
}

watch(srcDir, { recursive: true }, (_event, filename) => {
  queuePath(filename)
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = undefined
    void flush()
  }, 100)
})

console.log(`[Shuriko Waitlist] Live preview at http://127.0.0.1:${server.port}`)
