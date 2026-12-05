// SPDX-License-Identifier: AGPL-3.0-only

export interface ExitNode {
    id: string;
    code: string;
    flagSrc: string;
    country: string;
    city: string;
    region: 'Europe' | 'Americas & APAC';
    tag: string;
    pingMs: number;
    load: number;
    freeTier: boolean;
    throughputMbps: number;
    coordinates: [number, number]; // [longitude, latitude]
}

export interface StatCounterItem {
    id: string;
    target: number;
    prefix?: string;
    suffix: string;
    label: string;
    monoNote: string;
}

export interface HandshakeStage {
    id: 'mint' | 'unblind' | 'redeem';
    step: string;
    shortLabel: string;
    title: string;
    actor: string;
    formula: string;
    summary: string;
    visibleToServer: string;
    hiddenFromServer: string;
    tokenBadge: string;
}

export interface TerminalLogLine {
    prefix: string;
    text: string;
    tone: 'cmd' | 'ok' | 'info' | 'muted';
}

export interface ComparisonRow {
    feature: string;
    shuriko: string;
    legacy: string;
}

export interface UseCaseItem {
    number: string;
    title: string;
    summary: string;
    detail: string;
}

export interface ClientPlatform {
    id: 'android' | 'ios' | 'macos' | 'linux' | 'windows';
    name: string;
    tagline: string;
    uiFramework: string;
    tunnelDriver: string;
    packaging: string;
    billing: string;
    command: string;
    commandLabel: string;
    screenName:
        | 'screen-home'
        | 'screen-locations'
        | 'screen-settings'
        | 'screen-auth'
        | 'screen-disclosure';
    screenCaption: string;
}

export interface ThreatModelEntry {
    title: string;
    detail: string;
    tag: string;
}

export interface FaqItem {
    id: string;
    question: string;
    answer: string;
}

export interface LandingInitialState {
    defaultNodeId: string;
    protocol: string;
    freeAllowance: string;
    nodeCount: number;
}

export const EXIT_NODES: ExitNode[] = [
    {
        id: 'ch-zrh-01',
        code: 'CH',
        flagSrc: '/icons/flags/ch.svg',
        country: 'Switzerland',
        city: 'Zurich',
        region: 'Europe',
        tag: 'RAM-Only',
        pingMs: 24,
        load: 18,
        freeTier: true,
        throughputMbps: 384,
        coordinates: [8.5417, 47.3769],
    },
    {
        id: 'se-sto-01',
        code: 'SE',
        flagSrc: '/icons/flags/se.svg',
        country: 'Sweden',
        city: 'Stockholm',
        region: 'Europe',
        tag: 'Core',
        pingMs: 31,
        load: 22,
        freeTier: true,
        throughputMbps: 348,
        coordinates: [18.0686, 59.3293],
    },
    {
        id: 'de-fra-02',
        code: 'DE',
        flagSrc: '/icons/flags/de.svg',
        country: 'Germany',
        city: 'Frankfurt',
        region: 'Europe',
        tag: 'Core',
        pingMs: 19,
        load: 29,
        freeTier: true,
        throughputMbps: 442,
        coordinates: [8.6821, 50.1109],
    },
    {
        id: 'nl-ams-01',
        code: 'NL',
        flagSrc: '/icons/flags/nl.svg',
        country: 'Netherlands',
        city: 'Amsterdam',
        region: 'Europe',
        tag: 'Core',
        pingMs: 22,
        load: 34,
        freeTier: true,
        throughputMbps: 410,
        coordinates: [4.9041, 52.3676],
    },
    {
        id: 'is-rek-01',
        code: 'IS',
        flagSrc: '/icons/flags/is.svg',
        country: 'Iceland',
        city: 'Reykjavik',
        region: 'Europe',
        tag: 'Hardened',
        pingMs: 48,
        load: 14,
        freeTier: false,
        throughputMbps: 526,
        coordinates: [-21.9426, 64.1466],
    },
    {
        id: 'ro-otp-01',
        code: 'RO',
        flagSrc: '/icons/flags/ro.svg',
        country: 'Romania',
        city: 'Bucharest',
        region: 'Europe',
        tag: 'No-Log',
        pingMs: 37,
        load: 26,
        freeTier: false,
        throughputMbps: 468,
        coordinates: [26.1025, 44.4268],
    },
    {
        id: 'gb-lon-01',
        code: 'GB',
        flagSrc: '/icons/flags/gb.svg',
        country: 'United Kingdom',
        city: 'London',
        region: 'Europe',
        tag: 'Docklands',
        pingMs: 27,
        load: 32,
        freeTier: false,
        throughputMbps: 480,
        coordinates: [-0.1276, 51.5072],
    },
    {
        id: 'us-nyc-01',
        code: 'US',
        flagSrc: '/icons/flags/us.svg',
        country: 'United States',
        city: 'New York',
        region: 'Americas & APAC',
        tag: 'Core',
        pingMs: 64,
        load: 45,
        freeTier: true,
        throughputMbps: 395,
        coordinates: [-74.006, 40.7128],
    },
    {
        id: 'sg-sin-01',
        code: 'SG',
        flagSrc: '/icons/flags/sg.svg',
        country: 'Singapore',
        city: 'Jurong',
        region: 'Americas & APAC',
        tag: 'APAC Edge',
        pingMs: 76,
        load: 38,
        freeTier: false,
        throughputMbps: 554,
        coordinates: [103.8198, 1.3521],
    },
    {
        id: 'jp-tyo-01',
        code: 'JP',
        flagSrc: '/icons/flags/jp.svg',
        country: 'Japan',
        city: 'Tokyo',
        region: 'Americas & APAC',
        tag: '10Gbps',
        pingMs: 89,
        load: 41,
        freeTier: false,
        throughputMbps: 612,
        coordinates: [139.6917, 35.6895],
    },
];

