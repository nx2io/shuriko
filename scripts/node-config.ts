#!/usr/bin/env bun
/**
 * Interactive CLI generator for standardized Shuriko VPN exit node configs.
 *
 * Enforces `<country>-<city-code>-<nn>` node ID naming (e.g. `us-dal-01`), validates every field
 * against the control-plane schema, prints the resulting `.env` configuration to the terminal, and
 * optionally writes it to disk with `0600` permissions.
 *
 * Usage: bun run node:config bun run node:config --help bun run node:config --country US --city dal
 * --index 1 --region us-central --tier free
 */

import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { createInterface, type Interface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'

import {
  buildNodeConfig,
  COUNTRY_PRESETS,
  DEFAULT_MAX_PEERS,
  DEFAULT_NODE_AGENT_PORT,
  DEFAULT_NODE_PORT,
  DEFAULT_NODE_SECRET_PLACEHOLDER,
  DEFAULT_TOKEN_PUBLIC_KEY_FILE,
  findCityPreset,
  findCountryPreset,
  type GeneratedNodeConfig,
  type NodeDeploymentInput,
  parseCliArgs,
  renderNodeEnv,
  suggestCityCode,
  validateApiBaseUrl,
  validateCityCode,
  validateCountryCode,
  validateHostname,
  validateNodeIndex,
  validatePort,
  validateRegion,
  type ValidationResult,
} from './node-config-core'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_ENV_REL_PATH = 'infra/systemd/node/.env'

const USE_COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR

const style = {
  bold: (s: string) => (USE_COLOR ? `\x1b[1m${s}\x1b[0m` : s),
  dim: (s: string) => (USE_COLOR ? `\x1b[2m${s}\x1b[0m` : s),
  cyan: (s: string) => (USE_COLOR ? `\x1b[36m${s}\x1b[0m` : s),
  green: (s: string) => (USE_COLOR ? `\x1b[32m${s}\x1b[0m` : s),
  yellow: (s: string) => (USE_COLOR ? `\x1b[33m${s}\x1b[0m` : s),
  red: (s: string) => (USE_COLOR ? `\x1b[31m${s}\x1b[0m` : s),
}

class PromptCancelledError extends Error {
  constructor() {
    super('Cancelled by user')
  }
}

class LinePrompter {
  private readonly rl: Interface
  private readonly isTty: boolean
  private readonly queuedLines: string[] = []
  private readonly waiters: Array<(line: string | null) => void> = []
  private closed = false

  constructor() {
    this.isTty = Boolean(process.stdin.isTTY)
    this.rl = createInterface({
      input: process.stdin,
      output: this.isTty ? process.stdout : undefined,
      terminal: this.isTty,
    })

    if (!this.isTty) {
      this.rl.on('line', (line) => {
        const waiter = this.waiters.shift()
        if (waiter) {
          waiter(line)
        } else {
          this.queuedLines.push(line)
        }
      })
      this.rl.on('close', () => {
        this.closed = true
        while (this.waiters.length > 0) {
          this.waiters.shift()?.(null)
        }
      })
    }
  }

  async question(promptText: string): Promise<string> {
    if (this.isTty) {
      try {
        return await this.rl.question(promptText)
      } catch {
        throw new PromptCancelledError()
      }
    }

    process.stdout.write(promptText)
    if (this.queuedLines.length > 0) {
      const next = this.queuedLines.shift() ?? ''
      process.stdout.write('\n')
      return next
    }
    if (this.closed) {
      throw new PromptCancelledError()
    }
    const line = await new Promise<string | null>((resolveLine) => {
      this.waiters.push(resolveLine)
    })
    if (line === null) {
      throw new PromptCancelledError()
    }
    process.stdout.write('\n')
    return line
  }

  close(): void {
    this.rl.close()
  }
}

function printHelp(): void {
  console.log(`Shuriko VPN Standardized Node Config Generator

Enforces the <country>-<city-code>-<nn> naming standard (e.g. us-dal-01, de-fra-01)
and outputs validated .env configuration compatible with infra/systemd/node/node.sh.

Usage:
  bun run node:config [options]

Interactive mode:
  Run with no options to launch the guided questionnaire.

Optional flags (for scripting or pre-filling prompts):
  --country <CC>           2-letter ISO-3166 country code (e.g. US, DE, JP)
  --city <code|name>       3-letter city code or preset city name (e.g. dal, Dallas)
  --index <n>              Node number (default: 1, formatted as 01)
  --region <slug>          Canonical region slug (e.g. us-central, eu-central)
  --tier <free|pro>        Access tier: free (NODE_FREE_TIER=true) or pro (false)
  --full                   Include full infra/systemd/node/.env deployment settings
  --hostname <ip|domain>   Public IP literal or DNS domain name (with --full)
  --api-url <url>          Control-plane API_BASE_URL (with --full)
  --node-secret <secret>   Shared NODE_SECRET (defaults to safe placeholder)
  --token-key-file <path>  SPKI public key PEM path (default: ${DEFAULT_TOKEN_PUBLIC_KEY_FILE})
  --port <n>               WireGuard UDP port (default: ${DEFAULT_NODE_PORT})
  --agent-port <n>         Public HTTPS Caddy port (default: ${DEFAULT_NODE_AGENT_PORT})
  --out <path>             Write output directly to a file (chmod 0600)
  -y, --force              Overwrite existing output file without confirmation
  -h, --help               Show this help message
`)
}

async function askLine(prompter: LinePrompter, promptText: string): Promise<string> {
  return prompter.question(promptText)
}

async function askValidated<T>(
  prompter: LinePrompter,
  label: string,
  validator: (raw: string) => ValidationResult<T>,
  defaultValue?: string,
): Promise<T> {
  const defaultHint = defaultValue !== undefined ? ` ${style.dim(`[${defaultValue}]`)}` : ''
  while (true) {
    const answer = (await askLine(prompter, `  ${label}${defaultHint}: `)).trim()
    const candidate = answer === '' && defaultValue !== undefined ? defaultValue : answer
    const result = validator(candidate)
    if (result.ok) {
      return result.value
    }
    console.log(`  ${style.red('✖')} ${result.error}`)
  }
}

async function askYesNo(
  prompter: LinePrompter,
  label: string,
  defaultYes: boolean,
): Promise<boolean> {
  const hint = defaultYes ? 'Y/n' : 'y/N'
  while (true) {
    const answer = (await askLine(prompter, `  ${label} ${style.dim(`[${hint}]`)}: `))
      .trim()
      .toLowerCase()
    if (answer === '') return defaultYes
    if (answer === 'y' || answer === 'yes') return true
    if (answer === 'n' || answer === 'no') return false
    console.log(`  ${style.red('✖')} Please answer y (yes) or n (no).`)
  }
}

function formatCountryMenu(): string {
  const items = COUNTRY_PRESETS.map(
    (preset, idx) =>
      `  ${style.cyan(String(idx + 1).padStart(2, ' '))}. ${style.bold(preset.code)} ${style.dim(`(${preset.name})`)}`,
  )
  const cols = 2
  const rows: string[] = []
  const half = Math.ceil(items.length / cols)
  for (let r = 0; r < half; r++) {
    const left = items[r] ?? ''
    const right = items[r + half] ?? ''
    if (right) {
      // Pad visible length conservatively so columns align neatly.
      const ansiEscapeRe = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g')
      const plainLeft = left.replace(ansiEscapeRe, '')
      const pad = Math.max(2, 32 - plainLeft.length)
      rows.push(`${left}${' '.repeat(pad)}${right}`)
    } else {
      rows.push(left)
    }
  }
  return rows.join('\n')
}

async function promptCountry(rl: LinePrompter, prefilled?: string): Promise<string> {
  if (prefilled) {
    const check = validateCountryCode(prefilled)
    if (check.ok) return check.value
    throw new Error(`Invalid --country: ${check.error}`)
  }

  console.log(style.dim('\n  Common countries (pick a number, or enter any 2-letter ISO code):'))
  console.log(formatCountryMenu())

  while (true) {
    const raw = (await askLine(rl, `  Country ${style.dim('[US]')}: `)).trim()
    const candidate = raw === '' ? 'US' : raw
    if (/^\d+$/.test(candidate)) {
      const idx = Number.parseInt(candidate, 10) - 1
      if (idx >= 0 && idx < COUNTRY_PRESETS.length) {
        return COUNTRY_PRESETS[idx].code
      }
      console.log(
        `  ${style.red('✖')} Pick a number between 1 and ${COUNTRY_PRESETS.length}, or enter a 2-letter code like US.`,
      )
      continue
    }
    const check = validateCountryCode(candidate)
    if (check.ok) return check.value
    console.log(`  ${style.red('✖')} ${check.error}`)
  }
}

async function promptCityAndSuggestedRegion(
  rl: LinePrompter,
  countryCode: string,
  prefilledCity?: string,
): Promise<{ cityCode: string; suggestedRegion: string; cityLabel: string }> {
  const preset = findCountryPreset(countryCode)

  if (prefilledCity) {
    const matched = findCityPreset(preset, prefilledCity)
    if (matched) {
      return {
        cityCode: matched.code,
        suggestedRegion: matched.region,
        cityLabel: matched.name,
      }
    }
    const check = validateCityCode(prefilledCity)
    if (!check.ok) {
      throw new Error(`Invalid --city: ${check.error}`)
    }
    return {
      cityCode: check.value,
      suggestedRegion: preset?.defaultRegion ?? `${countryCode.toLowerCase()}-${check.value}`,
      cityLabel: check.value,
    }
  }

  if (preset && preset.cities.length > 0) {
    console.log(
      style.dim(
        `\n  Standard cities for ${preset.name} (${preset.code}) — pick a number or type a custom city/code:`,
      ),
    )
    preset.cities.forEach((city, idx) => {
      console.log(
        `  ${style.cyan(String(idx + 1).padStart(2, ' '))}. ${style.bold(city.code)}  ${city.name} ${style.dim(`(${city.region})`)}`,
      )
    })
    const customIdx = preset.cities.length + 1
    console.log(
      `  ${style.cyan(String(customIdx).padStart(2, ' '))}. ${style.dim('Custom city...')}`,
    )

    while (true) {
      const defaultCity = preset.cities[0]
      const raw = (
        await askLine(
          rl,
          `  City ${style.dim(`[1 = ${defaultCity.name} (${defaultCity.code})]`)}: `,
        )
      ).trim()
      if (raw === '') {
        return {
          cityCode: defaultCity.code,
          suggestedRegion: defaultCity.region,
          cityLabel: defaultCity.name,
        }
      }
      if (/^\d+$/.test(raw)) {
        const picked = Number.parseInt(raw, 10) - 1
        if (picked >= 0 && picked < preset.cities.length) {
          const city = preset.cities[picked]
          return {
            cityCode: city.code,
            suggestedRegion: city.region,
            cityLabel: city.name,
          }
        }
        if (picked === preset.cities.length) {
          break
        }
        console.log(
          `  ${style.red('✖')} Pick 1-${customIdx}, or type a 3-letter city code directly.`,
        )
        continue
      }
      const matched = findCityPreset(preset, raw)
      if (matched) {
        return {
          cityCode: matched.code,
          suggestedRegion: matched.region,
          cityLabel: matched.name,
        }
      }
      const codeCheck = validateCityCode(raw)
      if (codeCheck.ok) {
        return {
          cityCode: codeCheck.value,
          suggestedRegion: preset.defaultRegion,
          cityLabel: codeCheck.value,
        }
      }
      console.log(`  ${style.red('✖')} ${codeCheck.error}`)
    }
  }

  const customCityName = (
    await askLine(rl, `  City name ${style.dim('(optional, used to suggest a 3-letter code)')}: `)
  ).trim()
  const suggested = customCityName ? suggestCityCode(customCityName) : undefined
  const cityCode = await askValidated(
    rl,
    '3-letter city code (IATA-style, e.g. dal, fra, tyo)',
    validateCityCode,
    suggested || undefined,
  )
  const defaultRegion =
    preset?.defaultRegion ??
    (customCityName
      ? customCityName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 32) || `${countryCode.toLowerCase()}-${cityCode}`
      : `${countryCode.toLowerCase()}-${cityCode}`)

  return {
    cityCode,
    suggestedRegion: defaultRegion,
    cityLabel: customCityName || cityCode,
  }
}

