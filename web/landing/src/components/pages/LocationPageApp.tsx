// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LOCATION_PAGE_SPECS, locationPageBySlug } from '../../data/locationPages.ts';
import CountryFlag from '../CountryFlag.tsx';
import FinalCtaFooter from '../FinalCtaFooter.tsx';
import Navbar from '../Navbar.tsx';

const THEME_STORAGE_KEY = 'shuriko_landing_theme';

export interface LocationPageInitialState {
    slug: string;
}

export function LocationPageApp({ slug }: LocationPageInitialState) {
    const spec = locationPageBySlug(slug) ?? LOCATION_PAGE_SPECS[0];
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');
    const [openFaqIdx, setOpenFaqIdx] = useState(0);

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
                    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-3 text-sm">
                        <a href="/" className="text-text-secondary hover:text-text-primary no-underline">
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
                        <span className="text-text-primary font-semibold">{spec.city}</span>
                        <a
                            href="/locations"
                            className="btn-sm rounded-inner bg-surface border border-border text-text-secondary hover:text-text-primary no-underline ml-auto"
                        >
                            <ArrowLeft size={13} aria-hidden="true" />
                            <span>All locations</span>
                        </a>
                    </nav>

                    <header className="flex flex-col gap-5 max-w-[74ch]">
                        <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.08em] uppercase text-text-muted m-0">
                            <CountryFlag code={spec.code} size={18} />
                            <span>
                                {spec.city === spec.country
                                    ? spec.country
                                    : `${spec.city}, ${spec.country}`}
                            </span>
                        </p>
                        <h1 className="font-display text-4xl sm:text-5xl font-bold leading-[1.05] tracking-[-0.03em] m-0">
                            {spec.headline}
                        </h1>
                        <p className="text-base sm:text-lg leading-relaxed text-text-secondary m-0">
                            {spec.summary}
                        </p>
                    </header>

                    <div className="overflow-x-auto rounded-card bg-surface border border-border">
                        <table className="w-full border-collapse text-left text-sm">
                            <caption className="sr-only">
                                Free and Pro on the {spec.city} VPN server
                            </caption>
                            <thead>
                                <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    <th scope="col" className="py-3 px-4">
                                        Plan
                                    </th>
                                    <th scope="col" className="py-3 px-4">
                                        {spec.city}
                                    </th>
                                    <th scope="col" className="py-3 px-4">
                                        Data
                                    </th>
                                    <th scope="col" className="py-3 px-4">
                                        Devices
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="text-text-secondary">
                                <tr className="border-b border-border-subtle">
                                    <th scope="row" className="py-3 px-4 font-semibold text-text-primary">
                                        Free
                                    </th>
                                    <td className="py-3 px-4">Included</td>
                                    <td className="py-3 px-4">2 GB a month</td>
                                    <td className="py-3 px-4">Guest Mode, no email</td>
                                </tr>
                                <tr>
                                    <th scope="row" className="py-3 px-4 font-semibold text-text-primary">
                                        Pro
                                    </th>
                                    <td className="py-3 px-4">Same server</td>
                                    <td className="py-3 px-4">No monthly cap</td>
                                    <td className="py-3 px-4">5 devices</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <dl className="grid sm:grid-cols-3 gap-4 m-0">
                        {[
                            ['Plan', 'Included on Free and Pro'],
                            ['Free cap', '2 GB a month, no ads'],
                            ['Protocols', 'WireGuard, Hysteria 2, VLESS/REALITY'],
                        ].map(([label, value]) => (
                            <div
                                key={label}
                                className="rounded-card bg-surface border border-border p-4 flex flex-col gap-1"
                            >
                                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted m-0">
                                    {label}
                                </dt>
                                <dd className="text-sm font-semibold text-text-primary m-0">{value}</dd>
                            </div>
                        ))}
                    </dl>

                    <section className="flex flex-col gap-3 max-w-[74ch]" aria-labelledby="location-faq">
                        <h2
                            id="location-faq"
                            className="font-display text-2xl font-bold text-text-primary m-0"
                        >
                            Questions about {spec.city}
                        </h2>
                        {spec.faqs.map((faq, index) => {
                            const open = openFaqIdx === index;
                            return (
                                <div key={faq.question} className="border-b border-border-subtle">
                                    <button
                                        type="button"
                                        className="w-full flex items-center justify-between gap-4 py-4 bg-transparent border-0 text-left cursor-pointer"
                                        aria-expanded={open}
                                        onClick={() => setOpenFaqIdx(open ? -1 : index)}
                                    >
                                        <span className="font-semibold text-text-primary">{faq.question}</span>
                                        <ChevronDown
                                            size={16}
                                            aria-hidden="true"
                                            className={open ? 'rotate-180' : ''}
                                        />
                                    </button>
                                    <div
                                        className={`grid ${
                                            open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                                        }`}
                                    >
                                        <div className="overflow-hidden">
                                            <p className="text-sm leading-relaxed text-text-secondary m-0 pb-4">
                                                {faq.answer}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </section>

                    <section className="flex flex-col gap-4" aria-labelledby="other-locations">
                        <h2
                            id="other-locations"
                            className="font-display text-2xl font-bold text-text-primary m-0"
                        >
                            The other 13 locations
                        </h2>
                        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 m-0 p-0 list-none">
                            {others.map((item) => (
                                <li key={item.slug}>
                                    <a
                                        href={item.path}
                                        className="flex items-center gap-2 rounded-card bg-surface border border-border px-4 py-3 text-sm font-semibold text-text-primary no-underline hover:border-border-emphasis"
                                    >
                                        <CountryFlag code={item.code} size={18} />
                                        <span>
                                            {item.city === item.country
                                                ? item.city
                                                : `${item.city}, ${item.country}`}
                                        </span>
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </section>
                </div>
            </main>
            <FinalCtaFooter />
        </div>
    );
}
