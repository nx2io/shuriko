// SPDX-License-Identifier: AGPL-3.0-only
import type { ClientPlatform } from './landingData.ts';

export type SeoPlatformId = ClientPlatform['id'];
export type SeoGuideSlug = 'protocols' | 'blind-tokens' | 'locations' | 'free-vpn';

export interface PageFaqItem {
    question: string;
    answer: string;
}

export interface OsPageSpec {
    id: SeoPlatformId;
    path: string;
    aliases: string[];
    title: string;
    metaTitle: string;
    metaDescription: string;
    keywords: string[];
    eyebrow: string;
    headline: string;
    summary: string;
    operatingSystemSchema: string;
    quickFacts: { label: string; value: string }[];
    capabilities: { title: string; detail: string }[];
    faqs: PageFaqItem[];
}

export interface GuideSection {
    id: string;
    number: string;
    heading: string;
    paragraphs: string[];
    bullets?: { label: string; detail: string }[];
}

export interface GuidePageSpec {
    slug: SeoGuideSlug;
    path: string;
    aliases: string[];
    shortLabel: string;
    badge: string;
    metaTitle: string;
    metaDescription: string;
    keywords: string[];
    headline: string;
    summary: string;
    schemaType: 'TechArticle' | 'WebPage';
    keyFacts: { label: string; value: string }[];
    sections: GuideSection[];
    faqs: PageFaqItem[];
}

