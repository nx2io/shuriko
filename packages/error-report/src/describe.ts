export type StackFrame = {
  function: string
  file: string
  line: number
  column: number
}

export type ErrorDescription = {
  type: string
  message: string
  code?: string
  frames: StackFrame[]
  stack: string
}

const MAX_INPUT = 1000
const MAX_MESSAGE = 300
const MAX_FRAMES = 30
const TYPE = /^[A-Za-z_$][\w$]{0,63}$/
const CODE = /^(?:[A-Z][A-Z0-9_]{1,31}|\d{1,3})$/
const FRAME = /^\s*(?:at\s+)?(?:(.*?)\s*[(@])?((?:[a-z][a-z0-9+.-]*:\/\/|[A-Za-z]:\\|\/)[^\s()]*?|[\w./-]+):(\d+):(\d+)\)?\s*$/i

// Order matters: whole values go first, so a partial match cannot leave a piece behind.
const FILTERS: [RegExp, string][] = [
  [/"[^"]*(?:"|$)|'[^']*'|`[^`]*(?:`|$)/g, '[value]'],
  [/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[url]'],
  [/[^\s@]+@[^\s@]+/g, '[email]'],
  [/\S*[/\\]\S*/g, '[path]'],
  [/(?<![\w:])(?:[0-9a-f]{0,4}:){2,}[0-9a-f.:]*(?:%\w+)?/gi, '[ip]'],
  [/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?/g, '[ip]'],
  [/(?:[\w+=-]+\.)*[\w+=-]{16,}(?:\.[\w+=-]+)*/g, '[id]'],
  [/\b(?:[a-z0-9_-]+\.)+[a-z][a-z0-9-]+\b/gi, '[host]'],
  [/\d{4,}/g, '[number]'],
]

/** Removes anything that could name a person, device, server, or token. */
export function redactText(text: string): string {
  let clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length > MAX_INPUT) {
    // Drop the last word too: a cut token could be too short for the filters.
    clean = clean.slice(0, MAX_INPUT).replace(/\S*$/, '')
  }
  for (const [pattern, label] of FILTERS) {
    clean = clean.replace(pattern, label)
  }
  return clean.slice(0, MAX_MESSAGE)
}

function read(error: unknown, key: string): unknown {
  try {
    return (error as Record<string, unknown>)[key]
  } catch {
    return undefined
  }
}

function cleanFile(raw: string): string {
  const path = raw.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '').replace(/[?#].*$/, '')
  return path
    .split(/[/\\]/)
    .filter((part) => /^[\w@.+-]{1,80}$/.test(part))
    .slice(-3)
    .join('/')
}

function parseFrames(stack: string, message: string): StackFrame[] {
  // The message sits above the frames and may itself look like one.
  const marker = stack.startsWith(message) ? 0 : stack.indexOf(`: ${message}`)
  const inHeader = message !== '' && marker >= 0 && !stack.slice(0, marker).includes('\n')
  const body = inHeader ? stack.slice(marker + message.length + 2) : stack
  const frames: StackFrame[] = []
  for (const line of body.split('\n')) {
    const match = FRAME.exec(line.slice(0, 1024))
    if (!match) continue
    const file = cleanFile(match[2] ?? '')
    if (!file) continue
    const name = (match[1] ?? '').replace(/^async\s+/, '')
    frames.push({
      function: /^[\w$.<> ]{1,80}$/.test(name) ? name : '<anonymous>',
      file,
      line: Number(match[3]),
      column: Number(match[4]),
    })
    if (frames.length === MAX_FRAMES) break
  }
  return frames
}

/**
 * Builds a report from scratch instead of cleaning a copy, so a field nobody thought about
 * (a cause, a request, a custom property) is never included.
 */
export function describeError(error: unknown): ErrorDescription {
  const isObject = typeof error === 'object' && error !== null
  const rawMessage = isObject ? read(error, 'message') : error
  const rawName = isObject ? read(error, 'name') : undefined
  const rawStack = isObject ? read(error, 'stack') : undefined
  const rawCode = isObject ? read(error, 'code') : undefined

  const original = typeof rawMessage === 'string' ? rawMessage : ''
  const type = typeof rawName === 'string' && TYPE.test(rawName) ? rawName : 'Error'
  const message = redactText(original)
  const code = typeof rawCode === 'string' || typeof rawCode === 'number' ? String(rawCode) : ''
  const frames = typeof rawStack === 'string' ? parseFrames(rawStack, original) : []
  const headline = message ? `${type}: ${message}` : type
  return {
    type,
    message,
    ...(CODE.test(code) ? { code } : {}),
    frames,
    stack: [
      headline,
      ...frames.map((f) => `    at ${f.function} (${f.file}:${f.line}:${f.column})`),
    ].join('\n'),
  }
}
