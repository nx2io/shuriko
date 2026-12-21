// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import {
    AlertCircle,
    ArrowRight,
    Check,
    CheckCircle2,
    Clock,
    Copy,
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
import { formatReleaseBytes, type ReleaseCatalogView } from '../releaseCatalog.ts';
import { ReleaseDownloadLinks } from './ReleaseDownloadLinks.tsx';

interface MultiplatformShowcaseProps {
    availableDownloads?: Partial<Record<ClientPlatform['id'], boolean>>;
    releases?: ReleaseCatalogView;
}

const PLATFORM_ORDER: ClientPlatform['id'][] = ['android', 'ios', 'macos', 'windows', 'linux'];

export function MultiplatformShowcase({
    availableDownloads,
    releases,
}: MultiplatformShowcaseProps) {
    const [activeId, setActiveId] = useState<ClientPlatform['id']>('android');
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

    const packages = releases?.packages[active.id] ?? [];
    const isReleaseAvailable = packages.length > 0 || Boolean(availableDownloads?.[active.id]);
    const isDownloadStarted = downloadStartedFor === active.id;
    const publishedChecksums = packages.filter((pkg) => pkg.sha256);
    const checksumBody = publishedChecksums.length
        ? publishedChecksums.map((pkg) => `${pkg.label}\n${pkg.sha256}`).join('\n\n')
        : releases?.version
          ? ''
          : active.sha256Preview;
    const releaseLabel = releases?.version
        ? `v${releases.version}${releases.channel === 'beta' ? ' · Beta' : ''}`
        : active.version;
    const sizeLabel = packages.find((pkg) => pkg.bytes)?.bytes;
    const fileLabel = packages.find((pkg) => pkg.fileName)?.fileName;

    const handleCopyChecksum = async () => {
        if (copyTimerRef.current !== null) {
            clearTimeout(copyTimerRef.current);
            copyTimerRef.current = null;
        }
        try {
            if (!navigator.clipboard?.writeText) {
                throw new Error('Clipboard API unavailable');
            }
            await navigator.clipboard.writeText(checksumBody);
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

    return (
        <section
            id="download"
            className="bg-canvas border-b border-border-subtle py-16 sm:py-24 overflow-x-clip"
        >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col gap-10">
                <div className="flex flex-wrap items-end justify-between gap-6">
                    <div className="max-w-[54ch] flex flex-col gap-3">
                        <p className="text-xs font-semibold tracking-[0.08em] uppercase text-text-muted m-0">
                            Native Clients
                        </p>
                        <h2 className="font-display text-3xl sm:text-4xl font-bold leading-[1.08] tracking-[-0.02em] text-text-primary m-0">
                            Get Shuriko on Every Device
                        </h2>
                        <p className="text-base text-text-secondary m-0">
                            Lightweight native apps with WireGuard®, Hysteria 2, and VLESS/REALITY,
                            zero-gap swaps, and a blackhole Kill Switch across mobile and desktop.
                        </p>
                    </div>

                    {/* Keyboard-accessible Monochrome OS Tablist */}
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
                                    className={`btn-tab rounded-xs text-xs font-semibold border-0 cursor-pointer ${
                                        isActive
                                            ? 'bg-ink-pill-bg text-ink-pill-fg'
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

                {/* Framed Download Instrument (Single Setup Guide, Zero Duplication) */}
                <div
                    id={`platform-panel-${active.id}`}
                    role="tabpanel"
                    aria-labelledby={`platform-tab-${active.id}`}
                    className="rounded-section bg-surface border border-border overflow-hidden grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] divide-y lg:divide-y-0 lg:divide-x divide-border-subtle"
                >
                    {/* Left: Download CTA, Ruled Specs & Checksum Verification */}
                    <div className="p-6 sm:p-8 flex flex-col gap-6 min-w-0">
                        <div className="flex flex-col gap-2.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald">
                                <ShieldCheck size={13} aria-hidden="true" />
                                <span className="font-mono">
                                    {packages.length > 0
                                        ? packages.map((pkg) => pkg.label).join(' · ')
                                        : active.packageFormat}{' '}
                                    · {releaseLabel}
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
                                    {releaseLabel} · Ad-Free
                                </dd>
                            </div>
                            <div className="flex flex-col gap-1">
                                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    Size
                                </dt>
                                <dd className="font-mono text-xs font-semibold text-text-primary m-0">
                                    {typeof sizeLabel === 'number'
                                        ? formatReleaseBytes(sizeLabel)
                                        : releases?.version
                                          ? 'Unavailable'
                                          : active.fileSize}
                                </dd>
                            </div>
                        </dl>

                        <div className="flex flex-wrap items-center gap-3">
                            <ReleaseDownloadLinks
                                platform={active}
                                packages={packages}
                                fallbackAvailable={Boolean(availableDownloads?.[active.id])}
                                onDownload={() => setDownloadStartedFor(active.id)}
                            />

                            {checksumBody ? (
                                <button
                                    type="button"
                                    onClick={() => setShowChecksum((prev) => !prev)}
                                    aria-expanded={showChecksum}
                                    aria-controls={`checksum-panel-${active.id}`}
                                    className="btn-md rounded-inner bg-band hover:bg-surface-high border border-border text-text-primary text-xs font-semibold cursor-pointer"
                                >
                                    <span>{showChecksum ? 'Hide SHA-256' : 'Verify SHA-256'}</span>
                                </button>
                            ) : null}

                            <a
                                href={`/vpn-for-${active.id}`}
                                className="btn-md rounded-inner bg-transparent hover:bg-band border border-border-subtle text-text-secondary hover:text-text-primary text-xs font-semibold no-underline"
                            >
                                <span>{active.name} Guide</span>
                                <ArrowRight size={13} aria-hidden="true" />
                            </a>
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
                                    Follow the 3-step guide on the right or verify the SHA-256
                                    checksum before installing.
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
                                    {active.name} is not available yet. You can read the setup steps
                                    or switch platforms above.
                                </div>
                            </div>
                        )}

                        {showChecksum && checksumBody ? (
                            <div
                                id={`checksum-panel-${active.id}`}
                                className="enter-disclosure pt-5 border-t border-border-subtle flex flex-col gap-3"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-bold uppercase tracking-[0.06em] text-text-muted">
                                        SHA-256 Checksum · {fileLabel ?? active.installerLabel}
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
                                    {checksumBody}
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
                        ) : null}
                    </div>

                    {/* Right: Single Authoritative Install & Highlights Column */}
                    <div className="p-6 sm:p-8 bg-band/45 flex flex-col gap-6 min-w-0">
                        <div className="flex flex-col gap-1.5 pb-4 border-b border-border-subtle">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                                <PackageCheck size={13} aria-hidden="true" />
                                <span>{active.installChannel}</span>
                            </span>
                            <span className="font-mono text-xs font-semibold text-text-primary break-words">
                                {fileLabel ??
                                    (releases?.version ? 'Not available yet' : active.installerLabel)}
                            </span>
                            <p className="text-xs text-text-secondary m-0 leading-relaxed">
                                {active.releaseNote}
                            </p>
                        </div>

                        <div className="flex flex-col gap-3">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                                3-Step Installation
                            </span>
                            <ol className="m-0 p-0 list-none flex flex-col gap-2.5">
                                {active.setupSteps.map((step, idx) => (
                                    <li
                                        key={step}
                                        className="flex items-start gap-3 text-xs sm:text-sm text-text-primary"
                                    >
                                        <span className="font-mono text-xs font-bold text-crimson-text shrink-0 pt-0.5 tabular-nums">
                                            {idx + 1}.
                                        </span>
                                        <span className="leading-relaxed">{step}</span>
                                    </li>
                                ))}
                            </ol>
                        </div>

                        <ul className="m-0 p-0 pt-5 border-t border-border-subtle list-none flex flex-col gap-2.5">
                            {active.highlights.map((highlight) => (
                                <li
                                    key={highlight}
                                    className="flex items-start gap-2.5 text-xs text-text-secondary"
                                >
                                    <Check
                                        size={14}
                                        className="text-text-muted shrink-0 mt-0.5"
                                        aria-hidden="true"
                                    />
                                    <span className="leading-relaxed">{highlight}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default MultiplatformShowcase;
