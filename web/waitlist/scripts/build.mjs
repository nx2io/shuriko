import { join } from 'node:path'

const rootDir = join(import.meta.dir, '..')
const repoDir = join(rootDir, '..', '..')

const CLIENT_MODULES = [
  'src/utils/waitlistData.js',
  'src/hooks/useTheme.js',
  'src/features/simulator/useSimulator.js',
  'src/features/waitlist/useWaitlistForm.js',
  'src/features/trust-walkthrough/useBlindWalkthrough.js',
  'src/hooks/useTabs.js',
  'src/features/legal/useLegalCompliance.js',
  'src/hooks/useSmoothScrollNavigation.js',
  'src/client.js',
]

function stripModuleSyntax(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, '')
    .replace(/^\s*export\s+default\s+[A-Za-z0-9_$]+;?\s*$/gm, '')
    .replace(/^\s*export\s+(const|let|var|function|async\s+function)\s+/gm, '$1 ')
}

export async function buildClientBundle() {
  const chunks = []
  for (const relPath of CLIENT_MODULES) {
    const absPath = join(rootDir, relPath)
    const raw = await Bun.file(absPath).text()
    const cleaned = stripModuleSyntax(raw).trim()
    // Deduplicate WAITLIST_STORAGE_KEY across modules when concatenated in one IIFE
    const deduped =
      relPath === 'src/features/legal/useLegalCompliance.js'
        ? cleaned.replace(/^\s*const\s+WAITLIST_STORAGE_KEY\s*=.*$/m, '')
        : cleaned
    chunks.push(
      `    // =========================================================================\n    // Module: ${relPath}\n    // =========================================================================\n` +
        deduped
          .split('\n')
          .map((line) => (line.length > 0 ? `    ${line}` : ''))
          .join('\n'),
    )
  }

  const banner = `/**
 * Shuriko VPN Waitlist & Store Compliance Client Bundle
 * Generated from modular hooks in web/waitlist/src/ via scripts/build.mjs
 */
(() => {
${chunks.join('\n\n')}
})();
`

  await Bun.write(join(rootDir, 'public/app.js'), banner)
}

function bun(args, cwd) {
  const result = Bun.spawnSync(['bun', ...args], {
    cwd,
    stdout: 'inherit',
    stderr: 'inherit',
  })
  if (result.exitCode !== 0) {
    throw new Error(`bun ${args.join(' ')} exited ${result.exitCode}`)
  }
}

export async function buildTailwindCss() {
  const candidates = [
    join(rootDir, 'node_modules', '@tailwindcss', 'cli', 'dist', 'index.mjs'),
    join(repoDir, 'node_modules', '@tailwindcss', 'cli', 'dist', 'index.mjs'),
  ]
  let tailwindBin = null
  for (const candidate of candidates) {
    if (await Bun.file(candidate).exists()) {
      tailwindBin = candidate
      break
    }
  }
  if (!tailwindBin) {
    bun(['install', '--frozen-lockfile'], repoDir)
    for (const candidate of candidates) {
      if (await Bun.file(candidate).exists()) {
        tailwindBin = candidate
        break
      }
    }
  }
  if (!tailwindBin) {
    throw new Error('Tailwind CLI is not installed. Run bun install from the repo root.')
  }

  const inputCss = join(rootDir, 'src/styles/main.css')
  const outputCss = join(rootDir, 'public/styles.css')
  bun([tailwindBin, '-i', inputCss, '-o', outputCss], rootDir)

  const compiled = await Bun.file(outputCss).text()
  const sanitized = compiled.replace(/border-left:/g, 'border-inline-start:')
  await Bun.write(outputCss, sanitized)
}

const mode = process.argv[2] || 'all'
if (mode === 'css' || mode === 'all') {
  await buildTailwindCss()
}
if (mode === 'client' || mode === 'all') {
  await buildClientBundle()
}
