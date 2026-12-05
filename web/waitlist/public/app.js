/**
 * Shuriko VPN Waitlist & Store Compliance Client Bundle Generated from modular hooks in
 * web/waitlist/src/ via scripts/build.mjs
 */
;(() => {
  // =========================================================================
  // Module: src/utils/waitlistData.js
  // =========================================================================
  const SQUARE_FLAGS = {
    ch: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#d80027" d="M0 0h512v512H0z"/><path fill="#eeeeee" d="M304 208h112v96H304v112h-96V304H96v-96h112V96h96z"/></svg>`,
    se: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#0052b4" d="M0 0h512v512H0z"/><path fill="#ffda44" d="M512 288v-64H192V0h-64v224H0v64h128v224h64V288z"/></svg>`,
    is: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#0052b4" d="M0 0h512v512H0z"/><path fill="#eeeeee" d="M512 320V192H224V0H96v192H0v128h96v192h128V320z"/><path fill="#d80027" d="M512 288v-64H192V0h-64v224H0v64h128v224h64V288z"/></svg>`,
    jp: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#eeeeee" d="M0 0h512v512H0z"/><path fill="#d80027" d="M256 368a112 112 0 1 0 0-224 112 112 0 0 0 0 224"/></svg>`,
    de: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#d80027" d="M0 136h512v240H0z"/><path fill="#ffda44" d="M0 344h512v168H0z"/><path fill="#333333" d="M0 0h512v168H0z"/></svg>`,
    nl: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#eeeeee" d="M0 136h512v240H0z"/><path fill="#0052b4" d="M0 344h512v168H0z"/><path fill="#a2001d" d="M0 0h512v168H0z"/></svg>`,
    sg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#eeeeee" d="M0 204.9h512V512H0z"/><path fill="#d80027" d="M0 0h512v256H0z"/><path fill="#eeeeee" d="M83.5 128a78 78 0 0 1 61.2-76.1q-8.1-1.8-16.7-1.8a78 78 0 1 0 16.7 154A78 78 0 0 1 83.5 128m100.1-72.3 5.6 17H207l-14.5 10.5 5.5 17-14.5-10.5-14.4 10.5 5.5-17-14.5-10.5h18z"/></svg>`,
    ro: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#ffda44" d="M376 0v512H136V0z"/><path fill="#0052b4" d="M168 0v512H0V0z"/><path fill="#d80027" d="M512 0v512H344V0z"/></svg>`,
    us: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#eeeeee" d="M0 0h512v512H0z"/><path fill="#d80027" d="M0 122.4V55.7h512v66.7zM0 256v-66.8h512V256zm0 133.6v-66.8h512v66.8zM0 512h512v-55.7H0z"/><path fill="#0052b4" d="M0 0h256v256H0z"/></svg>`,
    gb: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="#0052b4" d="M0 0h512v512H0z"/><path fill="#eeeeee" d="M464 512h48v-48L304 256 512 48V0h-48L256 208 48 0H0v48l208 208L0 464v48h48l208-208z"/><path fill="#eeeeee" d="M512 320V192H320V0H192v192H0v128h192v192h128V320z"/><path fill="#d80027" d="M512 288v-64H288V0h-64v224H0v64h224v224h64V288z"/></svg>`,
  }
  const SERVER_NODES = [
    {
      id: 'ch-zrh-01',
      country: 'ch',
      countryName: 'Switzerland',
      regionLabel: 'Zurich · RAM-Only',
      load: 18,
      pingMs: 24,
      freeTier: true,
      baseDown: 38.4,
      baseUp: 14.2,
    },
    {
      id: 'se-sto-01',
      country: 'se',
      countryName: 'Sweden',
      regionLabel: 'Stockholm · Multihop',
      load: 22,
      pingMs: 31,
      freeTier: true,
      baseDown: 34.8,
      baseUp: 12.6,
    },
    {
      id: 'de-fra-02',
      country: 'de',
      countryName: 'Germany',
      regionLabel: 'Frankfurt · Core',
      load: 29,
      pingMs: 19,
      freeTier: true,
      baseDown: 44.2,
      baseUp: 16.5,
    },
    {
      id: 'nl-ams-01',
      country: 'nl',
      countryName: 'Netherlands',
      regionLabel: 'Amsterdam · Core',
      load: 34,
      pingMs: 22,
      freeTier: true,
      baseDown: 41.0,
      baseUp: 15.1,
    },
    {
      id: 'is-rek-01',
      country: 'is',
      countryName: 'Iceland',
      regionLabel: 'Reykjavik · Bunker',
      load: 14,
      pingMs: 48,
      freeTier: false,
      baseDown: 52.6,
      baseUp: 19.4,
    },
    {
      id: 'ro-otp-01',
      country: 'ro',
      countryName: 'Romania',
      regionLabel: 'Bucharest · No-Log',
      load: 26,
      pingMs: 37,
      freeTier: false,
      baseDown: 46.8,
      baseUp: 17.8,
    },
    {
      id: 'jp-tyo-01',
      country: 'jp',
      countryName: 'Japan',
      regionLabel: 'Tokyo · 10Gbps',
      load: 41,
      pingMs: 89,
      freeTier: false,
      baseDown: 61.2,
      baseUp: 22.0,
    },
    {
      id: 'sg-sin-01',
      country: 'sg',
      countryName: 'Singapore',
      regionLabel: 'Jurong · APAC Edge',
      load: 38,
      pingMs: 76,
      freeTier: false,
      baseDown: 55.4,
      baseUp: 20.3,
    },
    {
      id: 'us-nyc-01',
      country: 'us',
      countryName: 'United States',
      regionLabel: 'New York · Core',
      load: 45,
      pingMs: 64,
      freeTier: true,
      baseDown: 39.5,
      baseUp: 13.8,
    },
    {
      id: 'gb-lon-01',
      country: 'gb',
      countryName: 'United Kingdom',
      regionLabel: 'London · Docklands',
      load: 32,
      pingMs: 27,
      freeTier: false,
      baseDown: 48.0,
      baseUp: 18.2,
    },
  ]
  const VPN_PROTOCOLS = [
    {
      id: 'AUTOMATIC',
      label: 'Automatic',
      description: 'Automatically selects optimal WireGuard UDP/TCP encapsulation.',
    },
    {
      id: 'WIREGUARD',
      label: 'WireGuard',
      description: 'Direct kernel-grade ChaCha20-Poly1305 UDP tunnel.',
    },
  ]
  const LOCAL_NETWORK_OPTIONS = [
    {
      id: 'REACHABLE',
      label: 'Reachable',
      description: 'Allow LAN devices (printers, Cast, local NAS) while connected.',
    },
    {
      id: 'BLOCKED',
      label: 'Blocked',
      description: 'Strict isolation: route all private RFC1918 subnets into tunnel.',
    },
  ]
  const DNS_SERVER_OPTIONS = [
    {
      id: 'CLOUDFLARE',
      label: 'Cloudflare',
      description: '1.1.1.1 / 1.0.0.1 privacy-first anycast resolver inside tunnel.',
    },
    {
      id: 'GOOGLE',
      label: 'Google',
      description: '8.8.8.8 / 8.8.4.4 high-availability global DNS resolver.',
    },
    {
      id: 'QUAD9',
      label: 'Quad9',
      description: '9.9.9.9 Swiss threat-blocking recursive DNS resolver.',
    },
    {
      id: 'ADGUARD',
      label: 'AdGuard',
      description: '94.140.14.14 tracker and ad-blocking DNS resolver.',
    },
  ]
  const SPLIT_TUNNEL_MODES = [
    {
      id: 'DISABLED',
      label: 'Disabled',
      description: 'All device traffic is protected by the encrypted WireGuard tunnel.',
    },
    {
      id: 'INCLUDE',
      label: 'Include Apps',
      description: 'Only selected apps route through the VPN; all others bypass.',
    },
    {
      id: 'EXCLUDE',
      label: 'Exclude Apps',
      description: 'Selected apps bypass the VPN and use your direct connection.',
    },
  ]
  const INSTALLED_APPS = [
    {
      packageName: 'org.thoughtcrime.securesms',
      label: 'Signal',
      isSystemApp: false,
      accent: '#3A76F0',
    },
    {
      packageName: 'com.android.chrome',
      label: 'Chrome',
      isSystemApp: false,
      accent: '#EA4335',
    },
    {
      packageName: 'org.mozilla.firefox',
      label: 'Firefox',
      isSystemApp: false,
      accent: '#FF7139',
    },
    {
      packageName: 'org.telegram.messenger',
      label: 'Telegram',
      isSystemApp: false,
      accent: '#24A1DE',
    },
    {
      packageName: 'com.google.android.youtube',
      label: 'YouTube',
      isSystemApp: false,
      accent: '#FF0000',
    },
    {
      packageName: 'com.proton.android.mail',
      label: 'Proton Mail',
      isSystemApp: false,
      accent: '#6D4AFF',
    },
    {
      packageName: 'com.google.android.gms',
      label: 'Google Play Services',
      isSystemApp: true,
      accent: '#008A3B',
    },
    {
      packageName: 'com.android.networkstack',
      label: 'Android NetworkStack',
      isSystemApp: true,
      accent: '#52616E',
    },
  ]
  const SPEC_PILLARS = [
    {
      label: 'BLIND SIGNATURES',
      title: 'Unlinkable Sessions',
      description:
        'Control API signs expiry & tier using RSAPBSSA-SHA384-PSS without ever seeing your connection token.',
    },
    {
      label: 'KERNEL WIREGUARD®',
      title: 'RAM-Only Edge',
      description:
        'Exit nodes run diskless with local Unbound DNS and automatic 30-second expired peer eviction.',
    },
    {
      label: 'FAIR ACCESS',
      title: '2 GB/mo Free · Zero Ads',
      description:
        'Free tier includes 2 GB/month with zero ads and zero ad SDKs; Pro unlocks unlimited monthly or discounted yearly access across all global nodes.',
    },
  ]
  const BLIND_WALKTHROUGH_STEPS = [
    {
      stepNumber: '01',
      id: 'step-mint',
      badge: 'CONTROL PLANE · ACCOUNT AUTHENTICATED',
      title: 'Client Blinds a Random Secret Locally',
      summary:
        'Your device generates a fresh 32-byte random token and multiplies it by a cryptographic blinding factor r^e mod n before sending it to the Control API. The server verifies your account tier (Free 2 GB/month or Pro Unlimited) and signs the blinded payload.',
      formula: "blinded_msg = H(token) · r^e mod N  ──►  sig' = (blinded_msg)^d mod N",
      deviceSees: [
        'Raw random token: 0x9f4a…8c21 (never leaves RAM)',
        'Blinding factor r: ephemeral 4096-bit secret',
        'Public metadata: tier=pro, expires=24h',
      ],
      serverSees: [
        'Account entitlement status (Free or Pro)',
        'Opaque blinded integer: 0x71e0…3b9a (mathematically random)',
        'ZERO knowledge of your future WireGuard public key or token',
      ],
      guarantee:
        'Even if the Control API database is subpoenaed or compromised, the blinded integer cannot be linked to the unblinded token you redeem later.',
    },
    {
      stepNumber: '02',
      id: 'step-unblind',
      badge: 'ON-DEVICE MEMORY · MATHEMATICAL UNCOUPLING',
      title: 'Unblinding Produces a Pure RSA-PSS Signature',
      summary:
        'Back on your device, Shuriko divides out the blinding factor r⁻¹ mod n. Because RSA is homomorphic over multiplication, the result is a genuine RSAPBSSA-SHA384-PSS signature over your original random token—annotated with your tier and expiration window.',
      formula: "sig = sig' · r⁻¹ mod N  ≡  H(token || info)^d mod N",
      deviceSees: [
        'Unblinded token + valid RSA-PSS signature pair',
        'Freshly generated ephemeral Curve25519 WireGuard keypair',
        'Target exit node selection (e.g., ch-zrh-01)',
      ],
      serverSees: [
        'Nothing — this step occurs 100% offline inside device memory',
        'Blinding factor r is immediately zeroed from RAM',
        'No network packets are transmitted during unblinding',
      ],
      guarantee:
        "The mathematical link between Step 1 (who you are) and Step 3 (where you connect) is permanently severed inside your device's RAM.",
    },
    {
      stepNumber: '03',
      id: 'step-redeem',
      badge: 'DATA PLANE · ZERO-IDENTITY EXIT RELAY',
      title: 'Anonymous Redemption on RAM-Only WireGuard Node',
      summary:
        'Your device sends the unblinded token, signature, and a one-time WireGuard public key directly to the exit relay (e.g. Switzerland ch-zrh-01). The node verifies the RSA-PSS signature against the public signing key and configures the kernel peer in RAM.',
      formula: 'Verify_PK(token, info, sig) == VALID  ──►  wg set wg0 peer <ephemeral_pub>',
      deviceSees: [
        'Encrypted ChaCha20-Poly1305 WireGuard tunnel active',
        'Local Unbound DNS resolver inside the tunnel (10.66.0.1)',
        'Kill Switch armed against outside-tunnel leaks',
      ],
      serverSees: [
        'Valid cryptographic signature & public expiry timestamp',
        'Ephemeral WireGuard peer key (evicted 30s after expiry)',
        'ZERO user ID, ZERO email, and ZERO billing history',
      ],
      guarantee:
        'Exit nodes have no disk storage and no access to user accounts. They only know that a mathematically valid token holder is authorized until the timestamp expires.',
    },
  ]
  const ARCHITECTURE_ZERO_LOG_CARDS = [
    {
      tag: 'CRYPTOGRAPHY',
      title: 'IETF RFC 9474 RSAPBSSA-SHA384-PSS',
      body: 'Standardized partially blind RSA signatures with public metadata (expiry window + tier). Prevents the signer from correlating token issuance with tunnel redemption.',
      metric: '4096-bit RSA · SHA-384',
    },
    {
      tag: 'EDGE INFRASTRUCTURE',
      title: 'Diskless RAM-Only Exit Nodes',
      body: 'Exit relays boot into volatile memory with journald volatile caps and nftables byte-counter scrubbing. A physical server pull immediately destroys all state.',
      metric: '0 Bytes Written to Disk',
    },
    {
      tag: 'AUTOMATIC EVICTION',
      title: '30-Second Peer Garbage Collection',
      body: 'Every node-agent runs an in-memory sweep every 30 seconds, removing expired WireGuard public keys and releasing internal /32 tunnel leases immediately.',
      metric: '30s Max Residual Lease',
    },
    {
      tag: 'BILLING PRIVACY',
      title: 'Zero-Knowledge Receipt Verification',
      body: 'Google Play and Stripe tokens are verified once in memory to flip a boolean entitlement flag, then the raw payment token is discarded.',
      metric: 'No Stored Payment Tokens',
    },
  ]
  const THREAT_MODEL_ROWS = [
    {
      scenario: 'Exit Node Seizure or Datacenter Forensics',
      traditionalVpn:
        'Disk logs or persistent peer tables may expose historical connection timestamps and account IDs.',
      shurikoDefense:
        'Nodes run in volatile RAM with no account database. Only active ephemeral WireGuard keys exist in memory and vanish on power loss.',
      status: 'MITIGATED',
    },
    {
      scenario: 'Control API Database Subpoena or Breach',
      traditionalVpn:
        'Central database often links user emails to assigned internal IPs or active exit server sessions.',
      shurikoDefense:
        'Control API only sees blinded random numbers during token minting. It never learns which exit node you pick or your WireGuard public key.',
      status: 'UNLINKABLE',
    },
    {
      scenario: 'DNS Snooping & Upstream Resolver Logging',
      traditionalVpn:
        'Forwards DNS queries to third-party public resolvers that profile browsing domains.',
      shurikoDefense:
        'Every exit node runs a local Unbound recursive resolver bound strictly to the tunnel interface with QNAME minimization.',
      status: 'ISOLATED',
    },
    {
      scenario: 'Token Replay or Double-Spend Attack',
      traditionalVpn:
        'Relies on session cookies or static WireGuard configs tied permanently to your user ID.',
      shurikoDefense:
        'Each unblinded token nonce is spent once via a TTL-bound Redis atomic check that expires automatically with the token window.',
      status: 'VERIFIED',
    },
  ]
  const FAQ_ITEMS = [
    {
      id: 'faq-1',
      question:
        'How can Shuriko verify my Pro subscription without linking my identity to my VPN traffic?',
      answer:
        'When you request a session token, you authenticate with the Control API, which checks your entitlement and signs a cryptographically blinded token using RSAPBSSA-SHA384-PSS. You then unblind that signature on your device and present the unblinded token directly to the WireGuard exit node. Because of the mathematical properties of blind signatures, the exit node can prove the token was signed by Shuriko without the Control API or the exit node ever being able to link the token back to your account.',
    },
    {
      id: 'faq-2',
      question: 'What is the difference between the Free Tier (2 GB/month) and Shuriko Pro?',
      answer:
        'Both tiers use the exact same kernel WireGuard encryption, RSAPBSSA-SHA384-PSS blind signature protocol, and zero-ad client with no third-party ad SDKs. Free accounts receive a 2 GB monthly data allowance (resetting on the 1st of each UTC month) on Free Tier exit relays. Shuriko Pro (available Monthly or at a discounted Yearly rate) removes the monthly data cap and unlocks every global exit location with rolling 24-hour blind tokens.',
    },
    {
      id: 'faq-3',
      question: 'Why does the waitlist form ask for an X (Twitter) handle and preferred exit node?',
      answer:
        "During the stealth early-access rollout, we distribute invite passes and beta tester roles via X DM and email, and we prioritize provisioning extra 10Gbps capacity in the regions most requested by early testers. In this waitlist preview, your reservation is stored locally in your browser's localStorage (`shuriko_waitlist_entries_v1`).",
    },
    {
      id: 'faq-4',
      question:
        'What happens when I reach the 2 GB monthly free cap or when my blind token expires?',
      answer:
        'While you have free data remaining (or an active Pro subscription), the client automatically mints and unblinds a fresh blind token in the background to rotate your session seamlessly, and exit nodes purge expired WireGuard peers every 30 seconds. If a Free Tier account reaches its 2 GB monthly hard cap, the tunnel disconnects immediately and prompts you to upgrade to Shuriko Pro for unlimited data—or wait until your 2 GB allowance resets automatically on the 1st of the next UTC month.',
    },
  ]

  // =========================================================================
  // Module: src/hooks/useTheme.js
  // =========================================================================
  function useTheme(options = {}) {
    const onThemeChange = options.onThemeChange
    const themeToggleBtn = document.getElementById('theme-toggle-btn')
    const themeToggleLabel = document.getElementById('theme-toggle-label')
    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: light)')
        : null

    function resolveSystemTheme() {
      return mediaQuery && mediaQuery.matches ? 'light' : 'dark'
    }

    const storedTheme = localStorage.getItem('shuriko_web_theme')
    let hasManualOverride = storedTheme === 'light' || storedTheme === 'dark'
    let currentTheme = hasManualOverride ? storedTheme : resolveSystemTheme()

    function applyTheme(theme, persist = false) {
      currentTheme = theme === 'light' ? 'light' : 'dark'
      document.documentElement.setAttribute('data-theme', currentTheme)
      if (persist) {
        hasManualOverride = true
        localStorage.setItem('shuriko_web_theme', currentTheme)
      }
      if (themeToggleLabel) {
        themeToggleLabel.textContent = currentTheme === 'dark' ? 'Obsidian Dark' : 'Alabaster Light'
      }
      if (typeof onThemeChange === 'function') {
        onThemeChange(currentTheme)
      }
    }

    if (themeToggleBtn) {
      themeToggleBtn.addEventListener('click', () => {
        applyTheme(currentTheme === 'dark' ? 'light' : 'dark', true)
      })
    }

    if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', (event) => {
        if (!hasManualOverride) {
          applyTheme(event.matches ? 'light' : 'dark', false)
        }
      })
    }

    applyTheme(currentTheme, false)

    return {
      getTheme: () => currentTheme,
      applyTheme: (theme) => applyTheme(theme, true),
    }
  }

  // =========================================================================
  // Module: src/features/simulator/useSimulator.js
  // =========================================================================
  const SPEED_HISTORY_SECONDS = 60
  const CONNECT_CYCLE_MS = 900
  const DISCONNECT_SPIN_MS = 750
  const CONNECTING_DEG_PER_SEC = 360
  const CONNECTED_DEG_PER_SEC = 30
  const FREE_WINDOW_SECONDS = 6 * 3600
  const PRO_WINDOW_SECONDS = 24 * 3600
  function drawMonotoneSeries(
    ctx,
    samples,
    maxScale,
    width,
    topY,
    plotHeight,
    strokeColor,
    fillTopColor,
    active,
  ) {
    const n = samples.length
    if (n < 2) return

    const baselineY = topY + plotHeight
    const stepX = width / (n - 1)

    const xs = new Float32Array(n)
    const ys = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      xs[i] = i * stepX
      const norm = Math.min(Math.max(Math.max(samples[i], 0) / maxScale, 0), 1)
      ys[i] = baselineY - norm * plotHeight
    }

    const dx = new Float32Array(n - 1)
    const dy = new Float32Array(n - 1)
    const m = new Float32Array(n - 1)
    for (let i = 0; i < n - 1; i++) {
      dx[i] = Math.max(xs[i + 1] - xs[i], 1e-4)
      dy[i] = ys[i + 1] - ys[i]
      m[i] = dy[i] / dx[i]
    }

    const tangents = new Float32Array(n)
    tangents[0] = m[0]
    tangents[n - 1] = m[n - 2]
    for (let i = 1; i < n - 1; i++) {
      const m0 = m[i - 1]
      const m1 = m[i]
      tangents[i] = m0 * m1 <= 0 ? 0 : (m0 + m1) * 0.5
    }
    for (let i = 0; i < n - 1; i++) {
      const slope = m[i]
      if (Math.abs(slope) < 1e-5) {
        tangents[i] = 0
        tangents[i + 1] = 0
      } else {
        const a = tangents[i] / slope
        const b = tangents[i + 1] / slope
        const hypot = Math.hypot(a, b)
        if (hypot > 3) {
          const tau = 3 / hypot
          tangents[i] = tau * a * slope
          tangents[i + 1] = tau * b * slope
        }
      }
    }

    ctx.beginPath()
    ctx.moveTo(xs[0], ys[0])
    for (let i = 0; i < n - 1; i++) {
      const segDx = dx[i] / 3
      ctx.bezierCurveTo(
        xs[i] + segDx,
        ys[i] + tangents[i] * segDx,
        xs[i + 1] - segDx,
        ys[i + 1] - tangents[i + 1] * segDx,
        xs[i + 1],
        ys[i + 1],
      )
    }
    ctx.lineTo(xs[n - 1], baselineY)
    ctx.lineTo(xs[0], baselineY)
    ctx.closePath()

    const grad = ctx.createLinearGradient(0, topY, 0, baselineY)
    grad.addColorStop(0, fillTopColor)
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.fill()

    ctx.beginPath()
    ctx.moveTo(xs[0], ys[0])
    for (let i = 0; i < n - 1; i++) {
      const segDx = dx[i] / 3
      ctx.bezierCurveTo(
        xs[i] + segDx,
        ys[i] + tangents[i] * segDx,
        xs[i + 1] - segDx,
        ys[i + 1] - tangents[i + 1] * segDx,
        xs[i + 1],
        ys[i + 1],
      )
    }
    ctx.strokeStyle = strokeColor
    ctx.lineWidth = 1.75
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.stroke()

    if (active) {
      const lx = xs[n - 1]
      const ly = ys[n - 1]
      ctx.fillStyle = fillTopColor
      ctx.beginPath()
      ctx.arc(lx, ly, 4.2, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = strokeColor
      ctx.beginPath()
      ctx.arc(lx, ly, 2.2, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  function useSimulator(options = {}) {
    const getTheme = options.getTheme || (() => 'dark')

    const state = {
      plan: 'free',
      isGuest: true,
      accountEmail: '',
      phase: 'IDLE',
      vpnConsentAccepted: false,
      transientMessage: '',
      bannerWarning: '',
      themePreference: 'DARK',
      hapticFeedback: true,
      killSwitch: true,
      batteryUnrestricted: true,
      vpnProtocol: 'AUTOMATIC',
      localNetwork: 'REACHABLE',
      dnsServer: 'CLOUDFLARE',
      splitTunnelMode: 'DISABLED',
      splitTunnelShowSystem: false,
      splitTunnelApps: new Set(['org.thoughtcrime.securesms', 'com.android.chrome']),
      autoSelectServer: false,
      selectedServerId: 'ch-zrh-01',
      searchQuery: '',
      serverFilter: 'ALL',
      remainingSeconds: 0,
      downMbps: 0,
      upMbps: 0,
      rxTotalBytes: 0,
      txTotalBytes: 0,
      downHistory: new Array(SPEED_HISTORY_SECONDS).fill(0),
      upHistory: new Array(SPEED_HISTORY_SECONDS).fill(0),
      arcProgress: 0,
      arcStartValue: 0,
      arcTargetValue: 0,
      arcAnimStartMs: 0,
      arcAnimDurationMs: CONNECT_CYCLE_MS,
      shurikenRotationDeg: 0,
      currentAngularSpeed: 0,
      reverseSpinActive: false,
      reverseStartDeg: 0,
      reverseDeltaDeg: 360,
      reverseStartMs: 0,
      connectedGlowAlpha: 0,
    }

    const els = {
      syncedNodeLabel: document.getElementById('synced-node-label'),
      statusBarVpn: document.getElementById('sim-status-bar-vpn'),
      openSettingsBtn: document.getElementById('sim-settings-btn'),
      homeStatusBanner: document.getElementById('sim-home-status-banner'),
      homeStatusBannerText: document.getElementById('sim-home-status-banner-text'),
      statusChip: document.getElementById('sim-status-chip'),
      statusChipDot: document.getElementById('sim-status-chip-dot'),
      statusChipText: document.getElementById('sim-status-chip-text'),
      sessionTimer: document.getElementById('sim-session-timer'),
      transientStatus: document.getElementById('sim-transient-status'),
      ensoDialBtn: document.getElementById('sim-enso-dial-btn'),
      ensoDialCanvas: document.getElementById('sim-enso-dial-canvas'),
      ensoShurikenSvg: document.getElementById('sim-shuriken-svg'),
      ensoShurikenPath: document.getElementById('sim-shuriken-path'),
      connectStateLabel: document.getElementById('sim-connect-state-label'),
      connectStateHint: document.getElementById('sim-connect-state-hint'),
      currentServerCard: document.getElementById('sim-current-server-card'),
      currentServerFlag: document.getElementById('sim-current-server-flag'),
      currentServerTitle: document.getElementById('sim-current-server-title'),
      currentServerSub: document.getElementById('sim-current-server-sub'),
      currentServerBars: document.getElementById('sim-current-server-bars'),
      currentServerPing: document.getElementById('sim-current-server-ping'),
      downMbpsText: document.getElementById('sim-down-mbps'),
      upMbpsText: document.getElementById('sim-up-mbps'),
      downTotalText: document.getElementById('sim-down-total'),
      upTotalText: document.getElementById('sim-up-total'),
      downArrowSvg: document.getElementById('sim-down-arrow'),
      upArrowSvg: document.getElementById('sim-up-arrow'),
      speedChartCanvas: document.getElementById('sim-speed-chart-canvas'),
      homeQuotaPill: document.getElementById('sim-home-quota-pill'),
      homeQuotaUpgradeBtn: document.getElementById('sim-home-quota-upgrade-btn'),
      // Server Picker Screen
      serverPickerScreen: document.getElementById('sim-server-picker-screen'),
      closePickerBtn: document.getElementById('sim-close-picker-btn'),
      refreshServersBtn: document.getElementById('sim-refresh-servers-btn'),
      refreshServersIcon: document.getElementById('sim-refresh-servers-icon'),
      serverSearchInput: document.getElementById('sim-server-search-input'),
      serverSearchClearBtn: document.getElementById('sim-server-search-clear-btn'),
      filterChips: document.querySelectorAll('.filter-chip-btn'),
      optimalServerSection: document.getElementById('sim-optimal-server-section'),
      optimalServerCard: document.getElementById('sim-optimal-server-card'),
      optimalServerFlag: document.getElementById('sim-optimal-server-flag'),
      optimalServerSub: document.getElementById('sim-optimal-server-sub'),
      optimalServerRadio: document.getElementById('sim-optimal-server-radio'),
      serverListSectionLabel: document.getElementById('sim-server-list-section-label'),
      serverListCount: document.getElementById('sim-server-list-count'),
      serverListContainer: document.getElementById('sim-server-list-container'),
      // Settings Screen
      settingsScreen: document.getElementById('sim-settings-screen'),
      closeSettingsBtn: document.getElementById('sim-close-settings-btn'),
      resetSettingsBtn: document.getElementById('sim-reset-settings-btn'),
      themeModeBtns: document.querySelectorAll('.sim-theme-mode-btn'),
      hapticRow: document.getElementById('sim-haptic-row'),
      hapticSwitch: document.getElementById('sim-haptic-switch'),
      hapticThumb: document.getElementById('sim-haptic-thumb'),
      killSwitchCard: document.getElementById('sim-killswitch-card'),
      killSwitchToggle: document.getElementById('sim-killswitch-toggle'),
      killSwitchThumb: document.getElementById('sim-killswitch-thumb'),
      batteryOptRow: document.getElementById('sim-battery-opt-row'),
      batteryOptSub: document.getElementById('sim-battery-opt-sub'),
      batteryOptBadge: document.getElementById('sim-battery-opt-badge'),
      settingProtocolRow: document.getElementById('sim-setting-protocol-row'),
      settingProtocolDesc: document.getElementById('sim-setting-protocol-desc'),
      settingProtocolVal: document.getElementById('sim-setting-protocol-val'),
      settingLanRow: document.getElementById('sim-setting-lan-row'),
      settingLanDesc: document.getElementById('sim-setting-lan-desc'),
      settingLanVal: document.getElementById('sim-setting-lan-val'),
      settingDnsRow: document.getElementById('sim-setting-dns-row'),
      settingDnsDesc: document.getElementById('sim-setting-dns-desc'),
      settingDnsVal: document.getElementById('sim-setting-dns-val'),
      settingSplitRow: document.getElementById('sim-setting-split-row'),
      settingSplitDesc: document.getElementById('sim-setting-split-desc'),
      settingSplitVal: document.getElementById('sim-setting-split-val'),
      splitAppsCard: document.getElementById('sim-split-apps-card'),
      splitAppsTitle: document.getElementById('sim-split-apps-title'),
      splitAppsSub: document.getElementById('sim-split-apps-sub'),
      splitAppsCount: document.getElementById('sim-split-apps-count'),
      splitToggleSystemBtn: document.getElementById('sim-split-toggle-system-btn'),
      splitClearAppsBtn: document.getElementById('sim-split-clear-apps-btn'),
      splitAppsList: document.getElementById('sim-split-apps-list'),
      accountStatusTitle: document.getElementById('sim-account-status-title'),
      accountStatusSub: document.getElementById('sim-account-status-sub'),
      accountTierPill: document.getElementById('sim-account-tier-pill'),
      settingsOpenProBtn: document.getElementById('sim-settings-open-pro-btn'),
      settingsProBtnLabel: document.getElementById('sim-settings-pro-btn-label'),
      settingsCreateAccountBtn: document.getElementById('sim-settings-create-account-btn'),
      settingsSignoutBtn: document.getElementById('sim-settings-signout-btn'),
      settingsSignoutLabel: document.getElementById('sim-settings-signout-label'),
      settingsDeleteAccountBtn: document.getElementById('sim-settings-delete-account-btn'),
      // Pro Screen
      proScreen: document.getElementById('sim-pro-screen'),
      closeProBtn: document.getElementById('sim-close-pro-btn'),
      proHeroCard: document.getElementById('sim-pro-hero-card'),
      proIconBadge: document.getElementById('sim-pro-icon-badge'),
      proEyebrowText: document.getElementById('sim-pro-eyebrow'),
      proHeadlineText: document.getElementById('sim-pro-headline'),
      proSubscribeBtn: document.getElementById('sim-pro-subscribe-btn'),
      proRefreshBtn: document.getElementById('sim-pro-refresh-btn'),
      proStatusNote: document.getElementById('sim-pro-status-note'),
      // Auth Screen
      authScreen: document.getElementById('sim-auth-screen'),
      closeAuthBtn: document.getElementById('sim-close-auth-btn'),
      authEmailInput: document.getElementById('sim-auth-email-input'),
      authPasswordInput: document.getElementById('sim-auth-password-input'),
      authTogglePwBtn: document.getElementById('sim-auth-toggle-pw-btn'),
      authErrorText: document.getElementById('sim-auth-error-text'),
      authSubmitBtn: document.getElementById('sim-auth-submit-btn'),
      authGuestBtn: document.getElementById('sim-auth-guest-btn'),
      // Modals
      disconnectModal: document.getElementById('sim-disconnect-modal'),
      disconnectYesBtn: document.getElementById('sim-disconnect-yes-btn'),
      disconnectNoBtn: document.getElementById('sim-disconnect-no-btn'),
      vpnDisclosureModal: document.getElementById('sim-vpn-disclosure-modal'),
      disclosureCancelBtn: document.getElementById('sim-disclosure-cancel-btn'),
      disclosureAgreeBtn: document.getElementById('sim-disclosure-agree-btn'),
      genericModal: document.getElementById('sim-generic-modal'),
      genericModalCard: document.getElementById('sim-generic-modal-card'),
    }

    function getOptimalServer() {
      return [...SERVER_NODES].sort((a, b) => a.load - b.load)[0] || SERVER_NODES[0]
    }

    function getSelectedServer() {
      if (state.autoSelectServer) {
        return getOptimalServer()
      }
      return SERVER_NODES.find((s) => s.id === state.selectedServerId) || SERVER_NODES[0]
    }

    function openSheetVertical(el) {
      if (!el) return
      el.classList.remove('invisible', 'pointer-events-none', 'translate-y-full')
      el.classList.add('visible', 'pointer-events-auto', 'translate-y-0')
    }

    function closeSheetVertical(el) {
      if (!el) return
      el.classList.remove('visible', 'pointer-events-auto', 'translate-y-0')
      el.classList.add('invisible', 'pointer-events-none', 'translate-y-full')
    }

    function openScreenHorizontal(el) {
      if (!el) return
      el.classList.remove('invisible', 'pointer-events-none', 'translate-x-full')
      el.classList.add('visible', 'pointer-events-auto', 'translate-x-0')
    }

    function closeScreenHorizontal(el) {
      if (!el) return
      el.classList.remove('visible', 'pointer-events-auto', 'translate-x-0')
      el.classList.add('invisible', 'pointer-events-none', 'translate-x-full')
    }

    function showModal(el) {
      if (!el) return
      el.classList.remove('hidden')
      el.classList.add('flex')
    }

    function hideModal(el) {
      if (!el) return
      el.classList.remove('flex')
      el.classList.add('hidden')
    }

    let connectTimers = []
    function clearConnectTimers() {
      connectTimers.forEach((id) => clearTimeout(id))
      connectTimers = []
    }

    function startArcTransition(target, durationMs) {
      state.arcStartValue = state.arcProgress
      state.arcTargetValue = target
      state.arcAnimStartMs = performance.now()
      state.arcAnimDurationMs = durationMs
    }

    function updateShurikenColor() {
      if (!els.ensoShurikenPath || !els.ensoShurikenSvg) return
      const isCrimson =
        state.phase === 'ACTIVE' ||
        state.phase === 'PREPARING' ||
        state.phase === 'STARTING' ||
        state.phase === 'STOPPING' ||
        state.reverseSpinActive

      if (isCrimson) {
        els.ensoShurikenPath.setAttribute('fill', '#d93829')
        els.ensoShurikenSvg.style.opacity = '1'
      } else {
        els.ensoShurikenPath.setAttribute('fill', getTheme() === 'dark' ? '#ffffff' : '#10151a')
        els.ensoShurikenSvg.style.opacity = '0.45'
      }
    }

    function formatTimer(totalSec) {
      const clamped = Math.max(0, Math.floor(totalSec))
      const hrs = Math.floor(clamped / 3600)
      const mins = Math.floor((clamped % 3600) / 60)
      const secs = clamped % 60
      return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':')
    }

    function formatBytes(bytes) {
      if (bytes < 1024) return `${bytes} B`
      const kb = bytes / 1024
      if (kb < 1024) return `${kb.toFixed(1)} KB`
      const mb = kb / 1024
      if (mb < 1024) return `${mb.toFixed(1)} MB`
      const gb = mb / 1024
      return `${gb.toFixed(2)} GB`
    }

    function syncSwitchElement(switchEl, thumbEl, checked) {
      if (!switchEl || !thumbEl) return
      if (checked) {
        switchEl.className =
          'w-[42px] h-6 rounded-full bg-crimson border border-crimson relative shrink-0 transition-colors'
        thumbEl.className =
          'w-[18px] h-[18px] rounded-full bg-white absolute top-[2px] left-[2px] translate-x-[18px] transition-transform'
      } else {
        switchEl.className =
          'w-[42px] h-6 rounded-full bg-surface-high border border-border relative shrink-0 transition-colors'
        thumbEl.className =
          'w-[18px] h-[18px] rounded-full bg-text-secondary absolute top-[2px] left-[2px] translate-x-0 transition-transform'
      }
    }

    function renderSplitTunnelApps() {
      if (!els.splitAppsCard || !els.splitAppsList) return
      const enabled = state.splitTunnelMode !== 'DISABLED'
      if (!enabled) {
        els.splitAppsCard.classList.add('hidden')
        els.splitAppsCard.classList.remove('flex')
        return
      }
      els.splitAppsCard.classList.remove('hidden')
      els.splitAppsCard.classList.add('flex')

      if (els.splitAppsTitle) {
        els.splitAppsTitle.textContent =
          state.splitTunnelMode === 'INCLUDE' ? 'Apps Routed via VPN' : 'Apps Bypassing VPN'
      }
      if (els.splitAppsSub) {
        els.splitAppsSub.textContent =
          state.splitTunnelMode === 'INCLUDE'
            ? 'Only checked apps will use the encrypted VPN tunnel'
            : 'Checked apps will bypass the VPN and use direct connection'
      }
      if (els.splitAppsCount) {
        els.splitAppsCount.textContent = `${state.splitTunnelApps.size} selected`
      }
      if (els.splitToggleSystemBtn) {
        els.splitToggleSystemBtn.className = state.splitTunnelShowSystem
          ? 'w-7 h-7 rounded-[8px] bg-crimson-container border border-crimson/55 text-crimson inline-flex items-center justify-center cursor-pointer transition-colors'
          : 'w-7 h-7 rounded-[8px] bg-surface-low border border-border text-text-secondary inline-flex items-center justify-center cursor-pointer transition-colors hover:text-text-primary'
      }

      const visibleApps = INSTALLED_APPS.filter(
        (app) => state.splitTunnelShowSystem || !app.isSystemApp,
      )

      els.splitAppsList.innerHTML = visibleApps
        .map((app) => {
          const checked = state.splitTunnelApps.has(app.packageName)
          return `
                    <button
                        type="button"
                        data-package="${app.packageName}"
                        class="sim-split-app-row w-full rounded-[10px] ${
                          checked ? 'bg-selected-row-tint' : 'bg-surface-low hover:bg-surface-high'
                        } px-2.5 py-2 border-none flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                    >
                        <span
                            class="w-7 h-7 rounded-[8px] text-white font-display text-xs font-bold inline-flex items-center justify-center shrink-0"
                            style="background-color:${app.accent}"
                        >${app.label.slice(0, 1)}</span>
                        <span class="flex-1 min-w-0">
                            <span class="block font-sans text-xs font-semibold text-text-primary truncate">${app.label}${
                              app.isSystemApp
                                ? ` <span class="font-display text-[9px] text-text-muted uppercase">· SYS</span>`
                                : ''
                            }</span>
                            <span class="block font-display text-[10px] text-text-muted truncate">${app.packageName}</span>
                        </span>
                        <span class="w-[18px] h-[18px] rounded-[5px] ${
                          checked
                            ? 'bg-crimson border border-crimson text-white'
                            : 'bg-surface border border-border text-transparent'
                        } inline-flex items-center justify-center shrink-0">
                            ${
                              checked
                                ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`
                                : ''
                            }
                        </span>
                    </button>
                `
        })
        .join('')

      els.splitAppsList.querySelectorAll('.sim-split-app-row').forEach((row) => {
        row.addEventListener('click', () => {
          const pkg = row.getAttribute('data-package')
          if (!pkg) return
          if (state.splitTunnelApps.has(pkg)) {
            state.splitTunnelApps.delete(pkg)
          } else {
            state.splitTunnelApps.add(pkg)
          }
          renderSplitTunnelApps()
          syncSimulatorDOM()
        })
      })
    }

    function syncSimulatorDOM() {
      if (!els.statusChip) return
      const active = state.phase === 'ACTIVE'
      const connecting = state.phase === 'PREPARING' || state.phase === 'STARTING'
      const stopping = state.phase === 'STOPPING'
      const busy = connecting || stopping
      const isPaid = state.plan === 'paid'

      if (els.statusBarVpn) {
        els.statusBarVpn.classList.toggle('hidden', !active)
      }

      // Optional Home Status Banner
      if (els.homeStatusBanner && els.homeStatusBannerText) {
        if (state.bannerWarning) {
          els.homeStatusBannerText.textContent = state.bannerWarning
          els.homeStatusBanner.classList.remove('hidden')
          els.homeStatusBanner.classList.add('flex')
        } else {
          els.homeStatusBanner.classList.add('hidden')
          els.homeStatusBanner.classList.remove('flex')
        }
      }

      // ConnectionStatusChip (StatusChip.kt)
      if (active) {
        els.statusChip.className =
          'inline-flex items-center gap-1.5 rounded-full bg-emerald-container px-3 py-[5px] transition-colors'
        els.statusChipDot.className = 'w-1.5 h-1.5 rounded-full bg-emerald transition-colors'
        els.statusChipText.className =
          'font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] uppercase text-emerald transition-colors'
      } else if (busy) {
        els.statusChip.className =
          'inline-flex items-center gap-1.5 rounded-full bg-amber-container px-3 py-[5px] transition-colors'
        els.statusChipDot.className =
          'w-1.5 h-1.5 rounded-full bg-amber animate-pulse transition-colors'
        els.statusChipText.className =
          'font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] uppercase text-amber transition-colors'
      } else {
        els.statusChip.className =
          'inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-[5px] transition-colors'
        els.statusChipDot.className = 'w-1.5 h-1.5 rounded-full bg-text-muted transition-colors'
        els.statusChipText.className =
          'font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] uppercase text-text-secondary transition-colors'
      }

      const phaseMap = {
        IDLE: 'DISCONNECTED',
        PREPARING: 'PREPARING TUNNEL',
        STARTING: 'ESTABLISHING LINK',
        ACTIVE: 'PROTECTED',
        STOPPING: 'DISCONNECTING',
      }
      els.statusChipText.textContent = phaseMap[state.phase] || 'DISCONNECTED'

      // Session Countdown Timer (40sp Space Grotesk Bold)
      const hasRemainingWindow = state.remainingSeconds > 0
      els.sessionTimer.textContent = formatTimer(state.remainingSeconds)
      els.sessionTimer.className =
        active || hasRemainingWindow
          ? 'mt-2.5 font-display text-[40px] leading-[44px] font-bold tracking-[-0.5px] tabular-nums text-text-primary transition-colors'
          : 'mt-2.5 font-display text-[40px] leading-[44px] font-bold tracking-[-0.5px] tabular-nums text-text-faint transition-colors'

      els.transientStatus.textContent = state.transientMessage

      // EnsoConnectButton labels (ConnectButton.kt)
      els.ensoDialBtn.disabled = stopping
      if (active) {
        els.connectStateLabel.textContent = 'STEALTH ACTIVE'
        els.connectStateLabel.className =
          'mt-3 font-sans text-xs leading-4 font-semibold tracking-[0.45px] text-crimson-bright uppercase transition-colors'
        els.connectStateHint.textContent = 'tap to disconnect'
        els.connectStateHint.className =
          'font-sans text-xs leading-4 font-medium text-text-muted transition-opacity opacity-100'
      } else if (stopping) {
        els.connectStateLabel.textContent = 'DISCONNECTING…'
        els.connectStateLabel.className =
          'mt-3 font-sans text-xs leading-4 font-semibold tracking-[0.45px] text-text-primary uppercase transition-colors'
        els.connectStateHint.textContent = ''
        els.connectStateHint.className =
          'font-sans text-xs leading-4 font-medium text-text-muted transition-opacity opacity-0'
      } else if (connecting) {
        els.connectStateLabel.textContent = 'VANISHING…'
        els.connectStateLabel.className =
          'mt-3 font-sans text-xs leading-4 font-semibold tracking-[0.45px] text-text-primary uppercase transition-colors'
        els.connectStateHint.textContent = 'tap to cancel'
        els.connectStateHint.className =
          'font-sans text-xs leading-4 font-medium text-text-muted transition-opacity opacity-100'
      } else {
        els.connectStateLabel.textContent = 'TAP TO VANISH'
        els.connectStateLabel.className =
          'mt-3 font-sans text-xs leading-4 font-semibold tracking-[0.45px] text-text-muted uppercase transition-colors'
        els.connectStateHint.textContent = hasRemainingWindow
          ? 'Tap to reconnect · session time active'
          : isPaid
            ? 'Pro active · Unlimited monthly data'
            : '2 GB / month free · zero ads'
        els.connectStateHint.className =
          'font-sans text-xs leading-4 font-medium text-text-muted transition-opacity opacity-100'
      }

      updateShurikenColor()

      // CurrentServerCard (ServerRow.kt)
      const srv = getSelectedServer()
      els.currentServerFlag.innerHTML = SQUARE_FLAGS[srv.country] || SQUARE_FLAGS.ch
      els.currentServerTitle.textContent = srv.countryName
      els.currentServerSub.textContent = state.autoSelectServer
        ? `Optimal · Node ${srv.id} · ${srv.load}% load`
        : `Node ${srv.id} · ${srv.load}% load`
      els.currentServerPing.textContent = `${srv.pingMs} ms`

      if (els.currentServerBars) {
        const barColor =
          srv.pingMs < 60 ? 'bg-emerald' : srv.pingMs < 120 ? 'bg-amber' : 'bg-crimson-bright'
        els.currentServerBars.innerHTML = `
                    <span class="w-[2.5px] h-[4px] rounded-[1px] ${barColor}"></span>
                    <span class="w-[2.5px] h-[7px] rounded-[1px] ${barColor}"></span>
                    <span class="w-[2.5px] h-[10px] rounded-[1px] ${barColor}"></span>
                `
      }

      if (els.syncedNodeLabel) {
        els.syncedNodeLabel.textContent = `${srv.countryName} (${srv.id})`
      }

      // TelemetryStrip (HomeScreen.kt)
      els.downMbpsText.textContent = state.downMbps.toFixed(1)
      els.upMbpsText.textContent = state.upMbps.toFixed(1)
      els.downMbpsText.className = active
        ? 'font-display text-[15px] leading-5 font-semibold text-text-primary tabular-nums transition-colors'
        : 'font-display text-[15px] leading-5 font-semibold text-text-muted tabular-nums transition-colors'
      els.upMbpsText.className = active
        ? 'font-display text-[15px] leading-5 font-semibold text-text-primary tabular-nums transition-colors'
        : 'font-display text-[15px] leading-5 font-semibold text-text-muted tabular-nums transition-colors'
      els.downTotalText.textContent = active
        ? `${formatBytes(state.rxTotalBytes)} session`
        : '0 B session'
      els.upTotalText.textContent = active
        ? `${formatBytes(state.txTotalBytes)} session`
        : '0 B session'

      if (els.downArrowSvg) {
        els.downArrowSvg.className = active
          ? 'text-emerald transition-colors'
          : 'text-text-faint transition-colors'
      }
      if (els.upArrowSvg) {
        els.upArrowSvg.className = active
          ? 'text-crimson-bright transition-colors'
          : 'text-text-faint transition-colors'
      }

      // Free-Tier Monthly Quota Pill visibility
      if (els.homeQuotaPill) {
        els.homeQuotaPill.classList.toggle('hidden', isPaid)
        els.homeQuotaPill.classList.toggle('flex', !isPaid)
      }

      // Settings Screen Controls
      els.themeModeBtns.forEach((btn) => {
        const mode = btn.getAttribute('data-theme-mode')
        const selected = mode === state.themePreference
        btn.className = selected
          ? 'sim-theme-mode-btn py-1.5 rounded-[6px] border-none font-sans text-xs leading-4 font-semibold cursor-pointer transition-colors bg-surface-high text-text-primary'
          : 'sim-theme-mode-btn py-1.5 rounded-[6px] border-none font-sans text-xs leading-4 font-semibold cursor-pointer transition-colors bg-transparent text-text-secondary hover:text-text-primary'
      })

      syncSwitchElement(els.hapticSwitch, els.hapticThumb, state.hapticFeedback)
      syncSwitchElement(els.killSwitchToggle, els.killSwitchThumb, state.killSwitch)

      if (els.batteryOptSub && els.batteryOptBadge) {
        if (state.batteryUnrestricted) {
          els.batteryOptSub.textContent = 'Unrestricted background tunnel keepalive active'
          els.batteryOptBadge.textContent = 'Excluded'
          els.batteryOptBadge.className =
            'rounded-[6px] bg-emerald-container px-2 py-1 font-display text-[11px] leading-[14px] font-semibold text-emerald shrink-0'
        } else {
          els.batteryOptSub.textContent = 'OS may throttle background WireGuard handshakes'
          els.batteryOptBadge.textContent = 'Restricted · Fix'
          els.batteryOptBadge.className =
            'rounded-[6px] bg-amber-container px-2 py-1 font-display text-[11px] leading-[14px] font-semibold text-amber shrink-0'
        }
      }

      const protoObj = VPN_PROTOCOLS.find((p) => p.id === state.vpnProtocol) || VPN_PROTOCOLS[0]
      if (els.settingProtocolVal) els.settingProtocolVal.textContent = protoObj.label
      if (els.settingProtocolDesc) els.settingProtocolDesc.textContent = protoObj.description

      const lanObj =
        LOCAL_NETWORK_OPTIONS.find((l) => l.id === state.localNetwork) || LOCAL_NETWORK_OPTIONS[0]
      if (els.settingLanVal) els.settingLanVal.textContent = lanObj.label
      if (els.settingLanDesc) els.settingLanDesc.textContent = lanObj.description

      const dnsObj =
        DNS_SERVER_OPTIONS.find((d) => d.id === state.dnsServer) || DNS_SERVER_OPTIONS[0]
      if (els.settingDnsVal) els.settingDnsVal.textContent = dnsObj.label
      if (els.settingDnsDesc) els.settingDnsDesc.textContent = dnsObj.description

      const splitObj =
        SPLIT_TUNNEL_MODES.find((m) => m.id === state.splitTunnelMode) || SPLIT_TUNNEL_MODES[0]
      if (els.settingSplitVal) els.settingSplitVal.textContent = splitObj.label
      if (els.settingSplitDesc) {
        els.settingSplitDesc.textContent =
          state.splitTunnelMode === 'DISABLED'
            ? splitObj.description
            : `${splitObj.description} (${state.splitTunnelApps.size} apps selected)`
      }

      // Account & Access Section
      if (els.accountStatusTitle && els.accountStatusSub && els.accountTierPill) {
        els.accountStatusTitle.textContent = state.isGuest
          ? 'Guest Session (Device-Only)'
          : state.accountEmail || 'Authenticated Account'
        els.accountStatusSub.textContent = isPaid
          ? 'Shuriko Pro · Unlimited Data & All Locations'
          : 'Free Tier · 2 GB / month · Zero Ads'
        els.accountTierPill.textContent = isPaid ? 'PRO' : 'FREE'
        els.accountTierPill.className = isPaid
          ? 'rounded-[6px] bg-emerald-container px-2 py-1 font-display text-[10px] font-bold tracking-[0.4px] text-emerald uppercase shrink-0'
          : 'rounded-[6px] bg-surface-high px-2 py-1 font-display text-[10px] font-bold tracking-[0.4px] text-text-secondary uppercase shrink-0'
      }

      if (els.settingsProBtnLabel) {
        els.settingsProBtnLabel.textContent = isPaid
          ? 'Manage Shuriko Pro Entitlement'
          : 'Upgrade to Shuriko Pro (Unlimited)'
      }
      if (els.settingsCreateAccountBtn) {
        els.settingsCreateAccountBtn.classList.toggle('hidden', !state.isGuest)
      }
      if (els.settingsSignoutLabel) {
        els.settingsSignoutLabel.textContent = state.isGuest
          ? 'End Guest Session'
          : 'Sign Out of Device'
      }

      // Pro Screen State
      if (els.proHeroCard) {
        els.proHeroCard.className = isPaid
          ? 'rounded-[18px] bg-surface border border-emerald/55 p-4 flex flex-col gap-3'
          : 'rounded-[18px] bg-surface border border-crimson/55 p-4 flex flex-col gap-3'
        if (els.proIconBadge) {
          els.proIconBadge.className = isPaid
            ? 'w-[34px] h-[34px] rounded-full bg-emerald-container text-emerald inline-flex items-center justify-center shrink-0'
            : 'w-[34px] h-[34px] rounded-full bg-crimson-container text-crimson inline-flex items-center justify-center shrink-0'
        }
        els.proEyebrowText.textContent = isPaid ? 'PRO ENTITLEMENT ACTIVE' : 'SHURIKO PRO'
        els.proEyebrowText.className = isPaid
          ? 'font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-emerald uppercase'
          : 'font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-crimson uppercase'
        els.proHeadlineText.textContent = isPaid
          ? 'Unlimited data & all nodes unlocked'
          : 'Unlimited data, Monthly or Yearly'
        els.proSubscribeBtn.textContent = isPaid
          ? 'Shuriko Pro Active (Tap to Switch Free)'
          : state.isGuest
            ? 'Create Account & Upgrade to Pro'
            : 'Continue to Pro Plans'
        els.proSubscribeBtn.className = isPaid
          ? 'w-full h-[38px] rounded-[10px] border-none bg-emerald text-[#062112] font-sans text-xs font-bold cursor-pointer inline-flex items-center justify-center transition-colors'
          : 'w-full h-[38px] rounded-[10px] border-none bg-crimson text-white font-sans text-xs font-semibold cursor-pointer inline-flex items-center justify-center transition-colors hover:bg-crimson-bright'
      }
    }

    function triggerConnect() {
      if (state.phase !== 'IDLE') return
      clearConnectTimers()

      state.phase = 'PREPARING'
      state.bannerWarning = ''
      const isPaid = state.plan === 'paid'
      const hasWindow = state.remainingSeconds > 0
      state.transientMessage = hasWindow
        ? 'Unblinding cached RSAPBSSA-SHA384-PSS token…'
        : isPaid
          ? 'Minting 24h RSAPBSSA-SHA384-PSS Pro blind token…'
          : 'Minting ad-free RSAPBSSA-SHA384-PSS blind token…'
      state.reverseSpinActive = false
      startArcTransition(1, CONNECT_CYCLE_MS)
      syncSimulatorDOM()

      connectTimers.push(
        setTimeout(() => {
          state.phase = 'STARTING'
          const srv = getSelectedServer()
          state.transientMessage = `Handshaking WireGuard peer on ${srv.id}…`
          syncSimulatorDOM()
        }, 480),
      )

      connectTimers.push(
        setTimeout(() => {
          state.phase = 'ACTIVE'
          state.transientMessage = ''
          if (state.remainingSeconds <= 0) {
            state.remainingSeconds =
              state.plan === 'paid' ? PRO_WINDOW_SECONDS : FREE_WINDOW_SECONDS
          }
          const srv = getSelectedServer()
          state.downMbps = srv.baseDown
          state.upMbps = srv.baseUp
          pushTelemetrySample(srv.baseDown * 0.72, srv.baseUp * 0.68)
          pushTelemetrySample(srv.baseDown, srv.baseUp)
          syncSimulatorDOM()
        }, 960),
      )
    }

    function cancelConnecting() {
      clearConnectTimers()
      state.phase = 'IDLE'
      state.transientMessage = 'Connection canceled'
      state.reverseSpinActive = true
      state.reverseStartDeg = state.shurikenRotationDeg
      const normalized = ((state.shurikenRotationDeg % 360) + 360) % 360
      state.reverseDeltaDeg = normalized < 260 ? normalized + 360 : normalized
      state.reverseStartMs = performance.now()
      startArcTransition(0, DISCONNECT_SPIN_MS)
      syncSimulatorDOM()

      connectTimers.push(
        setTimeout(() => {
          state.reverseSpinActive = false
          state.shurikenRotationDeg = 0
          state.transientMessage = ''
          syncSimulatorDOM()
        }, DISCONNECT_SPIN_MS),
      )
    }

    function triggerDisconnect() {
      clearConnectTimers()
      state.phase = 'STOPPING'
      state.transientMessage = 'Zeroing ephemeral WireGuard keys…'
      state.reverseSpinActive = true
      state.reverseStartDeg = state.shurikenRotationDeg
      const normalized = ((state.shurikenRotationDeg % 360) + 360) % 360
      state.reverseDeltaDeg = normalized < 260 ? normalized + 360 : normalized
      state.reverseStartMs = performance.now()
      startArcTransition(0, DISCONNECT_SPIN_MS)
      syncSimulatorDOM()

      connectTimers.push(
        setTimeout(() => {
          state.phase = 'IDLE'
          state.transientMessage = ''
          state.reverseSpinActive = false
          state.shurikenRotationDeg = 0
          state.downMbps = 0
          state.upMbps = 0
          syncSimulatorDOM()
        }, DISCONNECT_SPIN_MS),
      )
    }

    function computeScaleMax(peak) {
      if (peak <= 1) return 1
      if (peak <= 5) return 5
      if (peak <= 10) return 10
      if (peak <= 25) return 25
      if (peak <= 50) return 50
      if (peak <= 100) return 100
      return (Math.floor(peak / 50) + 1) * 50
    }

    function drawSpeedHistoryChart() {
      const canvas = els.speedChartCanvas
      if (!canvas) return
      const width = 320
      const height = 54
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, width, height)

      const rawPeak = Math.max(...state.downHistory, ...state.upHistory, 0)
      const scaleMax = computeScaleMax(rawPeak)
      const active = state.phase === 'ACTIVE'

      drawMonotoneSeries(
        ctx,
        state.upHistory,
        scaleMax,
        width,
        4,
        height - 7,
        '#ff4d3d',
        'rgba(255, 77, 61, 0.22)',
        active,
      )
      drawMonotoneSeries(
        ctx,
        state.downHistory,
        scaleMax,
        width,
        4,
        height - 7,
        '#00e676',
        'rgba(0, 230, 118, 0.26)',
        active,
      )
    }

    function pushTelemetrySample(downVal, upVal) {
      state.downHistory.push(downVal)
      if (state.downHistory.length > SPEED_HISTORY_SECONDS) {
        state.downHistory.shift()
      }
      state.upHistory.push(upVal)
      if (state.upHistory.length > SPEED_HISTORY_SECONDS) {
        state.upHistory.shift()
      }
      drawSpeedHistoryChart()
    }

    function fastOutSlowIn(t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
    }

    // 7-Layer EnsoConnectButton Canvas matching ConnectButton.kt
    function drawEnsoCanvas() {
      const canvas = els.ensoDialCanvas
      if (!canvas) return
      const dpr = window.devicePixelRatio || 1
      const cssSize = 224
      if (canvas.width !== cssSize * dpr) {
        canvas.width = cssSize * dpr
        canvas.height = cssSize * dpr
      }
      const ctx = canvas.getContext('2d')
      ctx.save()
      ctx.scale(dpr, dpr)
      ctx.clearRect(0, 0, cssSize, cssSize)

      const cx = cssSize / 2
      const cy = cssSize / 2
      const maxRadius = cssSize / 2
      const outerHairlineRadius = maxRadius - 8
      const ringRadius = maxRadius - 20
      const discRadius = maxRadius * 0.74
      const isDark = getTheme() === 'dark'
      const isConnected = state.phase === 'ACTIVE'
      const isConnecting = state.phase === 'PREPARING' || state.phase === 'STARTING'

      // 1. Connected Vermilion Radial Glow
      if (state.connectedGlowAlpha > 0.005) {
        const glowGrad = ctx.createRadialGradient(cx, cy, discRadius * 0.55, cx, cy, maxRadius)
        const a = state.connectedGlowAlpha
        glowGrad.addColorStop(0, 'rgba(217, 56, 41, 0)')
        glowGrad.addColorStop(0.55, `rgba(217, 56, 41, ${(0.22 * a).toFixed(3)})`)
        glowGrad.addColorStop(0.85, `rgba(255, 77, 61, ${(0.12 * a).toFixed(3)})`)
        glowGrad.addColorStop(1, 'rgba(217, 56, 41, 0)')
        ctx.fillStyle = glowGrad
        ctx.beginPath()
        ctx.arc(cx, cy, maxRadius, 0, Math.PI * 2)
        ctx.fill()
      }

      // 2. Soft Elevation Drop Shadow under core disc (offsetY = 6px)
      const shadowGrad = ctx.createRadialGradient(
        cx,
        cy + 6,
        discRadius * 0.15,
        cx,
        cy + 6,
        discRadius + 14,
      )
      shadowGrad.addColorStop(0, isDark ? 'rgba(0,0,0,0.46)' : 'rgba(0,0,0,0.16)')
      shadowGrad.addColorStop(0.72, isDark ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.08)')
      shadowGrad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = shadowGrad
      ctx.beginPath()
      ctx.arc(cx, cy + 6, discRadius + 14, 0, Math.PI * 2)
      ctx.fill()

      // 3. Outer Subtle Ring (inset: 8.dp, 1.dp stroke)
      ctx.strokeStyle = isDark ? 'rgba(240, 244, 248, 0.08)' : 'rgba(16, 21, 26, 0.10)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(cx, cy, outerHairlineRadius, 0, Math.PI * 2)
      ctx.stroke()

      // 4. Disconnected Gray Enso Ink Circle (2.dp stroke)
      ctx.strokeStyle = isDark ? 'rgba(82, 97, 110, 0.35)' : 'rgba(100, 116, 130, 0.32)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2)
      ctx.stroke()

      // 5. Connecting / Connected Vermilion Enso Brushstroke Arc (4.5dp / 6.5dp)
      if (state.arcProgress > 0.005) {
        const startRad = -Math.PI / 2
        const endRad = startRad + Math.PI * 2 * state.arcProgress
        ctx.strokeStyle = isConnected ? '#ff4d3d' : '#d93829'
        ctx.lineWidth = isConnected ? 6.5 : isConnecting ? 4.5 : 4.5
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.arc(cx, cy, ringRadius, startRad, endRad)
        ctx.stroke()
      }

      // 6. Core Button Disc (flat solid surface #13181D dark / #FFFFFF light)
      ctx.fillStyle = isDark ? '#13181d' : '#ffffff'
      ctx.beginPath()
      ctx.arc(cx, cy, discRadius, 0, Math.PI * 2)
      ctx.fill()

      // 7. Inner Shadow & Rim Hairline around core disc
      const innerRimGrad = ctx.createRadialGradient(cx, cy, discRadius * 0.76, cx, cy, discRadius)
      innerRimGrad.addColorStop(0, 'rgba(0,0,0,0)')
      innerRimGrad.addColorStop(0.78, 'rgba(0,0,0,0)')
      innerRimGrad.addColorStop(1, isDark ? 'rgba(0,0,0,0.38)' : 'rgba(0,0,0,0.08)')
      ctx.fillStyle = innerRimGrad
      ctx.beginPath()
      ctx.arc(cx, cy, discRadius, 0, Math.PI * 2)
      ctx.fill()

      ctx.strokeStyle = isConnected
        ? 'rgba(217, 56, 41, 0.28)'
        : isDark
          ? 'rgba(240, 244, 248, 0.08)'
          : 'rgba(16, 21, 26, 0.10)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(cx, cy, discRadius - 0.5, 0, Math.PI * 2)
      ctx.stroke()

      ctx.restore()
    }

    let lastFrameMs = performance.now()
    function renderLoop(nowMs) {
      const dtSec = Math.min(Math.max((nowMs - lastFrameMs) / 1000, 0), 0.064)
      lastFrameMs = nowMs

      if (state.arcProgress !== state.arcTargetValue) {
        const elapsed = nowMs - state.arcAnimStartMs
        const rawT = Math.min(Math.max(elapsed / Math.max(state.arcAnimDurationMs, 1), 0), 1)
        const eased = fastOutSlowIn(rawT)
        state.arcProgress =
          state.arcStartValue + (state.arcTargetValue - state.arcStartValue) * eased
        if (rawT >= 1) {
          state.arcProgress = state.arcTargetValue
        }
      }

      const targetGlow = state.phase === 'ACTIVE' ? 1 : 0
      state.connectedGlowAlpha += (targetGlow - state.connectedGlowAlpha) * Math.min(dtSec * 8, 1)

      const activeOrConnecting =
        state.phase === 'ACTIVE' || state.phase === 'PREPARING' || state.phase === 'STARTING'

      if (activeOrConnecting) {
        const targetSpeed =
          state.phase === 'ACTIVE' ? CONNECTED_DEG_PER_SEC : CONNECTING_DEG_PER_SEC
        state.currentAngularSpeed +=
          (targetSpeed - state.currentAngularSpeed) * Math.min(dtSec * 5.5, 1)
        state.shurikenRotationDeg =
          (state.shurikenRotationDeg + state.currentAngularSpeed * dtSec) % 360
      } else if (state.reverseSpinActive) {
        const elapsed = nowMs - state.reverseStartMs
        const rawT = Math.min(Math.max(elapsed / DISCONNECT_SPIN_MS, 0), 1)
        const eased = fastOutSlowIn(rawT)
        const deg = state.reverseStartDeg - state.reverseDeltaDeg * eased
        state.shurikenRotationDeg = ((deg % 360) + 360) % 360
      }

      if (els.ensoShurikenSvg) {
        els.ensoShurikenSvg.style.transform = `rotate(${state.shurikenRotationDeg.toFixed(2)}deg)`
      }

      drawEnsoCanvas()
      requestAnimationFrame(renderLoop)
    }

    function renderServerList() {
      if (!els.serverListContainer) return
      const q = state.searchQuery.trim().toLowerCase()
      const isSearching = q.length > 0
      const isPaid = state.plan === 'paid'

      if (els.serverSearchClearBtn) {
        els.serverSearchClearBtn.classList.toggle('hidden', !isSearching)
        els.serverSearchClearBtn.classList.toggle('inline-flex', isSearching)
      }

      // Optimal Server Card & Native Ad visibility
      const opt = getOptimalServer()
      if (els.optimalServerSection) {
        els.optimalServerSection.classList.toggle('hidden', isSearching)
        els.optimalServerSection.classList.toggle('flex', !isSearching)
      }
      if (els.optimalServerFlag) {
        els.optimalServerFlag.innerHTML = SQUARE_FLAGS[opt.country] || SQUARE_FLAGS.is
      }
      if (els.optimalServerSub) {
        els.optimalServerSub.textContent = `Auto · ${opt.countryName} · ${opt.load}% load`
      }
      if (els.optimalServerCard && els.optimalServerRadio) {
        if (state.autoSelectServer) {
          els.optimalServerCard.className =
            'w-full min-h-[58px] rounded-[18px] bg-selected-row-tint border-[1.5px] border-crimson/65 px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer transition-colors'
          els.optimalServerRadio.className =
            'w-[18px] h-[18px] rounded-full bg-crimson border border-crimson inline-flex items-center justify-center text-white shrink-0'
          els.optimalServerRadio.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
        } else {
          els.optimalServerCard.className =
            'w-full min-h-[58px] rounded-[18px] bg-surface border border-border px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer transition-colors hover:bg-surface-high'
          els.optimalServerRadio.className =
            'w-[18px] h-[18px] rounded-full bg-surface-low border border-border inline-flex items-center justify-center text-transparent shrink-0'
          els.optimalServerRadio.innerHTML = ''
        }
      }

      if (els.serverListSectionLabel) {
        els.serverListSectionLabel.textContent = isSearching ? 'SEARCH RESULTS' : 'ALL LOCATIONS'
      }

      const filtered = SERVER_NODES.filter((node) => {
        if (state.serverFilter === 'LOW_LOAD' && node.load >= 50) return false
        if (!q) return true
        return (
          node.countryName.toLowerCase().includes(q) ||
          node.regionLabel.toLowerCase().includes(q) ||
          node.id.toLowerCase().includes(q)
        )
      }).sort((a, b) => a.load - b.load)

      if (els.serverListCount) {
        els.serverListCount.textContent = String(filtered.length)
      }

      if (filtered.length === 0) {
        els.serverListContainer.innerHTML = `
                    <div class="py-8 px-4 text-center font-sans text-xs text-text-muted">
                        No exit locations matched your search.
                    </div>
                `
        return
      }

      els.serverListContainer.innerHTML = filtered
        .map((node) => {
          const selected = !state.autoSelectServer && node.id === state.selectedServerId
          const loadBarClass =
            node.load < 50 ? 'bg-emerald' : node.load < 80 ? 'bg-amber' : 'bg-crimson-bright'
          const flagSvg = SQUARE_FLAGS[node.country] || SQUARE_FLAGS.ch

          return `
                    <button
                        type="button"
                        data-server-id="${node.id}"
                        class="server-list-row w-full min-h-[58px] rounded-[14px] border-none px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer transition-colors ${
                          selected ? 'bg-selected-row-tint' : 'bg-surface hover:bg-surface-high'
                        }"
                    >
                        <div class="w-[34px] h-[34px] rounded-[10px] overflow-hidden shrink-0 bg-surface-high flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:block">${flagSvg}</div>
                        <div class="flex-1 min-w-0 flex flex-col gap-0.5">
                            <div class="font-sans text-[14px] leading-[18px] font-semibold text-text-primary truncate">${node.countryName}</div>
                            <div class="font-sans text-xs leading-4 font-medium text-text-muted truncate">${node.regionLabel} · ${node.id}</div>
                        </div>
                        <div class="flex flex-col items-end gap-[3px] shrink-0">
                            <div class="inline-flex items-center gap-1">
                                <div class="w-[30px] h-1 rounded-full bg-surface-highest overflow-hidden">
                                    <div class="h-full rounded-full ${loadBarClass}" style="width:${node.load}%;"></div>
                                </div>
                                <span class="font-display text-[11px] leading-[14px] font-semibold tracking-[0.2px] text-text-secondary tabular-nums">${node.load}%</span>
                            </div>
                            <span class="font-display text-[11px] leading-[14px] font-semibold tracking-[0.2px] text-text-muted tabular-nums">${node.pingMs} ms</span>
                        </div>
                        <div class="w-[18px] h-[18px] rounded-full inline-flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-crimson border border-crimson text-white'
                            : 'bg-surface-low border border-border text-transparent'
                        }">
                            ${
                              selected
                                ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
                                : ''
                            }
                        </div>
                    </button>
                `
        })
        .join('')

      els.serverListContainer.querySelectorAll('.server-list-row').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-server-id')
          const chosen = SERVER_NODES.find((s) => s.id === id)
          if (!chosen) return

          state.autoSelectServer = false
          state.selectedServerId = chosen.id
          if (state.phase === 'ACTIVE') {
            state.downMbps = chosen.baseDown
            state.upMbps = chosen.baseUp
            pushTelemetrySample(chosen.baseDown, chosen.baseUp)
          }
          renderServerList()
          syncSimulatorDOM()
          closeSheetVertical(els.serverPickerScreen)
        })
      })
    }

    // Dynamic Settings Option Picker Modal (SettingsSelectionDialog in SettingsScreen.kt)
    function openSettingsSelectionDialog(title, optionsList, currentId, onSelect) {
      if (!els.genericModal || !els.genericModalCard) return
      els.genericModalCard.innerHTML = `
                <div class="font-sans text-base leading-[22px] font-semibold text-text-primary">${title}</div>
                <div class="mt-1 flex flex-col gap-1.5">
                    ${optionsList
                      .map((opt) => {
                        const isSelected = opt.id === currentId
                        return `
                            <button
                                type="button"
                                data-option-id="${opt.id}"
                                class="sim-modal-option-btn w-full rounded-[10px] ${
                                  isSelected
                                    ? 'bg-selected-row-tint border border-crimson/65'
                                    : 'bg-surface-low border border-border hover:bg-surface'
                                } p-2.5 flex items-start gap-2.5 text-left cursor-pointer transition-colors"
                            >
                                <span class="mt-0.5 w-4 h-4 rounded-full ${
                                  isSelected
                                    ? 'bg-crimson border border-crimson text-white'
                                    : 'bg-surface border border-border text-transparent'
                                } inline-flex items-center justify-center shrink-0">
                                    ${
                                      isSelected
                                        ? `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`
                                        : ''
                                    }
                                </span>
                                <span class="flex-1 min-w-0">
                                    <span class="block font-sans text-xs font-semibold text-text-primary">${opt.label}</span>
                                    <span class="block font-sans text-[11px] leading-3.5 text-text-muted mt-0.5">${opt.description}</span>
                                </span>
                            </button>
                        `
                      })
                      .join('')}
                </div>
                <div class="mt-1.5 flex justify-end">
                    <button
                        type="button"
                        id="sim-modal-done-btn"
                        class="rounded-[10px] border-none bg-crimson px-4 py-1.5 font-sans text-xs font-semibold text-white cursor-pointer hover:bg-crimson-bright"
                    >
                        Done
                    </button>
                </div>
            `

      showModal(els.genericModal)

      els.genericModalCard.querySelectorAll('.sim-modal-option-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const chosenId = btn.getAttribute('data-option-id')
          if (chosenId) {
            onSelect(chosenId)
            hideModal(els.genericModal)
          }
        })
      })

      const doneBtn = els.genericModalCard.querySelector('#sim-modal-done-btn')
      if (doneBtn) {
        doneBtn.addEventListener('click', () => hideModal(els.genericModal))
      }
    }

    // Dynamic Confirmation Modal (ShurikoConfirmModal in ShurikoModal.kt)
    function openConfirmModal({
      title,
      message,
      confirmLabel,
      dismissLabel = 'Cancel',
      onConfirm,
    }) {
      if (!els.genericModal || !els.genericModalCard) return
      els.genericModalCard.innerHTML = `
                <div class="font-sans text-base leading-[22px] font-semibold text-text-primary">${title}</div>
                <p class="m-0 font-sans text-xs leading-[17px] font-medium text-text-secondary">${message}</p>
                <div class="mt-1.5 flex items-center justify-end gap-2">
                    <button
                        type="button"
                        id="sim-confirm-dismiss-btn"
                        class="rounded-[10px] border border-border bg-transparent px-3.5 py-2 font-sans text-xs font-semibold text-text-secondary cursor-pointer hover:text-text-primary"
                    >
                        ${dismissLabel}
                    </button>
                    <button
                        type="button"
                        id="sim-confirm-accept-btn"
                        class="rounded-[10px] border-none bg-crimson px-4 py-2 font-sans text-xs font-semibold text-white cursor-pointer hover:bg-crimson-bright"
                    >
                        ${confirmLabel}
                    </button>
                </div>
            `

      showModal(els.genericModal)

      const dismissBtn = els.genericModalCard.querySelector('#sim-confirm-dismiss-btn')
      const acceptBtn = els.genericModalCard.querySelector('#sim-confirm-accept-btn')
      if (dismissBtn) {
        dismissBtn.addEventListener('click', () => hideModal(els.genericModal))
      }
      if (acceptBtn) {
        acceptBtn.addEventListener('click', () => {
          hideModal(els.genericModal)
          if (onConfirm) onConfirm()
        })
      }
    }

    // Step 2 Delete Account Password Modal
    function openDeleteAccountPasswordModal() {
      if (!els.genericModal || !els.genericModalCard) return
      els.genericModalCard.innerHTML = `
                <div class="font-sans text-base leading-[22px] font-semibold text-text-primary">Confirm Account Deletion</div>
                <p class="m-0 font-sans text-xs leading-[17px] font-medium text-text-secondary">
                    Enter your account password to permanently purge your account and entitlement record.
                </p>
                <div class="h-9 rounded-[10px] bg-surface-low border border-border px-3 flex items-center focus-within:border-crimson">
                    <input
                        id="sim-delete-pw-input"
                        type="password"
                        placeholder="Password (min. 8 chars)"
                        class="w-full border-none bg-transparent font-sans text-xs text-text-primary placeholder:text-text-faint outline-none"
                    />
                </div>
                <div id="sim-delete-pw-error" class="hidden font-sans text-[11px] text-crimson-bright"></div>
                <div class="mt-1 flex items-center justify-end gap-2">
                    <button
                        type="button"
                        id="sim-delete-pw-cancel"
                        class="rounded-[10px] border border-border bg-transparent px-3.5 py-2 font-sans text-xs font-semibold text-text-secondary cursor-pointer"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        id="sim-delete-pw-confirm"
                        class="rounded-[10px] border-none bg-crimson px-4 py-2 font-sans text-xs font-semibold text-white cursor-pointer"
                    >
                        Delete Permanently
                    </button>
                </div>
            `
      showModal(els.genericModal)

      const cancelBtn = els.genericModalCard.querySelector('#sim-delete-pw-cancel')
      const confirmBtn = els.genericModalCard.querySelector('#sim-delete-pw-confirm')
      const pwInput = els.genericModalCard.querySelector('#sim-delete-pw-input')
      const errEl = els.genericModalCard.querySelector('#sim-delete-pw-error')

      if (cancelBtn) {
        cancelBtn.addEventListener('click', () => hideModal(els.genericModal))
      }
      if (confirmBtn) {
        confirmBtn.addEventListener('click', () => {
          const val = pwInput ? pwInput.value.trim() : ''
          if (!state.isGuest && val.length < 4) {
            if (errEl) {
              errEl.textContent = 'Please enter your password to confirm deletion.'
              errEl.classList.remove('hidden')
            }
            return
          }
          hideModal(els.genericModal)
          state.isGuest = true
          state.accountEmail = ''
          state.plan = 'free'
          state.remainingSeconds = 0
          if (state.phase === 'ACTIVE') {
            triggerDisconnect()
          }
          closeScreenHorizontal(els.settingsScreen)
          openScreenHorizontal(els.authScreen)
          syncSimulatorDOM()
        })
      }
    }

    // Event Listeners: Home & Dial
    if (els.ensoDialBtn) {
      els.ensoDialBtn.addEventListener('click', () => {
        if (state.phase === 'IDLE') {
          if (!state.vpnConsentAccepted) {
            showModal(els.vpnDisclosureModal)
          } else {
            triggerConnect()
          }
        } else if (state.phase === 'PREPARING' || state.phase === 'STARTING') {
          cancelConnecting()
        } else if (state.phase === 'ACTIVE') {
          showModal(els.disconnectModal)
        }
      })
    }

    if (els.disclosureCancelBtn) {
      els.disclosureCancelBtn.addEventListener('click', () => {
        hideModal(els.vpnDisclosureModal)
      })
    }

    if (els.disclosureAgreeBtn) {
      els.disclosureAgreeBtn.addEventListener('click', () => {
        state.vpnConsentAccepted = true
        hideModal(els.vpnDisclosureModal)
        triggerConnect()
      })
    }

    if (els.disconnectYesBtn) {
      els.disconnectYesBtn.addEventListener('click', () => {
        hideModal(els.disconnectModal)
        triggerDisconnect()
      })
    }

    if (els.disconnectNoBtn) {
      els.disconnectNoBtn.addEventListener('click', () => {
        hideModal(els.disconnectModal)
      })
    }

    // Event Listeners: Server Picker
    if (els.currentServerCard) {
      els.currentServerCard.addEventListener('click', () => {
        renderServerList()
        openSheetVertical(els.serverPickerScreen)
      })
    }

    if (els.closePickerBtn) {
      els.closePickerBtn.addEventListener('click', () => {
        closeSheetVertical(els.serverPickerScreen)
      })
    }

    if (els.optimalServerCard) {
      els.optimalServerCard.addEventListener('click', () => {
        state.autoSelectServer = true
        const opt = getOptimalServer()
        state.selectedServerId = opt.id
        if (state.phase === 'ACTIVE') {
          state.downMbps = opt.baseDown
          state.upMbps = opt.baseUp
          pushTelemetrySample(opt.baseDown, opt.baseUp)
        }
        renderServerList()
        syncSimulatorDOM()
        closeSheetVertical(els.serverPickerScreen)
      })
    }

    if (els.serverSearchInput) {
      els.serverSearchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value || ''
        renderServerList()
      })
    }

    if (els.serverSearchClearBtn) {
      els.serverSearchClearBtn.addEventListener('click', () => {
        state.searchQuery = ''
        if (els.serverSearchInput) els.serverSearchInput.value = ''
        renderServerList()
      })
    }

    els.filterChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        state.serverFilter = chip.getAttribute('data-filter') || 'ALL'
        els.filterChips.forEach((c) => {
          const selected = c === chip
          c.className = selected
            ? 'filter-chip-btn min-h-[32px] rounded-full border border-crimson bg-crimson px-3 py-1.5 font-sans text-xs leading-4 font-semibold tracking-[0.25px] text-white cursor-pointer transition-colors'
            : 'filter-chip-btn min-h-[32px] rounded-full border border-border bg-surface px-3 py-1.5 font-sans text-xs leading-4 font-semibold tracking-[0.25px] text-text-secondary cursor-pointer transition-colors hover:bg-surface-high'
        })
        renderServerList()
      })
    })

    if (els.refreshServersBtn) {
      els.refreshServersBtn.addEventListener('click', () => {
        if (els.refreshServersIcon) {
          els.refreshServersIcon.style.transform = 'rotate(360deg)'
          setTimeout(() => {
            if (els.refreshServersIcon) {
              els.refreshServersIcon.style.transform = 'rotate(0deg)'
            }
          }, 520)
        }
        SERVER_NODES.forEach((node) => {
          node.pingMs = Math.max(12, node.pingMs + Math.round((Math.random() - 0.5) * 6))
          node.load = Math.min(85, Math.max(9, node.load + Math.round((Math.random() - 0.5) * 5)))
        })
        renderServerList()
        syncSimulatorDOM()
      })
    }

    // Free quota pill CTA opens ProScreen
    if (els.homeQuotaUpgradeBtn) {
      els.homeQuotaUpgradeBtn.addEventListener('click', () => {
        openScreenHorizontal(els.proScreen)
      })
    }

    // Event Listeners: Settings Screen
    if (els.openSettingsBtn) {
      els.openSettingsBtn.addEventListener('click', () => {
        renderSplitTunnelApps()
        syncSimulatorDOM()
        openScreenHorizontal(els.settingsScreen)
      })
    }

    if (els.closeSettingsBtn) {
      els.closeSettingsBtn.addEventListener('click', () => {
        closeScreenHorizontal(els.settingsScreen)
      })
    }

    if (els.resetSettingsBtn) {
      els.resetSettingsBtn.addEventListener('click', () => {
        openConfirmModal({
          title: 'Reset Settings?',
          message:
            'Restore all appearance, protocol, DNS, Kill Switch, and split tunneling preferences back to factory defaults?',
          confirmLabel: 'Reset',
          onConfirm: () => {
            state.hapticFeedback = true
            state.killSwitch = true
            state.batteryUnrestricted = true
            state.vpnProtocol = 'AUTOMATIC'
            state.localNetwork = 'REACHABLE'
            state.dnsServer = 'CLOUDFLARE'
            state.splitTunnelMode = 'DISABLED'
            state.splitTunnelApps = new Set(['org.thoughtcrime.securesms', 'com.android.chrome'])
            renderSplitTunnelApps()
            syncSimulatorDOM()
          },
        })
      })
    }

    els.themeModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-theme-mode') || 'DARK'
        state.themePreference = mode
        const resolved =
          mode === 'LIGHT'
            ? 'light'
            : mode === 'DARK'
              ? 'dark'
              : window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
                ? 'light'
                : 'dark'
        document.documentElement.setAttribute('data-theme', resolved)
        updateShurikenColor()
        drawEnsoCanvas()
        syncSimulatorDOM()
      })
    })

    if (els.hapticRow) {
      els.hapticRow.addEventListener('click', () => {
        state.hapticFeedback = !state.hapticFeedback
        syncSimulatorDOM()
      })
    }

    if (els.killSwitchCard) {
      els.killSwitchCard.addEventListener('click', () => {
        state.killSwitch = !state.killSwitch
        els.killSwitchCard.setAttribute('aria-checked', String(state.killSwitch))
        syncSimulatorDOM()
      })
    }

    if (els.batteryOptRow) {
      els.batteryOptRow.addEventListener('click', () => {
        state.batteryUnrestricted = !state.batteryUnrestricted
        syncSimulatorDOM()
      })
    }

    if (els.settingProtocolRow) {
      els.settingProtocolRow.addEventListener('click', () => {
        openSettingsSelectionDialog('VPN Protocol', VPN_PROTOCOLS, state.vpnProtocol, (chosen) => {
          state.vpnProtocol = chosen
          syncSimulatorDOM()
        })
      })
    }

    if (els.settingLanRow) {
      els.settingLanRow.addEventListener('click', () => {
        openSettingsSelectionDialog(
          'Local Network',
          LOCAL_NETWORK_OPTIONS,
          state.localNetwork,
          (chosen) => {
            state.localNetwork = chosen
            syncSimulatorDOM()
          },
        )
      })
    }

    if (els.settingDnsRow) {
      els.settingDnsRow.addEventListener('click', () => {
        openSettingsSelectionDialog(
          'DNS Servers',
          DNS_SERVER_OPTIONS,
          state.dnsServer,
          (chosen) => {
            state.dnsServer = chosen
            syncSimulatorDOM()
          },
        )
      })
    }

    if (els.settingSplitRow) {
      els.settingSplitRow.addEventListener('click', () => {
        openSettingsSelectionDialog(
          'Split Tunneling',
          SPLIT_TUNNEL_MODES,
          state.splitTunnelMode,
          (chosen) => {
            state.splitTunnelMode = chosen
            renderSplitTunnelApps()
            syncSimulatorDOM()
          },
        )
      })
    }

    if (els.splitToggleSystemBtn) {
      els.splitToggleSystemBtn.addEventListener('click', () => {
        state.splitTunnelShowSystem = !state.splitTunnelShowSystem
        renderSplitTunnelApps()
      })
    }

    if (els.splitClearAppsBtn) {
      els.splitClearAppsBtn.addEventListener('click', () => {
        state.splitTunnelApps.clear()
        renderSplitTunnelApps()
        syncSimulatorDOM()
      })
    }

    if (els.settingsOpenProBtn) {
      els.settingsOpenProBtn.addEventListener('click', () => {
        openScreenHorizontal(els.proScreen)
      })
    }

    if (els.settingsCreateAccountBtn) {
      els.settingsCreateAccountBtn.addEventListener('click', () => {
        openConfirmModal({
          title: 'Create Account to Save Access',
          message:
            'Link an email and password to your guest session so your blind-token entitlement can be restored across devices.',
          confirmLabel: 'Continue with Email',
          onConfirm: () => {
            openScreenHorizontal(els.authScreen)
          },
        })
      })
    }

    if (els.settingsSignoutBtn) {
      els.settingsSignoutBtn.addEventListener('click', () => {
        openConfirmModal({
          title: state.isGuest ? 'End Guest Session?' : 'Sign Out of Device?',
          message: state.isGuest
            ? 'Ending your guest session will discard any active local blind tokens on this device.'
            : 'Signing out will clear your local blind tokens and disconnect any active WireGuard tunnel.',
          confirmLabel: state.isGuest ? 'End Session' : 'Sign Out',
          onConfirm: () => {
            if (state.phase === 'ACTIVE') {
              triggerDisconnect()
            }
            state.remainingSeconds = 0
            closeScreenHorizontal(els.settingsScreen)
            openScreenHorizontal(els.authScreen)
            syncSimulatorDOM()
          },
        })
      })
    }

    if (els.settingsDeleteAccountBtn) {
      els.settingsDeleteAccountBtn.addEventListener('click', () => {
        openConfirmModal({
          title: 'Delete Account Permanently?',
          message:
            'This action irreversibly deletes your account record and active entitlement. Because Shuriko is zero-log, no traffic history exists.',
          confirmLabel: 'Continue',
          onConfirm: () => {
            openDeleteAccountPasswordModal()
          },
        })
      })
    }

    // Event Listeners: Pro Screen
    if (els.closeProBtn) {
      els.closeProBtn.addEventListener('click', () => {
        closeScreenHorizontal(els.proScreen)
      })
    }

    if (els.proSubscribeBtn) {
      els.proSubscribeBtn.addEventListener('click', () => {
        state.plan = state.plan === 'paid' ? 'free' : 'paid'
        state.remainingSeconds = state.plan === 'paid' ? PRO_WINDOW_SECONDS : FREE_WINDOW_SECONDS
        if (els.proStatusNote) {
          els.proStatusNote.textContent =
            state.plan === 'paid'
              ? 'Unlimited Pro blind token entitlement active — all global nodes unlocked.'
              : 'Switched to Free Tier (2 GB / month ad-free allowance).'
          els.proStatusNote.classList.remove('hidden')
        }
        syncSimulatorDOM()
        renderServerList()
      })
    }

    if (els.proRefreshBtn) {
      els.proRefreshBtn.addEventListener('click', () => {
        if (els.proStatusNote) {
          els.proStatusNote.textContent =
            state.plan === 'paid'
              ? 'Entitlement verified · Unlimited Shuriko Pro active.'
              : 'Free Tier verified · 2 GB/month ad-free allowance active.'
          els.proStatusNote.classList.remove('hidden')
        }
      })
    }

    // Event Listeners: Auth Screen
    if (els.closeAuthBtn) {
      els.closeAuthBtn.addEventListener('click', () => {
        closeScreenHorizontal(els.authScreen)
      })
    }

    if (els.authTogglePwBtn && els.authPasswordInput) {
      els.authTogglePwBtn.addEventListener('click', () => {
        const isPw = els.authPasswordInput.type === 'password'
        els.authPasswordInput.type = isPw ? 'text' : 'password'
        els.authTogglePwBtn.textContent = isPw ? 'Hide' : 'Show'
      })
    }

    if (els.authSubmitBtn) {
      els.authSubmitBtn.addEventListener('click', () => {
        const email = els.authEmailInput ? els.authEmailInput.value.trim() : ''
        const pw = els.authPasswordInput ? els.authPasswordInput.value.trim() : ''
        if (!email || !email.includes('@')) {
          if (els.authErrorText) {
            els.authErrorText.textContent = 'Please enter a valid email address.'
            els.authErrorText.classList.remove('hidden')
          }
          return
        }
        if (pw.length < 8) {
          if (els.authErrorText) {
            els.authErrorText.textContent = 'Password must be at least 8 characters.'
            els.authErrorText.classList.remove('hidden')
          }
          return
        }
        if (els.authErrorText) els.authErrorText.classList.add('hidden')
        state.isGuest = false
        state.accountEmail = email
        closeScreenHorizontal(els.authScreen)
        syncSimulatorDOM()
      })
    }

    if (els.authGuestBtn) {
      els.authGuestBtn.addEventListener('click', () => {
        state.isGuest = true
        state.accountEmail = ''
        if (els.authErrorText) els.authErrorText.classList.add('hidden')
        closeScreenHorizontal(els.authScreen)
        syncSimulatorDOM()
      })
    }

    // 1-second telemetry & countdown loop
    setInterval(() => {
      if (state.phase === 'ACTIVE') {
        if (state.remainingSeconds > 0) {
          state.remainingSeconds -= 1
        }
        const srv = getSelectedServer()
        const wave = Math.sin(Date.now() * 0.0045) * 6.4
        const jitterDown = (Math.random() - 0.48) * 7.5
        const jitterUp = (Math.random() - 0.48) * 3.2

        state.downMbps = Math.max(2.4, srv.baseDown + wave + jitterDown)
        state.upMbps = Math.max(1.1, srv.baseUp + wave * 0.35 + jitterUp)

        state.rxTotalBytes += Math.round((state.downMbps * 1024 * 1024) / 8)
        state.txTotalBytes += Math.round((state.upMbps * 1024 * 1024) / 8)

        pushTelemetrySample(state.downMbps, state.upMbps)
        syncSimulatorDOM()
      } else {
        pushTelemetrySample(0, 0)
      }
    }, 1000)

    renderServerList()
    renderSplitTunnelApps()
    syncSimulatorDOM()
    drawSpeedHistoryChart()
    requestAnimationFrame(renderLoop)

    return {
      getSelectedServer,
      getPlan: () => state.plan,
      updateShurikenColor,
      drawSpeedHistoryChart,
    }
  }

  // =========================================================================
  // Module: src/features/waitlist/useWaitlistForm.js
  // =========================================================================
  const WAITLIST_STORAGE_KEY = 'shuriko_waitlist_entries_v1'
  function useWaitlistForm(options = {}) {
    const getSelectedServer = options.getSelectedServer
    const getPlan = options.getPlan

    let selectedPlatform = 'Android'

    const waitlistForm = document.getElementById('waitlist-form')
    const inputName = document.getElementById('waitlist-name')
    const inputEmail = document.getElementById('waitlist-email')
    const inputX = document.getElementById('waitlist-x')
    const inputWebsite = document.getElementById('waitlist-website')
    const platformButtons = document.querySelectorAll('.platform-pill')
    const formErrorBanner = document.getElementById('form-error-banner')
    const submitBtn = document.getElementById('submit-waitlist-btn')
    const submitBtnText = document.getElementById('submit-waitlist-btn-text')
    const countBadge = document.getElementById('waitlist-count-badge')

    const reservationPass = document.getElementById('reservation-pass')
    const passBadgeLabel = document.getElementById('pass-badge-label')
    const passIdMono = document.getElementById('pass-id-mono')
    const passNameVal = document.getElementById('pass-name-val')
    const passEmailVal = document.getElementById('pass-email-val')
    const passPlatformVal = document.getElementById('pass-platform-val')
    const passXVal = document.getElementById('pass-x-val')
    const passStorageNote = document.getElementById('pass-storage-note')
    const resetFormBtn = document.getElementById('reset-waitlist-btn')

    function updateCountBadge(count) {
      if (!countBadge || typeof count !== 'number') return
      countBadge.textContent = count > 0 ? `BATCH 01 · ${count} RESERVED` : 'BATCH 01 · OPEN'
    }

    async function refreshWaitlistStats() {
      if (!countBadge) return
      try {
        const res = await fetch('/api/waitlist/stats')
        if (!res.ok) return
        const data = await res.json()
        if (data && data.ok && typeof data.count === 'number') {
          updateCountBadge(data.count)
        }
      } catch {
        // Keep default badge if offline
      }
    }

    function cacheWaitlistEntryLocally(id, record) {
      try {
        const parsed = JSON.parse(localStorage.getItem(WAITLIST_STORAGE_KEY) || '[]')
        const existing = Array.isArray(parsed) ? parsed : []
        const filtered = existing.filter((item) => item.email !== record.email)
        filtered.unshift({ id, ...record })
        localStorage.setItem(WAITLIST_STORAGE_KEY, JSON.stringify(filtered.slice(0, 50)))
      } catch {
        // Ignore localStorage quota errors
      }
    }

    function showFormError(msg) {
      if (!formErrorBanner) return
      if (!msg) {
        formErrorBanner.textContent = ''
        formErrorBanner.classList.remove('visible')
      } else {
        formErrorBanner.textContent = msg
        formErrorBanner.classList.add('visible')
      }
    }

    function renderReservationPass(result) {
      const rec = result.record || {}
      if (waitlistForm) {
        waitlistForm.classList.add('form-hidden')
        waitlistForm.style.display = 'none'
      }
      if (reservationPass) {
        reservationPass.classList.add('visible')
      }
      if (passBadgeLabel) {
        passBadgeLabel.textContent = result.alreadyRegistered
          ? 'EXISTING PASS RESTORED'
          : 'STEALTH PASS RESERVED'
      }

      if (passIdMono) {
        passIdMono.textContent = `ID · ${String(result.id || rec.passId || 'SHURIKO').toUpperCase()}`
      }
      if (passNameVal) passNameVal.textContent = rec.name || 'Anonymous'
      if (passEmailVal) passEmailVal.textContent = rec.email || '—'
      if (passPlatformVal) passPlatformVal.textContent = rec.platform || 'Android'
      if (passXVal) passXVal.textContent = rec.xUsername || 'Not linked'
      if (passStorageNote) {
        passStorageNote.textContent = result.alreadyRegistered
          ? 'Existing reservation pass restored from the Shuriko waitlist.'
          : 'Verified & saved to the Shuriko waitlist (`waitlist` collection).'
      }
      if (typeof result.count === 'number') {
        updateCountBadge(result.count)
      }
    }

    platformButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedPlatform = btn.getAttribute('data-platform') || 'Android'
        platformButtons.forEach((b) => b.classList.toggle('active', b === btn))
      })
    })

    if (waitlistForm) {
      waitlistForm.addEventListener('submit', async (e) => {
        e.preventDefault()
        showFormError('')

        const email = inputEmail ? inputEmail.value.trim().toLowerCase() : ''
        const name = inputName ? inputName.value.trim() : ''
        const rawX = inputX ? inputX.value.trim() : ''
        const website = inputWebsite ? inputWebsite.value.trim() : ''

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          showFormError('Please enter a valid email address.')
          if (inputEmail) inputEmail.focus()
          return
        }

        if (submitBtn) submitBtn.disabled = true
        if (submitBtnText) submitBtnText.textContent = 'Minting Blind Reservation…'

        try {
          const srv = getSelectedServer ? getSelectedServer() : { id: 'ch-zrh-01' }
          const currentPlan = getPlan ? getPlan() : 'free'
          const payload = {
            email,
            name,
            platform: selectedPlatform,
            xUsername: rawX,
            preferredServer: srv.id,
            planInterest: currentPlan === 'paid' ? 'pro' : 'free',
            website,
          }

          const response = await fetch('/api/waitlist', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          })
          const body = await response.json()

          if (!response.ok || !body.ok) {
            throw new Error(body.error || 'Could not complete registration.')
          }

          cacheWaitlistEntryLocally(body.id, body.record)
          renderReservationPass(body)
        } catch (err) {
          showFormError(err?.message || 'Could not complete registration.')
        } finally {
          if (submitBtn) submitBtn.disabled = false
          if (submitBtnText) submitBtnText.textContent = 'Join Stealth Waitlist'
        }
      })
    }

    if (resetFormBtn) {
      resetFormBtn.addEventListener('click', () => {
        if (reservationPass) reservationPass.classList.remove('visible')
        if (waitlistForm) {
          waitlistForm.style.display = 'flex'
          waitlistForm.classList.remove('form-hidden')
          waitlistForm.classList.add('form-entering')
          setTimeout(() => waitlistForm.classList.remove('form-entering'), 320)
          waitlistForm.reset()
        }
        showFormError('')
      })
    }

    refreshWaitlistStats()

    return {
      getSelectedPlatform: () => selectedPlatform,
      refreshWaitlistStats,
    }
  }

  // =========================================================================
  // Module: src/features/trust-walkthrough/useBlindWalkthrough.js
  // =========================================================================
  const STEP_LABELS = [
    'Phase 1 of 3 · Control Plane Blind Minting',
    'Phase 2 of 3 · Local On-Device Unblinding',
    'Phase 3 of 3 · Zero-Identity WireGuard Exit Redemption',
  ]
  function useBlindWalkthrough() {
    const triggers = Array.from(document.querySelectorAll('[data-walkthrough-trigger]'))
    const panels = Array.from(document.querySelectorAll('[data-walkthrough-panel]'))
    const prevBtn = document.getElementById('walkthrough-prev-btn')
    const nextBtn = document.getElementById('walkthrough-next-btn')
    const statusLabel = document.getElementById('walkthrough-step-status')

    if (triggers.length === 0 || panels.length === 0) {
      return { setStepIndex: () => {} }
    }

    let currentIndex = 0

    function setStepIndex(nextIdx) {
      const count = triggers.length
      const normalizedNext = ((nextIdx % count) + count) % count
      const slideDir = normalizedNext >= currentIndex ? 'next' : 'prev'
      currentIndex = normalizedNext
      const activeId = triggers[currentIndex].getAttribute('data-walkthrough-trigger')

      triggers.forEach((btn, idx) => {
        const isSelected = idx === currentIndex
        btn.classList.toggle('active', isSelected)
        btn.setAttribute('aria-selected', isSelected ? 'true' : 'false')
      })

      panels.forEach((panel) => {
        const matches = panel.getAttribute('data-walkthrough-panel') === activeId
        panel.setAttribute('data-slide-dir', slideDir)
        panel.classList.toggle('active', matches)
        panel.hidden = !matches
      })

      if (statusLabel) {
        statusLabel.classList.add('status-switching')
        statusLabel.textContent = STEP_LABELS[currentIndex] || `Phase ${currentIndex + 1}`
        setTimeout(() => statusLabel.classList.remove('status-switching'), 240)
      }
    }

    triggers.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        setStepIndex(idx)
      })
    })

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        setStepIndex(currentIndex - 1)
      })
    }

    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        setStepIndex(currentIndex + 1)
      })
    }

    return { setStepIndex }
  }

  // =========================================================================
  // Module: src/hooks/useTabs.js
  // =========================================================================
  function useTabs() {
    const tabRoots = document.querySelectorAll('[data-tabs-root]')

    tabRoots.forEach((root) => {
      const triggers = Array.from(root.querySelectorAll('[data-tab-trigger]'))
      const panels = Array.from(root.querySelectorAll('[data-tab-panel]'))

      let currentTabIdx = Math.max(
        0,
        triggers.findIndex((b) => b.classList.contains('active')),
      )

      function activateTab(targetValue) {
        const nextIdx = triggers.findIndex(
          (b) => b.getAttribute('data-tab-trigger') === targetValue,
        )
        const slideDir = nextIdx >= currentTabIdx ? 'next' : 'prev'
        if (nextIdx !== -1) currentTabIdx = nextIdx

        triggers.forEach((btn) => {
          const isMatch = btn.getAttribute('data-tab-trigger') === targetValue
          btn.classList.toggle('active', isMatch)
          btn.setAttribute('aria-selected', isMatch ? 'true' : 'false')
          btn.setAttribute('tabindex', isMatch ? '0' : '-1')
        })

        panels.forEach((panel) => {
          const isMatch = panel.getAttribute('data-tab-panel') === targetValue
          panel.setAttribute('data-slide-dir', slideDir)
          panel.classList.toggle('active', isMatch)
          if (isMatch) {
            panel.removeAttribute('hidden')
            panel.hidden = false
          } else {
            panel.setAttribute('hidden', '')
            panel.hidden = true
          }
        })
      }

      triggers.forEach((btn, idx) => {
        btn.addEventListener('click', () => {
          const val = btn.getAttribute('data-tab-trigger')
          if (val) activateTab(val)
        })

        btn.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault()
            const dir = e.key === 'ArrowRight' ? 1 : -1
            const nextIdx = (idx + dir + triggers.length) % triggers.length
            const nextBtn = triggers[nextIdx]
            if (nextBtn) {
              nextBtn.focus()
              const val = nextBtn.getAttribute('data-tab-trigger')
              if (val) activateTab(val)
            }
          }
        })
      })
    })

    // Wire expandable FAQ items inside the FAQ tab (all expanded by default, click to toggle)
    const faqTriggers = document.querySelectorAll('[data-faq-trigger]')
    faqTriggers.forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = btn.getAttribute('data-faq-trigger')
        const card = document.querySelector(`[data-faq-item="${itemId}"]`)
        if (!card) return
        const panel = card.querySelector('.faq-answer-panel')
        const isOpen = card.classList.toggle('open')
        btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false')
        if (panel) {
          panel.removeAttribute('hidden')
          panel.setAttribute('aria-hidden', isOpen ? 'false' : 'true')
        }
      })
    })
  }

  // =========================================================================
  // Module: src/features/legal/useLegalCompliance.js
  // =========================================================================

  function useLegalCompliance() {
    const mobileNavBtn = document.getElementById('mobile-nav-toggle-btn')
    const mobileNavDrawer = document.getElementById('mobile-nav-drawer')

    function setMobileNavOpen(isOpen) {
      if (!mobileNavBtn || !mobileNavDrawer) return
      mobileNavBtn.classList.toggle('open', isOpen)
      mobileNavBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false')
      mobileNavDrawer.removeAttribute('hidden')
      mobileNavDrawer.classList.toggle('open', isOpen)
      mobileNavDrawer.setAttribute('aria-hidden', isOpen ? 'false' : 'true')
    }

    if (mobileNavBtn && mobileNavDrawer) {
      mobileNavBtn.addEventListener('click', () => {
        const isOpen = !mobileNavDrawer.classList.contains('open')
        setMobileNavOpen(isOpen)
      })

      mobileNavDrawer.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', () => {
          setMobileNavOpen(false)
        })
      })

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && mobileNavDrawer.classList.contains('open')) {
          setMobileNavOpen(false)
        }
      })

      window.addEventListener('resize', () => {
        if (window.innerWidth > 960 && mobileNavDrawer.classList.contains('open')) {
          setMobileNavOpen(false)
        }
      })
    }

    const copyUrlBtn = document.getElementById('copy-store-url-btn')
    const copyUrlLabel = document.getElementById('copy-store-url-label')

    if (copyUrlBtn && copyUrlLabel) {
      const defaultLabel = copyUrlLabel.textContent
      copyUrlBtn.addEventListener('click', async () => {
        const targetUrl = window.location.href
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(targetUrl)
          }
          copyUrlLabel.textContent = 'Copied Store URL!'
          copyUrlBtn.classList.add('copied')
          setTimeout(() => {
            copyUrlLabel.textContent = defaultLabel
            copyUrlBtn.classList.remove('copied')
          }, 2000)
        } catch {
          copyUrlLabel.textContent = targetUrl
        }
      })
    }

    const playStoreCopyButtons = document.querySelectorAll('.playstore-copy-btn')
    playStoreCopyButtons.forEach((btn) => {
      const labelEl = btn.querySelector('.playstore-copy-label')
      const defaultLabel = labelEl ? labelEl.textContent : 'Copy'
      btn.addEventListener('click', async () => {
        const targetId = btn.getAttribute('data-copy-target')
        const targetEl = targetId ? document.getElementById(targetId) : null
        const textToCopy = targetEl ? targetEl.textContent || '' : ''
        if (!textToCopy) return
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(textToCopy)
          }
          if (labelEl) labelEl.textContent = 'Copied to Clipboard!'
          btn.classList.add('copied')
          setTimeout(() => {
            if (labelEl) labelEl.textContent = defaultLabel
            btn.classList.remove('copied')
          }, 2000)
        } catch {
          if (labelEl) labelEl.textContent = 'Select & Copy'
        }
      })
    })

    const deletionForm = document.getElementById('account-deletion-form')
    if (!deletionForm) return { setMobileNavOpen }

    let selectedScope = 'both'
    const scopeButtons = document.querySelectorAll('[data-deletion-scope]')
    const emailInput = document.getElementById('deletion-email')
    const passwordInput = document.getElementById('deletion-password')
    const reasonInput = document.getElementById('deletion-reason')
    const websiteInput = document.getElementById('deletion-website')
    const errorBanner = document.getElementById('deletion-error-banner')
    const submitBtn = document.getElementById('submit-deletion-btn')
    const submitBtnText = document.getElementById('submit-deletion-btn-text')

    const receiptCard = document.getElementById('deletion-receipt-card')
    const ticketMono = document.getElementById('deletion-ticket-mono')
    const receiptEmail = document.getElementById('deletion-receipt-email')
    const receiptScope = document.getElementById('deletion-receipt-scope')
    const receiptWaitlist = document.getElementById('deletion-receipt-waitlist')
    const receiptStatus = document.getElementById('deletion-receipt-status')
    const receiptNote = document.getElementById('deletion-receipt-note')
    const resetBtn = document.getElementById('reset-deletion-btn')

    const SCOPE_LABELS = {
      both: 'Full VPN Account + Waitlist',
      account: 'VPN Account Only',
      waitlist: 'Waitlist Entry Only',
    }

    scopeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedScope = btn.getAttribute('data-deletion-scope') || 'both'
        scopeButtons.forEach((b) => b.classList.toggle('active', b === btn))
      })
    })

    function showDeletionError(msg) {
      if (!errorBanner) return
      if (!msg) {
        errorBanner.textContent = ''
        errorBanner.classList.remove('visible')
      } else {
        errorBanner.textContent = msg
        errorBanner.classList.add('visible')
      }
    }

    function purgeLocalWaitlistCache(email) {
      try {
        const parsed = JSON.parse(localStorage.getItem(WAITLIST_STORAGE_KEY) || '[]')
        if (Array.isArray(parsed)) {
          const remaining = parsed.filter((item) => item.email !== email)
          localStorage.setItem(WAITLIST_STORAGE_KEY, JSON.stringify(remaining))
        }
      } catch {
        // Ignore local storage errors
      }
    }

    deletionForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      showDeletionError('')

      const email = emailInput ? emailInput.value.trim().toLowerCase() : ''
      const password = passwordInput ? passwordInput.value : ''
      const reason = reasonInput ? reasonInput.value.trim() : ''
      const website = websiteInput ? websiteInput.value.trim() : ''

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showDeletionError('Please enter the valid email address associated with your account.')
        if (emailInput) emailInput.focus()
        return
      }
      if (password && password.length < 10) {
        showDeletionError(
          'Password must be at least 10 characters for immediate erasure, or leave blank for a 72h deletion ticket.',
        )
        if (passwordInput) passwordInput.focus()
        return
      }

      if (submitBtn) submitBtn.disabled = true
      if (submitBtnText) submitBtnText.textContent = 'Submitting Deletion Request…'

      try {
        const payload = {
          email,
          scope: selectedScope,
          reason,
          website,
        }
        if (password) {
          payload.password = password
        }
        const response = await fetch('/api/account-deletion', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        })
        const body = await response.json()

        if (!response.ok || !body.ok) {
          throw new Error(body.error || 'Could not submit deletion request.')
        }

        if (selectedScope === 'waitlist' || selectedScope === 'both') {
          purgeLocalWaitlistCache(email)
        }

        deletionForm.classList.add('form-hidden')
        deletionForm.style.display = 'none'
        if (receiptCard) receiptCard.classList.add('visible')
        if (ticketMono) {
          ticketMono.textContent = `TICKET · ${body.ticketId || 'DEL-VERIFIED'}`
        }
        if (receiptEmail) receiptEmail.textContent = email
        if (receiptScope) {
          receiptScope.textContent = SCOPE_LABELS[selectedScope] || SCOPE_LABELS.both
        }
        if (receiptWaitlist) {
          receiptWaitlist.textContent = body.waitlistRemoved
            ? 'Purged Immediately'
            : 'No Matching Waitlist Record'
        }
        if (receiptStatus) {
          receiptStatus.textContent =
            body.status === 'deleted_immediately' ? 'Erased Immediately' : 'Queued (Max 72h)'
        }
        if (receiptNote) {
          receiptNote.textContent =
            body.status === 'deleted_immediately'
              ? `Account and waitlist data for ${email} erased immediately (Reference ${body.ticketId}).`
              : `Deletion request ${body.ticketId} recorded (${body.storage || 'firestore'}). Save this reference ID.`
        }
      } catch (err) {
        showDeletionError(err?.message || 'Could not submit deletion request.')
      } finally {
        if (submitBtn) submitBtn.disabled = false
        if (submitBtnText) {
          submitBtnText.textContent = 'Request Permanent Data Deletion'
        }
      }
    })

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        if (receiptCard) receiptCard.classList.remove('visible')
        deletionForm.style.display = 'flex'
        deletionForm.classList.remove('form-hidden')
        deletionForm.classList.add('form-entering')
        setTimeout(() => deletionForm.classList.remove('form-entering'), 320)
        deletionForm.reset()
        showDeletionError('')
      })
    }

    return { setMobileNavOpen }
  }

  // =========================================================================
  // Module: src/hooks/useSmoothScrollNavigation.js
  // =========================================================================
  function useSmoothScrollNavigation(options = {}) {
    const siteHeader = document.querySelector('.site-header')
    let activeScrollRaf = null
    let highlightTimer = null

    function prefersReducedMotion() {
      return (
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      )
    }

    function easeInOutCubic(t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
    }

    function getHeaderOffset() {
      if (!siteHeader) return 86
      const rect = siteHeader.getBoundingClientRect()
      return Math.max(72, Math.round(rect.height + 22))
    }

    function smoothScrollToY(targetY, durationMs = 580, onDone = null) {
      if (activeScrollRaf) {
        cancelAnimationFrame(activeScrollRaf)
        activeScrollRaf = null
      }

      const startY = window.scrollY || window.pageYOffset || 0
      const clampedTargetY = Math.max(
        0,
        Math.min(targetY, Math.max(0, document.documentElement.scrollHeight - window.innerHeight)),
      )
      const deltaY = clampedTargetY - startY

      if (Math.abs(deltaY) < 2 || prefersReducedMotion()) {
        window.scrollTo(0, clampedTargetY)
        if (typeof onDone === 'function') onDone()
        return
      }

      const startTime = performance.now()
      function step(now) {
        const elapsed = now - startTime
        const progress = Math.min(Math.max(elapsed / durationMs, 0), 1)
        const eased = easeInOutCubic(progress)
        window.scrollTo(0, Math.round(startY + deltaY * eased))

        if (progress < 1) {
          activeScrollRaf = requestAnimationFrame(step)
        } else {
          activeScrollRaf = null
          if (typeof onDone === 'function') onDone()
        }
      }

      activeScrollRaf = requestAnimationFrame(step)
    }

    function pulseSectionHighlight(targetEl) {
      if (!targetEl) return
      const cardEl =
        targetEl.id === 'waitlist-form' ? targetEl.closest('.waitlist-card') || targetEl : targetEl

      document.querySelectorAll('.section-scroll-highlight').forEach((el) => {
        el.classList.remove('section-scroll-highlight')
      })

      if (highlightTimer) clearTimeout(highlightTimer)
      void cardEl.offsetWidth
      cardEl.classList.add('section-scroll-highlight')
      highlightTimer = setTimeout(() => {
        cardEl.classList.remove('section-scroll-highlight')
      }, 1150)
    }

    function setActiveNavHash(hash) {
      const normalized = hash || ''
      document.querySelectorAll('.header-nav-link, .mobile-nav-link').forEach((link) => {
        const href = link.getAttribute('href') || ''
        if (!href.includes('#')) return
        const linkHash = href.slice(href.indexOf('#'))
        link.classList.toggle('active', Boolean(normalized && linkHash === normalized))
      })

      document.querySelectorAll('.legal-toc-link').forEach((link) => {
        const href = link.getAttribute('href') || ''
        link.classList.toggle('active', Boolean(normalized && href === normalized))
      })
    }

    function extractSamePageHash(href) {
      if (!href) return null
      if (href === '#') return '#'
      if (href.startsWith('#')) return href
      const isHome = window.location.pathname === '/' || window.location.pathname === '/index.html'
      if (isHome && href.startsWith('/#')) {
        return href.slice(1)
      }
      return null
    }

    document.querySelectorAll('a[href*="#"]').forEach((anchor) => {
      anchor.addEventListener('click', (e) => {
        const rawHref = anchor.getAttribute('href') || ''
        const hash = extractSamePageHash(rawHref)
        if (!hash) return

        if (hash === '#') {
          e.preventDefault()
          if (typeof options.closeMobileNav === 'function') {
            options.closeMobileNav()
          }
          smoothScrollToY(0, 520)
          if (window.history && window.history.pushState) {
            window.history.pushState(null, '', window.location.pathname)
          }
          return
        }

        const targetId = hash.slice(1)
        const targetEl = document.getElementById(targetId)
        if (!targetEl) return

        e.preventDefault()
        if (typeof options.closeMobileNav === 'function') {
          options.closeMobileNav()
        }

        const linkLabel = (anchor.textContent || '').trim().toLowerCase()
        if (targetId === 'architecture-explorer' && linkLabel.includes('threat')) {
          const threatTrigger = document.querySelector('[data-tab-trigger="threat-model"]')
          if (threatTrigger) threatTrigger.click()
        }

        const scrollContainer =
          targetId === 'waitlist-form' ? targetEl.closest('.waitlist-card') || targetEl : targetEl
        const rect = scrollContainer.getBoundingClientRect()
        const absoluteTop = (window.scrollY || window.pageYOffset || 0) + rect.top
        const destinationY = Math.max(0, absoluteTop - getHeaderOffset())

        setActiveNavHash(hash)
        if (window.history && window.history.pushState) {
          window.history.pushState(null, '', hash)
        }

        smoothScrollToY(destinationY, 580, () => {
          pulseSectionHighlight(targetEl)
          if (targetId === 'waitlist-form') {
            const emailInput = document.getElementById('waitlist-email')
            if (emailInput && !emailInput.closest('.form-hidden')) {
              emailInput.focus({ preventScroll: true })
            }
          }
        })
      })
    })

    const spyTargets = Array.from(
      document.querySelectorAll(
        '#waitlist-form, #blind-walkthrough, #architecture-explorer, .legal-clause-card[id]',
      ),
    )

    if ('IntersectionObserver' in window && spyTargets.length > 0) {
      const visibleSections = new Map()
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            const id = entry.target.id
            if (!id) return
            if (entry.isIntersecting) {
              visibleSections.set(id, entry.intersectionRatio)
            } else {
              visibleSections.delete(id)
            }
          })

          if (visibleSections.size > 0) {
            let topId = null
            let bestTop = Infinity
            visibleSections.forEach((_, id) => {
              const el = document.getElementById(id)
              if (!el) return
              const dist = Math.abs(el.getBoundingClientRect().top - getHeaderOffset())
              if (dist < bestTop) {
                bestTop = dist
                topId = id
              }
            })
            if (topId) {
              setActiveNavHash(`#${topId}`)
            }
          }
        },
        {
          rootMargin: '-15% 0px -55% 0px',
          threshold: [0, 0.25, 0.5, 0.75, 1],
        },
      )

      spyTargets.forEach((el) => observer.observe(el))
    }

    if (window.location.hash && window.location.hash.length > 1) {
      const initialEl = document.getElementById(window.location.hash.slice(1))
      if (initialEl) {
        setTimeout(() => {
          const rect = initialEl.getBoundingClientRect()
          const destinationY = Math.max(0, (window.scrollY || 0) + rect.top - getHeaderOffset())
          smoothScrollToY(destinationY, 500, () => pulseSectionHighlight(initialEl))
          setActiveNavHash(window.location.hash)
        }, 80)
      }
    }

    return {
      smoothScrollToY,
      pulseSectionHighlight,
    }
  }

  // =========================================================================
  // Module: src/client.js
  // =========================================================================
  function bootWaitlistClient() {
    let simApi = null
    const themeApi = useTheme({
      onThemeChange: () => {
        if (simApi) {
          simApi.updateShurikenColor()
          simApi.drawSpeedHistoryChart()
        }
      },
    })
    simApi = useSimulator({ getTheme: themeApi.getTheme })
    useWaitlistForm({
      getSelectedServer: simApi.getSelectedServer,
      getPlan: simApi.getPlan,
    })
    useBlindWalkthrough()
    useTabs()
    const legalApi = useLegalCompliance()
    useSmoothScrollNavigation({
      closeMobileNav: () => {
        if (legalApi && typeof legalApi.setMobileNavOpen === 'function') {
          legalApi.setMobileNavOpen(false)
        }
      },
    })
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    bootWaitlistClient()
  }
})()
