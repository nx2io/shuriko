export const SQUARE_FLAGS = {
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

export const SERVER_NODES = [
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

export const VPN_PROTOCOLS = [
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

export const LOCAL_NETWORK_OPTIONS = [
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

export const DNS_SERVER_OPTIONS = [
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

export const SPLIT_TUNNEL_MODES = [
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

export const INSTALLED_APPS = [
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

export const SPEC_PILLARS = [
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

export const BLIND_WALKTHROUGH_STEPS = [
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

export const ARCHITECTURE_ZERO_LOG_CARDS = [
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

export const THREAT_MODEL_ROWS = [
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

export const FAQ_ITEMS = [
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
    question: 'What happens when I reach the 2 GB monthly free cap or when my blind token expires?',
    answer:
      'While you have free data remaining (or an active Pro subscription), the client automatically mints and unblinds a fresh blind token in the background to rotate your session seamlessly, and exit nodes purge expired WireGuard peers every 30 seconds. If a Free Tier account reaches its 2 GB monthly hard cap, the tunnel disconnects immediately and prompts you to upgrade to Shuriko Pro for unlimited data—or wait until your 2 GB allowance resets automatically on the 1st of the next UTC month.',
  },
]
