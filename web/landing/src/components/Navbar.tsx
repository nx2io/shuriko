// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { AnimatePresence, motion } from 'framer-motion';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface NavbarProps {
    theme: 'dark' | 'light';
    onToggleTheme: () => void;
    reducedMotion: boolean;
}

const NAV_LINKS = [
    { href: '#breakthrough', label: 'Blind Protocol' },
    { href: '#features', label: 'Features' },
    { href: '#network', label: 'Network' },
    { href: '#compare', label: 'Compare' },
    { href: '#platforms', label: 'Apps' },
    { href: '#pricing', label: 'Pricing' },
    { href: '#faq', label: 'FAQ' },
];

export function Navbar({ theme, onToggleTheme, reducedMotion }: NavbarProps) {
    const [mobileOpen, setMobileOpen] = useState(false);
    const [hidden, setHidden] = useState(false);
    const [shrunk, setShrunk] = useState(false);
    const lastScrollY = useRef(0);

    useEffect(() => {
        if (!mobileOpen) return;
        const closeOnHashChange = () => setMobileOpen(false);
        window.addEventListener('hashchange', closeOnHashChange);
        return () => window.removeEventListener('hashchange', closeOnHashChange);
    }, [mobileOpen]);

    useEffect(() => {
        const handleScroll = () => {
            const currentY = window.scrollY;
            const delta = currentY - lastScrollY.current;
            setShrunk(currentY > 520);

            if (!reducedMotion && !mobileOpen) {
                if (currentY > 140 && delta > 6) {
                    setHidden(true);
                } else if (delta < -5 || currentY <= 80) {
                    setHidden(false);
                }
            } else {
                setHidden(false);
            }

            lastScrollY.current = currentY;
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, [reducedMotion, mobileOpen]);

    return (
        <header
            className={`fixed top-0 inset-x-0 z-50 transition-transform duration-300 ease-out will-change-transform ${
                hidden ? '-translate-y-full' : 'translate-y-0'
            }`}
        >
            <div
                className={`mx-auto transition-transform duration-300 ease-out will-change-transform ${
                    shrunk ? 'max-w-[1120px] px-3 sm:px-5 pt-2.5' : 'max-w-full px-0 pt-0'
                }`}
            >
                <div
                    className={`navbar-glass border-border transition-colors ${
                        shrunk
                            ? 'rounded-card border shadow-[var(--shadow-elevated)] px-4 sm:px-6 h-13'
                            : 'border-b border-border-subtle px-5 sm:px-8 h-16'
                    } flex items-center justify-between gap-4 max-w-[1360px] mx-auto`}
                >
                    <a
                        href="#top"
                        className="inline-flex items-center gap-2.5 select-none no-underline shrink-0"
                        aria-label="Shuriko VPN Home"
                    >
                        <img src="/icons/symbol-red.svg" alt="" width="24" height="24" />
                        <span className="inline-flex items-baseline">
                            <span className="font-display text-lg font-bold tracking-[0.14em] text-text-primary">
                                SHURI
                            </span>
                            <span className="font-display text-lg font-bold tracking-[0.14em] text-crimson">
                                KO
                            </span>
                            <span className="ml-2 font-mono text-[10px] font-semibold tracking-[0.14em] text-text-muted uppercase">
                                VPN
                            </span>
                        </span>
                    </a>

                    <nav className="hidden lg:flex items-center gap-6" aria-label="Primary">
                        {NAV_LINKS.map((link) => (
                            <a
                                key={link.href}
                                href={link.href}
                                className="text-[13px] font-medium text-text-secondary hover:text-text-primary transition-colors no-underline"
                            >
                                {link.label}
                            </a>
                        ))}
                    </nav>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onToggleTheme}
                            className="inline-flex items-center justify-center w-9 h-9 rounded-inner bg-surface/80 border border-border text-text-secondary hover:text-text-primary hover:border-text-muted cursor-pointer transition-colors"
                            aria-label={
                                theme === 'dark'
                                    ? 'Switch to Washi light theme'
                                    : 'Switch to Sumi-e dark theme'
                            }
                        >
                            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                        </button>

                        <a
                            href="#platforms"
                            className="hidden sm:inline-flex items-center px-4 py-2 rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-display text-xs font-semibold tracking-wide no-underline transition-colors"
                        >
                            Download Free
                        </a>

                        <button
                            type="button"
                            onClick={() => setMobileOpen((prev) => !prev)}
                            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-inner bg-surface border border-border text-text-primary cursor-pointer"
                            aria-label="Toggle navigation menu"
                            aria-expanded={mobileOpen}
                            aria-controls="mobile-nav-panel"
                        >
                            {mobileOpen ? <X size={17} /> : <Menu size={17} />}
                        </button>
                    </div>
                </div>

                <AnimatePresence>
                    {mobileOpen && (
                        <motion.nav
                            id="mobile-nav-panel"
                            aria-label="Mobile navigation"
                            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                            transition={{ duration: 0.18, ease: 'easeOut' }}
                            className="lg:hidden border-b border-border bg-surface px-5 py-4 shadow-[var(--shadow-elevated)]"
                        >
                            <div className="grid grid-cols-2 gap-2">
                                {NAV_LINKS.map((link) => (
                                    <a
                                        key={link.href}
                                        href={link.href}
                                        className="px-3 py-2.5 rounded-inner bg-band border border-border-subtle text-xs font-medium text-text-secondary hover:text-text-primary no-underline"
                                    >
                                        {link.label}
                                    </a>
                                ))}
                                <a
                                    href="#platforms"
                                    className="col-span-2 px-3 py-2.5 rounded-inner bg-crimson text-[#fcfbf7] text-center font-display text-xs font-semibold tracking-wide no-underline"
                                >
                                    Download Shuriko Free · 2 GB/mo
                                </a>
                            </div>
                        </motion.nav>
                    )}
                </AnimatePresence>
            </div>
        </header>
    );
}

export default Navbar;