export const OS_PAGE_SPECS: Record<SeoPlatformId, OsPageSpec> = {
    android: {
        id: 'android',
        path: '/vpn-for-android',
        aliases: ['/android'],
        title: 'Shuriko VPN for Android',
        metaTitle: 'Shuriko VPN for Android: Free Ad-Free WireGuard, Hysteria 2 & VLESS VPN',
        metaDescription:
            'Download Shuriko VPN for Android (Google Play & signed APK). 2 GB/month free with zero ad SDKs, Guest Mode without email, WireGuard, Hysteria 2, VLESS/REALITY, zero-gap tunnel swaps, and blackhole Kill Switch.',
        keywords: [
            'vpn for android',
            'free vpn android no ads',
            'wireguard vpn android',
            'vless reality android vpn',
            'hysteria 2 android vpn',
            'android vpn without signup',
            'open source android vpn',
        ],
        eyebrow: 'Android 9.0+ · ARM64 & x86_64',
        headline: 'Private Android VPN with zero ad SDKs.',
        summary:
            'Built natively for Android with WireGuard®, Hysteria 2, and VLESS/REALITY, zero-gap tunnel swaps, a blackhole Kill Switch, per-app Split Tunneling, and 2 GB/month free in Guest Mode.',
        operatingSystemSchema: 'Android 9.0 or newer',
        quickFacts: [
            { label: 'Protocols', value: 'WireGuard®, Hysteria 2 & VLESS/REALITY (Auto)' },
            { label: 'Leak Defense', value: 'Zero-gap atomic TUN swap & blackhole Kill Switch' },
            { label: 'Free Tier', value: '2 GB/month ad-free, Guest Mode with no email' },
            { label: 'Diagnostics', value: 'Zero ad SDKs; optional crash reports off by default' },
        ],
        capabilities: [
            {
                title: 'Zero-Gap Tunnel Replacement',
                detail: 'Shuriko owns its Android TUN lifecycle so switching server locations or reconnecting swaps interfaces atomically without a brief unencrypted drop.',
            },
            {
                title: 'Automatic 3-Second Protocol Fallback',
                detail: 'Starts with fast WireGuard® (UDP 51820) and automatically advances to Hysteria 2 (QUIC / UDP 443) or VLESS/REALITY (TCP 443) if airport, hotel, or campus Wi-Fi blocks UDP.',
            },
            {
                title: 'Per-App Split Tunneling On-Device',
                detail: 'Choose which Android apps route through the encrypted tunnel and which stay direct (such as local banking or smart-home apps). Your installed app list never leaves your phone.',
            },
            {
                title: 'Blackhole Kill Switch & Local Keystore',
                detail: 'If the tunnel drops with Kill Switch enabled, traffic and DNS route into a local packet sink. Ephemeral keys and spare blind tokens stay encrypted in Android Keystore with cloud backup disabled.',
            },
        ],
        faqs: [
            {
                question:
                    'Can I use Shuriko VPN on Android without creating an account or seeing ads?',
                answer: 'Yes. Open the Android app, tap Continue in Guest Mode, and connect immediately with 2 GB/month of encrypted data. Shuriko ships zero advertising SDKs and never shows pop-ups or rewarded-ad gates.',
            },
            {
                question: 'Which VPN protocols does the Shuriko Android app support?',
                answer: 'Shuriko for Android includes WireGuard®, Hysteria 2, and VLESS/REALITY in a unified open-source engine. Auto mode selects the fastest working protocol per network and falls back within 3 seconds if UDP is blocked.',
            },
            {
                question: 'Can I install Shuriko on Android without Google Play?',
                answer: 'Yes. Shuriko publishes both a Google Play release and a direct signed universal APK with a verifiable SHA-256 checksum on this page.',
            },
        ],
    },
    ios: {
        id: 'ios',
        path: '/vpn-for-ios',
        aliases: ['/ios', '/iphone', '/ipad'],
        title: 'Shuriko VPN for iPhone & iPad (iOS)',
        metaTitle: 'Shuriko VPN for iPhone & iPad (iOS): Private Multi-Protocol VPN',
        metaDescription:
            'Download Shuriko VPN for iOS & iPadOS 16+. Native SwiftUI app with WireGuard, Hysteria 2, VLESS/REALITY, seamless Wi-Fi to 5G roaming, blackhole Kill Switch, and 2 GB/month ad-free Guest Mode.',
        keywords: [
            'vpn for iphone',
            'vpn for ios',
            'free vpn iphone no ads',
            'wireguard vpn ios',
            'vless vpn iphone',
            'open source ios vpn',
            'no log vpn iphone',
        ],
        eyebrow: 'iOS & iPadOS 16.0+ · iPhone & iPad',
        headline: 'Silent, battery-friendly privacy for iPhone and iPad.',
        summary:
            'Native SwiftUI app engineered for instant Wi-Fi to 5G roaming, automatic multi-protocol fallback across WireGuard®, Hysteria 2, and VLESS/REALITY, and unlinkable blind-token privacy.',
        operatingSystemSchema: 'iOS 16.0 or newer, iPadOS 16.0 or newer',
        quickFacts: [
            { label: 'Protocols', value: 'WireGuard®, Hysteria 2 & VLESS/REALITY (Auto)' },
            { label: 'Roaming', value: 'Smooth Wi-Fi to 5G handoff with On-Demand protection' },
            { label: 'Free Tier', value: '2 GB/month ad-free, start in Guest Mode' },
            { label: 'Privacy', value: 'Unlinkable RFC 9474 blind tokens & RAM-only exits' },
        ],
        capabilities: [
            {
                title: 'Built for Mobile Network Handoffs',
                detail: 'Moving from home Wi-Fi to 5G or walking out of a cafe keeps your tunnel protected with spare pre-minted blind tokens and automatic recovery.',
            },
            {
                title: 'Multi-Protocol Auto Fallback on Restrictive Wi-Fi',
                detail: 'If a hotel or public hotspot blocks WireGuard® UDP, Shuriko automatically switches to Hysteria 2 (QUIC 443) or VLESS/REALITY (TCP 443) within 3 seconds.',
            },
            {
                title: 'Blackhole Kill Switch & Private DNS',
                detail: 'Blocks unencrypted leaks if the tunnel drops and resolves DNS directly inside your encrypted tunnel on each RAM-only exit node.',
            },
            {
                title: 'Zero Ad Trackers & Open-Source Code',
                detail: 'No ad networks, no cross-app tracking, and publicly inspectable AGPL-3.0 client code so you never have to rely on blind trust.',
            },
        ],
        faqs: [
            {
                question: 'Does Shuriko VPN work on both iPhone and iPad?',
                answer: 'Yes. Shuriko supports iPhone and iPad running iOS or iPadOS 16.0 and newer, and a single Shuriko Pro plan protects up to 5 devices at once.',
            },
            {
                question: 'Does Shuriko drain iPhone battery in the background?',
                answer: 'WireGuard® is designed to stay quiet when no packets are flowing, keeping background battery usage minimal while maintaining instant wake-up protection.',
            },
            {
                question: 'Can I try Shuriko on iOS for free without entering an email?',
                answer: 'Yes. Choose Guest Mode right after installing to get 2 GB/month of ad-free encrypted data across 14 RAM-only locations.',
            },
        ],
    },
    macos: {
        id: 'macos',
        path: '/vpn-for-macos',
        aliases: ['/macos', '/mac'],
        title: 'Shuriko VPN for macOS',
        metaTitle: 'Shuriko VPN for macOS (Apple Silicon & Intel): Open-Source Private VPN',
        metaDescription:
            'Download Shuriko VPN for macOS 13 Ventura+ (Apple Silicon M1-M4 & Intel). Signed universal .dmg with WireGuard, Hysteria 2, VLESS/REALITY, blackhole Kill Switch, and AirDrop LAN access.',
        keywords: [
            'vpn for macos',
            'vpn for mac',
            'apple silicon vpn',
            'free vpn mac no ads',
            'open source mac vpn',
            'wireguard vpn macos',
            'vless vpn macos',
        ],
        eyebrow: 'macOS 13 Ventura+ · Apple Silicon & Intel',
        headline: 'Fast, notarized macOS VPN that stays out of your way.',
        summary:
            'Universal Apple Silicon (M1 through M4) and Intel desktop app with menu-bar quick connect, multi-protocol Auto fallback, blackhole Kill Switch, and local AirDrop and printer access.',
        operatingSystemSchema: 'macOS 13 Ventura or newer (Apple Silicon and Intel)',
        quickFacts: [
            { label: 'Architecture', value: 'Universal binary for Apple Silicon (M1-M4) & Intel' },
            { label: 'Installer', value: 'Signed & notarized universal .dmg with SHA-256' },
            { label: 'Protocols', value: 'WireGuard®, Hysteria 2 & VLESS/REALITY (Auto)' },
            { label: 'Local Devices', value: 'Allow LAN toggle for AirDrop, printers & NAS' },
        ],
        capabilities: [
            {
                title: 'Signed, Notarized & Open Source',
                detail: 'Distributed as a Gatekeeper-notarized universal .dmg with verifiable SHA-256 checksums and publicly inspectable AGPL-3.0 source code.',
            },
            {
                title: 'Work From Any Cafe or Hotel Network',
                detail: 'Auto fallback across WireGuard®, Hysteria 2, and VLESS/REALITY keeps remote work, SSH, and browsing online even when public Wi-Fi blocks UDP.',
            },
            {
                title: 'Blackhole Kill Switch & Keychain Storage',
                detail: 'Prevents IPv4, IPv6, and DNS leaks when the tunnel drops, while encrypting session secrets and spare blind tokens in the macOS Keychain.',
            },
            {
                title: 'Keep AirDrop & Office Printers Reachable',
                detail: 'Enable Local Network Access to reach local printers, NAS drives, and AirDrop peers without exposing your internet traffic.',
            },
        ],
        faqs: [
            {
                question: 'Does Shuriko VPN run natively on Apple Silicon M1, M2, M3, and M4 Macs?',
                answer: 'Yes. The universal macOS .dmg runs natively on both Apple Silicon (ARM64) and Intel (x86_64) Macs running macOS 13 Ventura or newer.',
            },
            {
                question:
                    'Will AirDrop and local Wi-Fi printers still work with Shuriko connected?',
                answer: 'Yes. Turn on Local Network Access in Settings to keep LAN devices such as printers, NAS boxes, and AirDrop reachable while all internet traffic stays encrypted.',
            },
            {
                question: 'How many devices can I use with one Shuriko Pro subscription?',
                answer: 'Shuriko Pro covers up to 5 simultaneous devices across macOS, Windows, Linux, iOS, and Android, with unlimited bandwidth across all 14 RAM-only locations.',
            },
        ],
    },
    windows: {
        id: 'windows',
        path: '/vpn-for-windows',
        aliases: ['/windows'],
        title: 'Shuriko VPN for Windows',
        metaTitle: 'Shuriko VPN for Windows 10 & 11: Free Ad-Free Multi-Protocol VPN',
        metaDescription:
            'Download Shuriko VPN for Windows 10 & 11 (x64 & ARM64). Signed .exe and .msi installers with WireGuard, Hysteria 2, VLESS/REALITY, strict Kill Switch, and 2 GB/month ad-free Free tier.',
        keywords: [
            'vpn for windows',
            'free vpn windows 11 no ads',
            'wireguard vpn windows',
            'open source windows vpn',
            'vless vpn windows',
            'hysteria 2 windows vpn',
            'kill switch vpn windows',
        ],
        eyebrow: 'Windows 10 & 11 · 64-bit & ARM64',
        headline: 'Clean, lightweight Windows VPN with strict leak protection.',
        summary:
            'Native Windows 10 and 11 desktop client with signed .exe and .msi installers, automatic WireGuard®, Hysteria 2, and VLESS/REALITY fallback, blackhole Kill Switch, and zero bloatware.',
        operatingSystemSchema: 'Windows 10, Windows 11 (x64 and ARM64)',
        quickFacts: [
            { label: 'Installers', value: 'Signed .exe and .msi packages with SHA-256' },
            { label: 'Protocols', value: 'WireGuard®, Hysteria 2 & VLESS/REALITY (Auto)' },
            { label: 'Leak Defense', value: 'Strict IPv4, IPv6, and DNS Kill Switch' },
            { label: 'Free Tier', value: '2 GB/month ad-free, Guest Mode supported' },
        ],
        capabilities: [
            {
                title: 'Zero Background Bloat or Upsell Pop-Ups',
                detail: 'A quiet system-tray app with optional auto-connect on boot, zero advertising SDKs, and zero intrusive marketing notifications.',
            },
            {
                title: 'Multi-Protocol Speed & Firewall Traversal',
                detail: 'Uses WireGuard® for low-ping everyday speed and automatically falls back to Hysteria 2 or VLESS/REALITY on restricted office or hotel networks.',
            },
            {
                title: 'Strict IPv4, IPv6 & DNS Kill Switch',
                detail: 'Blocks unencrypted traffic immediately if the tunnel drops and resolves all DNS inside your encrypted tunnel on RAM-only exit servers.',
            },
            {
                title: 'Split Tunneling & Local LAN Exclusions',
                detail: 'Keep local network printers, game lobbies, or selected desktop apps direct while encrypting sensitive browsers and work tools.',
            },
        ],
        faqs: [
            {
                question: 'Does Shuriko VPN support both Windows 10 and Windows 11?',
                answer: 'Yes. Shuriko provides signed .exe and .msi installers for both Windows 10 and Windows 11 on 64-bit x86_64 and ARM64 PCs.',
            },
            {
                question: 'Can I verify the Windows installer before running it?',
                answer: 'Yes. Every release publishes its SHA-256 checksum directly on the download page so you can verify file integrity before installing.',
            },
            {
                question: 'Does the Free plan on Windows throttle speed or inject ads?',
                answer: 'No. Shuriko Free includes 2 GB/month of full-speed encrypted data across 14 RAM-only locations with zero ads and zero tracking SDKs.',
            },
        ],
    },
    linux: {
        id: 'linux',
        path: '/vpn-for-linux',
        aliases: ['/linux'],
        title: 'Shuriko VPN for Linux',
        metaTitle: 'Shuriko VPN for Linux: Open-Source AGPL-3.0 WireGuard, Hysteria 2 & VLESS VPN',
        metaDescription:
            'Download Shuriko VPN for Linux (.AppImage, .deb, .rpm) on Ubuntu, Debian, Fedora, and Arch. 100% open-source AGPL-3.0 with WireGuard, Hysteria 2, VLESS/REALITY, and firewall Kill Switch.',
        keywords: [
            'vpn for linux',
            'open source linux vpn',
            'wireguard vpn linux',
            'ubuntu vpn app',
            'arch linux vpn',
            'fedora vpn app',
            'vless linux vpn',
        ],
        eyebrow: 'Ubuntu, Debian, Fedora & Arch · Wayland & X11',
        headline: 'Open-source Linux VPN built for real workstations.',
        summary:
            'Native Linux desktop packages (.AppImage, .deb, and .rpm) for x86_64 and ARM64 with a unified Go engine for WireGuard®, Hysteria 2, and VLESS/REALITY plus a strict firewall Kill Switch.',
        operatingSystemSchema: 'Linux (Ubuntu, Debian, Fedora, Arch; x86_64 and ARM64)',
        quickFacts: [
            { label: 'Packages', value: 'Signed .AppImage, Debian .deb & Fedora .rpm' },
            { label: 'Desktops', value: 'Wayland and X11 on x86_64 & ARM64' },
            { label: 'Protocols', value: 'WireGuard®, Hysteria 2 & VLESS/REALITY (Auto)' },
            { label: 'License', value: '100% open source under AGPL-3.0-only' },
        ],
        capabilities: [
            {
                title: 'Unified Go Multi-Protocol Engine',
                detail: 'Runs WireGuard®, Hysteria 2, and VLESS/REALITY cleanly on Linux with automatic 3-second fallback when networks block UDP.',
            },
            {
                title: 'Strict Firewall Kill Switch',
                detail: 'Locks down IPv4, IPv6, and DNS egress when enabled so packets never escape outside the encrypted tunnel during drops or server switches.',
            },
            {
                title: 'Clean Packaging Across Major Distros',
                detail: 'Choose portable .AppImage or native .deb and .rpm packages with system-tray status and verifiable SHA-256 checksums.',
            },
            {
                title: 'Inspectable AGPL-3.0 Codebase',
                detail: 'Every line of the Linux client, blind-token cryptography, and exit-node agent is open source under AGPL-3.0 for independent inspection.',
            },
        ],
        faqs: [
            {
                question: 'Which Linux distributions are supported by Shuriko VPN?',
                answer: 'Shuriko ships signed .AppImage, .deb (Ubuntu, Debian, Pop!_OS, Mint), and .rpm (Fedora, RHEL-based) packages and runs cleanly on Arch Linux under both Wayland and X11.',
            },
            {
                question: 'Is the Shuriko Linux app open source?',
                answer: 'Yes. Both the client apps and the server/protocol codebase are published under the GNU Affero General Public License v3.0 (AGPL-3.0-only).',
            },
            {
                question: 'Does the Linux Kill Switch protect against IPv6 and DNS leaks?',
                answer: 'Yes. The Linux Kill Switch enforces strict firewall egress rules blocking IPv4, IPv6, and DNS leaks outside the active tunnel while optionally preserving local LAN routes.',
            },
        ],
    },
};

