import { describe, expect, test } from 'bun:test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  checkShellSyntax,
  infraPath,
  readInfraFile,
  withTempDir,
  writeExecutable,
} from '../../test-helpers'

describe('node-entrypoint.sh', () => {
  test('passes sh -n and bash -n syntax validation', () => {
    expect(checkShellSyntax('docker/dockerfiles/node-entrypoint.sh', 'sh').ok).toBe(true)
    expect(checkShellSyntax('docker/dockerfiles/node-entrypoint.sh', 'bash').ok).toBe(true)
  })

  test('execs bun immediately when TOKEN_PUBLIC_KEY_PEM is already provided', async () => {
    await withTempDir('shuriko-entrypoint-env-', (dir) => {
      const binDir = join(dir, 'bin')
      const outFile = join(dir, 'bun-invoked.txt')
      writeExecutable(
        binDir,
        'bun',
        `#!/bin/sh
printf 'ARGS:%s\nPEM:%s\n' "$*" "$TOKEN_PUBLIC_KEY_PEM" > "${outFile}"
exit 0
`,
      )

      const res = Bun.spawnSync(['sh', infraPath('docker/dockerfiles/node-entrypoint.sh')], {
        env: {
          PATH: `${binDir}:/usr/bin:/bin`,
          TOKEN_PUBLIC_KEY_PEM: '-----BEGIN PUBLIC KEY-----\nTEST\n-----END PUBLIC KEY-----',
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })

      expect(res.exitCode, res.stderr.toString()).toBe(0)
      const recorded = readFileSync(outFile, 'utf8')
      expect(recorded).toContain('ARGS:run src/index.ts')
      expect(recorded).toContain('PEM:-----BEGIN PUBLIC KEY-----')
    })
  })

  test('waits for dev-public-key.pem to appear, exports TOKEN_PUBLIC_KEY_PEM, and execs bun', async () => {
    await withTempDir('shuriko-entrypoint-wait-', (dir) => {
      const binDir = join(dir, 'bin')
      const keysDir = join(dir, 'keys')
      const countFile = join(dir, 'sleep-count.txt')
      const outFile = join(dir, 'bun-invoked.txt')
      mkdirSync(keysDir, { recursive: true })
      writeFileSync(countFile, '0', 'utf8')

      // Mock sleep so on the 2nd wait tick the key file is populated cleanly
      writeExecutable(
        binDir,
        'sleep',
        `#!/bin/sh
c=$(cat "${countFile}")
c=$((c + 1))
printf '%s' "$c" > "${countFile}"
if [ "$c" -eq 2 ]; then
  printf '%s\n' '-----BEGIN PUBLIC KEY-----' 'FROM_VOLUME' '-----END PUBLIC KEY-----' > "${keysDir}/dev-public-key.pem"
fi
exit 0
`,
      )
      writeExecutable(
        binDir,
        'bun',
        `#!/bin/sh
printf 'ARGS:%s\nPEM:%s\n' "$*" "$TOKEN_PUBLIC_KEY_PEM" > "${outFile}"
exit 0
`,
      )

      const relocatedScript = join(dir, 'entrypoint.sh')
      writeFileSync(
        relocatedScript,
        readInfraFile('docker/dockerfiles/node-entrypoint.sh').replaceAll('/keys/', `${keysDir}/`),
        'utf8',
      )

      const res = Bun.spawnSync(['sh', relocatedScript], {
        env: {
          PATH: `${binDir}:/usr/bin:/bin`,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })

      expect(res.exitCode, res.stderr.toString()).toBe(0)
      expect(readFileSync(countFile, 'utf8')).toBe('2')
      const recorded = readFileSync(outFile, 'utf8')
      expect(recorded).toContain('ARGS:run src/index.ts')
      expect(recorded).toContain('FROM_VOLUME')
    })
  })

  test('times out after 180s with exit 1 when dev-public-key.pem stays missing or empty', async () => {
    await withTempDir('shuriko-entrypoint-timeout-', (dir) => {
      const binDir = join(dir, 'bin')
      const keysDir = join(dir, 'keys')
      const bunMarker = join(dir, 'bun-should-not-run')
      mkdirSync(keysDir, { recursive: true })
      // Empty 0-byte key file must also be treated as not ready (`! -s`)
      writeFileSync(join(keysDir, 'dev-public-key.pem'), '', 'utf8')

      writeExecutable(
        binDir,
        'sleep',
        `#!/bin/sh
exit 0
`,
      )
      writeExecutable(
        binDir,
        'bun',
        `#!/bin/sh
touch "${bunMarker}"
exit 0
`,
      )

      const relocatedScript = join(dir, 'entrypoint.sh')
      writeFileSync(
        relocatedScript,
        readInfraFile('docker/dockerfiles/node-entrypoint.sh').replaceAll('/keys/', `${keysDir}/`),
        'utf8',
      )

      const res = Bun.spawnSync(['sh', relocatedScript], {
        env: {
          PATH: `${binDir}:/usr/bin:/bin`,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })

      expect(res.exitCode).toBe(1)
      expect(res.stderr.toString()).toContain('timed out waiting for')
      expect(() => readFileSync(bunMarker)).toThrow()
    })
  })
})
