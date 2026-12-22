// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import {
    Ban,
    Check,
    Cpu,
    Globe,
    Landmark,
    type LucideIcon,
    MessageSquare,
    Printer,
    ShieldCheck,
    SlidersHorizontal,
    Zap,
} from 'lucide-react';
import { type KeyboardEvent, useRef, useState } from 'react';
import { PROTOCOL_SPECS, SPLIT_TUNNEL_APPS } from '../data/landingData.ts';

interface FeaturePillar {
    id: string;
    label: string;
    title: string;
    description: string;
    points: [string, string, string];
    icon: LucideIcon;
}

const FEATURE_PILLARS: FeaturePillar[] = [
    {
        id: 'multi-protocol',
        label: 'Multi-Protocol Engine',
        title: 'WireGuard®, Hysteria 2, and VLESS/REALITY.',
        description:
            'Built into one unified open-source engine. Auto mode starts with WireGuard® for speed and falls back within 3 seconds if a hotel, airport, or firewall blocks UDP.',
        points: [
            'WireGuard® (UDP 51820) for minimal latency and battery efficiency',
            'Hysteria 2 (QUIC / UDP 443) for congested or high-loss mobile links',
            'VLESS/REALITY (TCP 443) for restrictive Wi-Fi that filters UDP',
        ],
        icon: Zap,
    },
    {
        id: 'ram-only',
        label: 'Diskless RAM-Only Servers',
        title: 'Nothing written to disk. Nothing tied to you.',
        description:
            'Shuriko is a RAM-only VPN: every exit holds active WireGuard®, Hysteria 2, and VLESS credentials strictly in volatile memory with local no-log DNS. Disconnect or reboot wipes all state immediately.',
        points: [
            'Fresh ephemeral keypair, UUID, or session secret minted per pass',
            'Exit servers never hold names, emails, or billing records',
            'Private DNS resolves locally inside your encrypted tunnel with zero logs',
        ],
        icon: Cpu,
    },
    {
        id: 'app-controls',
        label: 'Zero-Gap & Blackhole Defense',
        title: 'Atomic tunnel swaps and a blackhole Kill Switch.',
        description:
            'Switching servers replaces the tunnel atomically so packets never leak during a reconnect. If the tunnel drops, the blackhole Kill Switch traps all IPv4, IPv6, and DNS traffic.',
        points: [
            'Zero-gap tunnel replacement prevents unencrypted drops on server switch',
            'Blackhole Kill Switch sinks all traffic and DNS if the tunnel disconnects',
            'Per-app Split Tunneling and local Wi-Fi printer / AirPlay LAN access',
        ],
        icon: SlidersHorizontal,
    },
    {
        id: 'free-guest',
        label: 'Ad-Free Guest Mode',
        title: 'Free VPN with no ads — connect without an account.',
        description:
            'Most free VPNs monetize traffic with ads or trackers. Shuriko ships zero ad SDKs, keeps optional diagnostics off by default, and lets you start in Guest Mode without creating an account or handing over an email.',
        points: [
            '2 GB/month encrypted quota resetting automatically each month',
            'Start immediately in Guest Mode, no email address required',
            'Identical multi-protocol encryption and blind-token privacy as Pro',
        ],
        icon: Ban,
    },
];

const APP_ICONS: Record<string, LucideIcon> = {
    signal: MessageSquare,
    browser: Globe,
    banking: Landmark,
    printer: Printer,
};

