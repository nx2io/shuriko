import { readFile } from 'node:fs/promises'
import { register } from 'node:module'
import { fileURLToPath } from 'node:url'

const runtimeUrl = new URL('./src/jsx/jsx-runtime.js', import.meta.url).href

// When loaded via `node --import ./jsx-loader.mjs`, register this file as a module loader hook.
if (!globalThis.__shurikoJsxLoaderRegistered && typeof register === 'function') {
  globalThis.__shurikoJsxLoaderRegistered = true
  try {
    register(import.meta.url)
  } catch {
    // Ignore if already running inside loader thread
  }
}

export async function load(url, context, nextLoad) {
  if (url.endsWith('.jsx')) {
    const filePath = fileURLToPath(url)
    const raw = await readFile(filePath, 'utf8')
    const transformed = compileJsxModule(raw, runtimeUrl)
    return {
      format: 'module',
      shortCircuit: true,
      source: transformed,
    }
  }
  return nextLoad(url, context)
}

function compileJsxModule(src, jsxRuntimeImport) {
  let i = 0
  const n = src.length

  function isIdentStart(ch) {
    return /[A-Za-z_$]/.test(ch)
  }

  function parseExpression(stopChar) {
    let depth = 0
    let out = ''
    while (i < n) {
      const ch = src[i]
      if (ch === "'" || ch === '"' || ch === '`') {
        out += readString(ch)
        continue
      }
      if (ch === '/' && src[i + 1] === '/') {
        while (i < n && src[i] !== '\n') out += src[i++]
        continue
      }
      if (ch === '/' && src[i + 1] === '*') {
        out += src[i++] + src[i++]
        while (i < n && !(src[i] === '*' && src[i + 1] === '/')) out += src[i++]
        if (i < n) out += src[i++] + src[i++]
        continue
      }
      if (ch === '<' && isJsxStart(i)) {
        out += parseJsxElement()
        continue
      }
      if (ch === '{') {
        depth++
        out += src[i++]
        continue
      }
      if (ch === '}') {
        if (depth === 0 && stopChar === '}') {
          i++
          return out
        }
        depth--
        out += src[i++]
        continue
      }
      out += src[i++]
    }
    return out
  }

  function readString(quote) {
    let s = src[i++]
    while (i < n) {
      const c = src[i]
      if (c === '\\') {
        s += src[i++] + (src[i++] || '')
        continue
      }
      if (quote === '`' && c === '$' && src[i + 1] === '{') {
        s += src[i++] + src[i++]
        s += parseExpression('}') + '}'
        continue
      }
      s += src[i++]
      if (c === quote) break
    }
    return s
  }

  function isJsxStart(pos) {
    if (src[pos] !== '<') return false
    const next = src[pos + 1]
    if (next === '>') return true
    if (!isIdentStart(next || '')) return false
    let p = pos - 1
    while (p >= 0 && /\s/.test(src[p])) p--
    if (p < 0) return true
    const prev = src[p]
    if (/[=(:,?[&|!{;>?+\-*\/~%^]/.test(prev)) return true
    const before = src.slice(Math.max(0, p - 6), p + 1)
    if (/\breturn$/.test(before)) return true
    return false
  }

  function skipWs() {
    while (i < n && /\s/.test(src[i])) i++
  }

  function readTagName() {
    let name = ''
    while (i < n && /[A-Za-z0-9_$.-]/.test(src[i])) {
      name += src[i++]
    }
    return name
  }

  function parseJsxElement() {
    i++ // skip '<'
    let tag = ''
    if (src[i] === '>') {
      i++ // skip '>'
      tag = '_Fragment'
      const children = parseJsxChildren('')
      return `_jsx(_Fragment, { children: [${children.join(', ')}] })`
    }

    tag = readTagName()
    const tagExpr = /^[A-Z_]/.test(tag) || tag.includes('.') ? tag : JSON.stringify(tag)
    const propsEntries = []

    while (i < n) {
      skipWs()
      if (src[i] === '/' && src[i + 1] === '>') {
        i += 2
        return `_jsx(${tagExpr}, { ${propsEntries.join(', ')} })`
      }
      if (src[i] === '>') {
        i++
        break
      }
      let attrName = ''
      while (i < n && /[A-Za-z0-9_:-]/.test(src[i])) {
        attrName += src[i++]
      }
      if (!attrName) {
        i++
        continue
      }
      skipWs()
      if (src[i] === '=') {
        i++
        skipWs()
        if (src[i] === '"' || src[i] === "'") {
          const strVal = readString(src[i])
          propsEntries.push(`${JSON.stringify(attrName)}: ${strVal}`)
        } else if (src[i] === '{') {
          i++
          const exprVal = parseExpression('}')
          propsEntries.push(`${JSON.stringify(attrName)}: (${exprVal})`)
        }
      } else {
        propsEntries.push(`${JSON.stringify(attrName)}: true`)
      }
    }

    const children = parseJsxChildren(tag)
    if (children.length > 0) {
      const isComponent = /^[A-Z_]/.test(tag) || tag.includes('.')
      const childrenExpr = isComponent
        ? `[${children.map((c) => `() => (${c})`).join(', ')}]`
        : `[${children.join(', ')}]`
      propsEntries.push(`children: ${childrenExpr}`)
    }
    return `_jsx(${tagExpr}, { ${propsEntries.join(', ')} })`
  }

  function decodeHtmlEntities(text) {
    return text
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&ldquo;/g, '\u201C')
      .replace(/&rdquo;/g, '\u201D')
      .replace(/&rarr;/g, '\u2192')
      .replace(/&#123;/g, '{')
      .replace(/&#125;/g, '}')
  }

  function parseJsxChildren() {
    const items = []
    let textBuf = ''

    function flushText() {
      if (!textBuf) return
      const cleaned = textBuf
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line, idx, arr) => {
          if (arr.length === 1) return line
          if (idx === 0) return line.trimEnd()
          if (idx === arr.length - 1) return line.trimStart()
          return line.trim()
        })
        .filter((line) => line.length > 0)
        .join(' ')
      textBuf = ''
      if (cleaned) {
        items.push(JSON.stringify(decodeHtmlEntities(cleaned)))
      }
    }

    while (i < n) {
      if (src[i] === '<' && src[i + 1] === '/') {
        flushText()
        i += 2
        readTagName()
        skipWs()
        if (src[i] === '>') i++
        break
      }
      if (src[i] === '<') {
        flushText()
        items.push(parseJsxElement())
        continue
      }
      if (src[i] === '{') {
        flushText()
        i++
        const expr = parseExpression('}').trim()
        const withoutComments = expr
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/\/\/.*$/gm, '')
          .trim()
        if (withoutComments) items.push(`(${expr})`)
        continue
      }
      textBuf += src[i++]
    }
    return items
  }

  const body = parseExpression(null)
  return `import { jsx as _jsx, Fragment as _Fragment } from "${jsxRuntimeImport}";\n${body}`
}
