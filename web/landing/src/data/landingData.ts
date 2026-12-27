// SPDX-License-Identifier: AGPL-3.0-only

export interface ExitNode {
    id: string;
    code: string;
    country: string;
    city: string;
    region: 'Europe' | 'Americas & APAC';
    pingMs: number;
    load: number;
    freeTier: boolean;
    coordinates: [number, number]; // [longitude, latitude]
}

export interface TrustPill {
    label: string;
    href: string;
    detail: string;
}

export interface StatCounterItem {
    id: string;
    prefix?: string;
    target: number;
    suffix: string;
    label: string;
    subNote: string;
}

export interface PrivacyStage {
    id: 'verify' | 'unlink' | 'connect';
    step: string;
    shortLabel: string;
    title: string;
    actor: string;
    summary: string;
    visibleToServer: string;
    hiddenFromServer: string;
    statusBadge: string;
}

export interface PlanModeSpec {
    id: 'free' | 'pro';
    label: string;
    shortLabel: string;
    badge: string;
    headline: string;
    summary: string;
    specs: { label: string; value: string }[];
    bestFor: string;
}

export interface SplitTunnelApp {
    id: string;
    name: string;
    defaultRouted: boolean;
}

export interface ComparisonRow {
    feature: string;
    shuriko: string;
    freeAdVpn: string;
    legacyPaidVpn: string;
}

export interface UseCaseItem {
    id: string;
    number: string;
    persona: string;
    title: string;
    summary: string;
    detail: string;
    metric: string;
    metricLabel: string;
    highlightLabel: string;
    highlightValue: string;
}

export interface ClientPlatform {
    id: 'android' | 'ios' | 'macos' | 'linux' | 'windows';
    name: string;
    requirements: string;
    protocols: string;
    version: string;
    fileSize: string;
    primaryCta: string;
    setupSteps: [string, string, string];
}

export interface ThreatModelEntry {
    title: string;
    detail: string;
}

export interface FaqItem {
    id: string;
    category: 'privacy' | 'plans' | 'apps';
    question: string;
    answer: string;
}

export interface LandingPlanOffer {
    id: string;
    packageId?: string;
    interval: 'month' | 'year';
    unitAmount: number;
    currency: string;
    formattedPrice: string;
    equivalentMonthlyFormatted?: string;
    introUnitAmount?: number;
    introFormattedPrice?: string;
    introPeriodDuration?: string;
    introCycleCount?: number;
    introDiscountPercent?: number;
    trialPeriodDuration?: string;
}

export interface LandingPricingData {
    available: boolean;
    plans: LandingPlanOffer[];
    discountPercent: number | null;
    freeMonthlyQuotaBytes?: number;
}

export interface LandingInitialState {
    defaultNodeId: string;
    protocol: string;
    freeAllowance: string;
    nodeCount: number;
    availableDownloads?: Partial<Record<ClientPlatform['id'], boolean>>;
    releases?: import('../releaseCatalog.ts').ReleaseCatalogView;
    pricing?: LandingPricingData;
}

export function detectClientPlatform(): ClientPlatform['id'] | null {
    if (typeof navigator === 'undefined') return null;
    const ua = navigator.userAgent.toLowerCase();
    const platform = (navigator.platform || '').toLowerCase();

    if (/iphone|ipad|ipod/.test(ua) || (platform === 'macintel' && navigator.maxTouchPoints > 1)) {
        return 'ios';
    }
    if (/android/.test(ua)) return 'android';
    if (/mac/.test(platform) || /mac os x|macintosh/.test(ua)) return 'macos';
    if (/win/.test(platform) || /windows/.test(ua)) return 'windows';
    if (/linux|x11/.test(platform) || /linux/.test(ua)) return 'linux';
    return null;
}