export function FeatureShowcase() {
    const [protocolIdx, setProtocolIdx] = useState(0);
    const [killSwitchOn, setKillSwitchOn] = useState(true);
    const [allowLanOn, setAllowLanOn] = useState(true);
    const [splitIncludeMode, setSplitIncludeMode] = useState(true);
    const [routedApps, setRoutedApps] = useState<Record<string, boolean>>(() =>
        Object.fromEntries(SPLIT_TUNNEL_APPS.map((app) => [app.id, app.defaultRouted])),
    );
    const protocolTabRefs = useRef<(HTMLButtonElement | null)[]>([]);

    const activeProtocol = PROTOCOL_SPECS[protocolIdx] ?? PROTOCOL_SPECS[0];

    const handleProtocolKeyDown = (event: KeyboardEvent<HTMLButtonElement>, idx: number) => {
        const count = PROTOCOL_SPECS.length;
        let nextIdx: number | null = null;
        if (event.key === 'ArrowRight') nextIdx = (idx + 1) % count;
        else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + count) % count;
        else if (event.key === 'Home') nextIdx = 0;
        else if (event.key === 'End') nextIdx = count - 1;
        if (nextIdx === null) return;
        event.preventDefault();
        setProtocolIdx(nextIdx);
        protocolTabRefs.current[nextIdx]?.focus();
    };

    const toggleAppRoute = (id: string) => {
        setRoutedApps((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    const activeCount = Object.values(routedApps).filter(Boolean).length;

    return (
        <section
            id="features"
            className="bg-canvas border-b border-border-subtle py-16 sm:py-24 overflow-x-clip"
        >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col gap-12">
                <div className="max-w-[58ch] flex flex-col gap-3">
                    <p className="text-xs font-semibold tracking-[0.08em] uppercase text-text-muted m-0">
                        Architecture
                    </p>
                    <h2 className="font-display text-3xl sm:text-4xl font-bold leading-[1.08] tracking-[-0.02em] text-text-primary m-0">
                        Free VPN without an account — fast, private, no ads.
                    </h2>
                    <p className="text-base text-text-secondary m-0">
                        Multi-protocol resilience, zero-gap tunnel swaps, no ad SDKs, and granular
                        controls over every app on your device.
                    </p>
                </div>

                {/* Open 2x2 Hairline-Ruled Grid Directly on Canvas (Zero Outer Box Chrome) */}
                <div className="border-t border-border grid grid-cols-1 md:grid-cols-2">
                    {FEATURE_PILLARS.map((pillar, idx) => {
                        const PillarIcon = pillar.icon;
                        const cellBorder = [
                            idx >= 1 ? 'border-t border-border-subtle' : '',
                            idx === 1 ? 'md:border-t-0' : '',
                            idx % 2 === 1
                                ? 'md:border-l md:border-border-subtle md:pl-10'
                                : 'md:pr-10',
                        ]
                            .filter(Boolean)
                            .join(' ');

                        return (
                            <article
                                key={pillar.id}
                                className={`py-8 flex flex-col gap-4 ${cellBorder}`}
                            >
                                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    <PillarIcon
                                        size={14}
                                        className="text-crimson-text shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>{pillar.label}</span>
                                </div>

                                <h3 className="font-display text-xl sm:text-2xl font-bold leading-snug tracking-tight text-text-primary m-0">
                                    {pillar.title}
                                </h3>

                                <p className="text-sm leading-relaxed text-text-secondary m-0 max-w-[52ch]">
                                    {pillar.description}
                                </p>

                                <ul className="m-0 p-0 pt-1 list-none flex flex-col gap-2">
                                    {pillar.points.map((point) => (
                                        <li
                                            key={point}
                                            className="flex items-start gap-2.5 text-xs sm:text-sm text-text-secondary"
                                        >
                                            <Check
                                                size={14}
                                                className="text-text-muted shrink-0 mt-0.5"
                                                aria-hidden="true"
                                            />
                                            <span>{point}</span>
                                        </li>
                                    ))}
                                </ul>
                            </article>
                        );
                    })}
                </div>

                {/* Interactive Protocol & Transport Selector */}
                <div className="rounded-section bg-surface border border-border overflow-hidden flex flex-col">
                    <div className="px-6 py-4 bg-band border-b border-border-subtle flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-col gap-0.5">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                                Protocol Selection
                            </span>
                            <span className="text-sm font-semibold text-text-primary">
                                Inspect how Shuriko adapts to restrictive networks
                            </span>
                        </div>

                        <div
                            role="tablist"
                            aria-label="VPN transport protocols"
                            className="segmented-track flex-wrap rounded-inner bg-canvas border border-border"
                        >
                            {PROTOCOL_SPECS.map((proto, idx) => {
                                const isActive = idx === protocolIdx;
                                return (
                                    <button
                                        key={proto.id}
                                        ref={(el) => {
                                            protocolTabRefs.current[idx] = el;
                                        }}
                                        type="button"
                                        role="tab"
                                        id={`protocol-tab-${proto.id}`}
                                        aria-selected={isActive}
                                        aria-controls={`protocol-panel-${proto.id}`}
                                        tabIndex={isActive ? 0 : -1}
                                        onClick={() => setProtocolIdx(idx)}
                                        onKeyDown={(event) => handleProtocolKeyDown(event, idx)}
                                        className={`btn-tab rounded-xs font-semibold border-0 cursor-pointer ${
                                            isActive
                                                ? 'bg-ink-pill-bg text-ink-pill-fg'
                                                : 'bg-transparent text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        {proto.shortLabel}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div
                        id={`protocol-panel-${activeProtocol.id}`}
                        role="tabpanel"
                        aria-labelledby={`protocol-tab-${activeProtocol.id}`}
                        className="p-6 grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-6 items-start"
                    >
                        <div className="flex flex-col gap-2.5">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <h3 className="font-display text-xl font-bold text-text-primary m-0">
                                    {activeProtocol.name}
                                </h3>
                                <span className="badge-pill rounded-xs bg-emerald-container text-emerald font-mono text-[11px] font-bold">
                                    {activeProtocol.badge}
                                </span>
                                <span className="font-mono text-xs text-text-muted">
                                    {activeProtocol.transport}
                                </span>
                            </div>
                            <p className="text-sm leading-relaxed text-text-secondary m-0 max-w-[56ch]">
                                {activeProtocol.summary}
                            </p>
                        </div>

                        <dl className="m-0 grid grid-cols-1 sm:grid-cols-2 gap-4 lg:border-l lg:border-border-subtle lg:pl-6 text-xs">
                            <div className="flex flex-col gap-1">
                                <dt className="font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    Best For
                                </dt>
                                <dd className="m-0 font-medium text-text-primary leading-relaxed">
                                    {activeProtocol.bestFor}
                                </dd>
                            </div>
                            <div className="flex flex-col gap-1">
                                <dt className="font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    Privacy Guarantee
                                </dt>
                                <dd className="m-0 font-medium text-text-primary leading-relaxed">
                                    {activeProtocol.detail}
                                </dd>
                            </div>
                        </dl>
                    </div>
                </div>

                {/* Framed Interactive Instrument: Per-App Split Tunneling & Leak Controls */}
                <div className="rounded-section bg-surface border border-border overflow-hidden grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] divide-y lg:divide-y-0 lg:divide-x divide-border-subtle">
                    <div className="p-6 flex flex-col gap-4">
                        <div className="flex items-center justify-between gap-2 pb-3 border-b border-border-subtle">
                            <span className="text-sm font-semibold text-text-primary">
                                Try Per-App Split Tunneling
                            </span>
                            <span className="font-mono text-xs font-semibold text-text-muted tabular-nums">
                                {activeCount} of {SPLIT_TUNNEL_APPS.length} via VPN
                            </span>
                        </div>

                        <div className="divide-y divide-border-subtle">
                            {SPLIT_TUNNEL_APPS.map((app) => {
                                const routed = Boolean(routedApps[app.id]);
                                const AppIcon = APP_ICONS[app.id] ?? Globe;
                                return (
                                    <button
                                        key={app.id}
                                        type="button"
                                        aria-pressed={routed}
                                        onClick={() => toggleAppRoute(app.id)}
                                        className="split-row w-full -mx-2 px-2 py-3 rounded-inner bg-transparent border-0 flex items-center justify-between gap-3 text-left cursor-pointer group"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <AppIcon
                                                size={16}
                                                className={
                                                    routed
                                                        ? 'text-text-primary shrink-0'
                                                        : 'text-text-muted shrink-0'
                                                }
                                                aria-hidden="true"
                                            />
                                            <div className="min-w-0">
                                                <div className="text-sm font-semibold text-text-primary truncate group-hover:text-crimson-text transition-colors">
                                                    {app.name}
                                                </div>
                                                <div className="text-xs text-text-muted truncate">
                                                    {app.category}
                                                </div>
                                            </div>
                                        </div>

                                        <span
                                            className={`split-row-badge badge-pill rounded-xs font-mono text-xs font-bold shrink-0 ${
                                                routed
                                                    ? 'bg-emerald-container text-emerald'
                                                    : 'bg-band text-text-muted border border-border-subtle'
                                            }`}
                                        >
                                            {routed ? 'VPN' : 'Direct'}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="p-6 bg-band/45 flex flex-col justify-between gap-6">
                        <div className="flex flex-col gap-1">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                                Native Client Safeguards
                            </span>
                            <h3 className="font-display text-lg font-bold text-text-primary m-0">
                                Leak Protection Controls
                            </h3>
                        </div>

                        <div className="divide-y divide-border-subtle">
                            <div className="py-3.5 first:pt-0 flex items-center justify-between gap-4">
                                <div>
                                    <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-primary">
                                        <ShieldCheck
                                            size={14}
                                            className="text-crimson-text shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span>Blackhole Kill Switch</span>
                                    </div>
                                    <div className="text-xs text-text-muted">
                                        Sinks all traffic and DNS with zero-gap swaps if the tunnel
                                        drops
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setKillSwitchOn((prev) => !prev)}
                                    aria-pressed={killSwitchOn}
                                    className={`btn-sm rounded-xs font-mono text-xs font-bold border cursor-pointer ${
                                        killSwitchOn
                                            ? 'bg-ink-pill-bg text-ink-pill-fg border-transparent'
                                            : 'bg-surface border-border text-text-muted'
                                    }`}
                                >
                                    {killSwitchOn ? 'Locked On' : 'Paused'}
                                </button>
                            </div>

                            <div className="py-3.5 flex items-center justify-between gap-4">
                                <div>
                                    <div className="text-sm font-semibold text-text-primary">
                                        Local Network Access
                                    </div>
                                    <div className="text-xs text-text-muted">
                                        Keep home printers &amp; AirPlay reachable on Wi-Fi
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setAllowLanOn((prev) => !prev)}
                                    aria-pressed={allowLanOn}
                                    className={`btn-sm rounded-xs font-mono text-xs font-bold border cursor-pointer ${
                                        allowLanOn
                                            ? 'bg-emerald-container text-emerald border-emerald/40'
                                            : 'bg-surface border-border text-text-muted'
                                    }`}
                                >
                                    {allowLanOn ? 'Allow LAN' : 'Isolated'}
                                </button>
                            </div>

                            <div className="py-3.5 last:pb-0 flex items-center justify-between gap-4">
                                <div>
                                    <div className="text-sm font-semibold text-text-primary">
                                        Routing Mode
                                    </div>
                                    <div className="text-xs text-text-muted">
                                        Choose allowlist or denylist per application
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSplitIncludeMode((prev) => !prev)}
                                    aria-pressed={splitIncludeMode}
                                    className="btn-sm rounded-xs font-mono text-xs font-bold bg-surface border border-border text-text-primary cursor-pointer"
                                >
                                    {splitIncludeMode ? 'Include Apps' : 'Exclude Apps'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default FeatureShowcase;
