// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { AnimatePresence, motion } from 'framer-motion';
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
const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export function MultiplatformShowcase({
    reducedMotion,
    availableDownloads,
}: MultiplatformShowcaseProps) {
    const [activeId, setActiveId] = useState<ClientPlatform['id']>('android');
    const [hasUserInteracted, setHasUserInteracted] = useState(false);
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

    // Client-side OS auto-detection after mount (SSR-safe default remains 'android')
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
        setHasUserInteracted(true);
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
            className="relative overflow-x-clip bg-band border-b border-border-subtle py-12 sm:py-16"
        >
            <div className="relative z-10 max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col gap-8 sm:gap-12">
                <div className="text-center max-w-[60ch] mx-auto flex flex-col gap-3">
                    <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson-text">
                        DOWNLOAD SHURIKO VPN · 5 PLATFORMS
                    </span>
                    <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                        Get Shuriko on Every Device
                    </h2>
                    <p className="text-base text-text-secondary m-0">
                        Fast, lightweight native apps with one-tap WireGuard® protection and Guest
                        Mode. Start with 2 GB/month free in under a minute.
                    </p>
                </div>

                {/* Keyboard-accessible OS Tablist */}
                <div className="flex justify-center">
                    <div
                        className="segmented-track relative isolate flex-wrap justify-center rounded-inner bg-surface border border-border"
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
                                    className={`relative btn-tab rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                        isActive
                                            ? 'text-[#fcfbf7]'
                                            : 'bg-transparent text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    {isActive && (
                                        <motion.span
                                            layoutId="platform-active-pill"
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
                                    <span className="relative z-10 inline-flex items-center gap-1.5">
                                        {isMobile ? (
                                            <Smartphone size={14} aria-hidden="true" />
                                        ) : (
                                            <Laptop size={14} aria-hidden="true" />
                                        )}
                                        <span>{platform.name}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="rounded-section bg-surface border border-border overflow-hidden flex flex-col">
                    {/* Signature Vermilion Seal Rail */}
                    <div aria-hidden="true" className="seal-rail-track h-[2px] w-full">
                        <div
                            style={{
                                transform: `scaleX(${(activeIndex + 1) / Math.max(1, orderedPlatforms.length)})`,
                            }}
                            className="seal-rail-fill h-full w-full origin-left transition-transform duration-300 ease-[var(--ease-out)]"
                        />
                    </div>

                    <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                            key={hasUserInteracted ? active.id : 'initial-platform'}
                            id={`platform-panel-${active.id}`}
                            role="tabpanel"
                            aria-labelledby={`platform-tab-${active.id}`}
                            initial={
                                reducedMotion || !hasUserInteracted
                                    ? false
                                    : { opacity: 0, y: 8, filter: 'blur(3px)' }
                            }
                            animate={{
                                opacity: 1,
                                y: 0,
                                filter: 'blur(0px)',
                                transition: reducedMotion
                                    ? { duration: 0 }
                                    : { type: 'spring', duration: 0.34, bounce: 0 },
                            }}
                            exit={
                                reducedMotion
                                    ? { opacity: 0, transition: { duration: 0 } }
                                    : {
                                          opacity: 0,
                                          y: -4,
                                          filter: 'blur(2px)',
                                          transition: { duration: 0.14, ease: EASE_OUT },
                                      }
                            }
                            className="p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-8 items-start"
                        >
                        {/* Left: Consumer Download Card & Expandable Install Guide */}
                        <div className="flex flex-col gap-6 min-w-0">
                            <div className="flex flex-col gap-3">
                                <span className="badge-pill self-start rounded-xs bg-emerald-container text-emerald font-mono text-xs font-bold uppercase tracking-wider">
                                    <ShieldCheck size={12} />
                                    <span>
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

                            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 m-0">
                                <div className="p-4 rounded-inner bg-band border border-border-subtle flex flex-col gap-1">
                                    <dt className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                        Compatibility
                                    </dt>
                                    <dd className="text-xs font-semibold text-text-primary m-0">
                                        {active.requirements}
                                    </dd>
                                </div>
                                <div className="p-4 rounded-inner bg-band border border-border-subtle flex flex-col gap-1">
                                    <dt className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                        Package Format
                                    </dt>
                                    <dd className="text-xs font-semibold text-text-primary m-0">
                                        {active.packageFormat}
                                    </dd>
                                </div>
                                <div className="p-4 rounded-inner bg-band border border-border-subtle flex flex-col gap-1">
                                    <dt className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                        Current Release
                                    </dt>
                                    <dd className="text-xs font-semibold text-text-primary m-0">
                                        {active.version} · Ad-Free
                                    </dd>
                                </div>
                                <div className="p-4 rounded-inner bg-band border border-border-subtle flex flex-col gap-1">
                                    <dt className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                        Download Size
                                    </dt>
                                    <dd className="text-xs font-semibold text-text-primary m-0">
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
                                    <span className="badge-pill rounded-inner bg-amber-container border border-amber/35 text-amber font-mono text-xs font-bold py-2 px-3">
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
                                        {isReleaseAvailable
                                            ? 'Setup Guide'
                                            : 'Preview 3-Step Setup Guide'}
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
                                    <span>Verify SHA-256 Checksum</span>
                                </button>
                            </div>

                            {isReleaseAvailable && isDownloadStarted && (
                                <div
                                    role="status"
                                    className="rounded-inner bg-emerald-container/60 border border-emerald/40 px-4 py-3 flex items-start gap-2.5 text-xs text-text-primary"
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
                                        Follow the 3-step guide below or check the SHA-256 checksum
                                        before installing.
                                    </div>
                                </div>
                            )}

                            {!isReleaseAvailable && (
                                <div
                                    role="status"
                                    className="rounded-inner bg-band border border-border-subtle px-4 py-3 flex items-start gap-2.5 text-xs text-text-secondary"
                                >
                                    <Clock
                                        size={15}
                                        className="text-amber shrink-0 mt-0.5"
                                        aria-hidden="true"
                                    />
                                    <div className="leading-relaxed">
                                        The signed {active.name} package ({active.installerLabel})
                                        is preparing for public release. You can preview the setup
                                        steps and checksum below or select another platform tab.
                                    </div>
                                </div>
                            )}

                            {/* Inline Download & Installation Guide */}
                            <AnimatePresence initial={false}>
                                {showInstallGuide && (
                                    <motion.div
                                        key={`install-guide-${active.id}`}
                                        id={`install-guide-${active.id}`}
                                        initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                                        animate={{
                                            opacity: 1,
                                            y: 0,
                                            transition: { duration: 0.18, ease: EASE_OUT },
                                        }}
                                        exit={
                                            reducedMotion
                                                ? { opacity: 0, transition: { duration: 0.01 } }
                                                : {
                                                      opacity: 0,
                                                      y: -4,
                                                      transition: { duration: 0.14, ease: EASE_OUT },
                                                  }
                                        }
                                        className="rounded-card bg-canvas border border-crimson/40 p-6 flex flex-col gap-4"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-crimson-text">
                                                <PackageCheck size={14} />
                                                <span>Download &amp; Installation Guide</span>
                                            </span>
                                            <span className="badge-pill rounded-xs bg-emerald-container text-emerald font-mono text-xs font-bold">
                                                {active.version} · {active.fileSize}
                                            </span>
                                        </div>

                                        <div className="p-4 rounded-inner bg-band border border-border-subtle flex flex-col gap-1">
                                            <div className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                                {active.installChannel}
                                            </div>
                                            <div className="font-display text-sm font-bold text-text-primary break-words">
                                                {active.installerLabel}
                                            </div>
                                            <p className="text-xs text-text-secondary m-0 mt-1 leading-relaxed">
                                                {active.releaseNote}
                                            </p>
                                        </div>

                                        <ol className="m-0 p-0 list-none flex flex-col gap-3">
                                            {active.setupSteps.map((step, idx) => (
                                                <li
                                                    key={step}
                                                    className="flex items-start gap-3 text-xs sm:text-sm text-text-secondary"
                                                >
                                                    <span className="w-6 h-6 rounded-full bg-crimson-container text-on-crimson-container font-mono text-xs font-bold flex items-center justify-center shrink-0">
                                                        {idx + 1}
                                                    </span>
                                                    <span className="leading-relaxed pt-0.5">
                                                        {step}
                                                    </span>
                                                </li>
                                            ))}
                                        </ol>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {/* Inline SHA-256 Checksum Verification */}
                            <AnimatePresence initial={false}>
                                {showChecksum && (
                                    <motion.div
                                        key={`checksum-panel-${active.id}`}
                                        id={`checksum-panel-${active.id}`}
                                        initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                                        animate={{
                                            opacity: 1,
                                            y: 0,
                                            transition: { duration: 0.18, ease: EASE_OUT },
                                        }}
                                        exit={
                                            reducedMotion
                                                ? { opacity: 0, transition: { duration: 0.01 } }
                                                : {
                                                      opacity: 0,
                                                      y: -4,
                                                      transition: { duration: 0.14, ease: EASE_OUT },
                                                  }
                                        }
                                        className="rounded-card bg-canvas border border-border p-4 flex flex-col gap-3"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                                SHA-256 Release Checksum · {active.installerLabel}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={handleCopyChecksum}
                                                className="btn-sm rounded-xs bg-band border border-border font-mono text-xs text-text-secondary hover:text-text-primary cursor-pointer"
                                            >
                                                <AnimatePresence mode="wait" initial={false}>
                                                    {checksumStatus === 'copied' ? (
                                                        <motion.span
                                                            key="copied"
                                                            initial={
                                                                reducedMotion
                                                                    ? false
                                                                    : { opacity: 0, scale: 0.9 }
                                                            }
                                                            animate={{ opacity: 1, scale: 1 }}
                                                            exit={
                                                                reducedMotion
                                                                    ? { opacity: 0 }
                                                                    : { opacity: 0, scale: 0.9 }
                                                            }
                                                            transition={{
                                                                duration: 0.14,
                                                                ease: EASE_OUT,
                                                            }}
                                                            className="inline-flex items-center gap-1.5"
                                                        >
                                                            <Check
                                                                size={12}
                                                                className="text-emerald"
                                                            />
                                                            <span>Copied</span>
                                                        </motion.span>
                                                    ) : (
                                                        <motion.span
                                                            key="copy"
                                                            initial={
                                                                reducedMotion
                                                                    ? false
                                                                    : { opacity: 0, scale: 0.9 }
                                                            }
                                                            animate={{ opacity: 1, scale: 1 }}
                                                            exit={
                                                                reducedMotion
                                                                    ? { opacity: 0 }
                                                                    : { opacity: 0, scale: 0.9 }
                                                            }
                                                            transition={{
                                                                duration: 0.14,
                                                                ease: EASE_OUT,
                                                            }}
                                                            className="inline-flex items-center gap-1.5"
                                                        >
                                                            <Copy size={12} />
                                                            <span>Copy</span>
                                                        </motion.span>
                                                    )}
                                                </AnimatePresence>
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
                                                    Clipboard access unavailable. Checksum is
                                                    selected above for manual copy.
                                                </span>
                                            </div>
                                        )}
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        {/* Right: Consumer Highlights & Quickstart Summary */}
                        <div className="rounded-card bg-band border border-border-subtle p-5 sm:p-6 flex flex-col gap-6 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-border-subtle">
                                <span className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                    Included in {active.name} App
                                </span>
                                <span className="badge-pill rounded-xs bg-surface border border-border font-mono text-xs font-semibold text-text-primary">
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
                                <span className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                    Ready in 3 Quick Steps
                                </span>
                                <div className="flex flex-col gap-2.5">
                                    {active.setupSteps.map((step, idx) => (
                                        <div
                                            key={step}
                                            className="flex items-start gap-3 text-xs text-text-secondary"
                                        >
                                            <span
                                                data-active="false"
                                                className="step-badge shrink-0"
                                            >
                                                0{idx + 1}
                                            </span>
                                            <span className="leading-relaxed pt-0.5">{step}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                        </motion.div>
                    </AnimatePresence>
                </div>
            </div>
        </section>
    );
}

export default MultiplatformShowcase;