export const EXIT_NODES: ExitNode[] = [
    {
        id: 'germany-frankfurt-node-01',
        code: 'DE',
        country: 'Germany',
        city: 'Frankfurt',
        region: 'Europe',
        pingMs: 19,
        load: 29,
        freeTier: true,
        coordinates: [8.6821, 50.1109],
    },
    {
        id: 'india-mumbai-node-01',
        code: 'IN',
        country: 'India',
        city: 'Mumbai',
        region: 'Americas & APAC',
        pingMs: 74,
        load: 28,
        freeTier: true,
        coordinates: [72.8777, 19.076],
    },
    {
        id: 'sweden-stockholm-node-01',
        code: 'SE',
        country: 'Sweden',
        city: 'Stockholm',
        region: 'Europe',
        pingMs: 31,
        load: 22,
        freeTier: true,
        coordinates: [18.0686, 59.3293],
    },
    {
        id: 'uk-london-node-01',
        code: 'GB',
        country: 'United Kingdom',
        city: 'London',
        region: 'Europe',
        pingMs: 27,
        load: 32,
        freeTier: true,
        coordinates: [-0.1276, 51.5072],
    },
    {
        id: 'us-virginia-node-01',
        code: 'US',
        country: 'United States',
        city: 'Virginia',
        region: 'Americas & APAC',
        pingMs: 62,
        load: 38,
        freeTier: true,
        coordinates: [-77.4874, 39.0438],
    },
    {
        id: 'hongkong-node-01',
        code: 'HK',
        country: 'Hong Kong',
        city: 'Hong Kong',
        region: 'Americas & APAC',
        pingMs: 84,
        load: 31,
        freeTier: true,
        coordinates: [114.1694, 22.3193],
    },
    {
        id: 'japan-tokyo-node-01',
        code: 'JP',
        country: 'Japan',
        city: 'Tokyo',
        region: 'Americas & APAC',
        pingMs: 89,
        load: 41,
        freeTier: true,
        coordinates: [139.6917, 35.6895],
    },
    {
        id: 'netherlands-amsterdam-node-01',
        code: 'NL',
        country: 'Netherlands',
        city: 'Amsterdam',
        region: 'Europe',
        pingMs: 22,
        load: 20,
        freeTier: true,
        coordinates: [4.8952, 52.3676],
    },
    {
        id: 'singapore-node-01',
        code: 'SG',
        country: 'Singapore',
        city: 'Singapore',
        region: 'Americas & APAC',
        pingMs: 76,
        load: 35,
        freeTier: true,
        coordinates: [103.8198, 1.3521],
    },
    {
        id: 'southkorea-seoul-node-01',
        code: 'KR',
        country: 'South Korea',
        city: 'Seoul',
        region: 'Americas & APAC',
        pingMs: 82,
        load: 24,
        freeTier: true,
        coordinates: [126.9924, 37.5665],
    },
    {
        id: 'australia-sydney-node-01',
        code: 'AU',
        country: 'Australia',
        city: 'Sydney',
        region: 'Americas & APAC',
        pingMs: 118,
        load: 19,
        freeTier: true,
        coordinates: [151.2093, -33.8688],
    },
    {
        id: 'brazil-saopaulo-node-01',
        code: 'BR',
        country: 'Brazil',
        city: 'São Paulo',
        region: 'Americas & APAC',
        pingMs: 112,
        load: 27,
        freeTier: true,
        coordinates: [-46.6333, -23.5505],
    },
    {
        id: 'canada-montreal-node-01',
        code: 'CA',
        country: 'Canada',
        city: 'Montreal',
        region: 'Americas & APAC',
        pingMs: 68,
        load: 24,
        freeTier: true,
        coordinates: [-73.5673, 45.5017],
    },
    {
        id: 'switzerland-zurich-node-01',
        code: 'CH',
        country: 'Switzerland',
        city: 'Zurich',
        region: 'Europe',
        pingMs: 24,
        load: 18,
        freeTier: true,
        coordinates: [8.5417, 47.3769],
    },
    {
        id: 'romania-bucharest-node-01',
        code: 'RO',
        country: 'Romania',
        city: 'Bucharest',
        region: 'Europe',
        pingMs: 30,
        load: 0,
        freeTier: true,
        coordinates: [26.1025, 44.4268],
    },
];

export const TRUST_PILLS: TrustPill[] = [
    {
        label: 'Blind-Token Privacy',
        href: '#privacy',
        detail: 'VPN servers never get your account',
    },
    { label: 'RAM-Only Servers', href: '#features', detail: 'Zero disk logs' },
    { label: 'Zero Ads or Trackers', href: '#features', detail: 'Clean Free plan' },
    { label: 'Honest Protections', href: '#security', detail: 'Clear security limits' },
    { label: 'Open-Source Apps', href: '#faq', detail: 'Publicly inspectable' },
];