export const STATS_ITEMS: StatCounterItem[] = [
    {
        id: 'rfc',
        prefix: 'RFC ',
        target: 9474,
        suffix: '',
        label: 'Blind RSA Standard',
        monoNote: 'RSAPBSSA-SHA384-PSS',
    },
    {
        id: 'disk',
        target: 0,
        suffix: ' B',
        label: 'Exit Relay Disk Logs',
        monoNote: 'Volatile RAM peers',
    },
    {
        id: 'free',
        target: 2,
        suffix: ' GB/mo',
        label: 'Ad-Free Free Tier',
        monoNote: 'ADS_ENABLED=false',
    },
    {
        id: 'evict',
        target: 30,
        suffix: 's',
        label: 'RAM Peer Eviction',
        monoNote: 'Auto garbage sweep',
    },
    {
        id: 'regions',
        target: 10,
        suffix: ' Regions',
        label: 'Global Exit Relays',
        monoNote: 'Local Unbound DNS',
    },
    {
        id: 'platforms',
        target: 5,
        suffix: ' OSes',
        label: 'Native Apps',
        monoNote: 'AGPL-3.0-only',
    },
];

export const HANDSHAKE_STAGES: HandshakeStage[] = [
    {
        id: 'mint',
        step: '01',
        shortLabel: 'Blind & Sign',
        title: 'Control Plane Signs a Blinded Integer',
        actor: 'Control API · POST /v1/tokens/sign',
        formula: "blinded = H(token || info) · r^e mod N  ──►  sig' = blinded^d mod N",
        summary:
            'Your device generates a random 32-byte token in RAM and blinds it with an ephemeral 4096-bit secret r. The control plane verifies your Free or Pro entitlement inside a quantized 6-hour UTC slot (21600s) and signs without seeing your token.',
        visibleToServer: 'Account entitlement + opaque blinded integer',
        hiddenFromServer: 'Raw token, future exit region, and WireGuard® key',
        tokenBadge: 'BLINDED · 0x71e0…3b9a',
    },
    {
        id: 'unblind',
        step: '02',
        shortLabel: 'Unblind in RAM',
        title: 'Blinding Factor Scrubbed Offline in Memory',
        actor: 'Client Device RAM · 0 Network Packets',
        formula: "sig = sig' · r⁻¹ mod N  ≡  H(token || info)^d mod N",
        summary:
            'Inside device memory, Shuriko divides out r⁻¹ mod N and zeroes r immediately. By RSA multiplicative homomorphism, you hold a valid RSAPBSSA-SHA384-PSS signature that cannot be linked back to Step 01.',
        visibleToServer: 'Nothing — executes 100% offline in client RAM',
        hiddenFromServer: 'Blinding secret r zeroed; identity trail severed',
        tokenBadge: 'UNBLINDED · r ZEROED',
    },
    {
        id: 'redeem',
        step: '03',
        shortLabel: 'RAM Relay Tunnel',
        title: 'Exit Relay Verifies Public Key & Mounts Peer',
        actor: 'Exit Node · POST /v1/session (RAM-Only)',
        formula: 'Verify_PK(token, info, sig) == VALID  ──►  wg set wg0 peer <x25519_pub>',
        summary:
            'Your client sends the unblinded token and a fresh X25519 public key directly to the exit relay. Holding only TOKEN_PUBLIC_KEY_PEM—no Firestore, no Redis—the node verifies the math and opens your tunnel in RAM.',
        visibleToServer: 'Valid signature, 6h slot expiry & ephemeral X25519 key',
        hiddenFromServer: 'User ID, email, Google Sub & payment records',
        tokenBadge: 'VERIFIED · wg0 ACTIVE',
    },
];

