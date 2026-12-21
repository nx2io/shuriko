// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { useEffect, useState } from 'react';
import AboutSection from './components/AboutSection.tsx';
import ComparisonSection from './components/ComparisonSection.tsx';
import FeatureShowcase from './components/FeatureShowcase.tsx';
import FinalCtaFooter from './components/FinalCtaFooter.tsx';
import GlobalNetworkMap from './components/GlobalNetworkMap.tsx';
import HeroShowcase from './components/HeroShowcase.tsx';
import MultiplatformShowcase from './components/MultiplatformShowcase.tsx';
import Navbar from './components/Navbar.tsx';
import PricingSection from './components/PricingSection.tsx';
import SecurityAndFaqSection from './components/SecurityAndFaqSection.tsx';
import WhyBlindSection from './components/WhyBlindSection.tsx';
import { INITIAL_LANDING_STATE, type LandingInitialState } from './data/landingData.ts';
import { useReducedMotionSafe } from './hooks/useReducedMotion.ts';

interface LandingAppProps {
    initialState?: LandingInitialState;
}

const THEME_STORAGE_KEY = 'shuriko_landing_theme';

export function LandingApp({ initialState = INITIAL_LANDING_STATE }: LandingAppProps) {
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');
    const reducedMotion = useReducedMotionSafe();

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

        const mql = window.matchMedia?.('(prefers-color-scheme: light)');
        if (!mql) return;

        const onSystemChange = (event: MediaQueryListEvent) => {
            try {
                const stored = localStorage.getItem(THEME_STORAGE_KEY);
                if (stored === 'light' || stored === 'dark') return;
            } catch {
                // Ignore storage errors.
            }
            const next = event.matches ? 'light' : 'dark';
            setTheme(next);
            document.documentElement.dataset.theme = next;
        };

        mql.addEventListener('change', onSystemChange);
        return () => mql.removeEventListener('change', onSystemChange);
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
            <Navbar theme={theme} onToggleTheme={handleToggleTheme} />
            <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
                <HeroShowcase theme={theme} />
                <WhyBlindSection />
                <FeatureShowcase />
                <GlobalNetworkMap reducedMotion={reducedMotion} />
                <ComparisonSection />
                <MultiplatformShowcase
                    availableDownloads={initialState.availableDownloads}
                    releases={initialState.releases}
                />
                <PricingSection
                    pricing={initialState.pricing}
                    allowanceLabel={initialState.freeAllowance}
                />
                <AboutSection />
                <SecurityAndFaqSection />
            </main>
            <FinalCtaFooter />
        </div>
    );
}

export default LandingApp;
