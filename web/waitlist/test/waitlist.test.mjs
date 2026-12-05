import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createWaitlistServer,
  DELETION_REQUESTS_COLLECTION,
  FirestoreWaitlistStore,
  MemoryWaitlistStore,
  renderLegalPageHtml,
  renderWaitlistHtml,
  WAITLIST_COLLECTION,
} from '../server.mjs'

test('Waitlist server renders modular Bun JSX components, Tailwind utility classes, trust sections, styles.css, and app.js', async () => {
  const server = createWaitlistServer({ store: new MemoryWaitlistStore() })
  const baseUrl = `http://127.0.0.1:${server.port}`

  try {
    const healthRes = await fetch(`${baseUrl}/healthz`)
    assert.equal(healthRes.status, 200)
    assert.deepEqual(await healthRes.json(), { ok: true })

    const indexRes = await fetch(`${baseUrl}/`)
    assert.equal(indexRes.status, 200)
    const html = await indexRes.text()
    assert.match(html, /Shuriko VPN/)
    assert.match(html, /bg-canvas/)
    assert.match(html, /max-w-\[1280px\]/)
    assert.match(html, /id="waitlist-form"/)
    assert.match(html, /id="waitlist-name"/)
    assert.match(html, /id="waitlist-email"/)
    assert.match(html, /id="waitlist-x"/)
    assert.match(html, /id="waitlist-website"/)
    assert.match(html, /id="waitlist-count-badge"/)
    assert.match(html, /data-platform="Android"/)
    assert.match(html, /id="sim-enso-dial-btn"/)
    assert.match(html, /id="sim-speed-chart-canvas"/)
    assert.match(html, /id="sim-server-picker-screen"/)
    assert.match(html, /data-server-id="ch-zrh-01"/)
    assert.match(html, /data-server-id="is-rek-01"/)
    assert.match(html, /id="blind-walkthrough"/)
    assert.match(html, /How Unlinkable Blind Tokens Work in 3 Steps/)
    assert.match(html, /id="architecture-explorer"/)
    assert.match(html, /data-tabs-root="architecture-tabs"/)
    assert.match(html, /data-tab-group="architecture-tabs"/)
    assert.match(html, /role="tablist"/)
    assert.match(
      html,
      /How can Shuriko verify my Pro subscription without linking my identity to my VPN traffic\?/,
    )
    assert.match(
      html,
      /What is the difference between the Free Tier \(2 GB\/month\) and Shuriko Pro\?/,
    )
    assert.match(
      html,
      /What happens when I reach the 2 GB monthly free cap or when my blind token expires\?/,
    )
    assert.match(html, /faq-item-card[^>]*open/)
    assert.match(html, /href="\/privacy"/)
    assert.match(html, /href="\/terms"/)
    assert.match(html, /href="\/delete-account"/)
    assert.match(html, /href="\/data-safety"/)
    assert.match(html, /<img src="\.\/icons\/ic_symbol_red\.svg" alt="" width="24" height="24">/)
    assert.doesNotMatch(html, /🔒|🛡️/)

    const indexAliasRes = await fetch(`${baseUrl}/index.html`)
    assert.equal(indexAliasRes.status, 200)
    const indexAliasHtml = await indexAliasRes.text()
    assert.equal(indexAliasHtml, html)

    const iconRes = await fetch(`${baseUrl}/icons/ic_symbol_red.svg`)
    assert.equal(iconRes.status, 200)
    const iconSvg = await iconRes.text()
    assert.match(iconSvg, /<svg/)

    const fontRes = await fetch(`${baseUrl}/fonts/space_grotesk_bold.ttf`)
    assert.equal(fontRes.status, 200)

    const cssRes = await fetch(`${baseUrl}/styles.css`)
    assert.equal(cssRes.status, 200)
    const cssText = await cssRes.text()
    assert.match(cssText, /--canvas: #0b0e11/)
    assert.match(cssText, /--crimson: #d93829/)
    assert.match(cssText, /--radius-inner: 6px/)
    assert.match(cssText, /--radius-card: 12px/)
    assert.match(cssText, /--radius-section: 16px/)
    assert.match(cssText, /@font-face/)
    assert.match(cssText, /\.compound-tabs/)
    assert.match(cssText, /\.legal-page-container/)
    assert.match(cssText, /\.mobile-nav-drawer/)
    assert.match(cssText, /\.eyebrow-badge/)
    assert.match(cssText, /\.compact-input/)
    assert.match(cssText, /\.reservation-pass-card\.legal-deletion-receipt/)
    assert.match(cssText, /@media \(max-width: 1024px\)/)
    assert.match(cssText, /@media \(max-width: 768px\)/)
    assert.match(cssText, /@media \(max-width: 640px\)/)
    assert.match(cssText, /position: static/)
    assert.match(cssText, /scroll-behavior: smooth/)
    assert.match(cssText, /\.section-scroll-highlight/)
    assert.match(cssText, /@keyframes panelEnterNext/)
    assert.match(cssText, /\.faq-answer-inner/)
    assert.doesNotMatch(cssText, /border-left:/)

    const appRes = await fetch(`${baseUrl}/app.js`)
    assert.equal(appRes.status, 200)
    const appText = await appRes.text()
    assert.match(appText, /drawMonotoneSeries/)
    assert.match(appText, /SERVER_NODES/)
    assert.match(appText, /shuriko_waitlist_entries_v1/)
    assert.match(appText, /\/api\/waitlist/)
    assert.match(appText, /\/api\/account-deletion/)
    assert.match(appText, /useSmoothScrollNavigation/)
    assert.match(appText, /smoothScrollToY/)
    assert.match(appText, /pulseSectionHighlight/)

    const appAdsRes = await fetch(`${baseUrl}/app-ads.txt`)
    assert.equal(appAdsRes.status, 200)
    assert.match(appAdsRes.headers.get('content-type') || '', /text\/plain/)
    const appAds = await appAdsRes.text()
    assert.match(appAds, /google\.com, pub-4494017550767288, DIRECT, f08c47fec0942fa0/)
    assert.match(appAds, /adagio\.io, 2087, DIRECT/)

    const missing = await fetch(`${baseUrl}/does-not-exist`)
    assert.equal(missing.status, 404)
  } finally {
    await server.stop(true)
  }
})

test('Android App Store compliance pages (/privacy, /terms, /delete-account, /data-safety) render complete disclosures', async () => {
  const server = createWaitlistServer({
    store: new MemoryWaitlistStore(),
    env: {
      OPERATOR_LEGAL_NAME: 'Shuriko Privacy Labs AG',
      OPERATOR_CONTACT_EMAIL: 'dpo@shuriko.dev',
      OPERATOR_JURISDICTION: 'Zurich, Switzerland',
    },
  })
  const baseUrl = `http://127.0.0.1:${server.port}`

  try {
    // 1. Privacy Policy (/privacy and /privacy.html)
    const privacyRes = await fetch(`${baseUrl}/privacy`)
    assert.equal(privacyRes.status, 200)
    const privacyHtml = await privacyRes.text()
    assert.match(privacyHtml, /Privacy Policy — Zero Activity Logs &amp; VpnService Disclosure/)
    assert.match(privacyHtml, /android\.permission\.BIND_VPN_SERVICE/)
    assert.match(privacyHtml, /Shuriko Privacy Labs AG/)
    assert.match(privacyHtml, /dpo@shuriko\.dev/)
    assert.match(privacyHtml, /Zurich, Switzerland/)
    assert.match(privacyHtml, /2 GB/)
    assert.match(privacyHtml, /Zero Ads/)
    assert.doesNotMatch(privacyHtml, /3 GB|4 GB|8 Mbps|60-minute/i)
    assert.doesNotMatch(privacyHtml, /🔒|🛡️/)

    const privacyAliasRes = await fetch(`${baseUrl}/privacy.html`)
    assert.equal(privacyAliasRes.status, 200)

    // 2. Terms of Use (/terms)
    const termsRes = await fetch(`${baseUrl}/terms`)
    assert.equal(termsRes.status, 200)
    const termsHtml = await termsRes.text()
    assert.match(termsHtml, /Terms of Use &amp; Acceptable Use Policy/)
    assert.match(termsHtml, /2 GB Monthly Allowance/)
    assert.doesNotMatch(termsHtml, /3 GB|4 GB|8 Mbps|60-Minute|6-Hour Rewarded Ad Sessions/i)
    assert.match(termsHtml, /Google Play Billing/)
    assert.match(termsHtml, /Acceptable Use Policy/)

    // 3. Account & Data Deletion (/delete-account)
    const delPageRes = await fetch(`${baseUrl}/delete-account`)
    assert.equal(delPageRes.status, 200)
    const delHtml = await delPageRes.text()
    assert.match(delHtml, /Account &amp; Data Deletion Portal/)
    assert.match(delHtml, /id="account-deletion-form"/)
    assert.match(delHtml, /id="deletion-email"/)
    assert.match(delHtml, /id="deletion-password"/)
    assert.match(delHtml, /Delete Account Permanently/)

    // 4. Google Play Data Safety & Permissions (/data-safety)
    const safetyRes = await fetch(`${baseUrl}/data-safety`)
    assert.equal(safetyRes.status, 200)
    const safetyHtml = await safetyRes.text()
    assert.match(safetyHtml, /Google Play Data Safety &amp; Android Permission Audit/)
    assert.match(safetyHtml, /android\.permission\.QUERY_ALL_PACKAGES/)
    assert.match(safetyHtml, /android\.permission\.FOREGROUND_SERVICE_SYSTEM_EXEMPTED/)
    assert.match(safetyHtml, /android\.permission\.FOREGROUND_SERVICE_SPECIAL_USE/)

    // 5. Google Play Store Listing & Asset Kit (/play-store-assets)
    const playKitRes = await fetch(`${baseUrl}/play-store-assets`)
    assert.equal(playKitRes.status, 200)
    const playKitHtml = await playKitRes.text()
    assert.match(playKitHtml, /Google Play Store Listing &amp; Asset Kit/)
    assert.match(playKitHtml, /id="playstore-app-name-val"/)
    assert.match(playKitHtml, /id="playstore-short-desc-val"/)
    assert.match(playKitHtml, /id="playstore-full-desc-val"/)
    assert.match(playKitHtml, /feature_graphic_1024x500\.png/)
    assert.match(playKitHtml, /01_home_protected_1080x1920\.png/)
    assert.match(playKitHtml, /06_vpn_disclosure_zero_log_1080x1920\.png/)

    // Verify generated PNG assets are served with image/png content-type and valid PNG magic bytes
    const fgRes = await fetch(`${baseUrl}/playstore/feature_graphic_1024x500.png`)
    assert.equal(fgRes.status, 200)
    assert.equal(fgRes.headers.get('content-type'), 'image/png')
    const fgBytes = new Uint8Array(await fgRes.arrayBuffer())
    assert.ok(fgBytes.byteLength > 50000)
    assert.equal(fgBytes[0], 0x89)
    assert.equal(fgBytes[1], 0x50)
    assert.equal(fgBytes[2], 0x4e)
    assert.equal(fgBytes[3], 0x47)

    const shotRes = await fetch(`${baseUrl}/playstore/01_home_protected_1080x1920.png`)
    assert.equal(shotRes.status, 200)
    assert.equal(shotRes.headers.get('content-type'), 'image/png')
    const shotBytes = new Uint8Array(await shotRes.arrayBuffer())
    assert.ok(shotBytes.byteLength > 100000)
  } finally {
    await server.stop(true)
  }
})

test('Account deletion API (/api/account-deletion) rejects fake password verification, uses API deletion_requests collection, and proxies to backend/api when configured', async () => {
  assert.equal(DELETION_REQUESTS_COLLECTION, 'deletion_requests')
  const store = new MemoryWaitlistStore()
  const server = createWaitlistServer({
    store,
    rateLimitMax: 6,
  })
  const baseUrl = `http://127.0.0.1:${server.port}`

  try {
    // Seed a waitlist registration first
    const regRes = await fetch(`${baseUrl}/api/waitlist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'DeleteMe@Example.com',
        platform: 'Android',
      }),
    })
    assert.equal(regRes.status, 201)
    assert.equal(await store.count(), 1)

    // Request deletion via web compliance endpoint (email-only ticket)
    const delRes = await fetch(`${baseUrl}/api/account-deletion`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'deleteme@example.com',
        scope: 'both',
        reason: 'Uninstalled app before deleting account',
      }),
    })
    assert.equal(delRes.status, 201)
    const delData = await delRes.json()
    assert.equal(delData.ok, true)
    assert.match(delData.ticketId, /^DEL-[0-9A-F]{8}$/)
    assert.equal(delData.status, 'received')
    assert.equal(delData.accountDeleted, false)
    assert.equal(delData.waitlistRemoved, true)
    assert.equal(delData.record.email, 'deleteme@example.com')
    assert.equal(delData.record.scope, 'both')
    assert.equal(await store.count(), 0)

    // Password-based deletion without API_BASE_URL must NOT fake verification or deletion
    const fakePassRes = await fetch(`${baseUrl}/api/account-deletion`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'instant@example.com',
        password: 'correct-horse-battery',
        scope: 'account',
      }),
    })
    assert.equal(fakePassRes.status, 501)
    const fakePassData = await fakePassRes.json()
    assert.equal(fakePassData.ok, false)
    assert.equal(fakePassData.accountDeleted, undefined)

    // Honeypot rejection on deletion endpoint
    const botRes = await fetch(`${baseUrl}/api/account-deletion`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'bot@example.com',
        website: 'https://spam.example.com',
      }),
    })
    assert.equal(botRes.status, 400)
  } finally {
    await server.stop(true)
  }

  // With API_BASE_URL configured, /api/account-deletion proxies to /v1/accounts/deletion-request
  const proxiedCalls = []
  const proxyStore = new MemoryWaitlistStore([{ email: 'proxy@example.com', platform: 'Android' }])
  const proxyServer = createWaitlistServer({
    store: proxyStore,
    apiBaseUrl: 'https://api.vpn.example.com',
    fetch: async (url, init) => {
      proxiedCalls.push({ url: String(url), body: JSON.parse(String(init.body)) })
      const parsed = JSON.parse(String(init.body))
      if (parsed.password === 'wrong-password') {
        return new Response(JSON.stringify({ error: 'invalid_credentials' }), {
          status: 401,
          headers: { 'content-type': 'application/json' },
        })
      }
      return new Response(
        JSON.stringify({ ok: true, status: 'deleted_immediately', accountDeleted: true }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    },
  })
  const proxyBaseUrl = `http://127.0.0.1:${proxyServer.port}`
  try {
    const badRes = await fetch(`${proxyBaseUrl}/api/account-deletion`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'proxy@example.com',
        password: 'wrong-password',
        scope: 'both',
      }),
    })
    assert.equal(badRes.status, 401)
    assert.equal(await proxyStore.count(), 1)

    const okRes = await fetch(`${proxyBaseUrl}/api/account-deletion`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'proxy@example.com',
        password: 'real-verified-password',
        scope: 'both',
      }),
    })
    assert.equal(okRes.status, 200)
    const okData = await okRes.json()
    assert.equal(okData.accountDeleted, true)
    assert.equal(proxiedCalls.length, 2)
    assert.equal(proxiedCalls[0].url, 'https://api.vpn.example.com/v1/accounts/deletion-request')
    assert.equal(await proxyStore.count(), 0)
  } finally {
    await proxyServer.stop(true)
  }
})

