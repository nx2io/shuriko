import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

export const REPO_ROOT = resolve(import.meta.dir, '..')

export function infraPath(relPath: string): string {
  return resolve(REPO_ROOT, 'infra', relPath)
}

export function readInfraFile(relPath: string): string {
  return readFileSync(infraPath(relPath), 'utf8')
}

export function readInfraYaml<T = Record<string, unknown>>(relPath: string): T {
  return Bun.YAML.parse(readInfraFile(relPath)) as T
}

export function readInfraJson<T = Record<string, unknown>>(relPath: string): T {
  return JSON.parse(readInfraFile(relPath)) as T
}

export function parseDotEnv(content: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eqIdx = line.indexOf('=')
    if (eqIdx <= 0) continue
    const key = line.slice(0, eqIdx).trim()
    let value = line.slice(eqIdx + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    result[key] = value
  }
  return result
}

export function parseIniSections(content: string): Record<string, Array<[string, string]>> {
  const sections: Record<string, Array<[string, string]>> = {}
  let current = ''
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#') || line.startsWith(';')) continue
    if (line.startsWith('[') && line.endsWith(']')) {
      current = line.slice(1, -1)
      sections[current] ??= []
      continue
    }
    const eqIdx = line.indexOf('=')
    if (eqIdx > 0 && current) {
      const key = line.slice(0, eqIdx).trim()
      const value = line.slice(eqIdx + 1).trim()
      sections[current].push([key, value])
    }
  }
  return sections
}

export function checkShellSyntax(relPath: string, shell: 'bash' | 'sh' = 'bash') {
  const res = Bun.spawnSync([shell, '-n', infraPath(relPath)], {
    stdout: 'pipe',
    stderr: 'pipe',
  })
  return {
    ok: res.exitCode === 0,
    exitCode: res.exitCode,
    stdout: res.stdout.toString(),
    stderr: res.stderr.toString(),
  }
}

export async function withTempDir<T>(
  prefix: string,
  fn: (dir: string) => Promise<T> | T,
): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  try {
    return await fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export function writeExecutable(dir: string, name: string, body: string): string {
  const target = join(dir, name)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, body, 'utf8')
  chmodSync(target, 0o755)
  return target
}

export interface SandboxEnv {
  root: string
  binDir: string
  repoDir: string
  callsLog: string
  env: Record<string, string>
  rewriteAndInstallScript: (relInfraPath: string) => string
  readCalls: () => string[]
}

const DEFAULT_INSTALL_SHIM = `#!/usr/bin/env bash
set -euo pipefail
echo "install $*" >> "\${SANDBOX_CALLS_LOG}"
args=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    -o|-g) shift 2 ;;
    --owner=*|--group=*) shift ;;
    *) args+=("$1"); shift ;;
  esac
done
exec /usr/bin/install "\${args[@]}"
`