async function promptTier(rl: LinePrompter, prefilled?: 'free' | 'pro'): Promise<boolean> {
  if (prefilled) {
    return prefilled === 'free'
  }
  while (true) {
    const raw = (
      await askLine(
        rl,
        `  Access tier — ${style.bold('free')} (Free + Pro) or ${style.bold('pro')} (Pro only) ${style.dim('[free]')}: `,
      )
    )
      .trim()
      .toLowerCase()
    if (raw === '' || raw === 'free' || raw === 'f' || raw === 'true') return true
    if (raw === 'pro' || raw === 'p' || raw === 'false') return false
    console.log(`  ${style.red('✖')} Enter "free" or "pro".`)
  }
}

async function promptDeploymentSettings(
  rl: LinePrompter,
  nodeId: string,
  args: ReturnType<typeof parseCliArgs>,
): Promise<NodeDeploymentInput> {
  console.log(`\n${style.bold(style.cyan('[2/2] Full Deployment Settings'))}`)
  console.log(
    style.dim(
      '  These values complete infra/systemd/node/.env for bare-metal provisioning via infra/systemd/node/node.sh.\n',
    ),
  )

  const hostname = args.hostname
    ? (() => {
        const check = validateHostname(args.hostname)
        if (!check.ok) throw new Error(`Invalid --hostname: ${check.error}`)
        return check.value
      })()
    : await askValidated(
        rl,
        'Public IP literal or DNS hostname (NODE_HOSTNAME)',
        validateHostname,
        `${nodeId}.vpn.example.com`,
      )

  const apiBaseUrl = args.apiBaseUrl
    ? (() => {
        const check = validateApiBaseUrl(args.apiBaseUrl)
        if (!check.ok) throw new Error(`Invalid --api-url: ${check.error}`)
        return check.value
      })()
    : await askValidated(
        rl,
        'Control Plane API URL (API_BASE_URL)',
        validateApiBaseUrl,
        'https://api.shurikovpn.com',
      )

  const nodeSecret =
    args.nodeSecret !== undefined
      ? args.nodeSecret.trim() || DEFAULT_NODE_SECRET_PLACEHOLDER
      : (
          await askLine(
            rl,
            `  Shared NODE_SECRET ${style.dim(`[${DEFAULT_NODE_SECRET_PLACEHOLDER}]`)}: `,
          )
        ).trim() || DEFAULT_NODE_SECRET_PLACEHOLDER

  const tokenPublicKeyFile =
    args.tokenPublicKeyFile !== undefined
      ? args.tokenPublicKeyFile.trim() || DEFAULT_TOKEN_PUBLIC_KEY_FILE
      : (
          await askLine(
            rl,
            `  Blind-token SPKI public key path (TOKEN_PUBLIC_KEY_FILE) ${style.dim(`[${DEFAULT_TOKEN_PUBLIC_KEY_FILE}]`)}: `,
          )
        ).trim() || DEFAULT_TOKEN_PUBLIC_KEY_FILE

  const customPorts =
    args.nodePort !== undefined || args.nodeAgentPort !== undefined
      ? true
      : await askYesNo(
          rl,
          `Customize WireGuard/HTTPS ports? (defaults: ${DEFAULT_NODE_PORT}/udp, ${DEFAULT_NODE_AGENT_PORT}/tcp)`,
          false,
        )

  let nodePort = DEFAULT_NODE_PORT
  let nodeAgentPort = DEFAULT_NODE_AGENT_PORT

  if (customPorts) {
    nodePort = args.nodePort
      ? (() => {
          const check = validatePort(args.nodePort, 'NODE_PORT')
          if (!check.ok) throw new Error(check.error)
          return check.value
        })()
      : await askValidated(
          rl,
          'WireGuard UDP port (NODE_PORT)',
          (v) => validatePort(v, 'NODE_PORT'),
          String(DEFAULT_NODE_PORT),
        )

    nodeAgentPort = args.nodeAgentPort
      ? (() => {
          const check = validatePort(args.nodeAgentPort, 'NODE_AGENT_PORT')
          if (!check.ok) throw new Error(check.error)
          return check.value
        })()
      : await askValidated(
          rl,
          'Public HTTPS Caddy port (NODE_AGENT_PORT)',
          (v) => validatePort(v, 'NODE_AGENT_PORT'),
          String(DEFAULT_NODE_AGENT_PORT),
        )
  }

  return {
    hostname,
    apiBaseUrl,
    nodeSecret,
    tokenPublicKeyFile,
    nodePort,
    nodeAgentPort,
    maxPeers: args.maxPeers ? Number.parseInt(args.maxPeers, 10) : DEFAULT_MAX_PEERS,
  }
}

