// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { AnimatePresence, motion } from 'framer-motion';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
    ArrowDown,
    ArrowRight,
    Ban,
    Check,
    Cpu,
    DatabaseZap,
    Globe,
    HardDrive,
    Landmark,
    Lock,
    type LucideIcon,
    MessageSquare,
    Network,
    Printer,
    ShieldCheck,
    SlidersHorizontal,
    TimerReset,
    UserCheck,
    Zap,
} from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { SPLIT_TUNNEL_APPS } from '../data/landingData.ts';
import { ensureScrollTrigger } from '../hooks/useLenisGsap.ts';

interface FeatureShowcaseProps {
    reducedMotion: boolean;
}

type ChapterId = 'free-guest' | 'ram-only' | 'wireguard-dns' | 'app-controls';

interface FeatureChapter {
    id: ChapterId;
    step: string;
    shortLabel: string;
    eyebrow: string;
    title: string;
    description: string;
    highlights: string[];
    icon: LucideIcon;
    accentTone: 'emerald' | 'crimson';
}

const FEATURE_CHAPTERS: FeatureChapter[] = [
    {
        id: 'free-guest',
        step: '01',
        shortLabel: 'Guest Free',
        eyebrow: 'Free Forever, Zero Ads',
        title: '2 GB/month free. Guest mode in one tap.',
        description:
            'Most free VPNs make money from intrusive ads or hidden tracking. Shuriko keeps every app completely ad-free and lets you connect in Guest Mode without entering an email address or credit card.',
        highlights: [
            '2 GB/month encrypted data resetting automatically every month',
            'Start right away in Guest Mode, no email address required',
            'Same WireGuard® speed and blind-token privacy as Pro',
        ],
        icon: Ban,
        accentTone: 'emerald',
    },
    {
        id: 'ram-only',
        step: '02',
        shortLabel: 'RAM-Only',
        eyebrow: 'Diskless RAM-Only Servers',
        title: 'Nothing written to disk. Nothing tied to you.',
        description:
            'Every Shuriko VPN location runs strictly in volatile memory without user databases or activity log files. Rebooting or disconnecting clears everything instantly.',
        highlights: [
            'Active tunnels run strictly in volatile RAM with zero hard-drive writes',
            'Exit servers never store names, emails, or billing records',
            'Expired session keys wipe automatically from memory every 30 seconds',
        ],
        icon: Cpu,
        accentTone: 'crimson',
    },
    {
        id: 'wireguard-dns',
        step: '03',
        shortLabel: 'WireGuard®',
        eyebrow: 'Fast WireGuard® & Private DNS',
        title: 'High-speed encryption with built-in private DNS.',
        description:
            'Every connection uses modern WireGuard® encryption for low-latency browsing and resolves your DNS requests directly inside the tunnel, never leaking lookups to your ISP or ad resolvers.',
        highlights: [
            'Modern WireGuard® protocol built for instant handshakes and low latency',
            'Private DNS resolution runs directly inside your encrypted tunnel',
            'Fresh ephemeral session keys rotate automatically with every session',
        ],
        icon: Zap,
        accentTone: 'crimson',
    },
    {
        id: 'app-controls',
        step: '04',
        shortLabel: 'App Controls',
        eyebrow: 'Smart App & Leak Controls',
        title: 'Per-app split tunneling & always-on Kill Switch.',
        description:
            'Choose which apps use the VPN tunnel, keep home printers and local smart devices reachable on Wi-Fi, and enable the Kill Switch to block leaks if your connection drops.',
        highlights: [
            'Route selected apps through the VPN while local tools stay direct',
            'Keep home printers and smart devices accessible on your local Wi-Fi',
            'Always-on Kill Switch blocks traffic immediately if the tunnel drops',
        ],
        icon: SlidersHorizontal,
        accentTone: 'crimson',
    },
];

const APP_ICONS: Record<string, LucideIcon> = {
    signal: MessageSquare,
    browser: Globe,
    banking: Landmark,
    printer: Printer,
};