test('Waitlist API accepts sign-ups with required email (optional X/alias), deduplicates emails, and enforces honeypot & rate limits', async () => {
  const server = createWaitlistServer({
    store: new MemoryWaitlistStore(),
    rateLimitMax: 4,
  })
  const baseUrl = `http://127.0.0.1:${server.port}`

  try {
    // 1. Initial stats count is 0
    const stats0 = await (await fetch(`${baseUrl}/api/waitlist/stats`)).json()
    assert.equal(stats0.ok, true)
    assert.equal(stats0.collection, WAITLIST_COLLECTION)
    assert.equal(stats0.count, 0)

    // 2. Sign up with email only (X handle and alias optional)
    const createRes = await fetch(`${baseUrl}/api/waitlist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'Alice@Example.com',
        platform: 'iOS',
        preferredServer: 'is-rek-01',
        planInterest: 'pro',
      }),
    })
    assert.equal(createRes.status, 201)
    const created = await createRes.json()
    assert.equal(created.ok, true)
    assert.equal(created.alreadyRegistered, false)
    assert.match(created.id, /^SHK-[0-9A-F]{8}$/)
    assert.equal(created.record.email, 'alice@example.com')
    assert.equal(created.record.name, '')
    assert.equal(created.record.xUsername, '')
    assert.equal(created.record.platform, 'iOS')
    assert.equal(created.count, 1)

    // 3. Duplicate email returns generic success WITHOUT returning stored PII or pass ID
    const dupRes = await fetch(`${baseUrl}/api/waitlist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'alice@example.com',
        name: 'Alice Renamed',
        xUsername: '@alice',
        platform: 'Android',
      }),
    })
    assert.equal(dupRes.status, 200)
    const dupText = await dupRes.text()
    const dup = JSON.parse(dupText)
    assert.equal(dup.ok, true)
    assert.equal(dup.status, 'received')
    assert.equal(dup.record, undefined)
    assert.equal(dup.id, undefined)
    assert.equal(dup.alreadyRegistered, undefined)
    assert.doesNotMatch(dupText, /alice@example\.com/i)
    assert.doesNotMatch(dupText, /SHK-/)
    assert.doesNotMatch(dupText, /is-rek-01/)
    assert.equal(dup.count, 1)

    // 4. Honeypot bot submission is rejected
    const botRes = await fetch(`${baseUrl}/api/waitlist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'bot@example.com',
        website: 'https://spam.example.com',
      }),
    })
    assert.equal(botRes.status, 400)

    // 5. Rate limiting kicks in after 4 POST requests from same IP
    await fetch(`${baseUrl}/api/waitlist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'user2@example.com' }),
    })
    const rateLimitedRes = await fetch(`${baseUrl}/api/waitlist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'user3@example.com' }),
    })
    assert.equal(rateLimitedRes.status, 429)
  } finally {
    await server.stop(true)
  }
})

test("FirestoreWaitlistStore writes to 'waitlist' and 'deletion_requests' collections cleanly without leaking stored PII on duplicate", async () => {
  const collections = {
    [WAITLIST_COLLECTION]: new Map(),
    [DELETION_REQUESTS_COLLECTION]: new Map(),
  }
  const mockFirestore = {
    collection(name) {
      assert.ok(name in collections)
      const targetMap = collections[name]
      return {
        doc(id) {
          return { id, collectionName: name }
        },
        count() {
          return {
            async get() {
              return { data: () => ({ count: targetMap.size }) }
            },
          }
        },
      }
    },
    async runTransaction(fn) {
      const tx = {
        async get(ref) {
          const map = collections[ref.collectionName]
          const existing = map.get(ref.id)
          return {
            exists: Boolean(existing),
            data: () => existing,
          }
        },
        set(ref, data) {
          const map = collections[ref.collectionName]
          map.set(ref.id, data)
        },
        delete(ref) {
          const map = collections[ref.collectionName]
          map.delete(ref.id)
        },
      }
      return fn(tx)
    },
  }

  const store = new FirestoreWaitlistStore(mockFirestore, 'waitlist')
  const first = await store.register({
    email: 'satoshi@gmx.com',
    name: 'Satoshi',
    xUsername: 'satoshi',
    platform: 'Linux',
    preferredServer: 'ch-zrh-01',
  })
  assert.equal(first.alreadyRegistered, false)
  assert.equal(first.storage, 'firestore')
  assert.equal(first.record.xUsername, '@satoshi')
  assert.equal(first.count, 1)

  const second = await store.register({
    email: 'SATOSHI@gmx.com',
    platform: 'Windows',
  })
  assert.equal(second.alreadyRegistered, true)
  assert.equal(second.record, undefined)
  assert.equal(second.id, undefined)
  assert.equal(second.count, 1)

  const deleted = await store.requestDeletion({
    email: 'SATOSHI@gmx.com',
    scope: 'both',
    reason: 'Testing Firestore deletion',
  })
  assert.equal(deleted.ok, true)
  assert.equal(deleted.waitlistRemoved, true)
  assert.match(deleted.ticketId, /^DEL-[0-9A-F]{8}$/)
  assert.equal(await store.count(), 0)
  assert.equal(collections[DELETION_REQUESTS_COLLECTION].size, 1)
})

test('renderWaitlistHtml and renderLegalPageHtml support Context overrides cleanly', () => {
  const customHtml = renderWaitlistHtml({
    defaultServerLabel: 'Iceland (is-rek-01)',
  })
  assert.match(customHtml, /Iceland \(is-rek-01\)/)

  const legalHtml = renderLegalPageHtml('privacy', {
    operatorName: 'Custom VPN Corp',
    contactEmail: 'legal@customvpn.example',
  })
  assert.match(legalHtml, /Custom VPN Corp/)
  assert.match(legalHtml, /legal@customvpn\.example/)
})

test('dev mode sends no-store, injects live reload, and opens an SSE stream', async () => {
  const devServer = createWaitlistServer({ dev: true, store: new MemoryWaitlistStore() })
  const plainServer = createWaitlistServer({ store: new MemoryWaitlistStore() })
  const baseUrl = `http://127.0.0.1:${devServer.port}`

  try {
    const indexRes = await fetch(`${baseUrl}/`)
    assert.equal(indexRes.status, 200)
    assert.equal(indexRes.headers.get('cache-control'), 'no-store')
    const html = await indexRes.text()
    assert.match(html, /\/__dev\/reload/)
    assert.match(html, /EventSource/)

    const privacyRes = await fetch(`${baseUrl}/privacy`)
    assert.equal(privacyRes.headers.get('cache-control'), 'no-store')
    assert.match(await privacyRes.text(), /\/__dev\/reload/)

    const cssRes = await fetch(`${baseUrl}/styles.css`)
    assert.equal(cssRes.status, 200)
    assert.equal(cssRes.headers.get('cache-control'), 'no-store')

    const appRes = await fetch(`${baseUrl}/app.js`)
    assert.equal(appRes.status, 200)
    assert.equal(appRes.headers.get('cache-control'), 'no-store')

    const streamRes = await fetch(`${baseUrl}/__dev/reload`)
    assert.equal(streamRes.status, 200)
    assert.match(streamRes.headers.get('content-type') || '', /text\/event-stream/)
    assert.equal(streamRes.headers.get('cache-control'), 'no-store')
    const reader = streamRes.body.getReader()
    const first = await reader.read()
    assert.equal(first.done, false)
    assert.match(new TextDecoder().decode(first.value), /ready/)
    await reader.cancel()

    devServer.notifyReload()

    const plainHtml = await (await fetch(`http://127.0.0.1:${plainServer.port}/`)).text()
    assert.doesNotMatch(plainHtml, /__dev\/reload/)
    const hiddenReload = await fetch(`http://127.0.0.1:${plainServer.port}/__dev/reload`)
    assert.equal(hiddenReload.status, 404)
  } finally {
    await devServer.stop(true)
    await plainServer.stop(true)
  }
})

test('Interactive Android Simulator renders all 5 native screens, modals, monthly quota pill, zero ad slots, and pure Tailwind CSS utilities', () => {
  const html = renderWaitlistHtml()
  // All 5 native Android screens
  assert.match(html, /data-testid="home_screen"/)
  assert.match(html, /data-testid="server_picker_screen"/)
  assert.match(html, /data-testid="settings_screen"/)
  assert.match(html, /data-testid="pro_screen"/)
  assert.match(html, /data-testid="auth_screen"/)
  // Modals & Monthly Quota Pill (Zero Ad Slots)
  assert.match(html, /data-testid="vpn_disclosure_modal"/)
  assert.match(html, /data-testid="disconnect_confirm_modal"/)
  assert.match(html, /data-testid="settings_generic_modal"/)
  assert.match(html, /data-testid="home_monthly_quota_pill"/)
  assert.doesNotMatch(html, /data-testid="home_banner_ad_slot"/)
  assert.doesNotMatch(html, /data-testid="server_picker_native_ad_card"/)
  assert.doesNotMatch(html, /data-testid="server_picker_banner_ad_slot"/)
  assert.match(html, /data-testid="optimal_server_card"/)
  assert.match(html, /data-testid="split_tunnel_apps_card"/)
})
