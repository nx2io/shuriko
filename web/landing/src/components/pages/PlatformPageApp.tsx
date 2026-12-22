// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import {
    ArrowLeft,
    ArrowRight,
    Check,
    ChevronDown,
    Copy,
    Laptop,
    PackageCheck,
    ShieldCheck,
    Smartphone,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CLIENT_PLATFORMS, type ClientPlatform } from '../../data/landingData.ts';
import { GUIDE_PAGE_SPECS, OS_PAGE_SPECS, type SeoPlatformId } from '../../data/seoPagesData.ts';
import { formatReleaseBytes, type ReleaseCatalogView } from '../../releaseCatalog.ts';
import FinalCtaFooter from '../FinalCtaFooter.tsx';
import Navbar from '../Navbar.tsx';
import { ReleaseDownloadLinks } from '../ReleaseDownloadLinks.tsx';

const THEME_STORAGE_KEY = 'shuriko_landing_theme';

export interface PlatformPageInitialState {
    platformId: SeoPlatformId;
    availableDownloads?: Partial<Record<ClientPlatform['id'], boolean>>;
    releases?: ReleaseCatalogView;
}

const PLATFORM_ORDER: SeoPlatformId[] = ['android', 'ios', 'macos', 'windows', 'linux'];

export function PlatformPageApp({
    platformId,
    availableDownloads,
    releases,
}: PlatformPageInitialState) {
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');
    const [showChecksum, setShowChecksum] = useState(false);
    const [copiedChecksum, setCopiedChecksum] = useState(false);
    const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);
    const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const spec = OS_PAGE_SPECS[platformId] ?? OS_PAGE_SPECS.android;
    const platform = CLIENT_PLATFORMS.find((p) => p.id === spec.id) ?? CLIENT_PLATFORMS[0];
    const packages = releases?.packages[spec.id] ?? [];
    const publishedChecksums = packages.filter((pkg) => pkg.sha256);
    const checksumBody = publishedChecksums.length
        ? publishedChecksums.map((pkg) => `${pkg.label}\n${pkg.sha256}`).join('\n\n')
        : releases?.version
          ? ''
          : platform.sha256Preview;
    const releaseLabel = releases?.version
        ? `v${releases.version}${releases.channel === 'beta' ? ' · Beta' : ''}`
        : platform.version;
    const sized = packages.find((pkg) => typeof pkg.bytes === 'number');
    const named = packages.find((pkg) => pkg.fileName);

    useEffect(() => {
        const resolveTheme = (): 'dark' | 'light' => {
            try {
                const stored = localStorage.getItem(THEME_STORAGE_KEY);
                if (stored === 'light' || stored === 'dark') return stored;
            } catch {
                // Ignore storage errors.
            }
            if (window.matchMedia?.('(prefers-color-scheme: light)').matches) {
                return 'light';
            }
            return 'dark';
        };
        const initial = resolveTheme();
        setTheme(initial);
        document.documentElement.dataset.theme = initial;
    }, []);

    useEffect(() => {
        return () => {
            if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
        };
    }, []);

    const handleToggleTheme = () => {
        const nextTheme = theme === 'dark' ? 'light' : 'dark';
        setTheme(nextTheme);
        if (typeof document !== 'undefined') {
            document.documentElement.dataset.theme = nextTheme;
        }
        try {
            localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        } catch {
            // Ignore storage errors.
        }
    };

    const handleCopyChecksum = async () => {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(checksumBody);
                setCopiedChecksum(true);
                if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
                copyTimerRef.current = setTimeout(() => setCopiedChecksum(false), 2000);
            }
        } catch {
            // Ignore clipboard errors.
        }
    };

    return (
        <div className="min-h-screen flex flex-col bg-canvas text-text-primary font-sans antialiased overflow-x-clip">
            <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] btn-md rounded-inner bg-crimson text-[#fcfbf7] font-semibold no-underline"
            >
                Skip to main content
            </a>

            <Navbar theme={theme} onToggleTheme={handleToggleTheme} isSubPage />

            <main
                id="main-content"
                tabIndex={-1}
                className="flex-1 pt-22 pb-16 sm:pt-28 sm:pb-24 focus:outline-none"
            >
                <div className="max-w-[1200px] mx-auto px-4 sm:px-8 flex flex-col gap-14">
                    {/* OS Sub-Navigation */}
                    <nav
                        aria-label="Choose operating system page"
                        className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border-subtle"
                    >
                        <div className="segmented-track flex-wrap rounded-inner bg-band border border-border">
                            {PLATFORM_ORDER.map((id) => {
                                const item = OS_PAGE_SPECS[id];
                                const isActive = id === spec.id;
                                const isMobile = id === 'android' || id === 'ios';
                                return (
                                    <a
                                        key={id}
                                        href={item.path}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={`btn-tab rounded-xs text-xs font-semibold no-underline ${
                                            isActive
                                                ? 'bg-ink-pill-bg text-ink-pill-fg'
                                                : 'bg-transparent text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        {isMobile ? (
                                            <Smartphone size={13} aria-hidden="true" />
                                        ) : (
                                            <Laptop size={13} aria-hidden="true" />
                                        )}
                                        <span>
                                            {CLIENT_PLATFORMS.find((p) => p.id === id)?.name ?? id}
                                        </span>
                                    </a>
                                );
                            })}
                        </div>

                        <a
                            href="/"
                            className="btn-sm rounded-inner bg-surface border border-border text-text-secondary hover:text-text-primary no-underline"
                        >
                            <ArrowLeft size={13} aria-hidden="true" />
                            <span>Back to Home</span>
                        </a>
                    </nav>

                    {/* Hero & Download Instrument */}
                    <header className="grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-10 lg:gap-14 items-start">
                        <div className="flex flex-col items-start gap-5">
                            <p className="text-xs font-semibold tracking-[0.08em] uppercase text-crimson-text m-0">
                                {spec.eyebrow}
                            </p>
                            <h1 className="font-display text-4xl sm:text-5xl font-bold leading-[1.05] tracking-[-0.025em] text-text-primary m-0">
                                {spec.headline}
                            </h1>
                            <p className="text-base sm:text-[17px] leading-[1.6] text-text-secondary max-w-[54ch] m-0">
                                {spec.summary}
                            </p>

                            <div className="flex flex-wrap items-center gap-3 pt-1">
                                <ReleaseDownloadLinks
                                    platform={platform}
                                    packages={packages}
                                    fallbackAvailable={Boolean(availableDownloads?.[spec.id])}
                                />

                                {checksumBody ? (
                                    <button
                                        type="button"
                                        onClick={() => setShowChecksum((prev) => !prev)}
                                        aria-expanded={showChecksum}
                                        className="btn-md rounded-inner bg-band hover:bg-surface-high border border-border text-text-primary text-xs font-semibold cursor-pointer"
                                    >
                                        <span>
                                            {showChecksum ? 'Hide SHA-256' : 'Verify SHA-256'}
                                        </span>
                                    </button>
                                ) : null}
                            </div>

                            {showChecksum && checksumBody ? (
                                <div className="enter-disclosure w-full pt-4 border-t border-border-subtle flex flex-col gap-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs font-bold uppercase tracking-[0.06em] text-text-muted">
                                            SHA-256 · {named?.fileName ?? platform.installerLabel}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={handleCopyChecksum}
                                            className="btn-sm rounded-xs bg-band border border-border font-mono text-xs text-text-secondary hover:text-text-primary cursor-pointer"
                                        >
                                            {copiedChecksum ? (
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
                                    <code className="p-3 rounded-inner bg-band border border-border-subtle font-mono text-xs text-emerald break-all select-all">
                                        {checksumBody}
                                    </code>
                                </div>
                            ) : null}
                        </div>

                        {/* Framed Install & Spec Panel */}
                        <aside className="rounded-section bg-surface border border-border overflow-hidden flex flex-col">
                            <div className="px-6 py-4 bg-band border-b border-border-subtle flex items-center justify-between gap-3">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald">
                                    <ShieldCheck size={14} aria-hidden="true" />
                                    <span className="font-mono">
                                        {packages.length > 0
                                            ? packages.map((pkg) => pkg.label).join(' · ')
                                            : platform.packageFormat}{' '}
                                        · {releaseLabel}
                                    </span>
                                </span>
                                <span className="font-mono text-xs text-text-muted">
                                    {sized
                                        ? formatReleaseBytes(sized.bytes ?? 0)
                                        : releases?.version
                                          ? 'Unavailable'
                                          : platform.fileSize}
                                </span>
                            </div>

                            <div className="p-6 flex flex-col gap-5">
                                <div className="flex flex-col gap-1">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                                        <PackageCheck size={13} aria-hidden="true" />
                                        <span>{platform.installChannel}</span>
                                    </span>
                                    <span className="font-mono text-xs font-semibold text-text-primary break-words">
                                        {named?.fileName ??
                                            (releases?.version
                                                ? 'Not available yet'
                                                : platform.installerLabel)}
                                    </span>
                                    <p className="text-xs text-text-secondary m-0 leading-relaxed">
                                        {platform.releaseNote}
                                    </p>
                                </div>

                                <div className="pt-4 border-t border-border-subtle flex flex-col gap-2.5">
                                    <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                                        3-Step Installation
                                    </span>
                                    <ol className="m-0 p-0 list-none flex flex-col gap-2">
                                        {platform.setupSteps.map((step, idx) => (
                                            <li
                                                key={step}
                                                className="flex items-start gap-2.5 text-xs sm:text-sm text-text-primary"
                                            >
                                                <span className="font-mono text-xs font-bold text-crimson-text shrink-0 pt-0.5 tabular-nums">
                                                    {idx + 1}.
                                                </span>
                                                <span className="leading-relaxed">{step}</span>
                                            </li>
                                        ))}
                                    </ol>
                                </div>

                                <dl className="m-0 pt-4 border-t border-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                    {spec.quickFacts.map((fact) => (
                                        <div key={fact.label} className="flex flex-col gap-0.5">
                                            <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                                {fact.label}
                                            </dt>
                                            <dd className="m-0 font-medium text-text-primary leading-snug">
                                                {fact.value}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>
                        </aside>
                    </header>

                    {/* OS Capabilities (Open Hairline 2x2 Grid) */}
                    <section
                        className="flex flex-col gap-6"
                        aria-labelledby="os-capabilities-title"
                    >
                        <div className="max-w-[56ch] flex flex-col gap-2">
                            <p className="text-xs font-semibold tracking-[0.08em] uppercase text-text-muted m-0">
                                Native Capabilities
                            </p>
                            <h2
                                id="os-capabilities-title"
                                className="font-display text-2xl sm:text-3xl font-bold leading-[1.1] tracking-[-0.02em] text-text-primary m-0"
                            >
                                Engineered specifically for {platform.name}
                            </h2>
                        </div>

                        <div className="border-t border-border grid grid-cols-1 md:grid-cols-2">
                            {spec.capabilities.map((cap, idx) => {
                                const borderCls = [
                                    idx >= 1 ? 'border-t border-border-subtle' : '',
                                    idx === 1 ? 'md:border-t-0' : '',
                                    idx % 2 === 1
                                        ? 'md:border-l md:border-border-subtle md:pl-8'
                                        : 'md:pr-8',
                                ]
                                    .filter(Boolean)
                                    .join(' ');
                                return (
                                    <article
                                        key={cap.title}
                                        className={`py-6 flex flex-col gap-2 ${borderCls}`}
                                    >
                                        <h3 className="font-display text-lg font-bold text-text-primary m-0">
                                            {cap.title}
                                        </h3>
                                        <p className="text-sm leading-relaxed text-text-secondary m-0">
                                            {cap.detail}
                                        </p>
                                    </article>
                                );
                            })}
                        </div>
                    </section>

                    {/* OS-Specific FAQ */}
                    <section className="flex flex-col gap-6" aria-labelledby="os-faq-title">
                        <div className="flex flex-col gap-2">
                            <p className="text-xs font-semibold tracking-[0.08em] uppercase text-text-muted m-0">
                                {platform.name} FAQ
                            </p>
                            <h2
                                id="os-faq-title"
                                className="font-display text-2xl sm:text-3xl font-bold leading-[1.1] tracking-[-0.02em] text-text-primary m-0"
                            >
                                Common questions on {platform.name}
                            </h2>
                        </div>

                        <div className="divide-y divide-border-subtle border-y border-border">
                            {spec.faqs.map((faq, idx) => {
                                const isOpen = openFaqIdx === idx;
                                return (
                                    <div key={faq.question}>
                                        <h3 className="m-0">
                                            <button
                                                type="button"
                                                aria-expanded={isOpen}
                                                onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                                                className="w-full py-4 flex items-center justify-between gap-4 text-left bg-transparent border-0 cursor-pointer"
                                            >
                                                <span className="text-sm sm:text-base font-semibold text-text-primary">
                                                    {faq.question}
                                                </span>
                                                <ChevronDown
                                                    size={17}
                                                    className={`faq-chevron text-text-secondary shrink-0 transition-[transform,color] duration-200 [transition-timing-function:var(--ease-out)] ${
                                                        isOpen ? 'rotate-180 text-crimson-text' : ''
                                                    }`}
                                                />
                                            </button>
                                        </h3>
                                        <div
                                            className={`grid ${
                                                isOpen
                                                    ? 'grid-rows-[1fr] opacity-100'
                                                    : 'grid-rows-[0fr] opacity-0'
                                            }`}
                                        >
                                            <div className="overflow-hidden">
                                                <div className="pb-4 text-sm leading-relaxed text-text-secondary">
                                                    {faq.answer}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>

                    {/* Related Guides & Architecture */}
                    <section className="pt-4 border-t border-border-subtle flex flex-col gap-4">
                        <span className="text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">
                            Explore Shuriko Architecture
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            {Object.values(GUIDE_PAGE_SPECS).map((guide) => (
                                <a
                                    key={guide.slug}
                                    href={guide.path}
                                    className="p-4 rounded-card bg-surface border border-border hover:border-text-muted no-underline flex flex-col justify-between gap-3 transition-colors"
                                >
                                    <div className="flex flex-col gap-1">
                                        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-crimson-text">
                                            {guide.shortLabel}
                                        </span>
                                        <span className="text-sm font-semibold text-text-primary leading-snug">
                                            {guide.headline}
                                        </span>
                                    </div>
                                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-text-secondary">
                                        <span>Read guide</span>
                                        <ArrowRight size={12} aria-hidden="true" />
                                    </span>
                                </a>
                            ))}
                        </div>
                    </section>
                </div>
            </main>

            <FinalCtaFooter isSubPage />
        </div>
    );
}

export default PlatformPageApp;