function printSummaryAndEnv(config: GeneratedNodeConfig, renderedEnv: string): void {
  const divider = style.dim('──────────────────────────────────────────────────────────────────')
  console.log(`\n${divider}`)
  console.log(`${style.green('✔')} ${style.bold('Standardized Node Configuration Ready')}`)
  console.log(divider)
  console.log(`  NODE_ID      : ${style.bold(style.green(config.nodeId))}`)
  console.log(`  NODE_COUNTRY : ${config.country}`)
  console.log(`  NODE_REGION  : ${config.region}`)
  console.log(
    `  TIER         : ${config.freeTier ? 'Free + Pro (NODE_FREE_TIER=true)' : 'Pro Only (NODE_FREE_TIER=false)'}`,
  )
  if (config.deployment) {
    console.log(`  ENDPOINT     : ${config.deployment.hostname}:${config.deployment.nodePort}/udp`)
    console.log(`  AGENT_URL    : ${config.deployment.nodeAgentUrl}`)
  }
  console.log(`${divider}\n`)
  process.stdout.write(renderedEnv)
  console.log(divider)
}

function saveEnvFile(targetPath: string, content: string): string {
  const absPath = resolve(REPO_ROOT, targetPath)
  mkdirSync(dirname(absPath), { recursive: true })
  writeFileSync(absPath, content, { encoding: 'utf8', mode: 0o600 })
  try {
    chmodSync(absPath, 0o600)
  } catch {
    // Ignore chmod errors on filesystems that do not support POSIX modes (e.g. Windows).
  }
  return absPath
}

