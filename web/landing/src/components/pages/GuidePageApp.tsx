// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CLIENT_PLATFORMS, EXIT_NODES, PROTOCOL_SPECS } from '../../data/landingData.ts';
import { locationSlug } from '../../data/locationPages.ts';
import { GUIDE_PAGE_SPECS, OS_PAGE_SPECS, type SeoGuideSlug } from '../../data/seoPagesData.ts';
import CountryFlag from '../CountryFlag.tsx';
import FinalCtaFooter from '../FinalCtaFooter.tsx';
import Navbar from '../Navbar.tsx';

const THEME_STORAGE_KEY = 'shuriko_landing_theme';

export interface GuidePageInitialState {
    slug: SeoGuideSlug;
}

const GUIDE_ORDER: SeoGuideSlug[] = ['protocols', 'blind-tokens', 'locations', 'free-vpn'];

export function GuidePageApp({ slug }: GuidePageInitialState) {
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');
    const [tierFilter, setTierFilter] = useState<'all' | 'free' | 'pro'>('all');
    const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);

    const spec = GUIDE_PAGE_SPECS[slug] ?? GUIDE_PAGE_SPECS.protocols;

    const totalCount = EXIT_NODES.length;
    const freeCount = useMemo(() => EXIT_NODES.filter((n) => n.freeTier).length, []);
    const proCount = totalCount - freeCount;

    const filteredNodes = useMemo(() => {
        if (tierFilter === 'free') return EXIT_NODES.filter((n) => n.freeTier);
        if (tierFilter === 'pro') return EXIT_NODES.filter((n) => !n.freeTier);
        return EXIT_NODES;
    }, [tierFilter]);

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
                <div className="max-w-[1120px] mx-auto px-4 sm:px-8 flex flex-col gap-12">
                    {/* Guide Sub-Navigation */}
                    <nav
                        aria-label="Shuriko VPN guides"
                        className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border-subtle"
                    >
                        <div className="segmented-track flex-wrap rounded-inner bg-band border border-border">
                            {GUIDE_ORDER.map((itemSlug) => {
                                const item = GUIDE_PAGE_SPECS[itemSlug];
                                const isActive = itemSlug === spec.slug;
                                return (
                                    <a
                                        key={itemSlug}
                                        href={item.path}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={`btn-tab rounded-xs text-xs font-semibold no-underline ${
                                            isActive
                                                ? 'bg-ink-pill-bg text-ink-pill-fg'
                                                : 'bg-transparent text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        {item.shortLabel}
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

                    {/* Editorial Header + Key Facts Ledger */}
                    <header className="flex flex-col gap-6 pb-8 border-b border-border">
                        <div className="max-w-[68ch] flex flex-col gap-3">
                            <p className="text-xs font-semibold tracking-[0.08em] uppercase text-crimson-text m-0">
                                {spec.badge}
                            </p>
                            <h1 className="font-display text-3xl sm:text-5xl font-bold leading-[1.06] tracking-[-0.025em] text-text-primary m-0">
                                {spec.headline}
                            </h1>
                            <p className="text-base sm:text-[17px] leading-[1.65] text-text-secondary m-0">
                                {spec.summary}
                            </p>
                        </div>

                        <dl className="m-0 pt-5 border-t border-border-subtle grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                            {spec.keyFacts.map((fact) => (
                                <div key={fact.label} className="flex flex-col gap-1">
                                    <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                        {fact.label}
                                    </dt>
                                    <dd className="m-0 text-xs sm:text-sm font-semibold text-text-primary leading-snug">
                                        {fact.value}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </header>

                    {/* Protocol Matrix (only on /protocols) */}
                    {spec.slug === 'protocols' && (
                        <section
                            aria-label="Protocol comparison table"
                            className="flex flex-col gap-4"
                        >
                            <div className="overflow-x-auto rounded-card bg-surface border border-border">
                                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                                    <thead>
                                        <tr className="border-b border-border bg-band text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                            <th className="py-3 px-4">Protocol</th>
                                            <th className="py-3 px-4">Transport</th>
                                            <th className="py-3 px-4">Best For</th>
                                            <th className="py-3 px-4">Privacy Design</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle text-text-secondary">
                                        {PROTOCOL_SPECS.map((proto) => (
                                            <tr key={proto.id}>
                                                <td className="py-3.5 px-4 font-semibold text-text-primary whitespace-nowrap">
                                                    {proto.name}
                                                </td>
                                                <td className="py-3.5 px-4 font-mono text-xs text-text-primary whitespace-nowrap">
                                                    {proto.transport}
                                                </td>
                                                <td className="py-3.5 px-4">{proto.bestFor}</td>
                                                <td className="py-3.5 px-4">{proto.detail}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    )}

                    {/* Filterable 10-Location Directory (only on /locations) */}
                    {spec.slug === 'locations' && (
                        <section
                            aria-label="RAM-only server locations directory"
                            className="flex flex-col gap-5"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-4">
                                <h2 className="font-display text-2xl font-bold text-text-primary m-0">
                                    Active RAM-Only Server Directory
                                </h2>
                                <fieldset className="segmented-track flex-wrap rounded-inner bg-band border border-border m-0">
                                    <legend className="sr-only">
                                        Filter server regions by tier
                                    </legend>
                                    {(
                                        [
                                            { id: 'all', label: `All (${totalCount})` },
                                            { id: 'free', label: `Free (${freeCount})` },
                                            ...(proCount > 0
                                                ? [{ id: 'pro' as const, label: `Pro (${proCount})` }]
                                                : []),
                                        ] as const
                                    ).map((item) => (
                                        <button
                                            key={item.id}
                                            type="button"
                                            aria-pressed={tierFilter === item.id}
                                            onClick={() => setTierFilter(item.id)}
                                            className={`btn-tab rounded-xs font-semibold border-0 cursor-pointer ${
                                                tierFilter === item.id
                                                    ? 'bg-ink-pill-bg text-ink-pill-fg'
                                                    : 'bg-transparent text-text-secondary hover:text-text-primary'
                                            }`}
                                        >
                                            {item.label}
                                        </button>
                                    ))}
                                </fieldset>
                            </div>

                            <div className="overflow-x-auto rounded-card bg-surface border border-border">
                                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                                    <thead>
                                        <tr className="border-b border-border bg-band text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                            <th className="py-3 px-4">Location</th>
                                            <th className="py-3 px-4">Region</th>
                                            <th className="py-3 px-4">Protocols</th>
                                            <th className="py-3 px-4">Typical Ping</th>
                                            <th className="py-3 px-4">Tier</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border-subtle text-text-secondary">
                                        {filteredNodes.map((node) => (
                                            <tr key={node.id}>
                                                <td className="py-3.5 px-4 font-semibold text-text-primary">
                                                    <span className="inline-flex items-center gap-2.5">
                                                        <CountryFlag code={node.code} size={18} />
                                                        <a
                                                            href={`/locations/${locationSlug(node.city)}`}
                                                            className="text-text-primary no-underline hover:underline"
                                                        >
                                                            {node.city === node.country
                                                                ? node.city
                                                                : `${node.city}, ${node.country}`}
                                                        </a>
                                                    </span>
                                                </td>
                                                <td className="py-3.5 px-4">{node.region}</td>
                                                <td className="py-3.5 px-4 font-mono text-xs text-text-primary">
                                                    WireGuard® · Hysteria 2 · VLESS
                                                </td>
                                                <td className="py-3.5 px-4 font-mono text-xs tabular-nums">
                                                    {node.pingMs} ms
                                                </td>
                                                <td className="py-3.5 px-4">
                                                    <span
                                                        className={`badge-pill rounded-xs font-mono text-[11px] font-bold ${
                                                            node.freeTier
                                                                ? 'bg-emerald-container text-emerald'
                                                                : 'bg-crimson-container text-on-crimson-container'
                                                        }`}
                                                    >
                                                        {node.freeTier ? 'Free + Pro' : 'Pro'}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    )}

                    {/* Numbered Guide Sections */}
                    <div className="flex flex-col divide-y divide-border-subtle">
                        {spec.sections.map((section) => (
                            <section
                                key={section.id}
                                id={section.id}
                                className="py-8 first:pt-0 flex flex-col gap-3 max-w-[74ch]"
                            >
                                <div className="flex items-baseline gap-3">
                                    <span className="font-mono text-xs font-bold text-crimson-text">
                                        {section.number}
                                    </span>
                                    <h2 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                                        {section.heading}
                                    </h2>
                                </div>
                                {section.paragraphs.map((paragraph) => (
                                    <p
                                        key={paragraph}
                                        className="text-sm sm:text-[15px] leading-relaxed text-text-secondary m-0"
                                    >
                                        {paragraph}
                                    </p>
                                ))}
                            </section>
                        ))}
                    </div>

                    {/* Guide FAQ */}
                    <section className="flex flex-col gap-5" aria-labelledby="guide-faq-title">
                        <h2
                            id="guide-faq-title"
                            className="font-display text-2xl font-bold text-text-primary m-0"
                        >
                            Frequently Asked Questions
                        </h2>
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

                    {/* Download by OS Cross-Links */}
                    <section className="pt-6 border-t border-border-subtle flex flex-col gap-4">
                        <span className="text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">
                            Download Shuriko VPN by Operating System
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                            {CLIENT_PLATFORMS.map((platform) => {
                                const osSpec = OS_PAGE_SPECS[platform.id];
                                return (
                                    <a
                                        key={platform.id}
                                        href={osSpec.path}
                                        className="p-3.5 rounded-inner bg-surface border border-border hover:border-text-muted no-underline flex items-center justify-between gap-2 text-xs font-semibold text-text-primary transition-colors"
                                    >
                                        <span>{platform.name}</span>
                                        <ArrowRight
                                            size={13}
                                            className="text-crimson-text shrink-0"
                                            aria-hidden="true"
                                        />
                                    </a>
                                );
                            })}
                        </div>
                    </section>
                </div>
            </main>

            <FinalCtaFooter isSubPage />
        </div>
    );
}

export default GuidePageApp;