export const STATS_ITEMS: StatCounterItem[] = [
    {
        id: 'logs',
        target: 0,
        suffix: '',
        label: 'Activity Logs Stored',
        subNote: 'Diskless RAM-only servers',
    },
    {
        id: 'free',
        target: 5,
        suffix: ' GB/mo',
        label: 'Ad-Free Free Plan',
        subNote: 'No credit card needed',
    },
    {
        id: 'regions',
        target: 15,
        suffix: '',
        label: 'Global Server Regions',
        subNote: '15 Free',
    },
    {
        id: 'platforms',
        target: 5,
        suffix: '',
        label: 'Native Platforms',
        subNote: 'Android, iOS, Mac, Win, Linux',
    },
    {
        id: 'cleanup',
        target: 30,
        suffix: 's',
        label: 'Automatic Session Cleanup',
        subNote: 'Expired keys wiped from RAM',
    },
    {
        id: 'guarantee',
        target: 30,
        suffix: '-Day',
        label: 'Money-Back Guarantee',
        subNote: 'Risk-free Pro refund window',
    },
];

export const PRIVACY_STAGES: PrivacyStage[] = [
    {
        id: 'verify',
        step: '01',
        shortLabel: 'Verify Plan',
        title: 'Confirm Your Free or Pro Access Without Revealing a Pass',
        actor: 'Account Check, Sealed Pass Issued',
        summary:
            'Your device creates a private connection pass locally and seals it before sending it out. Shuriko checks that your Free or Pro plan is active and signs the sealed pass without ever seeing what is inside.',
        visibleToServer: 'Active Free or Pro plan status and a sealed, unreadable pass',
        hiddenFromServer: 'Your actual connection pass, chosen server city, and browsing keys',
        statusBadge: 'STEP 01: PLAN VERIFIED',
    },
    {
        id: 'unlink',
        step: '02',
        shortLabel: 'Unlink Locally',
        title: 'Your Device Unseals the Pass Offline',
        actor: 'On Your Device, Zero Network Requests',
        summary:
            'Right inside your app memory, Shuriko removes the temporary seal and deletes it forever. You now hold a valid pass that the account server never saw and cannot recognize.',
        visibleToServer: 'Nothing. Everything happens offline on your phone or computer.',
        hiddenFromServer: 'The unsealed pass, which the account server never sees',
        statusBadge: 'STEP 02: PASS UNSEALED',
    },
    {
        id: 'connect',
        step: '03',
        shortLabel: 'RAM-Only Tunnel',
        title: 'Connect Directly to a Diskless Server That Knows No Users',
        actor: 'VPN Server, Volatile Memory Only',
        summary:
            'Your app hands the unlinked pass and a fresh encryption key directly to the VPN location you picked. That server has no user database at all. It checks the cryptographic stamp, opens your WireGuard® tunnel in memory, and forgets everything on disconnect.',
        visibleToServer: 'Valid access stamp and temporary encryption key for this session',
        hiddenFromServer: 'Your name, email, account ID, and billing details',
        statusBadge: 'STEP 03: PRIVATE TUNNEL ACTIVE',
    },
];

