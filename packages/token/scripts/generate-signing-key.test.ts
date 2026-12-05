import { describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import {
  parseGenerateKeyArgs,
  resolveAndValidateOutputPath,
  TEST_FIXTURE_PATH,
  writePrivateKeyFile,
} from './generate-signing-key'

const REPO_ROOT = resolve(TEST_FIXTURE_PATH, '../../../..')

describe('generate-signing-key CLI guards', () => {
  test('requires --out and parses flags strictly', () => {
    expect(() => parseGenerateKeyArgs([])).toThrow('Missing required --out')
    expect(() => parseGenerateKeyArgs(['--out'])).toThrow('Missing value for --out')
    expect(() => parseGenerateKeyArgs(['--out='])).toThrow('Missing value for --out=')
    expect(() => parseGenerateKeyArgs(['--unknown'])).toThrow('Unknown argument')

    expect(parseGenerateKeyArgs(['--out', '/tmp/key.pem'])).toEqual({
      out: '/tmp/key.pem',
      updateTestFixture: false,
    })
    expect(parseGenerateKeyArgs(['--out=/tmp/key.pem', '--update-test-fixture'])).toEqual({
      out: '/tmp/key.pem',
      updateTestFixture: true,
    })
  })

  test('refuses to overwrite testdata/signing-key.pem without --update-test-fixture', () => {
    expect(() =>
      resolveAndValidateOutputPath({ out: TEST_FIXTURE_PATH, updateTestFixture: false }, REPO_ROOT),
    ).toThrow('--update-test-fixture')

    expect(
      resolveAndValidateOutputPath({ out: TEST_FIXTURE_PATH, updateTestFixture: true }, REPO_ROOT),
    ).toBe(TEST_FIXTURE_PATH)
  })

  test('refuses non-gitignored or tracked paths inside the repo, allows gitignored or external paths', () => {
    expect(() =>
      resolveAndValidateOutputPath(
        { out: 'packages/token/src/not-ignored.txt', updateTestFixture: false },
        REPO_ROOT,
      ),
    ).toThrow('non-gitignored')

    expect(() =>
      resolveAndValidateOutputPath({ out: 'README.md', updateTestFixture: false }, REPO_ROOT),
    ).toThrow('tracked repository path')

    expect(() =>
      resolveAndValidateOutputPath(
        { out: '.git/signing-key.pem', updateTestFixture: false },
        REPO_ROOT,
      ),
    ).toThrow('.git')

    // Untracked gitignored path inside the repo is allowed.
    const ignoredPath = resolveAndValidateOutputPath(
      { out: '.data/test-generated-key.pem', updateTestFixture: false },
      REPO_ROOT,
    )
    expect(ignoredPath).toBe(join(REPO_ROOT, '.data/test-generated-key.pem'))

    // Path outside the repo is allowed.
    const externalDir = mkdtempSync(join(tmpdir(), 'shuriko-keygen-'))
    try {
      const externalOut = join(externalDir, 'signing-key.pem')
      expect(
        resolveAndValidateOutputPath({ out: externalOut, updateTestFixture: false }, REPO_ROOT),
      ).toBe(externalOut)
    } finally {
      rmSync(externalDir, { recursive: true, force: true })
    }
  })

  test('writes private key file with mode 0600 even when overwriting looser permissions', () => {
    const dir = mkdtempSync(join(tmpdir(), 'shuriko-keygen-mode-'))
    try {
      const target = join(dir, 'nested', 'signing-key.pem')
      writePrivateKeyFile(target, '-----BEGIN PRIVATE KEY-----\nTEST\n-----END PRIVATE KEY-----\n')
      expect(statSync(target).mode & 0o777).toBe(0o600)

      // Simulate pre-existing file with 0644 permissions and confirm it is tightened to 0600.
      const loose = join(dir, 'loose.pem')
      writeFileSync(loose, 'old', { mode: 0o644 })
      writePrivateKeyFile(loose, 'new')
      expect(statSync(loose).mode & 0o777).toBe(0o600)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
