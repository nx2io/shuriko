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
import { useState } from 'react';
import { SPLIT_TUNNEL_APPS } from '../data/landingData.ts';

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
        id: 'free-guest',
        label: 'Ad-Free Guest Mode',
        title: 'Connect in one tap without an account.',
        description:
            'Most free VPNs monetize traffic with ads or trackers. Shuriko ships zero ad SDKs and lets you open a tunnel immediately in Guest Mode.',
        points: [
            '2 GB/month encrypted quota resetting automatically each month',
            'Start immediately in Guest Mode, no email address required',
            'Identical WireGuard® encryption and blind-token privacy as Pro',
        ],
        icon: Ban,
    },
    {
        id: 'ram-only',
        label: 'Diskless Servers',
        title: 'Nothing written to disk. Nothing tied to you.',
        description:
            'Every Shuriko exit runs strictly in volatile memory with no user databases or activity log files. Rebooting or disconnecting wipes active state immediately.',
        points: [
            'Active tunnels run strictly in volatile RAM with zero disk writes',
            'Exit servers never store names, emails, or billing records',
            'Expired session keys wipe automatically from memory every 30 seconds',
        ],
        icon: Cpu,
    },
    {
        id: 'wireguard-dns',
        label: 'WireGuard® & Private DNS',
        title: 'Low-latency encryption with in-tunnel DNS.',
        description:
            'Every tunnel uses modern WireGuard® for instant handshakes and resolves DNS directly inside your encrypted connection, preventing ISP or Wi-Fi snooping.',
        points: [
            'Modern WireGuard® protocol built for fast handshakes and battery life',
            'Private DNS resolution runs inside your encrypted tunnel with zero leaks',
            'Fresh ephemeral session keys rotate automatically every session',
        ],
        icon: Zap,
    },
    {
        id: 'app-controls',
        label: 'App & Leak Controls',
        title: 'Per-app split tunneling & always-on Kill Switch.',
        description:
            'Choose which apps route through Shuriko, keep local home printers and smart devices reachable on Wi-Fi, and block traffic if a connection drops.',
        points: [
            'Route selected apps through the VPN while local tools stay direct',
            'Keep home printers and smart devices accessible on local Wi-Fi',
            'Always-on Kill Switch blocks unencrypted traffic if the tunnel drops',
        ],
        icon: SlidersHorizontal,
    },
];

const APP_ICONS: Record<string, LucideIcon> = {
    signal: MessageSquare,
    browser: Globe,
    banking: Landmark,
    printer: Printer,
};

export function FeatureShowcase() {
    const [killSwitchOn, setKillSwitchOn] = useState(true);
    const [allowLanOn, setAllowLanOn] = useState(true);
    const [splitIncludeMode, setSplitIncludeMode] = useState(true);
    const [routedApps, setRoutedApps] = useState<Record<string, boolean>>(() =>
        Object.fromEntries(SPLIT_TUNNEL_APPS.map((app) => [app.id, app.defaultRouted])),
    );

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
                        Built for everyday speed and verifiable privacy.
                    </h2>
                    <p className="text-base text-text-secondary m-0">
                        No ad SDKs, no disk logs, and granular controls over every app on your
                        device.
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
                                        <span>Kill Switch</span>
                                    </div>
                                    <div className="text-xs text-text-muted">
                                        Blocks all traffic if the WireGuard® tunnel drops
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