export const PLAN_MODE_SPECS: PlanModeSpec[] = [
    {
        id: 'free',
        label: 'Free Plan, Forever Ad-Free',
        shortLabel: 'Free Plan',
        badge: 'NO EMAIL REQUIRED',
        headline: 'Full blind-token privacy and WireGuard® speed at zero cost',
        summary:
            'Our Free plan uses the exact same encryption, private DNS, and blind-token design as Shuriko Pro, with zero ads, zero tracking SDKs, and no credit card required.',
        specs: [
            { label: 'Privacy Architecture', value: 'Blind Tokens (RFC 9474)' },
            { label: 'VPN Encryption', value: 'Modern WireGuard®' },
            { label: 'Server Locations', value: '15 Core Free Regions' },
            { label: 'Monthly Data', value: '5 GB/month, ad-free' },
        ],
        bestFor:
            'Protecting public Wi-Fi logins, banking on the go, and trying Shuriko privately without creating an account.',
    },
    {
        id: 'pro',
        label: 'Pro Plan, Unlimited Bandwidth',
        shortLabel: 'Pro Plan',
        badge: '30-DAY GUARANTEE',
        headline: 'Unlimited data on the same 15 locations',
        summary:
            'Shuriko Pro removes the monthly data cap and covers up to 5 devices. The locations stay the same as Free: Frankfurt, Mumbai, Stockholm, London, Virginia, Hong Kong, Tokyo, Amsterdam, Singapore, Seoul, Sydney, São Paulo, Montreal, Zurich, and Bucharest.',
        specs: [
            { label: 'Privacy Architecture', value: 'Blind Tokens (RFC 9474)' },
            { label: 'Connected Devices', value: 'Up to 5 Devices' },
            { label: 'Server Locations', value: 'All 15 Global Regions' },
            { label: 'Monthly Data', value: 'Unlimited, Priority Speed' },
        ],
        bestFor:
            'All-day encrypted browsing, streaming, remote work, and multi-device protection across phones and desktops.',
    },
];

export const SPLIT_TUNNEL_APPS: SplitTunnelApp[] = [
    { id: 'signal', name: 'Messages', defaultRouted: true },
    { id: 'browser', name: 'Web browser', defaultRouted: true },
    { id: 'banking', name: 'Banking app', defaultRouted: false },
    { id: 'printer', name: 'Home printer', defaultRouted: false },
];

export interface ProtocolSpec {
    id: 'auto' | 'wireguard' | 'hysteria2' | 'vless';
    name: string;
    transport: string;
    bestFor: string;
    detail: string;
}

export const PROTOCOL_SPECS: ProtocolSpec[] = [
    {
        id: 'auto',
        name: 'Auto Fallback',
        transport: 'WireGuard®, Hysteria 2, then VLESS',
        bestFor: 'Everyday travel across home Wi-Fi, 5G, hotels, and restrictive public networks',
        detail: 'Caches the fastest working protocol per network in local memory only (never transmitted or logged).',
    },
    {
        id: 'wireguard',
        name: 'WireGuard®',
        transport: 'UDP 51820, ChaCha20-Poly1305',
        bestFor: 'Unrestricted home broadband, mobile data, and low-latency daily browsing',
        detail: 'Mints a fresh ephemeral keypair per connection pass so no fixed device key is reused across reconnects.',
    },
    {
        id: 'hysteria2',
        name: 'Hysteria 2',
        transport: 'QUIC over UDP 443, TLS 1.3',
        bestFor:
            'Weak mobile signal, crowded airport Wi-Fi, and networks that throttle standard VPN ports',
        detail: 'Uses ephemeral per-session credentials held strictly in exit-node RAM with zero access logging.',
    },
    {
        id: 'vless',
        name: 'VLESS / REALITY',
        transport: 'TCP 443, TLS 1.3',
        bestFor: 'Restrictive firewalls and networks where all UDP traffic is filtered out',
        detail: 'Authorizes each session with an ephemeral one-time UUID verified strictly in volatile RAM.',
    },
];

export const COMPARISON_ROWS: ComparisonRow[] = [
    {
        feature: 'Account and browsing',
        shuriko: 'Blind passes keep your account and your connection apart',
        freeAdVpn: 'Account or device ID tied to active sessions',
        legacyPaidVpn: 'A policy promise. The billing server can map accounts',
    },
    {
        feature: 'Networks that block VPNs',
        shuriko:
            'WireGuard®, Hysteria 2, and VLESS/REALITY on Android and iOS, with automatic fallback after 3 seconds. Desktop is WireGuard® only for now',
        freeAdVpn: 'One older protocol that hotel or campus Wi-Fi can block',
        legacyPaidVpn: 'Harder-to-block protocols often cost extra or are proprietary',
    },
    {
        feature: 'Leaks when switching servers',
        shuriko:
            'The new tunnel is up before the old one closes, and the Kill Switch covers mobile and desktop',
        freeAdVpn: 'Brief unencrypted drops when switching servers or roaming networks',
        legacyPaidVpn: 'Inconsistent kill switch behavior across operating systems',
    },
    {
        feature: 'What servers store',
        shuriko: 'RAM-only servers with no user database',
        freeAdVpn: 'Servers often report traffic to ad and analytics systems',
        legacyPaidVpn: 'Frequently query central account APIs during connect',
    },
    {
        feature: 'Free plan',
        shuriko: '5 GB a month, no ads, no trackers, and Guest Mode',
        freeAdVpn: 'Intrusive pop-up ads, speed throttling, or data harvesting',
        legacyPaidVpn: 'No free plan, or requires credit card for a short trial',
    },
    {
        feature: 'Who is behind it',
        shuriko: 'A small independent team, open-source apps, and published limits',
        freeAdVpn: 'Closed-source apps and opaque data sharing practices',
        legacyPaidVpn: 'Investor-owned conglomerates with steep renewal price hikes',
    },
];

