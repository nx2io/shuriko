// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import {
    AlertCircle,
    Check,
    CheckCircle2,
    ChevronDown,
    Clock,
    Copy,
    Download,
    Laptop,
    PackageCheck,
    ShieldCheck,
    Smartphone,
} from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
    CLIENT_PLATFORMS,
    type ClientPlatform,
    detectClientPlatform,
} from '../data/landingData.ts';

interface MultiplatformShowcaseProps {
    reducedMotion: boolean;
    availableDownloads?: Partial<Record<ClientPlatform['id'], boolean>>;
}

const PLATFORM_ORDER: ClientPlatform['id'][] = ['android', 'ios', 'macos', 'windows', 'linux'];

export function MultiplatformShowcase({
    reducedMotion: _reducedMotion,
    availableDownloads,
}: MultiplatformShowcaseProps) {
    const [activeId, setActiveId] = useState<ClientPlatform['id']>('android');
    const [showInstallGuide, setShowInstallGuide] = useState(false);
    const [showChecksum, setShowChecksum] = useState(false);
    const [downloadStartedFor, setDownloadStartedFor] = useState<ClientPlatform['id'] | null>(null);
    const [checksumStatus, setChecksumStatus] = useState<'idle' | 'copied' | 'error'>('idle');
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const checksumCodeRef = useRef<HTMLElement | null>(null);
    const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const orderedPlatforms = useMemo(() => {
        return PLATFORM_ORDER.map((id) => CLIENT_PLATFORMS.find((p) => p.id === id)).filter(
            (p): p is ClientPlatform => Boolean(p),
        );
    }, []);

    useEffect(() => {
        const detected = detectClientPlatform();
        if (detected) {
            setActiveId(detected);
        }
    }, []);

    useEffect(() => {
        return () => {
            if (copyTimerRef.current !== null) {
                clearTimeout(copyTimerRef.current);
            }
        };
    }, []);

    const activeIndex = Math.max(
        0,
        orderedPlatforms.findIndex((p) => p.id === activeId),
    );
    const active = orderedPlatforms[activeIndex] ?? orderedPlatforms[0];

    const selectPlatform = (id: ClientPlatform['id']) => {
        if (id === activeId) return;
        if (copyTimerRef.current !== null) {
            clearTimeout(copyTimerRef.current);
            copyTimerRef.current = null;
        }
        setActiveId(id);
        setShowInstallGuide(false);
        setShowChecksum(false);
        setChecksumStatus('idle');
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        let nextIdx: number | null = null;
        if (event.key === 'ArrowRight') {
            nextIdx = (activeIndex + 1) % orderedPlatforms.length;
        } else if (event.key === 'ArrowLeft') {
            nextIdx = (activeIndex - 1 + orderedPlatforms.length) % orderedPlatforms.length;
        } else if (event.key === 'Home') {
            nextIdx = 0;
        } else if (event.key === 'End') {
            nextIdx = orderedPlatforms.length - 1;
        }
        if (nextIdx === null) return;
        event.preventDefault();
        const nextPlatform = orderedPlatforms[nextIdx];
        if (!nextPlatform) return;
        selectPlatform(nextPlatform.id);
        tabRefs.current[nextIdx]?.focus();
    };

    const handleCopyChecksum = async () => {
        if (copyTimerRef.current !== null) {
            clearTimeout(copyTimerRef.current);
            copyTimerRef.current = null;
        }
        try {
            if (!navigator.clipboard?.writeText) {
                throw new Error('Clipboard API unavailable');
            }
            await navigator.clipboard.writeText(active.sha256Preview);
            setChecksumStatus('copied');
            copyTimerRef.current = setTimeout(() => {
                setChecksumStatus('idle');
                copyTimerRef.current = null;
            }, 2000);
        } catch {
            setChecksumStatus('error');
            if (typeof window !== 'undefined' && checksumCodeRef.current) {
                const selection = window.getSelection();
                if (selection) {
                    const range = document.createRange();
                    range.selectNodeContents(checksumCodeRef.current);
                    selection.removeAllRanges();
                    selection.addRange(range);
                }
            }
        }
    };

    const isReleaseAvailable = Boolean(availableDownloads?.[active.id]);
    const isDownloadStarted = downloadStartedFor === active.id;

    return (
        <section
            id="download"
            className="bg-canvas border-b border-border-subtle py-14 sm:py-20 overflow-x-clip"
        >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col gap-10">
                <div className="flex flex-wrap items-end justify-between gap-6">
                    <div className="max-w-[56ch] flex flex-col gap-3">
                        <p className="text-xs font-semibold tracking-[0.08em] uppercase text-crimson-text m-0">
                            Native Apps · 5 Platforms
                        </p>
                        <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                            Get Shuriko on Every Device
                        </h2>
                        <p className="text-base text-text-secondary m-0">
                            Lightweight native apps with one-tap WireGuard® protection and Guest
                            Mode. Start with 2 GB/month free in under a minute.
                        </p>
                    </div>

                    {/* Keyboard-accessible OS Tablist */}
                    <div
                        className="segmented-track flex-wrap rounded-inner bg-band border border-border"
                        role="tablist"
                        aria-label="Choose your operating system"
                        onKeyDown={handleKeyDown}
                    >
                        {orderedPlatforms.map((platform, idx) => {
                            const isActive = platform.id === active.id;
                            const isMobile = platform.id === 'android' || platform.id === 'ios';
                            return (
                                <button
                                    key={platform.id}
                                    ref={(el) => {
                                        tabRefs.current[idx] = el;
                                    }}
                                    type="button"
                                    role="tab"
                                    id={`platform-tab-${platform.id}`}
                                    aria-selected={isActive}
                                    aria-controls={`platform-panel-${platform.id}`}
                                    tabIndex={isActive ? 0 : -1}
                                    onClick={() => selectPlatform(platform.id)}
                                    className={`btn-tab rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                        isActive
                                            ? 'bg-crimson text-[#fcfbf7]'
                                            : 'bg-transparent text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    {isMobile ? (
                                        <Smartphone size={14} aria-hidden="true" />
                                    ) : (
                                        <Laptop size={14} aria-hidden="true" />
                                    )}
                                    <span>{platform.name}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Single Flat Platform Card (Hairline Divided, Zero Fake Progress Rail, Zero Blur) */}
                <div
                    id={`platform-panel-${active.id}`}
                    role="tabpanel"
                    aria-labelledby={`platform-tab-${active.id}`}
                    className="rounded-section bg-surface border border-border overflow-hidden grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] divide-y lg:divide-y-0 lg:divide-x divide-border-subtle"
                >
                    {/* Left: Download CTA, Ruled Specs & Expandable Guide / Checksum */}
                    <div className="p-6 sm:p-8 flex flex-col gap-6 min-w-0">
                        <div className="flex flex-col gap-2.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald">
                                <ShieldCheck size={13} aria-hidden="true" />
                                <span className="font-mono">
                                    {active.packageFormat} · {active.version}
                                </span>
                            </span>
                            <h3 className="font-display text-2xl sm:text-3xl font-bold text-text-primary m-0">
                                Shuriko for {active.name}
                            </h3>
                            <p className="text-sm sm:text-base text-text-secondary m-0 leading-relaxed">
                                {active.tagline}
                            </p>
                        </div>

                        <dl className="m-0 py-4 border-y border-border-subtle grid grid-cols-2 sm:grid-cols-4 gap-4">
                            <div className="flex flex-col gap-1">
                                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    Compatibility
                                </dt>
                                <dd className="text-xs font-semibold text-text-primary m-0">
                                    {active.requirements}
                                </dd>
                            </div>
                            <div className="flex flex-col gap-1">
                                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    Package
                                </dt>
                                <dd className="text-xs font-semibold text-text-primary m-0">
                                    {active.packageFormat}
                                </dd>
                            </div>
                            <div className="flex flex-col gap-1">
                                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    Release
                                </dt>
                                <dd className="text-xs font-semibold text-text-primary m-0">
                                    {active.version} · Ad-Free
                                </dd>
                            </div>
                            <div className="flex flex-col gap-1">
                                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    Size
                                </dt>
                                <dd className="font-mono text-xs font-semibold text-text-primary m-0">
                                    {active.fileSize}
                                </dd>
                            </div>
                        </dl>

                        <div className="flex flex-wrap items-center gap-3">
                            {isReleaseAvailable ? (
                                <a
                                    href={`/download/${active.id}`}
                                    onClick={() => {
                                        setDownloadStartedFor(active.id);
                                        setShowInstallGuide(true);
                                    }}
                                    className="btn-lg rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-display text-sm font-semibold no-underline cursor-pointer transition-colors"
                                >
                                    <Download size={16} aria-hidden="true" />
                                    <span>{active.primaryCta}</span>
                                </a>
                            ) : (
                                <span className="badge-pill rounded-inner bg-amber-container border border-amber/35 text-amber text-xs font-bold py-2 px-3">
                                    <Clock size={14} className="shrink-0" aria-hidden="true" />
                                    <span>Release pending for {active.name}</span>
                                </span>
                            )}

                            <button
                                type="button"
                                onClick={() => setShowInstallGuide((prev) => !prev)}
                                aria-expanded={showInstallGuide}
                                aria-controls={`install-guide-${active.id}`}
                                className="btn-md rounded-inner bg-band hover:bg-surface-high border border-border text-text-primary font-display text-xs font-semibold cursor-pointer transition-colors"
                            >
                                <span>
                                    {isReleaseAvailable ? 'Setup Guide' : 'Preview Setup Guide'}
                                </span>
                                <ChevronDown
                                    size={14}
                                    aria-hidden="true"
                                    className={`transition-transform duration-200 ${
                                        showInstallGuide ? 'rotate-180' : ''
                                    }`}
                                />
                            </button>

                            <button
                                type="button"
                                onClick={() => setShowChecksum((prev) => !prev)}
                                aria-expanded={showChecksum}
                                aria-controls={`checksum-panel-${active.id}`}
                                className="btn-md rounded-inner bg-band hover:bg-surface-high border border-border text-text-primary font-display text-xs font-semibold cursor-pointer transition-colors"
                            >
                                <span>Verify SHA-256</span>
                            </button>
                        </div>

                        {isReleaseAvailable && isDownloadStarted && (
                            <div
                                role="status"
                                className="pt-3 border-t border-border-subtle flex items-start gap-2.5 text-xs text-text-primary"
                            >
                                <CheckCircle2
                                    size={15}
                                    className="text-emerald shrink-0 mt-0.5"
                                    aria-hidden="true"
                                />
                                <div className="leading-relaxed">
                                    <strong className="text-emerald">
                                        Download started for {active.name}.
                                    </strong>{' '}
                                    Follow the 3-step guide or verify the SHA-256 checksum before
                                    installing.
                                </div>
                            </div>
                        )}

                        {!isReleaseAvailable && (
                            <div
                                role="status"
                                className="flex items-start gap-2.5 text-xs text-text-secondary"
                            >
                                <Clock
                                    size={15}
                                    className="text-amber shrink-0 mt-0.5"
                                    aria-hidden="true"
                                />
                                <div className="leading-relaxed">
                                    The signed {active.name} package ({active.installerLabel}) is
                                    preparing for public release. You can preview the setup steps
                                    and checksum below or select another platform tab.
                                </div>
                            </div>
                        )}

                        {showInstallGuide && (
                            <div
                                id={`install-guide-${active.id}`}
                                className="pt-5 border-t border-border-subtle flex flex-col gap-4"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-crimson-text">
                                        <PackageCheck size={14} aria-hidden="true" />
                                        <span>Installation Guide · {active.installChannel}</span>
                                    </span>
                                    <span className="font-mono text-xs text-text-muted">
                                        {active.installerLabel}
                                    </span>
                                </div>

                                <p className="text-xs text-text-secondary m-0 leading-relaxed">
                                    {active.releaseNote}
                                </p>

                                <ol className="m-0 p-0 list-none flex flex-col gap-2.5">
                                    {active.setupSteps.map((step, idx) => (
                                        <li
                                            key={step}
                                            className="flex items-start gap-3 text-xs sm:text-sm text-text-secondary"
                                        >
                                            <span className="font-mono text-xs font-bold text-crimson-text shrink-0 pt-0.5 tabular-nums">
                                                {idx + 1}.
                                            </span>
                                            <span className="leading-relaxed">{step}</span>
                                        </li>
                                    ))}
                                </ol>
                            </div>
                        )}

                        {showChecksum && (
                            <div
                                id={`checksum-panel-${active.id}`}
                                className="pt-5 border-t border-border-subtle flex flex-col gap-3"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-bold uppercase tracking-[0.06em] text-text-muted">
                                        SHA-256 Checksum · {active.installerLabel}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleCopyChecksum}
                                        className="btn-sm rounded-xs bg-band border border-border font-mono text-xs text-text-secondary hover:text-text-primary cursor-pointer"
                                    >
                                        {checksumStatus === 'copied' ? (
                                            <span className="inline-flex items-center gap-1.5">
                                                <Check size={12} className="text-emerald" />
                                                <span>Copied</span>
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1.5">
                                                <Copy size={12} />
                                                <span>Copy</span>
                                            </span>
                                        )}
                                    </button>
                                </div>
                                <code
                                    ref={checksumCodeRef}
                                    className="p-3 rounded-inner bg-band border border-border-subtle font-mono text-xs text-emerald break-all select-all"
                                >
                                    {active.sha256Preview}
                                </code>
                                {checksumStatus === 'error' && (
                                    <div
                                        role="alert"
                                        className="inline-flex items-center gap-2 text-xs text-amber"
                                    >
                                        <AlertCircle
                                            size={13}
                                            className="shrink-0"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            Clipboard access unavailable. Checksum is selected above
                                            for manual copy.
                                        </span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Right: Included Features & 3-Step Quickstart (Hairline Column, No Nested Card) */}
                    <div className="p-6 sm:p-8 bg-band/45 flex flex-col gap-6 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-border-subtle">
                            <span className="text-xs font-bold uppercase tracking-[0.06em] text-text-muted">
                                Included in {active.name} App
                            </span>
                            <span className="text-xs font-semibold text-text-primary">
                                Guest Mode · No Email
                            </span>
                        </div>

                        <ul className="m-0 p-0 list-none flex flex-col divide-y divide-border-subtle">
                            {active.highlights.map((highlight) => (
                                <li
                                    key={highlight}
                                    className="py-3 first:pt-0 last:pb-0 flex items-start gap-3 text-xs sm:text-sm text-text-primary"
                                >
                                    <Check
                                        size={15}
                                        className="text-emerald shrink-0 mt-0.5"
                                        aria-hidden="true"
                                    />
                                    <span className="leading-relaxed">{highlight}</span>
                                </li>
                            ))}
                        </ul>

                        <div className="pt-5 border-t border-border-subtle flex flex-col gap-3">
                            <span className="text-xs font-bold uppercase tracking-[0.06em] text-text-muted">
                                Ready in 3 Quick Steps
                            </span>
                            <ol className="m-0 p-0 list-none flex flex-col gap-2.5">
                                {active.setupSteps.map((step, idx) => (
                                    <li
                                        key={step}
                                        className="flex items-start gap-3 text-xs text-text-secondary"
                                    >
                                        <span className="font-mono text-xs font-bold text-crimson-text shrink-0 pt-0.5 tabular-nums">
                                            {idx + 1}.
                                        </span>
                                        <span className="leading-relaxed">{step}</span>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default MultiplatformShowcase;
