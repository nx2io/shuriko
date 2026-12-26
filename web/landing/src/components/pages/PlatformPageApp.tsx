// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { useEffect, useState } from 'react';
import { CLIENT_PLATFORMS, type ClientPlatform } from '../../data/landingData.ts';
import { GUIDE_PAGE_SPECS, OS_PAGE_SPECS, type SeoPlatformId } from '../../data/seoPagesData.ts';
import type { ReleaseCatalogView } from '../../releaseCatalog.ts';
import { FaqList } from '../FaqList.tsx';
import FinalCtaFooter from '../FinalCtaFooter.tsx';
import Navbar from '../Navbar.tsx';
import { ReleaseDetails, SetupSteps } from '../ReleaseDetails.tsx';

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

    const spec = OS_PAGE_SPECS[platformId] ?? OS_PAGE_SPECS.android;
    const platform = CLIENT_PLATFORMS.find((p) => p.id === spec.id) ?? CLIENT_PLATFORMS[0];
    const fallbackAvailable = Boolean(availableDownloads?.[spec.id]);
    const available = fallbackAvailable || Boolean(releases?.packages[spec.id]?.length);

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
                            aria-label="Choose operating system page"
                            className="segmented-track flex-wrap self-start rounded-inner bg-band border border-border"
                        >
                            {PLATFORM_ORDER.map((id) => {
                                const isActive = id === spec.id;
                                return (
                                    <a
                                        key={id}
                                        href={OS_PAGE_SPECS[id].path}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={`btn-tab rounded-xs font-semibold no-underline ${
                                            isActive
                                                ? 'bg-ink-pill-bg text-ink-pill-fg'
                                                : 'bg-transparent text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        {CLIENT_PLATFORMS.find((p) => p.id === id)?.name ?? id}
                                    </a>
                                );
                            })}
                        </nav>

                        <header className="flex flex-col gap-5">
                            <h1 className="display-2">{spec.headline}</h1>
                            <p className="lead">{spec.summary}</p>
                        </header>

                        <div className="rounded-section bg-surface border border-border grid grid-cols-1 lg:grid-cols-2">
                            <div className="p-5 sm:p-8 flex flex-col items-start gap-7 min-w-0">
                                <ReleaseDetails
                                    platform={platform}
                                    releases={releases}
                                    fallbackAvailable={fallbackAvailable}
                                />
                            </div>
                            <div className="p-5 sm:p-8 border-t lg:border-t-0 lg:border-l border-border">
                                <SetupSteps platform={platform} available={available} />
                            </div>
                        </div>
                    </div>

                    <section
                        className="flex flex-col gap-8"
                        aria-labelledby="os-capabilities-title"
                    >
                        <h2 id="os-capabilities-title" className="display-3">
                            What you get on {platform.name}
                        </h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-14 gap-y-9">
                            {spec.capabilities.map((cap) => (
                                <div key={cap.title} className="flex flex-col gap-2">
                                    <h3 className="m-0 text-lg font-semibold leading-snug text-text-primary text-balance">
                                        {cap.title}
                                    </h3>
                                    <p className="m-0 text-[15px] leading-relaxed text-text-secondary text-pretty">
                                        {cap.detail}
                                    </p>
                                </div>
                            ))}
                        </div>
                        <dl className="m-0 pt-8 border-t border-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-6">
                            {spec.quickFacts.map((fact) => (
                                <div key={fact.label} className="flex flex-col gap-1">
                                    <dt className="label">{fact.label}</dt>
                                    <dd className="m-0 text-[15px] font-medium leading-normal text-text-primary text-pretty">
                                        {fact.value}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </section>

                    <section
                        className="grid grid-cols-1 lg:grid-cols-[0.8fr_1.2fr] gap-x-14 gap-y-8 items-start"
                        aria-labelledby="os-faq-title"
                    >
                        <h2 id="os-faq-title" className="display-3">
                            Common questions on {platform.name}
                        </h2>
                        <FaqList name="os-faq" items={spec.faqs} firstOpen />
                    </section>

                    <section
                        className="grid grid-cols-1 lg:grid-cols-[0.8fr_1.2fr] gap-x-14 gap-y-6 items-start"
                        aria-labelledby="os-guides-title"
                    >
                        <h2 id="os-guides-title" className="display-3">
                            How Shuriko works
                        </h2>
                        <ul className="m-0 p-0 list-none flex flex-col gap-4">
                            {Object.values(GUIDE_PAGE_SPECS).map((guide) => (
                                <li key={guide.slug}>
                                    <a href={guide.path} className="text-link text-base">
                                        {guide.headline.replace(/\.$/, '')}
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

export default PlatformPageApp;