function displaySavedPath(absPath: string): string {
  const rel = relative(REPO_ROOT, absPath)
  return rel && !rel.startsWith('..') ? rel : absPath
}

async function handleSavePrompt(
  rl: LinePrompter | null,
  config: GeneratedNodeConfig,
  renderedEnv: string,
  explicitOut: string | undefined,
  force: boolean,
): Promise<void> {
  if (explicitOut) {
    const absPath = resolve(REPO_ROOT, explicitOut)
    if (existsSync(absPath) && !force) {
      if (!rl) {
        throw new Error(
          `File already exists at ${explicitOut}. Pass --force to overwrite in non-interactive mode.`,
        )
      }
      const overwrite = await askYesNo(
        rl,
        `${style.yellow('File already exists')} at ${explicitOut}. Overwrite?`,
        false,
      )
      if (!overwrite) {
        console.log(style.dim('  Skipped writing file.'))
        return
      }
    }
    const saved = saveEnvFile(explicitOut, renderedEnv)
    const shown = displaySavedPath(saved)
    console.log(
      `\n${style.green('✔')} Saved configuration to ${style.bold(shown)} ${style.dim('(chmod 0600)')}`,
    )
    console.log(
      style.dim(`  Next step on server: sudo ENV_FILE=${shown} ./infra/systemd/node/node.sh\n`),
    )
    return
  }

  if (!rl) return

  const wantsSave = await askYesNo(rl, 'Save this configuration to a .env file?', false)
  if (!wantsSave) {
    console.log(style.dim('\n  Done! Copy the snippet above into your node environment.\n'))
    return
  }

  const defaultPath =
    config.mode === 'full' ? DEFAULT_ENV_REL_PATH : `infra/systemd/node/.env.${config.nodeId}`
  while (true) {
    const rawPath = (
      await askLine(rl, `  Output file path ${style.dim(`[${defaultPath}]`)}: `)
    ).trim()
    const chosenPath = rawPath || defaultPath
    const absPath = resolve(REPO_ROOT, chosenPath)

    if (existsSync(absPath) && !force) {
      const overwrite = await askYesNo(
        rl,
        `${style.yellow('File already exists')} at ${chosenPath}. Overwrite?`,
        false,
      )
      if (!overwrite) {
        continue
      }
    }

    const saved = saveEnvFile(chosenPath, renderedEnv)
    const shown = displaySavedPath(saved)
    console.log(
      `\n${style.green('✔')} Saved configuration to ${style.bold(shown)} ${style.dim('(chmod 0600)')}`,
    )
    if (shown === DEFAULT_ENV_REL_PATH) {
      console.log(style.dim('  Next step on server: sudo ./infra/systemd/node/node.sh\n'))
    } else {
      console.log(
        style.dim(`  Next step on server: sudo ENV_FILE=${shown} ./infra/systemd/node/node.sh\n`),
      )
    }
    return
  }
}

