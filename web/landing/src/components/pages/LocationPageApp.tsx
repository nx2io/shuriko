// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { useEffect, useState } from 'react';
import { LOCATION_PAGE_SPECS, locationPageBySlug } from '../../data/locationPages.ts';
import CountryFlag from '../CountryFlag.tsx';
import { FaqList } from '../FaqList.tsx';
import FinalCtaFooter from '../FinalCtaFooter.tsx';
import Navbar from '../Navbar.tsx';
import { LocationStatus } from '../ServiceStatus.tsx';

const THEME_STORAGE_KEY = 'shuriko_landing_theme';

export interface LocationPageInitialState {
    slug: string;
}

function placeName({ city, country }: { city: string; country: string }): string {
    return city === country ? city : `${city}, ${country}`;
}

export function LocationPageApp({ slug }: LocationPageInitialState) {
    const spec = locationPageBySlug(slug) ?? LOCATION_PAGE_SPECS[0];
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');

    useEffect(() => {
        const resolveTheme = (): 'dark' | 'light' => {
            try {
                const stored = localStorage.getItem(THEME_STORAGE_KEY);
                if (stored === 'light' || stored === 'dark') return stored;
            } catch {
                // Ignore storage errors.
            }
            if (window.matchMedia?.('(prefers-color-scheme: light)').matches) return 'light';
            return 'dark';
        };
        const initial = resolveTheme();
        setTheme(initial);
        document.documentElement.dataset.theme = initial;
    }, []);

    const handleToggleTheme = () => {
        const nextTheme = theme === 'dark' ? 'light' : 'dark';
        setTheme(nextTheme);
        document.documentElement.dataset.theme = nextTheme;
        try {
            localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        } catch {
            // Ignore storage errors.
        }
    };

    if (!spec) return null;
    const others = LOCATION_PAGE_SPECS.filter((item) => item.slug !== spec.slug);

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
                            aria-label="Breadcrumb"
                            className="flex flex-wrap items-center gap-3 text-[15px]"
                        >
                            <a
                                href="/"
                                className="text-text-secondary hover:text-text-primary no-underline"
                            >
                                Home
                            </a>
                            <span className="text-text-muted" aria-hidden="true">
                                /
                            </span>
                            <a
                                href="/locations"
                                className="text-text-secondary hover:text-text-primary no-underline"
                            >
                                Locations
                            </a>
                            <span className="text-text-muted" aria-hidden="true">
                                /
                            </span>
                            <span aria-current="page" className="font-semibold">
                                {spec.city}
                            </span>
                        </nav>

                        <header className="flex flex-col gap-5">
                            <h1 className="display-2">{spec.headline}</h1>
                            <p className="m-0 flex flex-wrap items-center gap-x-6 gap-y-2 text-base text-text-secondary">
                                <span className="inline-flex items-center gap-2.5 font-semibold text-text-primary">
                                    <CountryFlag code={spec.code} size={22} />
                                    {placeName(spec)}
                                </span>
                                <LocationStatus country={spec.country} />
                            </p>
                            <p className="lead">{spec.summary}</p>
                        </header>

                        <div className="overflow-x-auto rounded-section bg-surface border border-border">
                            <table className="w-full border-collapse text-left text-[15px]">
                                <caption className="sr-only">
                                    Free and Pro on the {spec.city} VPN server
                                </caption>
                                <thead>
                                    <tr className="border-b border-border-emphasis">
                                        <th scope="col" className="py-4 px-5 sm:pl-8 font-semibold">
                                            Plan
                                        </th>
                                        <th scope="col" className="py-4 px-5 font-semibold">
                                            {spec.city}
                                        </th>
                                        <th scope="col" className="py-4 px-5 font-semibold">
                                            Data
                                        </th>
                                        <th scope="col" className="py-4 px-5 sm:pr-8 font-semibold">
                                            Devices
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border text-text-secondary">
                                    <tr>
                                        <th
                                            scope="row"
                                            className="py-4 px-5 sm:pl-8 font-semibold text-text-primary"
                                        >
                                            Free
                                        </th>
                                        <td className="py-4 px-5">Included</td>
                                        <td className="py-4 px-5">5 GB a month</td>
                                        <td className="py-4 px-5 sm:pr-8">Guest Mode, no email</td>
                                    </tr>
                                    <tr>
                                        <th
                                            scope="row"
                                            className="py-4 px-5 sm:pl-8 font-semibold text-text-primary"
                                        >
                                            Pro
                                        </th>
                                        <td className="py-4 px-5">Same server</td>
                                        <td className="py-4 px-5">No monthly cap</td>
                                        <td className="py-4 px-5 sm:pr-8">5 devices</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <section
                        className="grid grid-cols-1 lg:grid-cols-[0.8fr_1.2fr] gap-x-14 gap-y-8 items-start"
                        aria-labelledby="location-faq"
                    >
                        <h2 id="location-faq" className="display-3">
                            Questions about {spec.city}
                        </h2>
                        <FaqList name="location-faq" items={spec.faqs} firstOpen />
                    </section>

                    <section
                        className="grid grid-cols-1 lg:grid-cols-[0.8fr_1.2fr] gap-x-14 gap-y-6 items-start"
                        aria-labelledby="other-locations"
                    >
                        <h2 id="other-locations" className="display-3">
                            The other {others.length} locations
                        </h2>
                        <ul className="m-0 p-0 list-none grid sm:grid-cols-2 gap-x-8 border-t border-border">
                            {others.map((item) => (
                                <li key={item.slug} className="border-b border-border">
                                    <a
                                        href={item.path}
                                        className="min-h-12 flex items-center gap-3 text-base font-semibold text-text-primary no-underline hover:underline underline-offset-4"
                                    >
                                        <CountryFlag code={item.code} size={20} />
                                        {placeName(item)}
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </section>
                </div>
            </main>
            <FinalCtaFooter isSubPage showCta />
        </div>
    );
}