function GuestQuotaVisual({ reducedMotion }: { reducedMotion: boolean }) {
    return (
        <div className="rounded-card bg-canvas border border-border p-5 flex flex-col gap-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-border-subtle">
                <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-text-secondary">
                    <UserCheck size={14} className="text-emerald shrink-0" aria-hidden="true" />
                    <span>Guest Access</span>
                </span>
                <span className="badge-pill rounded-xs bg-emerald-container text-emerald font-mono text-xs font-bold shrink-0">
                    0 Ad Trackers
                </span>
            </div>

            <div className="p-4 rounded-inner bg-band border border-border-subtle flex flex-col gap-3">
                <div className="flex items-baseline justify-between font-mono text-xs">
                    <span className="text-text-secondary">Monthly Encrypted Quota</span>
                    <span className="font-bold text-text-primary tabular-nums">2.00 / 2.00 GB</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-surface-high overflow-hidden">
                    <motion.div
                        initial={reducedMotion ? false : { scaleX: 0.12 }}
                        animate={{ scaleX: 1 }}
                        transition={
                            reducedMotion
                                ? { duration: 0 }
                                : { type: 'spring', duration: 0.55, bounce: 0 }
                        }
                        className="w-full h-full rounded-full bg-emerald origin-left"
                    />
                </div>
                <div className="font-mono text-xs text-text-muted">
                    Resets automatically every month, no credit card required
                </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
                {[
                    { label: 'Sign-Up', value: 'No Email' },
                    { label: 'Ad SDKs', value: 'Zero Ads' },
                    { label: 'Tracking', value: '0 Trackers' },
                ].map((stat) => (
                    <div
                        key={stat.label}
                        className="p-3 rounded-inner bg-surface border border-border-subtle flex flex-col gap-1"
                    >
                        <span className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
                            {stat.label}
                        </span>
                        <span className="font-display text-xs sm:text-sm font-bold text-text-primary">
                            {stat.value}
                        </span>
                    </div>
                ))}
            </div>

            <a
                href="#download"
                className="btn-md w-full rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-display text-xs font-semibold tracking-wide no-underline transition-colors"
            >
                <span>Continue as Guest, No Email</span>
                <ArrowRight size={14} aria-hidden="true" />
            </a>
        </div>
    );
}

function RamOnlyVisual() {
    return (
        <div className="rounded-card bg-canvas border border-border p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-border-subtle">
                <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-text-secondary">
                    <Cpu size={14} className="text-crimson shrink-0" aria-hidden="true" />
                    <span>Diskless Server Architecture</span>
                </span>
                <span className="badge-pill rounded-xs bg-emerald-container text-emerald font-mono text-xs font-bold shrink-0">
                    RAM-Only
                </span>
            </div>

            <div
                role="group"
                aria-label="Diagram showing encrypted traffic routed through volatile server memory with no disk storage"
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
            >
                <div className="flex-1 min-w-0 rounded-inner bg-surface border border-border px-3 py-3 text-center">
                    <div className="font-display text-xs font-bold text-text-primary">Your App</div>
                    <div className="font-mono text-xs text-text-muted mt-0.5">Unlinked Pass</div>
                </div>

                <div
                    className="flex items-center justify-center shrink-0 text-crimson"
                    aria-hidden="true"
                >
                    <ArrowRight size={14} className="hidden sm:block" />
                    <ArrowDown size={14} className="sm:hidden" />
                </div>

                <div className="flex-1 min-w-0 rounded-inner bg-emerald-container border border-emerald/45 px-3 py-3 text-center">
                    <div className="font-display text-xs font-bold text-emerald">Server RAM</div>
                    <div className="font-mono text-xs text-text-secondary mt-0.5">30s Key Wipe</div>
                </div>

                <div
                    className="flex items-center justify-center shrink-0 text-emerald"
                    aria-hidden="true"
                >
                    <ArrowRight size={14} className="hidden sm:block" />
                    <ArrowDown size={14} className="sm:hidden" />
                </div>

                <div className="flex-1 min-w-0 rounded-inner bg-band border border-border px-3 py-3 text-center">
                    <div className="font-display text-xs font-bold text-text-primary">No Disks</div>
                    <div className="font-mono text-xs text-text-muted mt-0.5">0 Logs Saved</div>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
                <div className="p-3 rounded-inner bg-band border border-border-subtle flex items-center gap-3">
                    <HardDrive size={15} className="text-crimson shrink-0" aria-hidden="true" />
                    <div className="text-xs text-text-secondary">
                        <strong className="text-text-primary">No hard drives for traffic:</strong>{' '}
                        Active tunnels live strictly in volatile memory.
                    </div>
                </div>
                <div className="p-3 rounded-inner bg-band border border-border-subtle flex items-center gap-3">
                    <DatabaseZap size={15} className="text-emerald shrink-0" aria-hidden="true" />
                    <div className="text-xs text-text-secondary">
                        <strong className="text-text-primary">No user database on exits:</strong>{' '}
                        VPN locations never hold names, emails, or billing records.
                    </div>
                </div>
                <div className="p-3 rounded-inner bg-band border border-border-subtle flex items-center gap-3">
                    <TimerReset size={15} className="text-crimson shrink-0" aria-hidden="true" />
                    <div className="text-xs text-text-secondary">
                        <strong className="text-text-primary">Cleared every 30 seconds:</strong>{' '}
                        Expired session keys wipe automatically from memory.
                    </div>
                </div>
            </div>

            <div className="flex flex-wrap gap-2 font-mono text-xs text-text-secondary pt-1">
                <span className="badge-pill rounded-xs bg-band border border-border-subtle">
                    <Cpu size={12} className="text-crimson shrink-0" aria-hidden="true" />
                    <span>Volatile RAM Only</span>
                </span>
                <span className="badge-pill rounded-xs bg-band border border-border-subtle">
                    <ShieldCheck size={12} className="text-emerald shrink-0" aria-hidden="true" />
                    <span>30s Session Wipe</span>
                </span>
            </div>
        </div>
    );
}

