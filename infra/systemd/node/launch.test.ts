import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import {
  checkShellSyntax,
  createHostSandbox,
  infraPath,
  withTempDir,
  writeExecutable,
} from '../../test-helpers'

const SAMPLE_SSH_KEY = [
  '-----BEGIN OPENSSH PRIVATE KEY-----',
  'TESTKEYLINE1\r',
  'TESTKEYLINE2\r',
  '-----END OPENSSH PRIVATE KEY-----',
].join('\n')

function setupLaunchStubs(root: string, opts: { userExists?: boolean; scanOutput?: string } = {}) {
  const sb = createHostSandbox(root)
  const targetHome = join(root, 'home', 'ubuntu')
  const callsLog = sb.callsLog
  const userExists = opts.userExists ?? true
  const scanOutput =
    opts.scanOutput === undefined
      ? 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAITestKey'
      : opts.scanOutput

  writeExecutable(
    sb.binDir,
    'getent',
    `#!/usr/bin/env bash
if [[ "$1" == "passwd" ]] && ${userExists ? 'true' : 'false'}; then
  echo "ubuntu:x:1000:1000::${targetHome}:/bin/bash"
  exit 0
fi
exit 2
`,
  )
  writeExecutable(
    sb.binDir,
    'id',
    `#!/usr/bin/env bash
if [[ "$1" == "-un" ]]; then
  echo "ubuntu"
elif [[ "$1" == "-gn" ]]; then
  echo "ubuntu"
fi
exit 0
`,
  )
  writeExecutable(
    sb.binDir,
    'sudo',
    `#!/usr/bin/env bash
echo "sudo $*" >> "${callsLog}"
exit 0
`,
  )
  writeExecutable(
    sb.binDir,
    'ssh-keygen',
    `#!/usr/bin/env bash
echo "ssh-keygen $*" >> "${callsLog}"
if [[ "$1" == "-y" ]]; then
  echo "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABgQTestPubKey"
fi
exit 0
`,
  )
  writeExecutable(
    sb.binDir,
    'ssh-keyscan',
    `#!/usr/bin/env bash
echo "ssh-keyscan $*" >> "${callsLog}"
${scanOutput ? `printf '%s\\n' '${scanOutput}'` : 'true'}
exit 0
`,
  )
  writeExecutable(
    sb.binDir,
    'git',
    `#!/usr/bin/env bash
echo "git $*" >> "${callsLog}"
if [[ "\${1:-}" == "clone" ]]; then
  dest="\${@: -1}"
  mkdir -p "$dest/.git"
  mkdir -p "$dest/infra/systemd/node"
  printf '#!/usr/bin/env bash\n' > "$dest/infra/systemd/node/node.sh"
fi
exit 0
`,
  )

  return { sb, targetHome }
}