export function createHostSandbox(root: string): SandboxEnv {
  const binDir = join(root, 'bin')
  const repoDir = join(root, 'repo')
  const callsLog = join(root, 'calls.log')
  const usersFile = join(root, 'users.txt')
  mkdirSync(binDir, { recursive: true })
  mkdirSync(join(root, 'etc', 'systemd', 'system'), { recursive: true })
  mkdirSync(join(root, 'etc', 'caddy'), { recursive: true })
  mkdirSync(join(root, 'etc', 'sysctl.d'), { recursive: true })
  mkdirSync(join(root, 'etc', 'redis'), { recursive: true })
  mkdirSync(join(root, 'var', 'log', 'journal'), { recursive: true })
  mkdirSync(join(root, 'opt'), { recursive: true })
  mkdirSync(join(root, 'usr', 'local', 'bin'), { recursive: true })
  mkdirSync(join(root, 'usr', 'local', 'sbin'), { recursive: true })
  writeFileSync(
    join(root, 'etc', 'os-release'),
    'ID=ubuntu\nVERSION_ID="24.04"\nPRETTY_NAME="Ubuntu 24.04 LTS"\n',
    'utf8',
  )
  writeFileSync(callsLog, '', 'utf8')
  writeFileSync(usersFile, '', 'utf8')

  // Minimal repo skeleton so SCRIPT_DIR/../../.. and cp steps succeed inside sandbox
  mkdirSync(join(repoDir, 'packages', 'token'), { recursive: true })
  mkdirSync(join(repoDir, 'packages', 'error-report'), { recursive: true })
  mkdirSync(join(repoDir, 'backend', 'api', 'src'), { recursive: true })
  mkdirSync(join(repoDir, 'backend', 'node-agent', 'src'), { recursive: true })
  writeFileSync(join(repoDir, 'package.json'), '{"name":"shuriko","private":true}\n')
  writeFileSync(join(repoDir, 'bun.lock'), '{}\n')
  writeFileSync(join(repoDir, 'tsconfig.json'), '{}\n')
  writeFileSync(join(repoDir, 'packages', 'token', 'package.json'), '{"name":"@vpn/token"}\n')
  writeFileSync(
    join(repoDir, 'packages', 'error-report', 'package.json'),
    '{"name":"@vpn/error-report"}\n',
  )
  writeFileSync(join(repoDir, 'backend', 'api', 'src', 'index.ts'), '// stub\n')
  writeFileSync(join(repoDir, 'backend', 'node-agent', 'src', 'index.ts'), '// stub\n')

  // Install core privilege/filesystem shims so non-root sandbox never hits host OS
  writeExecutable(binDir, 'install', DEFAULT_INSTALL_SHIM)
  writeExecutable(
    binDir,
    'chown',
    `#!/usr/bin/env bash
echo "chown $*" >> "\${SANDBOX_CALLS_LOG}"
exit 0
`,
  )
  writeExecutable(
    binDir,
    'useradd',
    `#!/usr/bin/env bash
echo "useradd $*" >> "\${SANDBOX_CALLS_LOG}"
user="\${@: -1}"
echo "$user" >> "${usersFile}"
exit 0
`,
  )
  writeExecutable(
    binDir,
    'id',
    `#!/usr/bin/env bash
if [[ "$*" == *"-gn"* ]]; then
  echo "\${@: -1}"
  exit 0
fi
user="\${@: -1}"
if grep -qxF "$user" "${usersFile}" 2>/dev/null; then
  echo "1001"
  exit 0
fi
exit 1
`,
  )

  // Stub system/network/service commands cleanly
  const noopStubs = [
    'apt-get',
    'systemctl',
    'sysctl',
    'unbound-checkconf',
    'gpg',
    'journalctl',
    'hostnamectl',
    'firewall-cmd',
    'ufw',
    'nft',
  ]
  for (const cmd of noopStubs) {
    writeExecutable(
      binDir,
      cmd,
      `#!/usr/bin/env bash
echo "${cmd} $*" >> "\${SANDBOX_CALLS_LOG}"
exit 0
`,
    )
  }

  writeExecutable(
    binDir,
    'caddy',
    `#!/usr/bin/env bash
echo "caddy $*" >> "\${SANDBOX_CALLS_LOG}"
if [[ "\${1:-}" == "version" ]]; then
  echo "v2.9.1"
fi
exit 0
`,
  )

  writeExecutable(
    binDir,
    'wg',
    `#!/usr/bin/env bash
echo "wg $*" >> "\${SANDBOX_CALLS_LOG}"
case "\${1:-}" in
  genkey) echo "cPrivateKeyStub000000000000000000000000000=" ;;
  pubkey) cat >/dev/null; echo "cPublicKeyStub0000000000000000000000000000=" ;;
esac
exit 0
`,
  )

  const bunStub = `#!/usr/bin/env bash
echo "bun $*" >> "\${SANDBOX_CALLS_LOG}"
if [[ "\${1:-}" == "--version" ]]; then
  echo "\${BUN_VERSION:-1.4.2}"
fi
exit 0
`
  writeExecutable(binDir, 'bun', bunStub)
  writeExecutable(join(root, 'usr', 'local', 'bin'), 'bun', bunStub)

  writeExecutable(
    binDir,
    'curl',
    `#!/usr/bin/env bash
echo "curl $*" >> "\${SANDBOX_CALLS_LOG}"
if [[ "$*" == *"/healthz"* ]]; then
  echo '{"ok":true}'
fi
exit 0
`,
  )

  writeExecutable(
    binDir,
    'sleep',
    `#!/usr/bin/env bash
echo "sleep $*" >> "\${SANDBOX_CALLS_LOG}"
exit 0
`,
  )

  writeExecutable(
    binDir,
    'timeout',
    `#!/usr/bin/env bash
shift
exec "$@"
`,
  )

  const rewriteAndInstallScript = (relInfraPath: string): string => {
    const srcDir = dirname(infraPath(relInfraPath))
    const destDir = dirname(join(repoDir, 'infra', relInfraPath))
    cpSync(srcDir, destDir, { recursive: true })

    const raw = readInfraFile(relInfraPath)
    const rewritten = raw
      .replaceAll('"${EUID}" -ne 0', '"${FAKE_EUID:-0}" -ne 0')
      .replaceAll('"${EUID}" -eq 0', '"${FAKE_EUID:-0}" -eq 0')
      .replace(/(?<=[\s"'=<>:(\-,{])\/(etc|opt|var|usr\/local)(?=\/|[\s"';)])/g, `${root}/$1`)

    const target = join(repoDir, 'infra', relInfraPath)
    writeFileSync(target, rewritten, 'utf8')
    chmodSync(target, 0o755)
    return target
  }

  return {
    root,
    binDir,
    repoDir,
    callsLog,
    env: {
      PATH: `${binDir}:/usr/bin:/bin`,
      SANDBOX_CALLS_LOG: callsLog,
      HOME: root,
    },
    rewriteAndInstallScript,
    readCalls: () => readFileSync(callsLog, 'utf8').trim().split('\n').filter(Boolean),
  }
}