function WireGuardDnsVisual() {
    return (
        <div className="rounded-card bg-canvas border border-border p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-border-subtle">
                <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-text-secondary">
                    <Lock size={14} className="text-emerald shrink-0" aria-hidden="true" />
                    <span>Encrypted Tunnel &amp; DNS</span>
                </span>
                <span className="badge-pill rounded-xs bg-emerald-container text-emerald font-mono text-xs font-bold shrink-0">
                    Zero DNS Leaks
                </span>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="flex-1 min-w-0 rounded-inner bg-surface border border-border px-3 py-3 text-center">
                    <div className="font-display text-xs font-bold text-text-primary">
                        Your Device
                    </div>
                    <div className="font-mono text-xs text-text-muted mt-0.5">Encrypted Query</div>
                </div>

                <div
                    className="flex items-center justify-center shrink-0 text-crimson"
                    aria-hidden="true"
                >
                    <ArrowRight size={14} className="hidden sm:block" />
                    <ArrowDown size={14} className="sm:hidden" />
                </div>

                <div className="flex-1 min-w-0 rounded-inner bg-crimson-container/45 border border-crimson/45 px-3 py-3 text-center">
                    <div className="font-display text-xs font-bold text-text-primary">
                        WireGuard®
                    </div>
                    <div className="font-mono text-xs text-text-secondary mt-0.5">
                        Ephemeral Keys
                    </div>
                </div>

                <div
                    className="flex items-center justify-center shrink-0 text-emerald"
                    aria-hidden="true"
                >
                    <ArrowRight size={14} className="hidden sm:block" />
                    <ArrowDown size={14} className="sm:hidden" />
                </div>

                <div className="flex-1 min-w-0 rounded-inner bg-emerald-container/60 border border-emerald/40 px-3 py-3 text-center">
                    <div className="font-display text-xs font-bold text-emerald">Private DNS</div>
                    <div className="font-mono text-xs text-text-secondary mt-0.5">
                        ISP Blindfolded
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-inner bg-band border border-border-subtle flex flex-col gap-1">
                    <div className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                        VPN Protocol
                    </div>
                    <div className="font-display text-sm sm:text-base font-bold text-text-primary">
                        Modern WireGuard®
                    </div>
                </div>
                <div className="p-3.5 rounded-inner bg-band border border-border-subtle flex flex-col gap-1">
                    <div className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                        Session Cleanup
                    </div>
                    <div className="font-display text-sm sm:text-base font-bold text-text-primary">
                        Every 30 Seconds
                    </div>
                </div>
                <div className="p-3.5 rounded-inner bg-band border border-border-subtle flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                        <Lock size={12} className="text-emerald shrink-0" aria-hidden="true" />
                        <span>Private DNS</span>
                    </div>
                    <div className="font-display text-sm font-semibold text-text-primary">
                        Encrypted In-Tunnel
                    </div>
                </div>
                <div className="p-3.5 rounded-inner bg-band border border-border-subtle flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                        <Network size={12} className="text-crimson shrink-0" aria-hidden="true" />
                        <span>Key Rotation</span>
                    </div>
                    <div className="font-display text-sm font-semibold text-text-primary">
                        Fresh Ephemeral Keys
                    </div>
                </div>
            </div>
        </div>
    );
}