export const BOOT_GUARD_LINES: TerminalLogLine[] = [
    { prefix: '$', text: 'bun run backend/node-agent/src/index.ts', tone: 'cmd' },
    { prefix: '[boot]', text: 'Checking isolated node-agent environment...', tone: 'info' },
    {
        prefix: '[guard]',
        text: 'Refusing REDIS_URL, FIRESTORE, FIREBASE, TOKEN_SIGNING_KEY_PEM -> clean',
        tone: 'ok',
    },
    {
        prefix: '[crypto]',
        text: 'Loaded TOKEN_PUBLIC_KEY_PEM (RSAPBSSA-SHA384-PSS verify-only)',
        tone: 'ok',
    },
    {
        prefix: '[wg0]',
        text: 'Mounted volatile RAM peer table · eviction sweep = 30s',
        tone: 'info',
    },
    {
        prefix: '[dns]',
        text: 'Unbound bound to 10.66.0.1 · logfile: "" · use-syslog: no',
        tone: 'muted',
    },
];

export const COMPARISON_ROWS: ComparisonRow[] = [
    {
        feature: 'Account-to-Session Unlinkability',
        shuriko: 'IETF RFC 9474 blind RSA signatures sever the database link',
        legacy: 'Policy-only promise; central DB can correlate accounts to peers',
    },
    {
        feature: 'Exit Node Credential Isolation',
        shuriko: 'Aborts startup if Redis, Firestore, or signing keys exist in env',
        legacy: 'Exit servers commonly query central auth or billing services',
    },
    {
        feature: 'Free Tier Experience',
        shuriko: '2 GB / month with zero ads & zero ad SDKs (ADS_ENABLED=false)',
        legacy: 'Ad-supported, throttled, or bundles third-party ad trackers',
    },
    {
        feature: 'DNS Privacy Inside Tunnel',
        shuriko: 'Local Unbound recursive DNS on node (logfile: "", no syslog)',
        legacy: 'Often forwarded to external resolvers or logged upstream',
    },
    {
        feature: 'Anonymous Guest Access',
        shuriko: 'Connect in Guest mode with zero email address required',
        legacy: 'Requires email registration or payment method up front',
    },
    {
        feature: 'Source Code & Self-Hosting',
        shuriko: '100% AGPL-3.0-only across backend, token codec, and 5 clients',
        legacy: 'Closed-source server binaries or partial client-only repos',
    },
];

export const USE_CASES: UseCaseItem[] = [
    {
        number: '01',
        title: 'Public Wi-Fi & Roaming',
        summary: 'One-tap kernel WireGuard® shield on untrusted networks.',
        detail: 'ChaCha20-Poly1305 encryption plus strict TUN Kill Switch blocks outside-tunnel packet leaks at airports, hotels, and cafes.',
    },
    {
        number: '02',
        title: 'Ad-Free Daily Browsing',
        summary: '2 GB/month free without pop-ups or ad trackers.',
        detail: 'Ships with ADS_ENABLED=false and opt-in-only diagnostics. Start immediately in Guest mode without handing over an email.',
    },
    {
        number: '03',
        title: 'Per-App Split Routing',
        summary: 'Route sensitive apps through the tunnel while keeping LAN local.',
        detail: 'Include or exclude individual apps, toggle RFC1918 LAN reachability for printers and NAS, and pick your preferred DNS.',
    },
    {
        number: '04',
        title: 'Audit & Self-Host',
        summary: 'Run your own Bun control plane and RAM-only exit relays.',
        detail: 'Every line of backend/api, backend/node-agent, packages/token, and clients/ is open under AGPL-3.0-only with Docker & systemd guides.',
    },
];