describe('infra/systemd/node/launch.sh', () => {
  const launchScript = infraPath('systemd/node/launch.sh')

  test('passes bash -n syntax validation', () => {
    const res = checkShellSyntax('systemd/node/launch.sh', 'bash')
    expect(res.ok, res.stderr).toBe(true)
  })

  test('rejects placeholder GIT_REPO_SSH_URL, invalid URLs, placeholder SSH key, missing user, and empty ssh-keyscan', async () => {
    await withTempDir('shuriko-launch-err-', (root) => {
      const { sb } = setupLaunchStubs(root)

      const run = (extraEnv: Record<string, string>) =>
        Bun.spawnSync(['bash', launchScript], {
          env: { ...sb.env, ...extraEnv },
          stdout: 'pipe',
          stderr: 'pipe',
        })

      // Default placeholder repo URL
      expect(run({ SSH_PRIVATE_KEY: SAMPLE_SSH_KEY }).exitCode).toBe(1)

      // Default placeholder SSH key
      expect(run({ GIT_REPO_SSH_URL: 'git@github.com:org/shuriko.git' }).exitCode).toBe(1)

      // Non-SSH HTTPS URL
      const httpsRes = run({
        GIT_REPO_SSH_URL: 'https://github.com/org/shuriko.git',
        SSH_PRIVATE_KEY: SAMPLE_SSH_KEY,
      })
      expect(httpsRes.exitCode).toBe(1)
      expect(httpsRes.stderr.toString()).toContain('must be an SSH Git URL')

      // Missing Linux user
      const { sb: sbNoUser } = setupLaunchStubs(join(root, 'nouser'), { userExists: false })
      const noUserRes = Bun.spawnSync(['bash', launchScript], {
        env: {
          ...sbNoUser.env,
          GIT_REPO_SSH_URL: 'git@github.com:org/shuriko.git',
          SSH_PRIVATE_KEY: SAMPLE_SSH_KEY,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(noUserRes.exitCode).toBe(1)
      expect(noUserRes.stderr.toString()).toContain('does not exist on this host')

      // Empty ssh-keyscan output after retries
      const { sb: sbNoScan } = setupLaunchStubs(join(root, 'noscan'), { scanOutput: '' })
      const noScanRes = Bun.spawnSync(['bash', launchScript], {
        env: {
          ...sbNoScan.env,
          GIT_REPO_SSH_URL: 'git@github.com:org/shuriko.git',
          SSH_PRIVATE_KEY: SAMPLE_SSH_KEY,
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })
      expect(noScanRes.exitCode).toBe(1)
      expect(noScanRes.stderr.toString()).toContain('could not reach github.com:22')
      expect(noScanRes.stderr.toString()).toContain('no AAAA record')
    })
  })

  test('writes 0600 private key without CRLF, configures known_hosts & SSH config, and clones idempotently', async () => {
    await withTempDir('shuriko-launch-ok-', (root) => {
      const { sb, targetHome } = setupLaunchStubs(root)
      const cloneDir = join(targetHome, 'vpn')
      mkdirSync(targetHome, { recursive: true })

      const runLaunch = (extraEnv: Record<string, string> = {}) =>
        Bun.spawnSync(['bash', launchScript], {
          env: {
            ...sb.env,
            GIT_REPO_SSH_URL: 'ssh://git@git.example.com:2222/org/shuriko.git',
            GIT_BRANCH: 'main',
            CLONE_DIR: cloneDir,
            SSH_PRIVATE_KEY: SAMPLE_SSH_KEY,
            ...extraEnv,
          },
          stdout: 'pipe',
          stderr: 'pipe',
        })

      const first = runLaunch()
      expect(first.exitCode, first.stderr.toString()).toBe(0)

      const privPath = join(targetHome, '.ssh', 'id_rsa')
      const pubPath = join(targetHome, '.ssh', 'id_rsa.pub')
      const knownHostsPath = join(targetHome, '.ssh', 'known_hosts')
      const sshCfgPath = join(targetHome, '.ssh', 'config')

      expect(statSync(privPath).mode & 0o777).toBe(0o600)
      expect(readFileSync(privPath, 'utf8')).not.toContain('\r')
      expect(statSync(pubPath).mode & 0o777).toBe(0o644)
      expect(readFileSync(knownHostsPath, 'utf8')).toContain('AAAAC3NzaC1lZDI1NTE5')

      const sshCfg = readFileSync(sshCfgPath, 'utf8')
      expect(statSync(sshCfgPath).mode & 0o777).toBe(0o600)
      expect(sshCfg).toContain('Host git.example.com')
      expect(sshCfg).toContain('Port 2222')
      expect(sshCfg).toContain('IdentitiesOnly yes')
      expect(sshCfg).toContain('StrictHostKeyChecking yes')

      expect(existsSync(join(cloneDir, '.git'))).toBe(true)
      const calls1 = sb.readCalls()
      expect(calls1.some((c) => c.includes('git clone --branch main --single-branch'))).toBe(true)

      // Second run skips clone and replaces marker block without duplication
      const second = runLaunch()
      expect(second.exitCode, second.stderr.toString()).toBe(0)
      const sshCfg2 = readFileSync(sshCfgPath, 'utf8')
      expect(sshCfg2.match(/# >>> shuriko-launch-ssh/g)?.length).toBe(1)
      expect(second.stdout.toString()).toContain('Repository already exists')
    })
  })

  test('explains unparsable and legacy encrypted private keys', async () => {
    await withTempDir('shuriko-launch-key-', (root) => {
      const { sb } = setupLaunchStubs(root)
      writeExecutable(
        sb.binDir,
        'ssh-keygen',
        `#!/usr/bin/env bash
echo 'Load key "/home/ubuntu/.ssh/id_rsa": error in libcrypto' >&2
exit 255
`,
      )

      const run = (key: string) =>
        Bun.spawnSync(['bash', launchScript], {
          env: {
            ...sb.env,
            GIT_REPO_SSH_URL: 'git@github.com:org/shuriko.git',
            SSH_PRIVATE_KEY: key,
          },
          stdout: 'pipe',
          stderr: 'pipe',
        })

      const legacyPem = [
        '-----BEGIN RSA PRIVATE KEY-----',
        'Proc-Type: 4,ENCRYPTED',
        'DEK-Info: AES-128-CBC,0123456789ABCDEF',
        '',
        'AAAA',
        '-----END RSA PRIVATE KEY-----',
      ].join('\n')
      const legacyRes = run(legacyPem)
      expect(legacyRes.exitCode).toBe(1)
      expect(legacyRes.stderr.toString()).toContain('legacy encrypted PEM')

      const garbageRes = run(
        '-----BEGIN OPENSSH PRIVATE KEY-----\nZZZZ\n-----END OPENSSH PRIVATE KEY-----',
      )
      expect(garbageRes.exitCode).toBe(1)
      expect(garbageRes.stderr.toString()).toContain('could not parse')
      expect(garbageRes.stderr.toString()).toContain('error in libcrypto')
    })
  })

  test('accepts SSH_HOST_KEYS when the host cannot be scanned', async () => {
    await withTempDir('shuriko-launch-hostkeys-', (root) => {
      const { sb, targetHome } = setupLaunchStubs(root, { scanOutput: '' })
      mkdirSync(targetHome, { recursive: true })
      const cloneDir = join(targetHome, 'vpn')

      const res = Bun.spawnSync(['bash', launchScript], {
        env: {
          ...sb.env,
          GIT_REPO_SSH_URL: 'git@github.com:org/shuriko.git',
          CLONE_DIR: cloneDir,
          SSH_PRIVATE_KEY: SAMPLE_SSH_KEY,
          SSH_HOST_KEYS: 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIPastedHostKey',
        },
        stdout: 'pipe',
        stderr: 'pipe',
      })

      expect(res.exitCode, res.stderr.toString()).toBe(0)
      expect(readFileSync(join(targetHome, '.ssh', 'known_hosts'), 'utf8')).toContain(
        'AAAAIPastedHostKey',
      )
      expect(existsSync(join(cloneDir, '.git'))).toBe(true)
      // The scan is skipped entirely, so the stubbed scanner is never called.
      expect(sb.readCalls().some((c) => c.includes('ssh-keyscan'))).toBe(false)
    })
  })
})