export const USE_CASES: UseCaseItem[] = [
    {
        id: 'wifi',
        number: '01',
        persona: 'Travel & Cafes',
        title: 'Public Wi-Fi Protection',
        summary: 'Lock down airport, hotel, and cafe networks in one tap.',
        detail: 'Fast WireGuard® encryption and an automatic Kill Switch prevent your passwords, emails, and banking logins from leaking if untrusted Wi-Fi drops.',
        metric: '1-Tap',
        metricLabel: 'Instant Shield',
        highlightLabel: 'Leak Defense',
        highlightValue: 'Always-On Kill Switch',
    },
    {
        id: 'daily',
        number: '02',
        persona: 'Everyday Privacy',
        title: 'Ad-Free Daily Browsing',
        summary: '5 GB/month free with zero trackers and no credit card.',
        detail: 'Start immediately in Guest Mode without giving away an email address. Browse without ISP profiling, banner ads, or hidden analytics.',
        metric: '0 Ads',
        metricLabel: 'Zero Trackers',
        highlightLabel: 'Guest Access',
        highlightValue: 'No Email Required',
    },
    {
        id: 'split',
        number: '03',
        persona: 'Smart Routing',
        title: 'Flexible Split Tunneling',
        summary: 'Protect sensitive apps while keeping local devices reachable.',
        detail: 'Choose exactly which apps use the VPN and keep direct access to home printers, smart speakers, and local banking apps whenever you need.',
        metric: 'Per-App',
        metricLabel: 'Custom Routing',
        highlightLabel: 'Local Devices',
        highlightValue: 'LAN Access Toggle',
    },
    {
        id: 'open',
        number: '04',
        persona: 'Open Verification',
        title: 'Open-Source Transparency',
        summary: 'Privacy claims you can verify, not just marketing promises.',
        detail: 'Every Shuriko mobile and desktop app is publicly inspectable open-source software, backed by a plain-English explanation of what our privacy design covers.',
        metric: '100%',
        metricLabel: 'Open-Source Apps',
        highlightLabel: 'Public License',
        highlightValue: 'AGPL-3.0 Verified',
    },
];

const DESKTOP_PROTOCOLS =
    'WireGuard® only for now. VLESS + REALITY and Hysteria 2 come in a later version.';

