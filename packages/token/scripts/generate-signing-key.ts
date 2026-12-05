import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { encodeInfo } from '../src/info'
import { exportPrivateKeyPem, generateSigningKeyPair } from '../src/keys'
import { finalizeToken, prepareAndBlind, signBlinded, verifyToken } from '../src/protocol'

export const TEST_FIXTURE_PATH = resolve(
  fileURLToPath(new URL('../testdata/signing-key.pem', import.meta.url)),
)

export type GenerateKeyOptions = {
  out: string
  updateTestFixture: boolean
}

export function parseGenerateKeyArgs(argv: string[]): GenerateKeyOptions {
  let out: string | undefined
  let updateTestFixture = false

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--out') {
      const next = argv[i + 1]
      if (!next || next.startsWith('--')) {
        throw new Error('Missing value for --out <path>')
      }
      out = next
      i += 1
    } else if (arg.startsWith('--out=')) {
      const value = arg.slice('--out='.length)
      if (!value) {
        throw new Error('Missing value for --out=<path>')
      }
      out = value
    } else if (arg === '--update-test-fixture') {
      updateTestFixture = true
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  if (!out) {
    throw new Error(
      'Missing required --out <path>. Usage: bun scripts/generate-signing-key.ts --out /path/to/signing-key.pem [--update-test-fixture]',
    )
  }

  return { out, updateTestFixture }
}

function canonicalizeTargetPath(target: string): string {
  const abs = resolve(target)
  if (existsSync(abs)) {
    return realpathSync(abs)
  }
  let current = abs
  const missingParts: string[] = []
  while (!existsSync(current)) {
    const parent = dirname(current)
    if (parent === current) {
      return abs
    }
    missingParts.unshift(current.slice(parent.length + (parent.endsWith('/') ? 0 : 1)))
    current = parent
  }
  return join(realpathSync(current), ...missingParts)
}

function findGitRepoRoot(fromDir: string): string | null {
  const result = spawnSync('git', ['rev-parse', '--show-toplevel'], {
    cwd: fromDir,
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    return null
  }
  const root = result.stdout.trim()
  return root ? realpathSync(root) : null
}

function isPathInside(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

export function resolveAndValidateOutputPath(
  options: GenerateKeyOptions,
  cwd: string = process.cwd(),
): string {
  const resolvedOut = canonicalizeTargetPath(resolve(cwd, options.out))
  const canonicalFixture = canonicalizeTargetPath(TEST_FIXTURE_PATH)

  const isTestFixture = resolvedOut === canonicalFixture
  if (isTestFixture && !options.updateTestFixture) {
    throw new Error(
      `Refusing to overwrite test fixture (${canonicalFixture}) without --update-test-fixture`,
    )
  }

  const repoRoot = findGitRepoRoot(dirname(canonicalFixture))
  if (repoRoot && isPathInside(repoRoot, resolvedOut)) {
    const rel = relative(repoRoot, resolvedOut)
    if (rel === '.git' || rel.startsWith('.git/')) {
      throw new Error(`Refusing to write inside .git directory: ${resolvedOut}`)
    }
    if (!isTestFixture) {
      const tracked = spawnSync('git', ['ls-files', '--error-unmatch', '--', rel], {
        cwd: repoRoot,
        stdio: 'ignore',
      })
      if (tracked.status === 0) {
        throw new Error(
          `Refusing to write to tracked repository path: ${resolvedOut}. Choose a path outside the repo or a gitignored path.`,
        )
      }
      const ignored = spawnSync('git', ['check-ignore', '-q', '--no-index', '--', rel], {
        cwd: repoRoot,
        stdio: 'ignore',
      })
      if (ignored.status !== 0) {
        throw new Error(
          `Refusing to write inside the repository to non-gitignored path: ${resolvedOut}. Choose a path outside the repo or add it to .gitignore.`,
        )
      }
    }
  }

  return resolvedOut
}

export function writePrivateKeyFile(targetPath: string, pem: string): void {
  mkdirSync(dirname(targetPath), { recursive: true })
  writeFileSync(targetPath, pem, { mode: 0o600 })
  chmodSync(targetPath, 0o600)
}

async function main() {
  const options = parseGenerateKeyArgs(process.argv.slice(2))
  const destination = resolveAndValidateOutputPath(options)

  const pair = await generateSigningKeyPair()
  const exported = await crypto.subtle.exportKey('jwk', pair.privateKey)
  if (!exported.p || !exported.q) {
    throw new Error('imported key dropped its factors')
  }

  for (const sample of [
    { exp: 1_800_000_000, tier: 'free' as const },
    { exp: 1_900_000_000, tier: 'paid' as const },
  ]) {
    const info = encodeInfo({ exp: sample.exp, kid: '1', tier: sample.tier })
    const blinded = await prepareAndBlind(
      pair.publicKey,
      crypto.getRandomValues(new Uint8Array(32)),
      info,
    )
    const blindSignature = await signBlinded(pair.privateKey, blinded.blindedMsg, info)
    const signature = await finalizeToken(pair.publicKey, blindSignature, blinded.inv)
    if (!(await verifyToken(pair.publicKey, signature, blinded.prepared, info))) {
      throw new Error(`generated key failed for ${sample.tier}`)
    }
  }

  const pem = await exportPrivateKeyPem(pair.privateKey)
  writePrivateKeyFile(destination, pem)
  console.error(`wrote ${destination} (mode 0600)`)
}

if (import.meta.main) {
  await main()
}
