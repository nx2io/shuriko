import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { resolveLegalOperatorConfig } from './src/context/WaitlistContext.jsx'
import LegalCompliancePage from './src/features/legal/LegalCompliancePage.jsx'
import {
  createWaitlistStore,
  DELETION_REQUESTS_COLLECTION,
  FirestoreWaitlistStore,
  MemoryWaitlistStore,
  WAITLIST_COLLECTION,
} from './src/infra/firestoreWaitlist.js'
import { createIpRateLimiter } from './src/infra/rateLimit.js'
import { renderToHtmlDocument } from './src/jsx/jsx-runtime.js'
import WaitlistPage from './src/WaitlistPage.jsx'

const publicDir = join(import.meta.dir || new URL('.', import.meta.url).pathname, 'public')
const port = Number(process.env.PORT || 4000)

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
}

const HTML_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
}

const DEV_RELOAD_SCRIPT = `<script>
(() => {
    const connect = () => {
        const stream = new EventSource("/__dev/reload");
        stream.onmessage = (event) => {
            if (event.data === "reload") location.reload();
        };
        stream.onerror = () => {
            stream.close();
            const wait = () => {
                fetch("/healthz", { cache: "no-store" })
                    .then((response) => {
                        if (response.ok) location.reload();
                        else setTimeout(wait, 250);
                    })
                    .catch(() => setTimeout(wait, 250));
            };
            setTimeout(wait, 250);
        };
    };
    connect();
})();
</script>`

const LEGAL_ROUTE_MAP = {
  '/privacy': 'privacy',
  '/privacy.html': 'privacy',
  '/privacy-policy': 'privacy',
  '/terms': 'terms',
  '/terms.html': 'terms',
  '/terms-of-use': 'terms',
  '/delete-account': 'delete-account',
  '/delete-account.html': 'delete-account',
  '/account-deletion': 'delete-account',
  '/data-safety': 'data-safety',
  '/data-safety.html': 'data-safety',
  '/play-store-assets': 'play-store-assets',
  '/play-store-assets.html': 'play-store-assets',
  '/playstore': 'play-store-assets',
}

export {
  createWaitlistStore,
  DELETION_REQUESTS_COLLECTION,
  FirestoreWaitlistStore,
  MemoryWaitlistStore,
  resolveLegalOperatorConfig,
  WAITLIST_COLLECTION,
}

export function renderWaitlistHtml(props = {}) {
  return renderToHtmlDocument(WaitlistPage(props))
}

export function renderLegalPageHtml(docType = 'privacy', props = {}) {
  return renderToHtmlDocument(
    LegalCompliancePage({
      ...props,
      docType,
    }),
  )
}

export function extractClientIp(headers) {
  const forwarded =
    typeof headers.get === 'function'
      ? headers.get('x-forwarded-for') || headers.get('x-real-ip')
      : headers['x-forwarded-for'] || headers['x-real-ip']
  if (!forwarded) return '127.0.0.1'
  const hops = String(forwarded)
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
  // Rightmost hop is appended by the trusted reverse proxy and cannot be spoofed by clients.
  return hops.length > 0 ? hops[hops.length - 1] : '127.0.0.1'
}

async function resolveStaticAsset(pathname) {
  const safePath = pathname.replace(/^\/+/, '')
  if (!safePath) {
    return {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: 'Not Found',
    }
  }
  const filePath = join(publicDir, safePath)
  if (!filePath.startsWith(publicDir)) {
    return {
      status: 403,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: 'Forbidden',
    }
  }

  try {
    const content = await readFile(filePath)
    const ext = extname(filePath).toLowerCase()
    return {
      status: 200,
      headers: {
        'content-type': MIME_TYPES[ext] || 'application/octet-stream',
      },
      body: content,
    }
  } catch {
    return {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: 'Not Found',
    }
  }
}