export const CLIENT_PLATFORMS: ClientPlatform[] = [
    {
        id: 'android',
        name: 'Android',
        requirements: 'Android 9.0 or newer, ARM64 and x86_64',
        protocols: 'WireGuard®, Hysteria 2, and VLESS/REALITY',
        version: 'v2.0.0',
        fileSize: '18.4 MB',
        primaryCta: 'Get Shuriko for Android',
        setupSteps: [
            'Install Shuriko from Google Play or open the signed APK installer.',
            'Launch the app and tap Continue in Guest Mode, or sign in to Pro.',
            'Choose any Free or Pro location and tap Connect to shield your device.',
        ],
    },
    {
        id: 'ios',
        name: 'iOS',
        requirements: 'iOS / iPadOS 16.0 or newer',
        protocols: 'WireGuard®, Hysteria 2, and VLESS/REALITY',
        version: 'v2.0.0',
        fileSize: '14.2 MB',
        primaryCta: 'Get Shuriko for iOS',
        setupSteps: [
            'Download Shuriko VPN from the Apple App Store on your iPhone or iPad.',
            'Open the app, choose Guest Mode or Pro, and allow the iOS VPN profile.',
            'Tap Connect once, and your connection stays protected across networks.',
        ],
    },
    {
        id: 'macos',
        name: 'macOS',
        requirements: 'macOS 13 Ventura or newer, Apple Silicon and Intel',
        protocols: DESKTOP_PROTOCOLS,
        version: 'v2.0.0',
        fileSize: '29.6 MB',
        primaryCta: 'Get Shuriko for macOS',
        setupSteps: [
            'Open the downloaded .dmg file and drag Shuriko VPN into Applications.',
            'Launch Shuriko from Applications or the menu bar and select Guest or Pro.',
            'Pick your preferred location and click Connect to encrypt all Mac traffic.',
        ],
    },
    {
        id: 'linux',
        name: 'Linux',
        requirements: 'x86_64 and ARM64 on Wayland or X11',
        protocols: DESKTOP_PROTOCOLS,
        version: 'v2.0.0',
        fileSize: '26.1 MB',
        primaryCta: 'Get Shuriko for Linux',
        setupSteps: [
            'Download the .AppImage, .deb, or .rpm package for your Linux distribution.',
            'Install or launch Shuriko VPN and pick Guest Mode or your Pro account.',
            'Select a server region and click Connect to encrypt your traffic with WireGuard®.',
        ],
    },
    {
        id: 'windows',
        name: 'Windows',
        requirements: 'Windows 10 and 11, 64-bit and ARM64',
        protocols: DESKTOP_PROTOCOLS,
        version: 'v2.0.0',
        fileSize: '24.8 MB',
        primaryCta: 'Get Shuriko for Windows',
        setupSteps: [
            'Run the signed .exe or .msi Windows installer and click Finish.',
            'Open Shuriko VPN and start in Guest Mode or sign in with Shuriko Pro.',
            'Click Connect to route your Windows PC through a RAM-only server.',
        ],
    },
];

export const PRO_PLAN_FEATURES: string[] = [
    'Unlimited high-speed bandwidth every month',
    'Same 15 RAM-only locations as the Free plan',
    'Protect up to 5 devices simultaneously',
    'WireGuard® on every device, plus Hysteria 2 & VLESS on Android and iOS',
    '30-day money-back guarantee, cancel anytime',
];

export const THREAT_MODEL_PROTECTED: ThreatModelEntry[] = [
    {
        title: 'VPN servers don’t get your account',
        detail: 'Blind-token passes omit your server choice, protocol, and account ID. Batch spare pre-minting and in-tunnel replenishment further decouple when you sign in from when you connect.',
    },
    {
        title: 'No browsing history or activity logs',
        detail: 'VPN exit servers hold active WireGuard®, Hysteria 2, and VLESS/REALITY credentials strictly in volatile RAM with no user databases, no disk logs, and local no-log DNS.',
    },
    {
        title: 'No leaks when you switch or drop',
        detail: 'Switching servers or reconnecting swaps the tunnel atomically without leaking packets, and the blackhole Kill Switch blocks all IPv4, IPv6, and DNS traffic if the tunnel drops.',
    },
    {
        title: 'A pass works once',
        detail: 'Each unlinked connection pass is single-use across every server and protocol via an atomic hash check that never sees your IP address or account identity.',
    },
];

export const THREAT_MODEL_LIMITS: ThreatModelEntry[] = [
    {
        title: 'Timing',
        detail: 'A global observer watching both ends of a connection can still attempt timing correlation, and records of when a pass was signed and used could be matched by time. To prevent burning tokens on brief mobile sleep, idle sessions stay resumable in RAM for up to 30 minutes (wiped immediately when you tap Disconnect).',
    },
    {
        title: 'Quiet hours in small regions',
        detail: 'During quiet hours in a newly opened region or right after a signing-key rotation, fewer active users share the same 6-hour token window, though exit servers still store no browsing history.',
    },
    {
        title: 'Payment records',
        detail: 'When you upgrade to Pro via card or app stores, the payment processor retains standard billing records, separate from your VPN sessions.',
    },
    {
        title: 'No independent audit yet',
        detail: 'All Shuriko client apps and server code are open-source for public inspection today, though publishing code cannot prove what a remote server runs. A formal third-party security audit is planned as we grow.',
    },
];