export const CLIENT_PLATFORMS: ClientPlatform[] = [
    {
        id: 'android',
        name: 'Android',
        tagline: 'Jetpack Compose + VpnService kernel-grade WireGuard® tunnel',
        uiFramework: 'Jetpack Compose (Sumi-e & Washi)',
        tunnelDriver: 'WgTunnel (com.wireguard.android:tunnel + VpnService)',
        packaging: 'Google Play App Bundle (.aab) & signed APK',
        billing: 'Google Play (RevenueCat) & Stripe',
        command: 'bun run app:bundle:prod',
        commandLabel: 'Build production Android bundle',
        screenName: 'screen-home',
        screenCaption: 'Android HomeScreen · Ensō dial & live throughput',
    },
    {
        id: 'ios',
        name: 'iOS',
        tagline: 'Native SwiftUI app with NetworkExtension PacketTunnelProvider',
        uiFramework: 'Native SwiftUI',
        tunnelDriver: 'NEPacketTunnelProvider + NETunnelProviderManager',
        packaging: 'Xcode Archive / App Store Connect',
        billing: 'Apple App Store & Stripe Checkout',
        command: 'open clients/ios/ShurikoVpnIos',
        commandLabel: 'Open native SwiftUI Xcode project',
        screenName: 'screen-auth',
        screenCaption: 'Blind-Signature Auth & Instant Guest Mode',
    },
    {
        id: 'macos',
        name: 'macOS',
        tagline: 'Compose Multiplatform desktop app with wg-quick integration',
        uiFramework: 'Compose Multiplatform Desktop',
        tunnelDriver: 'DesktopWgCliDriver (wg-quick + osascript elevation)',
        packaging: 'Native .dmg disk image',
        billing: 'Stripe Checkout / RevenueCat Web',
        command: 'bun run desktop:package:dmg',
        commandLabel: 'Package macOS DMG installer',
        screenName: 'screen-locations',
        screenCaption: '10 Global Exit Relays with load & latency probes',
    },
    {
        id: 'linux',
        name: 'Linux',
        tagline: 'Compose Multiplatform desktop app with 0600 shredded WireGuard configs',
        uiFramework: 'Compose Multiplatform Desktop',
        tunnelDriver: 'DesktopWgCliDriver (pkexec wg-quick up/down + wg show)',
        packaging: 'AppImage, .deb & .rpm installers',
        billing: 'Stripe Checkout / RevenueCat Web',
        command: 'bun run desktop:package:appimage',
        commandLabel: 'Package Linux AppImage',
        screenName: 'screen-settings',
        screenCaption: 'Kill Switch, LAN access & split-tunnel controls',
    },
    {
        id: 'windows',
        name: 'Windows',
        tagline: 'Compose Multiplatform desktop app driving native WireGuard tunnel service',
        uiFramework: 'Compose Multiplatform Desktop',
        tunnelDriver: 'DesktopWgCliDriver (wireguard.exe /installtunnelservice)',
        packaging: '.exe & .msi Windows installers',
        billing: 'Stripe Checkout / RevenueCat Web',
        command: 'bun run desktop:package:msi',
        commandLabel: 'Package Windows MSI installer',
        screenName: 'screen-disclosure',
        screenCaption: 'Explicit VPN Service & Zero-Log disclosure',
    },
];

export const THREAT_MODEL_PROTECTED: ThreatModelEntry[] = [
    {
        title: 'Cryptographic Unlinkability of Token Contents',
        detail: 'During POST /v1/tokens/sign, the control plane signs a blinded message with coarse public metadata and never sees your random secret or unblinded token.',
        tag: 'RFC 9474',
    },
    {
        title: 'Coarse 6-Hour UTC Slot Quantization',
        detail: 'Token expiry is quantized to fixed UTC windows (TOKEN_EXP_SLOT_SECONDS = 21600) so tokens minted in the same slot share identical public info bytes.',
        tag: '21600s SLOT',
    },
    {
        title: 'Strict Exit-Node Credential Isolation',
        detail: 'Exit nodes refuse to boot if Firestore, Redis, Firebase, or signing-key env vars exist, storing WireGuard® peers and tombstones in RAM only.',
        tag: 'RAM-ONLY',
    },
    {
        title: 'Per-Node Replay & Key-Binding Protection',
        detail: 'Redeemed tokens bind SHA-256(prepared) to one Curve25519 key in memory until expiresAt, blocking replay on that node even after eviction.',
        tag: 'ANTI-REPLAY',
    },
];

