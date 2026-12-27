// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { useEffect, useState } from 'react';
import { CLIENT_PLATFORMS, EXIT_NODES, PROTOCOL_SPECS } from '../../data/landingData.ts';
import { locationSlug } from '../../data/locationPages.ts';
import { GUIDE_PAGE_SPECS, OS_PAGE_SPECS, type SeoGuideSlug } from '../../data/seoPagesData.ts';
import CountryFlag from '../CountryFlag.tsx';
import { FaqList } from '../FaqList.tsx';
import FinalCtaFooter from '../FinalCtaFooter.tsx';
import Navbar from '../Navbar.tsx';
import { LocationStatus } from '../ServiceStatus.tsx';

const THEME_STORAGE_KEY = 'shuriko_landing_theme';

export interface GuidePageInitialState {
    slug: SeoGuideSlug;
}

const GUIDE_ORDER: SeoGuideSlug[] = ['protocols', 'blind-tokens', 'locations', 'free-vpn'];

export function GuidePageApp({ slug }: GuidePageInitialState) {
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');

    const spec = GUIDE_PAGE_SPECS[slug] ?? GUIDE_PAGE_SPECS.protocols;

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
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] btn-md btn-primary rounded-inner font-semibold no-underline"
            >
                Skip to main content
            </a>

            <Navbar theme={theme} onToggleTheme={handleToggleTheme} isSubPage />

            <main
                id="main-content"
                tabIndex={-1}
                className="flex-1 pt-26 pb-20 sm:pt-32 sm:pb-28 focus:outline-none"
            >
                <div className="page-shell flex flex-col gap-16 sm:gap-20">
                    <div className="flex flex-col gap-10">
                        <nav
                            aria-label="Shuriko VPN guides"
                            className="segmented-track flex-wrap self-start rounded-inner bg-band border border-border"
                        >
                            {GUIDE_ORDER.map((itemSlug) => {
                                const item = GUIDE_PAGE_SPECS[itemSlug];
                                const isActive = itemSlug === spec.slug;
                                return (
                                    <a
                                        key={itemSlug}
                                        href={item.path}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={`btn-tab rounded-xs font-semibold no-underline ${
                                            isActive
                                                ? 'bg-ink-pill-bg text-ink-pill-fg'
                                                : 'bg-transparent text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        {item.shortLabel}
                                    </a>
                                );
                            })}
                        </nav>

                        <header className="flex flex-col gap-5">
                            <h1 className="display-2">{spec.headline}</h1>
                            <p className="lead">{spec.summary}</p>
                        </header>

                        <dl className="m-0 py-7 border-y border-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-6">
                            {spec.keyFacts.map((fact) => (
                                <div key={fact.label} className="flex flex-col gap-1">
                                    <dt className="label">{fact.label}</dt>
                                    <dd className="m-0 text-[15px] font-medium leading-normal text-text-primary text-pretty">
                                        {fact.value}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </div>

                    {spec.slug === 'protocols' && (
                        <section
                            aria-label="Protocol comparison table"
                            className="overflow-x-auto rounded-section bg-surface border border-border"
                        >
                            <table className="w-full min-w-[52rem] border-collapse text-left text-[15px] leading-normal">
                                <thead>
                                    <tr className="border-b border-border-emphasis text-text-primary">
                                        <th className="py-4 px-5 sm:pl-8 font-semibold">
                                            Protocol
                                        </th>
                                        <th className="py-4 px-5 font-semibold">Runs on</th>
                                        <th className="py-4 px-5 font-semibold">Best for</th>
                                        <th className="py-4 px-5 sm:pr-8 font-semibold">
                                            Privacy design
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border align-top text-text-secondary">
                                    {PROTOCOL_SPECS.map((proto) => (
                                        <tr key={proto.id}>
                                            <th
                                                scope="row"
                                                className="py-4 px-5 sm:pl-8 font-semibold text-text-primary whitespace-nowrap"
                                            >
                                                {proto.name}
                                            </th>
                                            <td className="py-4 px-5 text-text-primary">
                                                {proto.transport}
                                            </td>
                                            <td className="py-4 px-5">{proto.bestFor}</td>
                                            <td className="py-4 px-5 sm:pr-8">{proto.detail}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </section>
                    )}

                    {spec.slug === 'locations' && (
                        <section aria-labelledby="locations-title" className="flex flex-col gap-6">
                            <h2 id="locations-title" className="display-3">
                                Every server location
                            </h2>
                            <div className="overflow-x-auto rounded-section bg-surface border border-border">
                                <table className="w-full border-collapse text-left text-[15px]">
                                    <thead>
                                        <tr className="border-b border-border-emphasis text-text-primary">
                                            <th className="py-4 px-5 sm:pl-8 font-semibold">
                                                Location
                                            </th>
                                            <th className="py-4 px-5 font-semibold max-sm:hidden">
                                                Region
                                            </th>
                                            <th className="py-4 px-5 sm:pr-8 font-semibold">
                                                Status
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border text-text-secondary">
                                        {EXIT_NODES.map((node) => (
                                            <tr key={node.id}>
                                                <th
                                                    scope="row"
                                                    className="py-3.5 px-5 sm:pl-8 font-semibold"
                                                >
                                                    <a
                                                        href={`/locations/${locationSlug(node.city)}`}
                                                        className="inline-flex items-center gap-3 text-text-primary no-underline hover:underline underline-offset-4"
                                                    >
                                                        <CountryFlag code={node.code} size={20} />
                                                        {node.city === node.country
                                                            ? node.city
                                                            : `${node.city}, ${node.country}`}
                                                    </a>
                                                </th>
                                                <td className="py-3.5 px-5 max-sm:hidden">
                                                    {node.region}
                                                </td>
                                                <td className="py-3.5 px-5 sm:pr-8">
                                                    <LocationStatus country={node.country} />
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    )}

                    <div className="border-t border-border">
                        {spec.sections.map((section) => (
                            <section
                                key={section.id}
                                id={section.id}
                                className="py-9 border-b border-border grid grid-cols-1 lg:grid-cols-[0.8fr_1.2fr] gap-x-14 gap-y-4 items-start"
                            >
                                <h2 className="display-3">{section.heading}</h2>
                                <div className="flex flex-col gap-4">
                                    {section.paragraphs.map((paragraph) => (
                                        <p
                                            key={paragraph}
                                            className="m-0 max-w-[68ch] text-base leading-relaxed text-text-secondary text-pretty"
                                        >
                                            {paragraph}
                                        </p>
                                    ))}
                                </div>
                            </section>
                        ))}
                    </div>

                    <section
                        className="grid grid-cols-1 lg:grid-cols-[0.8fr_1.2fr] gap-x-14 gap-y-8 items-start"
                        aria-labelledby="guide-faq-title"
                    >
                        <h2 id="guide-faq-title" className="display-3">
                            Frequently asked questions
                        </h2>
                        <FaqList name="guide-faq" items={spec.faqs} firstOpen />
                    </section>

                    <section
                        className="grid grid-cols-1 lg:grid-cols-[0.8fr_1.2fr] gap-x-14 gap-y-6 items-start"
                        aria-labelledby="guide-apps-title"
                    >
                        <h2 id="guide-apps-title" className="display-3">
                            Get the app
                        </h2>
                        <ul className="m-0 p-0 list-none flex flex-wrap gap-3">
                            {CLIENT_PLATFORMS.map((platform) => (
                                <li key={platform.id}>
                                    <a
                                        href={OS_PAGE_SPECS[platform.id].path}
                                        className="btn-md btn-secondary rounded-inner font-semibold no-underline"
                                    >
                                        {platform.name}
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </section>
                </div>
            </main>

            <FinalCtaFooter isSubPage />
        </div>
    );
}

export default GuidePageApp;