export const FAQ_ITEMS: FaqItem[] = [
    {
        id: 'faq-blind',
        category: 'privacy',
        question: 'How does Shuriko verify my plan without knowing what I browse?',
        answer: 'Your app creates a sealed digital pass on your device before checking your Free or Pro plan. Because the pass is sealed and omits your server and protocol choices, our account service verifies your plan without seeing the pass itself. Your device unseals it offline and presents it to a RAM-only VPN server that has no user database.',
    },
    {
        id: 'faq-protocols',
        category: 'apps',
        question: 'Which VPN protocols does Shuriko support, and what does Auto mode do?',
        answer: 'Shuriko supports WireGuard® (UDP 51820), Hysteria 2 (QUIC over UDP 443), and VLESS/REALITY (TCP 443). On Android and iOS, Auto mode tries WireGuard® first for maximum speed and automatically falls back to Hysteria 2 or VLESS/REALITY within 3 seconds if a hotel, airport, or restrictive firewall blocks UDP. The Windows, macOS, and Linux apps use WireGuard® only for now. Hysteria 2 and VLESS/REALITY come to desktop in a later version.',
    },
    {
        id: 'faq-ram',
        category: 'privacy',
        question: 'What happens if a Shuriko server is rebooted or inspected?',
        answer: 'Shuriko VPN servers store active WireGuard®, Hysteria 2, and VLESS/REALITY session credentials strictly in volatile RAM with no user accounts, no browsing logs, and no disk-based DNS logs. Rebooting or disconnecting wipes active credentials from memory immediately.',
    },
    {
        id: 'faq-limits',
        category: 'privacy',
        question: 'What does Shuriko protect, and what are the honest limits?',
        answer: 'Shuriko protects your traffic from local Wi-Fi attackers, ISP tracking, and account-to-session profiling, with zero-gap tunnel swaps and a blackhole Kill Switch. Like any VPN, it cannot hide your identity if you log into personal social accounts, and payment processors keep normal Pro billing receipts separate from your VPN tunnels.',
    },
    {
        id: 'faq-free',
        category: 'plans',
        question: 'Is the 5 GB/month Free plan really free with no ads?',
        answer: 'Yes. Shuriko Free gives you 5 GB of encrypted traffic every month across 15 global locations with zero ads, zero tracking SDKs, and no credit card required. You can even start in Guest Mode without entering an email address.',
    },
    {
        id: 'faq-pro',
        category: 'plans',
        question: 'Why are Shuriko Pro prices so low, and can I cancel anytime?',
        answer: "We're a small, independent team with no big investors, no ads, and no data selling. We keep our prices low because we're growing, and we're honest about having 15 RAM-only locations today while adding more. You can try Pro for one dollar, get unlimited data across all locations on up to 5 devices, and cancel anytime with a 30-day money-back guarantee.",
    },
    {
        id: 'faq-guest',
        category: 'plans',
        question: 'Do I need an email address to use Shuriko VPN?',
        answer: 'No. On the Free plan, you can choose Guest Mode right after opening the app and connect immediately without entering an email address or password.',
    },
    {
        id: 'faq-platforms',
        category: 'apps',
        question: 'Which devices and operating systems does Shuriko support?',
        answer: 'Shuriko provides fast native apps for Android, iPhone and iPad on iOS, macOS on Apple Silicon and Intel, Windows 10 and 11, and Linux via AppImage, Debian, and Fedora packages.',
    },
    {
        id: 'faq-opensource',
        category: 'apps',
        question: 'Are the Shuriko apps open source?',
        answer: 'Yes. Shuriko publishes its client and core privacy software under the AGPL-3.0 open-source license so security researchers and everyday users alike can inspect how connections, protocols, and blind passes work.',
    },
];

export const INITIAL_LANDING_STATE: LandingInitialState = {
    defaultNodeId: 'germany-frankfurt-node-01',
    protocol: 'WireGuard®, Hysteria 2 & VLESS + Blind-Token Privacy',
    freeAllowance: '5 GB / month',
    nodeCount: EXIT_NODES.length,
};