export const THREAT_MODEL_LIMITS: ThreatModelEntry[] = [
    {
        title: 'Same-IP Timing Correlation & Colluding Hosts',
        detail: 'Calling /v1/tokens/sign and /v1/session from the same IP right away—or colluding control/exit operators—cannot be prevented by blind signatures alone.',
        tag: 'CORRELATION',
    },
    {
        title: 'Small (tier, kid, slot) Cohorts & Upstream Logs',
        detail: 'Low-traffic windows or fresh key rotations shrink the cohort sharing a slot; upstream reverse proxies or ISPs outside app stdout suppression may log IPs.',
        tag: 'METADATA',
    },
    {
        title: 'Per-Node In-Memory Double-Spend Scope',
        detail: 'Exit nodes do not share spent-token state across nodes and wipe RAM on reboot, so a valid token could be redeemed on separate nodes before expiresAt.',
        tag: 'PER-NODE',
    },
    {
        title: 'No Remote Attestation or Third-Party Audit Yet',
        detail: 'Publishing source code does not prove what a remote server runs without hardware attestation, and no independent third-party audit has been performed yet.',
        tag: 'DISCLOSURE',
    },
];

export const FAQ_ITEMS: FaqItem[] = [
    {
        id: 'faq-blind',
        question: 'How does Shuriko verify my plan without linking my identity to my traffic?',
        answer: 'Your client blinds a random 32-byte token locally and sends only the blinded integer to the Bun control plane. The API verifies your entitlement inside a quantized 6-hour UTC slot and signs it without seeing the token. Your device unblinds the signature in RAM and presents it directly to a RAM-only exit relay that has no user database.',
    },
    {
        id: 'faq-free',
        question: 'Is the 2 GB/month Free Tier genuinely ad-free?',
        answer: 'Yes. Shuriko ships with ADS_ENABLED=false and zero third-party advertising SDKs. Free accounts receive 2 GB/month resetting on the 1st of each UTC month across 5 Free Tier exit regions, with Guest mode available without an email address.',
    },
    {
        id: 'faq-pro',
        question: 'What does Shuriko Pro unlock and how does billing work?',
        answer: 'Shuriko Pro removes the 2 GB monthly cap, unlocks all 10 global exit locations (including Iceland, Romania, London, Singapore, and Tokyo), and enables rolling 24-hour blind tokens. Subscribe Monthly or at a discounted Yearly rate via Google Play (RevenueCat), Apple App Store, or Stripe.',
    },
    {
        id: 'faq-ram',
        question: 'What happens if an exit node is rebooted or physically inspected?',
        answer: 'Exit nodes run backend/node-agent with no Firestore or Redis client and hold active WireGuard® peers and spent-token tombstones strictly in volatile process RAM. Local Unbound DNS runs with logfile: "" and use-syslog: no, and expired peers are evicted every 30 seconds.',
    },
    {
        id: 'faq-limits',
        question: 'What do blind signatures NOT protect against?',
        answer: 'As documented in docs/THREAT_MODEL.md, blind signatures do not prevent same-IP timing correlation between signing and connecting, colluding or co-hosted servers, small cohorts in low-traffic slots, upstream ISP/proxy logs, or payment-provider billing records. No independent third-party security review has been performed yet.',
    },
    {
        id: 'faq-agpl',
        question: 'Can I audit the cryptography or self-host the stack?',
        answer: 'Yes. The entire repository—Bun/Elysia control plane, node-agent, packages/token RFC 9474 implementation, Kotlin/Swift clients, and Docker/systemd deployment scripts—is licensed under AGPL-3.0-only.',
    },
];

export const INITIAL_LANDING_STATE: LandingInitialState = {
    defaultNodeId: 'ch-zrh-01',
    protocol: 'RSAPBSSA-SHA384-PSS-Randomized (RFC 9474)',
    freeAllowance: '2 GB / month',
    nodeCount: EXIT_NODES.length,
};