interface SplitTunnelVisualProps {
    routedApps: Record<string, boolean>;
    onToggleAppRoute: (id: string) => void;
    killSwitchOn: boolean;
    onToggleKillSwitch: () => void;
    allowLanOn: boolean;
    onToggleAllowLan: () => void;
    splitIncludeMode: boolean;
    onToggleSplitMode: () => void;
}

function SplitTunnelVisual({
    routedApps,
    onToggleAppRoute,
    killSwitchOn,
    onToggleKillSwitch,
    allowLanOn,
    onToggleAllowLan,
    splitIncludeMode,
    onToggleSplitMode,
}: SplitTunnelVisualProps) {
    const activeCount = Object.values(routedApps).filter(Boolean).length;

    return (
        <div className="rounded-card bg-canvas border border-border p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border-subtle font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                <span>Apps Routed via VPN</span>
                <span className="text-crimson-text tabular-nums">{activeCount} active</span>
            </div>

            <div className="grid grid-cols-1 gap-2">
                {SPLIT_TUNNEL_APPS.map((app) => {
                    const routed = Boolean(routedApps[app.id]);
                    const AppIcon = APP_ICONS[app.id] ?? Globe;
                    return (
                        <button
                            key={app.id}
                            type="button"
                            aria-pressed={routed}
                            onClick={() => onToggleAppRoute(app.id)}
                            className={`w-full px-3.5 py-2.5 rounded-inner border flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                                routed
                                    ? 'bg-surface border-crimson/55'
                                    : 'bg-surface/60 border-border-subtle hover:border-border'
                            }`}
                        >
                            <div className="flex items-center gap-3 min-w-0">
                                <span
                                    className={`w-8 h-8 rounded-xs flex items-center justify-center shrink-0 transition-colors ${
                                        routed
                                            ? 'bg-crimson-container text-on-crimson-container'
                                            : 'bg-band text-text-muted border border-border-subtle'
                                    }`}
                                    aria-hidden="true"
                                >
                                    <AppIcon size={15} />
                                </span>
                                <div className="min-w-0">
                                    <div className="font-display text-xs font-bold text-text-primary truncate">
                                        {app.name}
                                    </div>
                                    <div className="font-mono text-xs text-text-muted truncate">
                                        {app.category}
                                    </div>
                                </div>
                            </div>

                            <span
                                className={`badge-pill rounded-xs font-mono text-xs font-bold shrink-0 transition-colors ${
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

            <div className="rounded-inner bg-band border border-border-subtle p-3.5 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-2 font-semibold text-text-primary">
                        <ShieldCheck
                            size={14}
                            className="text-crimson shrink-0"
                            aria-hidden="true"
                        />
                        <span>Kill Switch</span>
                    </span>
                    <button
                        type="button"
                        onClick={onToggleKillSwitch}
                        aria-pressed={killSwitchOn}
                        className={`btn-sm rounded-full font-mono text-xs font-bold border cursor-pointer transition-colors ${
                            killSwitchOn
                                ? 'bg-crimson text-[#fcfbf7] border-crimson'
                                : 'bg-surface border-border text-text-muted'
                        }`}
                    >
                        {killSwitchOn ? 'Locked On' : 'Paused'}
                    </button>
                </div>

                <div className="flex items-center justify-between gap-3 text-xs pt-2.5 border-t border-border-subtle">
                    <span className="font-semibold text-text-primary">Local Network Access</span>
                    <button
                        type="button"
                        onClick={onToggleAllowLan}
                        aria-pressed={allowLanOn}
                        className={`btn-sm rounded-full font-mono text-xs font-bold border cursor-pointer transition-colors ${
                            allowLanOn
                                ? 'bg-emerald-container text-emerald border-emerald/40'
                                : 'bg-surface border-border text-text-muted'
                        }`}
                    >
                        {allowLanOn ? 'Allow LAN' : 'Isolated'}
                    </button>
                </div>

                <div className="flex items-center justify-between gap-3 text-xs pt-2.5 border-t border-border-subtle">
                    <span className="font-semibold text-text-primary">Split Tunneling</span>
                    <button
                        type="button"
                        onClick={onToggleSplitMode}
                        aria-pressed={splitIncludeMode}
                        className="btn-sm rounded-full font-mono text-xs font-bold bg-surface border border-border text-text-primary cursor-pointer"
                    >
                        {splitIncludeMode ? 'Include Apps' : 'Exclude Apps'}
                    </button>
                </div>
            </div>
        </div>
    );
}

export function FeatureShowcase({ reducedMotion }: FeatureShowcaseProps) {
    const [activeIdx, setActiveIdx] = useState(0);
    const [killSwitchOn, setKillSwitchOn] = useState(true);
    const [allowLanOn, setAllowLanOn] = useState(true);
    const [splitIncludeMode, setSplitIncludeMode] = useState(true);
    const [routedApps, setRoutedApps] = useState<Record<string, boolean>>(() =>
        Object.fromEntries(SPLIT_TUNNEL_APPS.map((app) => [app.id, app.defaultRouted])),
    );

    const sectionRef = useRef<HTMLElement | null>(null);
    const chaptersWrapRef = useRef<HTMLDivElement | null>(null);
    const railFillRef = useRef<HTMLDivElement | null>(null);
    const chapterRefs = useRef<(HTMLElement | null)[]>([]);
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const scrollLockUntilRef = useRef<number>(0);

    const toggleAppRoute = (id: string) => {
        setRoutedApps((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    // Sync active feature chapter and progress rail with scroll position on desktop
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const desktopQuery = window.matchMedia('(min-width: 1024px)');

        let ctx: gsap.Context | null = null;
        let observer: IntersectionObserver | null = null;

        const teardown = () => {
            ctx?.revert();
            ctx = null;
            observer?.disconnect();
            observer = null;
        };

        const setup = () => {
            teardown();
            const chapters = chapterRefs.current.filter((el): el is HTMLElement => Boolean(el));
            if (chapters.length === 0) return;

            if (!desktopQuery.matches || reducedMotion) {
                if (!desktopQuery.matches) return;
                observer = new IntersectionObserver(
                    (entries) => {
                        for (const entry of entries) {
                            if (!entry.isIntersecting) continue;
                            const idxAttr = entry.target.getAttribute('data-chapter-index');
                            if (idxAttr !== null) {
                                const parsed = Number.parseInt(idxAttr, 10);
                                if (!Number.isNaN(parsed)) setActiveIdx(parsed);
                            }
                        }
                    },
                    { rootMargin: '-42% 0px -42% 0px', threshold: 0 },
                );
                for (const el of chapters) observer.observe(el);
                return;
            }

            ensureScrollTrigger();

            ctx = gsap.context(() => {
                const headerEl = sectionRef.current?.querySelector<HTMLElement>(
                    '[data-features-header]',
                );
                if (headerEl) {
                    gsap.fromTo(
                        headerEl,
                        { y: 14, opacity: 0.01 },
                        {
                            y: 0,
                            opacity: 1,
                            duration: 0.48,
                            ease: 'power3.out',
                            clearProps: 'transform,opacity',
                            scrollTrigger: {
                                trigger: headerEl,
                                start: 'top 88%',
                                once: true,
                            },
                        },
                    );
                }

                if (chaptersWrapRef.current && railFillRef.current) {
                    gsap.fromTo(
                        railFillRef.current,
                        { scaleY: 0.08 },
                        {
                            scaleY: 1,
                            ease: 'none',
                            scrollTrigger: {
                                trigger: chaptersWrapRef.current,
                                start: 'top 52%',
                                end: 'bottom 52%',
                                scrub: true,
                            },
                        },
                    );
                }

                chapters.forEach((chapterEl, idx) => {
                    ScrollTrigger.create({
                        trigger: chapterEl,
                        start: 'top 52%',
                        end: 'bottom 52%',
                        onEnter: () => {
                            if (performance.now() < scrollLockUntilRef.current) return;
                            setActiveIdx(idx);
                        },
                        onEnterBack: () => {
                            if (performance.now() < scrollLockUntilRef.current) return;
                            setActiveIdx(idx);
                        },
                    });
                });
            }, sectionRef);
        };

        setup();
        desktopQuery.addEventListener('change', setup);
        return () => {
            desktopQuery.removeEventListener('change', setup);
            teardown();
        };
    }, [reducedMotion]);

    const jumpToChapter = (idx: number, shouldScroll = true) => {
        setActiveIdx(idx);
        if (!shouldScroll) return;
        const target = chapterRefs.current[idx];
        if (!target) return;
        if (!reducedMotion && typeof performance !== 'undefined') {
            scrollLockUntilRef.current = performance.now() + 750;
        }
        target.scrollIntoView({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'center',
        });
    };

    const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, idx: number) => {
        const count = FEATURE_CHAPTERS.length;
        let nextIdx: number | null = null;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            nextIdx = (idx + 1) % count;
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            nextIdx = (idx - 1 + count) % count;
        } else if (event.key === 'Home') {
            nextIdx = 0;
        } else if (event.key === 'End') {
            nextIdx = count - 1;
        }
        if (nextIdx === null) return;
        event.preventDefault();
        jumpToChapter(nextIdx, true);
        tabRefs.current[nextIdx]?.focus();
    };

    const renderChapterVisual = (id: ChapterId) => {
        switch (id) {
            case 'free-guest':
                return <GuestQuotaVisual reducedMotion={reducedMotion} />;
            case 'ram-only':
                return <RamOnlyVisual />;
            case 'wireguard-dns':
                return <WireGuardDnsVisual />;
            case 'app-controls':
                return (
                    <SplitTunnelVisual
                        routedApps={routedApps}
                        onToggleAppRoute={toggleAppRoute}
                        killSwitchOn={killSwitchOn}
                        onToggleKillSwitch={() => setKillSwitchOn((prev) => !prev)}
                        allowLanOn={allowLanOn}
                        onToggleAllowLan={() => setAllowLanOn((prev) => !prev)}
                        splitIncludeMode={splitIncludeMode}
                        onToggleSplitMode={() => setSplitIncludeMode((prev) => !prev)}
                    />
                );
        }
    };

    const activeChapter = FEATURE_CHAPTERS[activeIdx] ?? FEATURE_CHAPTERS[0];
    const stageProgressScale = (activeIdx + 1) / FEATURE_CHAPTERS.length;

    return (
        <section
            ref={sectionRef}
            id="features"
            className="bg-band border-y border-border-subtle py-14 sm:py-20 overflow-x-clip"
        >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col gap-10 lg:gap-14">
                <div data-features-header className="max-w-[64ch] flex flex-col gap-3">
                    <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson-text">
                        CORE PRIVACY FEATURES
                    </span>
                    <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                        Built for everyday speed and real privacy.
                    </h2>
                    <p className="text-base text-text-secondary m-0">
                        From an ad-free Free plan with Guest access to RAM-only servers and per-app
                        routing controls, scroll through each protection layer one step at a time.
                    </p>
                </div>

                {/* Focused Scrollytelling Layout: Scroll Chapters (Left) + Sticky Interactive Stage (Right) */}
                <div className="grid grid-cols-1 lg:grid-cols-[0.92fr_1.08fr] gap-8 lg:gap-12 xl:gap-16 lg:items-start">
                    {/* Left Column: Focused Narrative Chapters */}
                    <div
                        ref={chaptersWrapRef}
                        className="relative flex flex-col gap-6 lg:gap-0 lg:pl-8"
                    >
                        {/* Vertical Scroll Progress Track (Desktop) */}
                        <div
                            aria-hidden="true"
                            className="seal-rail-track hidden lg:block absolute left-0 top-14 bottom-14 w-[2px] rounded-full"
                        >
                            <div
                                ref={railFillRef}
                                style={
                                    reducedMotion
                                        ? { transform: `scaleY(${stageProgressScale})` }
                                        : undefined
                                }
                                className="seal-rail-fill w-full h-full origin-top"
                            />
                        </div>

                        {FEATURE_CHAPTERS.map((chapter, idx) => {
                            const isActive = idx === activeIdx;
                            const ChapterIcon = chapter.icon;
                            const badgeToneClasses =
                                chapter.accentTone === 'emerald'
                                    ? 'bg-emerald-container text-emerald'
                                    : 'bg-crimson-container/70 text-on-crimson-container';

                            return (
                                <article
                                    key={chapter.id}
                                    ref={(el) => {
                                        chapterRefs.current[idx] = el;
                                    }}
                                    data-chapter-index={idx}
                                    data-active={isActive ? 'true' : 'false'}
                                    onClick={(event) => {
                                        if (isActive) return;
                                        const interactive = (
                                            event.target as HTMLElement | null
                                        )?.closest('a, button');
                                        if (interactive) return;
                                        jumpToChapter(idx, true);
                                    }}
                                    className={`relative rounded-section lg:rounded-none bg-surface lg:bg-transparent border border-border lg:border-0 p-5 sm:p-6 lg:px-0 lg:py-16 lg:min-h-[54vh] flex flex-col justify-center gap-4 transition-opacity duration-300 ease-[var(--ease-out)] ${
                                        isActive
                                            ? 'lg:opacity-100'
                                            : reducedMotion
                                              ? 'lg:opacity-100 lg:cursor-pointer'
                                              : 'lg:opacity-35 lg:hover:opacity-75 lg:cursor-pointer'
                                    }`}
                                >
                                    {/* Rail Marker Dot (Desktop) */}
                                    <span
                                        aria-hidden="true"
                                        className={`hidden lg:flex items-center justify-center absolute -left-[39px] top-1/2 -translate-y-1/2 w-4 h-4 rounded-full border transition-colors duration-200 ${
                                            isActive
                                                ? 'bg-crimson border-crimson-bright'
                                                : 'bg-band border-border'
                                        }`}
                                    >
                                        <span
                                            className={`w-1.5 h-1.5 rounded-full transition-colors duration-200 ${
                                                isActive ? 'bg-[#fcfbf7]' : 'bg-text-faint'
                                            }`}
                                        />
                                    </span>

                                    <div className="flex flex-wrap items-center gap-2.5">
                                        <span
                                            data-active={isActive ? 'true' : 'false'}
                                            className="step-badge"
                                        >
                                            {chapter.step}
                                        </span>
                                        <span
                                            className={`badge-pill rounded-xs font-mono text-xs font-bold uppercase tracking-wider ${badgeToneClasses}`}
                                        >
                                            <ChapterIcon
                                                size={12}
                                                className="shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span>{chapter.eyebrow}</span>
                                        </span>
                                    </div>

                                    <h3 className="font-display text-2xl sm:text-3xl font-bold leading-tight tracking-tight text-text-primary m-0">
                                        {chapter.title}
                                    </h3>

                                    <p className="text-sm sm:text-base leading-relaxed text-text-secondary m-0 max-w-[54ch]">
                                        {chapter.description}
                                    </p>

                                    <ul className="m-0 p-0 list-none flex flex-col gap-2.5 pt-1">
                                        {chapter.highlights.map((item) => (
                                            <li
                                                key={item}
                                                className="flex items-start gap-2.5 text-xs sm:text-sm text-text-primary"
                                            >
                                                <Check
                                                    size={15}
                                                    className="text-emerald shrink-0 mt-0.5"
                                                    aria-hidden="true"
                                                />
                                                <span>{item}</span>
                                            </li>
                                        ))}
                                    </ul>

                                    {/* Mobile / Tablet Inline Interactive Visual */}
                                    <div className="lg:hidden mt-3">
                                        {renderChapterVisual(chapter.id)}
                                    </div>
                                </article>
                            );
                        })}
                    </div>

                    {/* Right Column (Desktop): Sticky Interactive Feature Stage */}
                    <div className="hidden lg:block lg:sticky lg:top-24">
                        <div className="rounded-section bg-surface border border-border overflow-hidden flex flex-col">
                            {/* Continuous Step Progress Bar */}
                            <div aria-hidden="true" className="seal-rail-track h-[2px] w-full">
                                <div
                                    style={{ transform: `scaleX(${stageProgressScale})` }}
                                    className="seal-rail-fill h-full w-full origin-left transition-transform duration-300 ease-[var(--ease-out)]"
                                />
                            </div>

                            {/* Stage Navigation Bar */}
                            <div className="px-4 py-3 border-b border-border-subtle bg-canvas/80 flex items-center justify-between gap-3">
                                <div
                                    role="tablist"
                                    aria-label="Core privacy feature showcase"
                                    className="segmented-track relative isolate rounded-inner bg-band border border-border-subtle"
                                >
                                    {FEATURE_CHAPTERS.map((chapter, idx) => {
                                        const isActive = idx === activeIdx;
                                        return (
                                            <button
                                                key={chapter.id}
                                                ref={(el) => {
                                                    tabRefs.current[idx] = el;
                                                }}
                                                type="button"
                                                role="tab"
                                                id={`feature-tab-${chapter.id}`}
                                                aria-selected={isActive}
                                                aria-controls={`feature-stage-${chapter.id}`}
                                                tabIndex={isActive ? 0 : -1}
                                                onClick={() => jumpToChapter(idx, true)}
                                                onKeyDown={(event) => handleTabKeyDown(event, idx)}
                                                className={`relative btn-tab rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                                    isActive
                                                        ? 'text-[#fcfbf7]'
                                                        : 'bg-transparent text-text-secondary hover:text-text-primary'
                                                }`}
                                            >
                                                {isActive && (
                                                    <motion.span
                                                        layoutId="feature-stage-pill"
                                                        transition={
                                                            reducedMotion
                                                                ? { duration: 0 }
                                                                : {
                                                                      type: 'spring',
                                                                      duration: 0.34,
                                                                      bounce: 0,
                                                                  }
                                                        }
                                                        className="absolute inset-0 z-0 rounded-xs bg-crimson"
                                                    />
                                                )}
                                                <span className="relative z-10 flex items-center gap-1.5">
                                                    <span className="font-mono text-[11px] opacity-80">
                                                        {chapter.step}
                                                    </span>
                                                    <span>{chapter.shortLabel}</span>
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <span className="font-mono text-xs font-semibold text-text-muted tabular-nums shrink-0">
                                    {activeChapter.step} / 0{FEATURE_CHAPTERS.length}
                                </span>
                            </div>

                            {/* Dedicated Active Visual Stage */}
                            <div className="p-6 xl:p-7 min-h-[450px] flex flex-col justify-center bg-dot-grid">
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.div
                                        key={activeChapter.id}
                                        id={`feature-stage-${activeChapter.id}`}
                                        role="tabpanel"
                                        aria-labelledby={`feature-tab-${activeChapter.id}`}
                                        initial={
                                            reducedMotion
                                                ? false
                                                : { opacity: 0, y: 12, filter: 'blur(4px)' }
                                        }
                                        animate={{
                                            opacity: 1,
                                            y: 0,
                                            filter: 'blur(0px)',
                                            transition: reducedMotion
                                                ? { duration: 0 }
                                                : { type: 'spring', duration: 0.42, bounce: 0 },
                                        }}
                                        exit={
                                            reducedMotion
                                                ? { opacity: 0, transition: { duration: 0 } }
                                                : {
                                                      opacity: 0,
                                                      y: -6,
                                                      filter: 'blur(3px)',
                                                      transition: {
                                                          duration: 0.16,
                                                          ease: [0.23, 1, 0.32, 1],
                                                      },
                                                  }
                                        }
                                    >
                                        {renderChapterVisual(activeChapter.id)}
                                    </motion.div>
                                </AnimatePresence>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default FeatureShowcase;