export const GUIDE_PAGE_SPECS: Record<SeoGuideSlug, GuidePageSpec> = {
    protocols: {
        slug: 'protocols',
        path: '/protocols',
        aliases: ['/wireguard-vpn', '/vless-vpn', '/hysteria2-vpn'],
        shortLabel: 'Protocols',
        badge: 'Multi-Protocol Architecture',
        metaTitle: 'VPN Protocols: WireGuard, Hysteria 2 & VLESS/REALITY — Shuriko VPN',
        metaDescription:
            'How Shuriko VPN combines WireGuard (UDP 51820), Hysteria 2 (QUIC UDP 443), and VLESS/REALITY (TCP 443) with automatic 3-second fallback, ephemeral RAM credentials, and zero-gap tunnel swaps.',
        keywords: [
            'wireguard vs hysteria 2 vs vless',
            'vless reality vpn',
            'hysteria 2 vpn',
            'multi protocol vpn',
            'auto fallback vpn',
            'censorship resistant vpn protocol',
        ],
        headline: 'WireGuard®, Hysteria 2, and VLESS/REALITY in one engine.',
        summary:
            'No single VPN protocol wins on every network. Shuriko pairs low-overhead WireGuard® with congestion-proof Hysteria 2 and firewall-resilient VLESS/REALITY, switching automatically within 3 seconds when a network blocks UDP.',
        schemaType: 'TechArticle',
        keyFacts: [
            { label: 'Default Order', value: 'WireGuard® -> Hysteria 2 -> VLESS/REALITY' },
            { label: 'Stall Timeout', value: '3 seconds automatic fallback in Auto mode' },
            { label: 'Session Keys', value: 'Fresh ephemeral key, UUID, or secret per pass' },
            { label: 'Server Logs', value: 'Volatile RAM only, zero access or DNS logs' },
        ],
        sections: [
            {
                id: 'wireguard',
                number: '01',
                heading: 'WireGuard® (UDP 51820): Fastest Everyday Speed',
                paragraphs: [
                    'WireGuard® is Shuriko’s default protocol on unrestricted broadband and mobile networks. Built around ChaCha20-Poly1305 and Curve25519, it establishes tunnels in a single round trip with minimal CPU and battery overhead.',
                    'Unlike static WireGuard setups that reuse the same long-lived client keypair for months, Shuriko mints a fresh ephemeral WireGuard keypair per connection pass so sessions cannot be correlated across reconnects.',
                ],
            },
            {
                id: 'hysteria2',
                number: '02',
                heading: 'Hysteria 2 (QUIC / UDP 443): Built for Congested & Lossy Links',
                paragraphs: [
                    'When standard VPN UDP ports are throttled or packet loss climbs on crowded airport Wi-Fi or weak cellular links, Hysteria 2 carries encrypted traffic over QUIC on port 443 with aggressive congestion control.',
                    'Each Hysteria 2 session uses a fresh ephemeral secret authorized by an unblinded RFC 9474 token and held strictly in exit-node RAM with access logging disabled.',
                ],
            },
            {
                id: 'vless-reality',
                number: '03',
                heading: 'VLESS / REALITY (TCP 443): Reaching Through Strict Firewalls',
                paragraphs: [
                    'Many corporate offices, campuses, and hotel captive portals block UDP altogether. VLESS/REALITY operates over standard TCP port 443 with TLS 1.3 transport so your encrypted tunnel stays reachable where UDP-only VPNs fail.',
                    'Every VLESS session receives a temporary one-time UUID in exit-node memory with Xray access logging disabled and zero disk writes.',
                ],
            },
            {
                id: 'auto-fallback',
                number: '04',
                heading: 'How Auto Fallback & Zero-Gap Swaps Work Together',
                paragraphs: [
                    'In Auto mode, Shuriko probes the fastest healthy protocol on your chosen exit node and advances to the next candidate if no handshake progress occurs within 3 seconds. The fastest working protocol is cached per network in local RAM only (never transmitted or logged) and expires after 6 hours so you automatically recover back to WireGuard® when leaving a restrictive network.',
                    'When switching servers or protocols, zero-gap tunnel replacement swaps the active interface atomically so packets never leak in the gap between disconnect and reconnect.',
                ],
            },
        ],
        faqs: [
            {
                question: 'Which protocol should I pick in Shuriko VPN?',
                answer: 'Leave Protocol set to Auto for most users. It uses WireGuard® wherever UDP 51820 works, and automatically falls back to Hysteria 2 or VLESS/REALITY within 3 seconds on restrictive Wi-Fi.',
            },
            {
                question: 'Are Hysteria 2 and VLESS/REALITY included on the Free plan?',
                answer: 'Yes. All 3 protocols and Auto fallback are available on both the ad-free 2 GB/month Free plan and Shuriko Pro across every platform.',
            },
            {
                question: 'Does the control plane know which protocol I selected?',
                answer: 'No. Shuriko v2 blind-token metadata deliberately omits both your target exit node and your chosen protocol.',
            },
        ],
    },
    'blind-tokens': {
        slug: 'blind-tokens',
        path: '/blind-tokens',
        aliases: ['/how-it-works', '/no-log-vpn'],
        shortLabel: 'Blind Tokens',
        badge: 'Cryptographic Privacy',
        metaTitle: 'How Blind-Token VPN Privacy Works (RFC 9474) — Shuriko VPN',
        metaDescription:
            'Learn how Shuriko VPN uses IETF RFC 9474 partially blind RSA signatures, batch spare pre-minting, in-tunnel replenishment, and RAM-only exit nodes to unlink your account from your VPN traffic.',
        keywords: [
            'blind signature vpn',
            'rfc 9474 vpn',
            'unlinkable vpn',
            'how no log vpn works',
            'ram only vpn architecture',
            'cryptographic privacy vpn',
        ],
        headline: 'How Shuriko verifies your plan without knowing your tunnel.',
        summary:
            'Conventional no-log VPNs ask you to trust a policy promise while their servers still see your account ID during connect. Shuriko uses RFC 9474 partially blind RSA signatures so the billing server and exit servers cannot link your identity to your browsing.',
        schemaType: 'TechArticle',
        keyFacts: [
            { label: 'Standard', value: 'IETF RFC 9474 partially blind RSA signatures' },
            {
                label: 'Token Metadata',
                value: '6-hour quantized slot + tier only (no node or protocol)',
            },
            { label: 'Timing Defense', value: 'Batch spare pre-minting & in-tunnel replenishment' },
            {
                label: 'Exit Servers',
                value: 'Zero user database, zero disk logs, volatile RAM only',
            },
        ],
        sections: [
            {
                id: 'unlinkable-handshake',
                number: '01',
                heading: 'The 3-Step Unlinkable Handshake',
                paragraphs: [
                    'Step 1 (Verify Plan): Your device generates a random connection pass locally, scrambles (blinds) it, and sends only the sealed pass to the account server. The account server confirms your Free or Pro plan and stamps the sealed pass without seeing what is inside.',
                    'Step 2 (Unseal Offline): On your device, with zero network calls, Shuriko removes the temporary blinding factor. You now hold a cryptographically valid pass that mathematically cannot be matched back to Step 1.',
                    'Step 3 (Connect in RAM): Your app presents the unsealed pass and a fresh ephemeral key directly to the RAM-only exit server you chose. The exit server verifies the stamp using only a public key, opens your WireGuard®, Hysteria 2, or VLESS tunnel in memory, and never learns your email or account ID.',
                ],
            },
            {
                id: 'timing-mitigations',
                number: '02',
                heading: 'Decoupling Timing with Spare Token Pools',
                paragraphs: [
                    'Blind signatures alone hide token contents, not timing. If an app always signed a pass and connected 100 milliseconds later, an observer watching both endpoints could still correlate timestamps.',
                    'To reduce timing correlation, Shuriko pre-mints spare blind tokens in encrypted batches (up to 6 at a time), quantizes expiry to coarse 6-hour UTC windows so all users share identical metadata bytes, and replenishes spare tokens through the active VPN tunnel so the account server sees only the shared exit IP.',
                ],
            },
            {
                id: 'replay-protection',
                number: '03',
                heading: 'Single-Use Protection Without Account Tracking',
                paragraphs: [
                    'Each unsealed pass works once across all exit servers and protocols. Before admitting a tunnel, the exit node checks only the one-way SHA-256 hash of the unlinked pass against an atomic single-use nullifier that auto-expires when the 6-hour window ends. No client IP, email, or account ID is sent during redemption.',
                ],
            },
            {
                id: 'honest-limits',
                number: '04',
                heading: 'Honest Limits We Publish Openly',
                paragraphs: [
                    'No VPN makes you 100% untraceable. A global observer watching traffic enter and exit a node can still attempt timing correlation; small cohorts during quiet hours narrow hiding sets; idle mobile sessions stay resumable in exit RAM for up to 30 minutes (wiped immediately when you tap Disconnect); and publishing open-source code does not cryptographically prove what a remote server runs.',
                    'We state these limits plainly because honest engineering beats marketing hyperbole.',
                ],
            },
        ],
        faqs: [
            {
                question: 'Can Shuriko match my billing email to the websites I visit?',
                answer: 'No. Exit nodes hold no user database, no billing records, and no disk logs, and the blind signature prevents the account server from recognizing the unsealed pass redeemed on an exit node.',
            },
            {
                question: 'Has Shuriko completed an independent third-party security audit?',
                answer: 'Not yet. All client apps, blind-token libraries, and server code are open source under AGPL-3.0 for public review today, and a formal independent third-party audit is planned as the network grows.',
            },
        ],
    },
    locations: {
        slug: 'locations',
        path: '/locations',
        aliases: ['/servers', '/vpn-locations'],
        shortLabel: 'Locations',
        badge: 'RAM-Only Network',
        metaTitle: '14 RAM-Only VPN Server Locations (Growing) — Shuriko VPN',
        metaDescription:
            'Inspect all 14 Shuriko VPN RAM-only server locations across Europe, the Americas, and APAC. Every server supports WireGuard, Hysteria 2, VLESS/REALITY, and local no-log DNS.',
        keywords: [
            'ram only vpn servers',
            'switzerland vpn server',
            'germany vpn server',
            'singapore vpn server',
            'free vpn server locations',
            'no log vpn locations',
        ],
        headline: '14 RAM-only locations today, and we are adding more.',
        summary:
            'We are honest about where we are: Shuriko operates 14 diskless RAM-only server regions today across Europe, the Americas, and Asia-Pacific, and we are actively expanding as our independent user base grows.',
        schemaType: 'WebPage',
        keyFacts: [
            { label: 'Total Regions', value: '14 RAM-only locations today (actively growing)' },
            { label: 'Free Locations', value: '14 regions forever free' },
            { label: 'Pro Locations', value: 'All 14 regions with Pro subscription' },
            { label: 'Protocols', value: 'WireGuard®, Hysteria 2 & VLESS/REALITY on every node' },
        ],
        sections: [
            {
                id: 'diskless-design',
                number: '01',
                heading: 'Every Location Runs Strictly in Volatile RAM',
                paragraphs: [
                    'Every Shuriko exit node holds active WireGuard® peers, VLESS UUIDs, and Hysteria 2 credentials strictly in volatile memory. Exit nodes carry no user database, no billing credentials, and no disk-based connection logs.',
                    'Each node also runs a local recursive Unbound DNS resolver inside the tunnel with query logging disabled, so DNS requests never leave the exit node to third-party resolvers.',
                ],
            },
            {
                id: 'honest-growth',
                number: '02',
                heading: 'Growing Honestly Without Fake Virtual Locations',
                paragraphs: [
                    'Many VPNs advertise hundreds of countries by spoofing IP geolocation on cheap virtual hops. Shuriko lists only real, dedicated RAM-only regions we operate today, starting with 14 high-throughput locations and expanding transparently as subscriptions fund new hardware.',
                ],
            },
        ],
        faqs: [
            {
                question: 'Which server locations are included on the Free plan?',
                answer: 'Shuriko Free includes all 14 RAM-only regions: Frankfurt (Germany), Mumbai (India), Stockholm (Sweden), London (United Kingdom), Virginia (United States), Hong Kong, Tokyo (Japan), Amsterdam (Netherlands), Singapore, Seoul (South Korea), Sydney (Australia), São Paulo (Brazil), Montreal (Canada), and Zurich (Switzerland), with 2 GB/month ad-free.',
            },
            {
                question: 'Which extra locations unlock with Shuriko Pro?',
                answer: 'Shuriko Pro unlocks all 14 locations including London (United Kingdom), Montreal (Canada), São Paulo (Brazil), Mumbai (India), Hong Kong, Tokyo (Japan), and Sydney (Australia), plus every new region we add.',
            },
        ],
    },
    'free-vpn': {
        slug: 'free-vpn',
        path: '/free-vpn',
        aliases: ['/about', '/independent-vpn'],
        shortLabel: 'Free VPN & About',
        badge: 'Independent & Ad-Free',
        metaTitle: 'Free Ad-Free VPN & About Shuriko: Small Independent Team',
        metaDescription:
            'We are a small, independent team with no big investors, no ads, and no selling your data. Get 2 GB/month free forever in Guest Mode, or try Shuriko Pro for one dollar and cancel anytime.',
        keywords: [
            'free vpn no ads',
            'free vpn without signup',
            'independent vpn',
            'cheap private vpn',
            'open source free vpn',
            'honest vpn',
        ],
        headline: 'Small team. Independent. Built to be honest and affordable.',
        summary:
            "We're a small, independent team. No big investors, no ads, and no selling your data. We keep our prices low because we're growing, and we're honest about where we are. We have 14 server locations today, and we're adding more. Try it for one dollar, and if it's not for you, cancel anytime.",
        schemaType: 'WebPage',
        keyFacts: [
            { label: 'Free Allowance', value: '2 GB/month encrypted data, forever ad-free' },
            { label: 'Guest Mode', value: 'Connect immediately with zero email required' },
            { label: 'Intro Offer', value: 'Try Pro for one dollar, cancel anytime' },
            { label: 'Ownership', value: '100% independent team, zero investor control' },
        ],
        sections: [
            {
                id: 'why-free-is-clean',
                number: '01',
                heading: 'Why Our Free Tier Has Zero Ads and Zero Trackers',
                paragraphs: [
                    'Most free VPNs pay for bandwidth by injecting ads, bundling tracking SDKs, or selling browsing telemetry. Shuriko takes the opposite path: our Free plan is funded directly by Pro subscribers and capped cleanly at 2 GB per month so shared capacity stays fast without ever monetizing your data.',
                    'Free users get the exact same cryptographic blind-token privacy, the exact same 3 protocols (WireGuard®, Hysteria 2, and VLESS/REALITY), and the exact same RAM-only exit servers as Pro users.',
                ],
            },
            {
                id: 'why-prices-are-low',
                number: '02',
                heading: 'Why Pro Prices Stay Low While We Grow',
                paragraphs: [
                    "We don't spend millions on influencer sponsorships or pay venture-capital margins. Because we're a small independent team with 14 server locations today and more on the way, we price Shuriko honestly for where we are right now.",
                    'Start in Guest Mode for free, or try Shuriko Pro for one dollar with unlimited data across all 14 locations and up to 5 devices. Every Pro plan includes a 30-day money-back guarantee and can be cancelled anytime.',
                ],
            },
        ],
        faqs: [
            {
                question: 'How does Shuriko afford a free VPN without ads?',
                answer: 'Our 2 GB/month Free tier is sustainably funded by Shuriko Pro subscriptions. We keep overhead lean as a small independent team and never bundle ad SDKs or sell user data.',
            },
            {
                question: 'What happens when I reach 2 GB on the Free plan?',
                answer: 'Your tunnel pauses until your 2 GB allowance resets automatically on the 1st of the next UTC month, or you can upgrade to Shuriko Pro anytime for unlimited data across all 14 locations.',
            },
        ],
    },
};

export const OS_PAGE_ROUTE_MAP: Record<string, SeoPlatformId> = Object.fromEntries(
    Object.values(OS_PAGE_SPECS).flatMap((spec) => [
        [spec.path, spec.id],
        ...spec.aliases.map((alias) => [alias, spec.id] as const),
    ]),
);

export const GUIDE_PAGE_ROUTE_MAP: Record<string, SeoGuideSlug> = Object.fromEntries(
    Object.values(GUIDE_PAGE_SPECS).flatMap((spec) => [
        [spec.path, spec.slug],
        ...spec.aliases.map((alias) => [alias, spec.slug] as const),
    ]),
);