function canRunNonInteractively(args: ReturnType<typeof parseCliArgs>): boolean {
  if (!args.country || !args.city) return false
  if (args.full && (!args.hostname || !args.apiBaseUrl)) return false
  return true
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2))
  if (args.help) {
    printHelp()
    return
  }

  if (canRunNonInteractively(args)) {
    const countryCheck = validateCountryCode(args.country ?? '')
    if (!countryCheck.ok) throw new Error(countryCheck.error)
    const preset = findCountryPreset(countryCheck.value)
    const matchedCity = findCityPreset(preset, args.city ?? '')
    const cityCode = matchedCity ? matchedCity.code : (args.city ?? '')
    const region =
      args.region ??
      matchedCity?.region ??
      preset?.defaultRegion ??
      `${countryCheck.value.toLowerCase()}-${cityCode.toLowerCase()}`
    const indexCheck = validateNodeIndex(args.index ?? '1')
    if (!indexCheck.ok) throw new Error(indexCheck.error)

    const deployment: NodeDeploymentInput | undefined = args.full
      ? {
          hostname: args.hostname ?? '',
          apiBaseUrl: args.apiBaseUrl ?? '',
          nodeSecret: args.nodeSecret ?? DEFAULT_NODE_SECRET_PLACEHOLDER,
          tokenPublicKeyFile: args.tokenPublicKeyFile ?? DEFAULT_TOKEN_PUBLIC_KEY_FILE,
          nodePort: args.nodePort ? Number.parseInt(args.nodePort, 10) : DEFAULT_NODE_PORT,
          nodeAgentPort: args.nodeAgentPort
            ? Number.parseInt(args.nodeAgentPort, 10)
            : DEFAULT_NODE_AGENT_PORT,
          maxPeers: args.maxPeers ? Number.parseInt(args.maxPeers, 10) : DEFAULT_MAX_PEERS,
        }
      : undefined

    const config = buildNodeConfig(
      {
        country: countryCheck.value,
        cityCode,
        index: indexCheck.value,
        region,
        freeTier: args.tier !== 'pro',
      },
      deployment,
    )
    const rendered = renderNodeEnv(config)
    printSummaryAndEnv(config, rendered)
    await handleSavePrompt(null, config, rendered, args.out, args.force)
    return
  }

  console.log(style.bold('\nShuriko VPN — Standardized Node Config Generator'))
  console.log(
    style.dim('Naming standard: <country>-<city-code>-<nn> (e.g. us-dal-01, de-fra-01, jp-tyo-01)'),
  )

  const rl = new LinePrompter()

  const onSigInt = () => {
    rl.close()
    console.log(style.dim('\n\nCancelled. No files were written.'))
    process.exit(130)
  }
  process.once('SIGINT', onSigInt)

  try {
    console.log(`\n${style.bold(style.cyan('[1/2] Node Identity'))}`)

    const country = await promptCountry(rl, args.country)
    const { cityCode, suggestedRegion } = await promptCityAndSuggestedRegion(rl, country, args.city)

    const index = args.index
      ? (() => {
          const check = validateNodeIndex(args.index)
          if (!check.ok) throw new Error(`Invalid --index: ${check.error}`)
          return check.value
        })()
      : await askValidated(rl, 'Node number (formatted as 01, 02, ...)', validateNodeIndex, '1')

    const region = args.region
      ? (() => {
          const check = validateRegion(args.region)
          if (!check.ok) throw new Error(`Invalid --region: ${check.error}`)
          return check.value
        })()
      : await askValidated(rl, 'Canonical region (NODE_REGION)', validateRegion, suggestedRegion)

    const freeTier = await promptTier(rl, args.tier)

    const previewIdentity = buildNodeConfig({
      country,
      cityCode,
      index,
      region,
      freeTier,
    })

    console.log(
      `\n  ${style.green('✔')} Resolved NODE_ID: ${style.bold(style.green(previewIdentity.nodeId))}`,
    )

    const includeFull =
      args.full ||
      args.hostname !== undefined ||
      args.apiBaseUrl !== undefined ||
      (await askYesNo(rl, 'Also generate the full deployment .env block for node.sh?', false))

    const deployment = includeFull
      ? await promptDeploymentSettings(rl, previewIdentity.nodeId, args)
      : undefined

    const finalConfig = buildNodeConfig(
      {
        country,
        cityCode,
        index,
        region,
        freeTier,
      },
      deployment,
    )

    const renderedEnv = renderNodeEnv(finalConfig)
    printSummaryAndEnv(finalConfig, renderedEnv)
    await handleSavePrompt(rl, finalConfig, renderedEnv, args.out, args.force)
  } finally {
    process.off('SIGINT', onSigInt)
    rl.close()
  }
}

main().catch((err: unknown) => {
  if (err instanceof PromptCancelledError) {
    console.log(style.dim('\nCancelled. No files were written.'))
    process.exit(130)
  }
  const message = err instanceof Error ? err.message : String(err)
  console.error(`\n[node:config] ERROR: ${message}`)
  process.exit(1)
})