export function createWaitlistServer(options = {}) {
  const env = options.env || process.env
  const apiBaseUrl = String(
    options.apiBaseUrl ?? env.API_BASE_URL ?? env.CONTROL_API_BASE_URL ?? '',
  )
    .trim()
    .replace(/\/+$/, '')
  const fetchImpl = options.fetch || globalThis.fetch

  const basePageProps = {
    ...resolveLegalOperatorConfig(env, options.pageProps || {}),
    ...(options.pageProps || {}),
  }

  const reqPort = options.port ?? 0
  const reqHost = options.hostname ?? '127.0.0.1'
  const dev = options.dev === true
  const reloadClients = new Set()
  const store = createWaitlistStore(options)
  const rateLimiter = createIpRateLimiter({
    windowMs: options.rateLimitWindowMs ?? 60_000,
    maxRequests: options.rateLimitMax ?? 10,
  })

  const pageHeaders = dev ? { ...HTML_HEADERS, 'cache-control': 'no-store' } : HTML_HEADERS

  function decorateStatic(asset) {
    if (!dev) return asset
    return {
      ...asset,
      headers: { ...asset.headers, 'cache-control': 'no-store' },
    }
  }

  function renderDevHtml(html) {
    if (!dev) return html
    if (html.includes('</body>')) {
      return html.replace('</body>', `${DEV_RELOAD_SCRIPT}</body>`)
    }
    return `${html}${DEV_RELOAD_SCRIPT}`
  }

  function notifyReload() {
    for (const send of reloadClients) {
      try {
        send()
      } catch {
        reloadClients.delete(send)
      }
    }
  }

  function openDevReload() {
    let remove = () => {}
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(controller) {
        const send = () => {
          controller.enqueue(encoder.encode('data: reload\n\n'))
        }
        reloadClients.add(send)
        remove = () => reloadClients.delete(send)
        controller.enqueue(encoder.encode(': ready\n\n'))
      },
      cancel() {
        remove()
      },
    })
    return new Response(stream, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      },
    })
  }

  const healthzJson = JSON.stringify({ ok: true })

  async function handleStatsGet() {
    try {
      const count = await store.count()
      return {
        status: 200,
        body: JSON.stringify({
          ok: true,
          collection: WAITLIST_COLLECTION,
          storage: store.mode || 'firestore',
          count,
        }),
      }
    } catch (err) {
      return {
        status: 500,
        body: JSON.stringify({
          ok: false,
          error: err?.message || 'Failed to load waitlist count.',
        }),
      }
    }
  }

  async function handleWaitlistPost(payload, clientIp) {
    if (!rateLimiter.check(clientIp)) {
      return {
        status: 429,
        body: JSON.stringify({
          ok: false,
          error: 'Too many waitlist requests from this IP. Please wait a minute and try again.',
        }),
      }
    }

    if (payload && typeof payload.website === 'string' && payload.website.trim().length > 0) {
      return {
        status: 400,
        body: JSON.stringify({
          ok: false,
          error: 'Automated submission rejected.',
        }),
      }
    }

    try {
      const result = await store.register(payload || {})
      if (result.alreadyRegistered) {
        // Return generic success without returning stored PII or pass IDs.
        return {
          status: 200,
          body: JSON.stringify({
            ok: true,
            status: 'received',
            message: 'Your waitlist request has been received.',
            count: result.count,
          }),
        }
      }
      return {
        status: 201,
        body: JSON.stringify(result),
      }
    } catch (err) {
      const status = err?.statusCode || 400
      return {
        status,
        body: JSON.stringify({
          ok: false,
          error: err?.message || 'Invalid waitlist submission.',
        }),
      }
    }
  }

  async function handleAccountDeletionPost(payload, clientIp) {
    if (!rateLimiter.check(clientIp)) {
      return {
        status: 429,
        body: JSON.stringify({
          ok: false,
          error: 'Too many deletion requests from this IP. Please wait a minute and try again.',
        }),
      }
    }

    if (payload && typeof payload.website === 'string' && payload.website.trim().length > 0) {
      return {
        status: 400,
        body: JSON.stringify({
          ok: false,
          error: 'Automated submission rejected.',
        }),
      }
    }

    const rawPassword = typeof payload?.password === 'string' ? payload.password : ''

    // When configured with a control-plane API base URL, proxy to /v1/accounts/deletion-request
    // so real authentication and authoritative account erasure happen on the API.
    if (apiBaseUrl) {
      try {
        const upstream = await fetchImpl(`${apiBaseUrl}/v1/accounts/deletion-request`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            email: payload?.email,
            password: rawPassword || undefined,
            scope: payload?.scope,
            reason: payload?.reason,
          }),
        })
        const upstreamText = await upstream.text()
        let upstreamJson = {}
        try {
          upstreamJson = upstreamText ? JSON.parse(upstreamText) : {}
        } catch {
          upstreamJson = { ok: false, error: 'Invalid response from control API.' }
        }
        if (
          upstream.ok &&
          (payload?.scope === 'waitlist' || payload?.scope === 'both' || !payload?.scope)
        ) {
          try {
            await store.requestDeletion({
              email: payload?.email,
              scope: 'waitlist',
              reason: payload?.reason,
            })
          } catch {
            // Best-effort local waitlist cleanup after upstream API succeeded.
          }
        }
        return {
          status: upstream.status,
          body: JSON.stringify(upstreamJson),
        }
      } catch {
        return {
          status: 502,
          body: JSON.stringify({
            ok: false,
            error: 'Control API is unavailable for account deletion.',
          }),
        }
      }
    }

    // Without a configured control-plane API, refuse password-based immediate deletion
    // rather than faking password verification.
    if (rawPassword.length > 0) {
      return {
        status: 501,
        body: JSON.stringify({
          ok: false,
          error:
            'Password-verified immediate account deletion requires API_BASE_URL to be configured.',
        }),
      }
    }

    try {
      const result = await store.requestDeletion(payload || {})
      return {
        status: 201,
        body: JSON.stringify(result),
      }
    } catch (err) {
      const status = err?.statusCode || 400
      return {
        status,
        body: JSON.stringify({
          ok: false,
          error: err?.message || 'Invalid account deletion request.',
        }),
      }
    }
  }

  if (typeof globalThis.Bun !== 'undefined' && typeof globalThis.Bun.serve === 'function') {
    const bunLegalRoutes = {}
    for (const [routePath, docType] of Object.entries(LEGAL_ROUTE_MAP)) {
      bunLegalRoutes[routePath] = () =>
        new Response(renderDevHtml(renderLegalPageHtml(docType, basePageProps)), {
          headers: pageHeaders,
        })
    }

    const serveStatic = async (req) => {
      const url = new URL(req.url)
      const asset = decorateStatic(await resolveStaticAsset(url.pathname))
      return new Response(asset.body, {
        status: asset.status,
        headers: asset.headers,
      })
    }

    const bunServer = globalThis.Bun.serve({
      port: reqPort,
      hostname: reqHost,
      routes: {
        '/healthz': () =>
          new Response(healthzJson, {
            headers: JSON_HEADERS,
          }),
        '/api/waitlist/stats': {
          GET: async () => {
            const res = await handleStatsGet()
            return new Response(res.body, {
              status: res.status,
              headers: JSON_HEADERS,
            })
          },
        },
        '/api/waitlist': {
          POST: async (req) => {
            let payload = {}
            try {
              payload = await req.json()
            } catch {
              return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON body.' }), {
                status: 400,
                headers: JSON_HEADERS,
              })
            }
            const clientIp = extractClientIp(req.headers)
            const res = await handleWaitlistPost(payload, clientIp)
            return new Response(res.body, {
              status: res.status,
              headers: JSON_HEADERS,
            })
          },
        },
        '/api/account-deletion': {
          POST: async (req) => {
            let payload = {}
            try {
              payload = await req.json()
            } catch {
              return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON body.' }), {
                status: 400,
                headers: JSON_HEADERS,
              })
            }
            const clientIp = extractClientIp(req.headers)
            const res = await handleAccountDeletionPost(payload, clientIp)
            return new Response(res.body, {
              status: res.status,
              headers: JSON_HEADERS,
            })
          },
        },
        ...bunLegalRoutes,
        '/': () =>
          new Response(renderDevHtml(renderWaitlistHtml(basePageProps)), {
            headers: pageHeaders,
          }),
        '/index.html': () =>
          new Response(renderDevHtml(renderWaitlistHtml(basePageProps)), {
            headers: pageHeaders,
          }),
        ...(dev ? { '/__dev/reload': () => openDevReload() } : {}),
        '/*': serveStatic,
      },
      fetch: serveStatic,
    })

    return {
      get port() {
        return bunServer.port
      },
      stop: (closeActiveConnections) => bunServer.stop(closeActiveConnections),
      notifyReload,
    }
  }

  const httpServer = createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${reqHost}`)
    if (url.pathname === '/healthz') {
      res.writeHead(200, JSON_HEADERS)
      res.end(healthzJson)
      return
    }
    if (url.pathname === '/api/waitlist/stats' && req.method === 'GET') {
      const out = await handleStatsGet()
      res.writeHead(out.status, JSON_HEADERS)
      res.end(out.body)
      return
    }
    if (url.pathname === '/api/waitlist' && req.method === 'POST') {
      const chunks = []
      for await (const chunk of req) {
        chunks.push(chunk)
      }
      let payload = {}
      try {
        const rawText = Buffer.concat(chunks).toString('utf8')
        payload = rawText ? JSON.parse(rawText) : {}
      } catch {
        res.writeHead(400, JSON_HEADERS)
        res.end(JSON.stringify({ ok: false, error: 'Invalid JSON body.' }))
        return
      }
      const clientIp = extractClientIp(req.headers)
      const out = await handleWaitlistPost(payload, clientIp)
      res.writeHead(out.status, JSON_HEADERS)
      res.end(out.body)
      return
    }
    if (url.pathname === '/api/account-deletion' && req.method === 'POST') {
      const chunks = []
      for await (const chunk of req) {
        chunks.push(chunk)
      }
      let payload = {}
      try {
        const rawText = Buffer.concat(chunks).toString('utf8')
        payload = rawText ? JSON.parse(rawText) : {}
      } catch {
        res.writeHead(400, JSON_HEADERS)
        res.end(JSON.stringify({ ok: false, error: 'Invalid JSON body.' }))
        return
      }
      const clientIp = extractClientIp(req.headers)
      const out = await handleAccountDeletionPost(payload, clientIp)
      res.writeHead(out.status, JSON_HEADERS)
      res.end(out.body)
      return
    }
    if (dev && url.pathname === '/__dev/reload' && req.method === 'GET') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      })
      res.write(': ready\n\n')
      const send = () => {
        res.write('data: reload\n\n')
      }
      reloadClients.add(send)
      req.on('close', () => reloadClients.delete(send))
      return
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, pageHeaders)
      res.end(renderDevHtml(renderWaitlistHtml(basePageProps)))
      return
    }
    const matchedLegalDoc = LEGAL_ROUTE_MAP[url.pathname]
    if (matchedLegalDoc && req.method === 'GET') {
      res.writeHead(200, pageHeaders)
      res.end(renderDevHtml(renderLegalPageHtml(matchedLegalDoc, basePageProps)))
      return
    }

    const asset = decorateStatic(await resolveStaticAsset(url.pathname))
    res.writeHead(asset.status, asset.headers)
    res.end(asset.body)
  })

  const resolvedPort = reqPort || 41920 + Math.floor(Math.random() * 5000)
  httpServer.listen(resolvedPort, reqHost)

  return {
    get port() {
      const currentAddr = httpServer.address()
      return typeof currentAddr === 'object' && currentAddr ? currentAddr.port : resolvedPort
    },
    stop: () =>
      new Promise((resolveStop) => {
        httpServer.close(() => resolveStop())
      }),
    notifyReload,
  }
}

const isMainModule =
  import.meta.main ||
  (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]))

if (isMainModule) {
  const server = createWaitlistServer({
    port,
    hostname: '0.0.0.0',
  })
  console.log(
    `[Shuriko Waitlist] Serving Bun JSX Waitlist & Store Compliance Portal at http://127.0.0.1:${server.port}`,
  )
}
