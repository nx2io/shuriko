// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { AnimatePresence, motion } from 'framer-motion';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import ShurikoMark from './ShurikoMark.tsx';

interface NavbarProps {
    theme: 'dark' | 'light';
    onToggleTheme: () => void;
    reducedMotion: boolean;
}

const NAV_LINKS = [
    { href: '#privacy', id: 'privacy', label: 'How It Works' },
    { href: '#features', id: 'features', label: 'Features' },
    { href: '#network', id: 'network', label: 'Locations' },
    { href: '#compare', id: 'compare', label: 'Compare' },
    { href: '#download', id: 'download', label: 'Download' },
    { href: '#pricing', id: 'pricing', label: 'Pricing' },
];

export function Navbar({ theme, onToggleTheme, reducedMotion }: NavbarProps) {
    const [mobileOpen, setMobileOpen] = useState(false);
    const [hidden, setHidden] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [activeSection, setActiveSection] = useState<string>('');
    const lastScrollY = useRef(0);
    const headerRef = useRef<HTMLElement | null>(null);
    const mobileToggleRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => {
        if (!mobileOpen) return;
        const closeOnHashChange = () => setMobileOpen(false);
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setMobileOpen(false);
                mobileToggleRef.current?.focus();
            }
        };
        window.addEventListener('hashchange', closeOnHashChange);
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('hashchange', closeOnHashChange);
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [mobileOpen]);

    useEffect(() => {
        const handleScroll = () => {
            const currentY = window.scrollY;
            const delta = currentY - lastScrollY.current;
            setScrolled(currentY > 24);

            if (currentY <= 120) {
                setActiveSection('');
            }

            const hasFocusInside = Boolean(
                headerRef.current && headerRef.current.contains(document.activeElement),
            );

            if (!reducedMotion && !mobileOpen && !hasFocusInside) {
                if (currentY > 180 && delta > 6) {
                    setHidden(true);
                } else if (delta < -5 || currentY <= 80) {
                    setHidden(false);
                }
            } else {
                setHidden(false);
            }

            lastScrollY.current = currentY;
        };

        handleScroll();
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, [reducedMotion, mobileOpen]);

    // Highlight active section in desktop nav
    useEffect(() => {
        const sections = NAV_LINKS.map((link) => document.getElementById(link.id)).filter(
            (el): el is HTMLElement => el !== null,
        );
        if (sections.length === 0) return;

        const observer = new IntersectionObserver(
            (entries) => {
                const visible = entries
                    .filter((entry) => entry.isIntersecting)
                    .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
                if (visible[0]?.target.id) {
                    setActiveSection(visible[0].target.id);
                }
            },
            { rootMargin: '-25% 0px -55% 0px', threshold: [0.1, 0.35] },
        );

        for (const section of sections) {
            observer.observe(section);
        }
        return () => observer.disconnect();
    }, []);

    return (
        <header
            ref={headerRef}
            onFocusCapture={() => setHidden(false)}
            className={`fixed top-0 inset-x-0 z-50 w-full transition-transform duration-300 [transition-timing-function:var(--ease-out)] ${
                hidden ? '-translate-y-full' : 'translate-y-0'
            }`}
        >
            {/* Full-Width Solid Bar (opaque surface, zero glassy bleed-through) */}
            <div
                className={`relative w-full border-b transition-colors duration-200 ${
                    scrolled || mobileOpen
                        ? 'bg-surface border-border'
                        : 'bg-canvas border-border-subtle'
                }`}
            >
                <div
                    data-scroll-progress
                    aria-hidden="true"
                    className="seal-rail-fill absolute bottom-0 left-0 right-0 h-[1.5px] origin-left scale-x-0 pointer-events-none"
                />

                <div className="max-w-[1280px] mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-4">
                    <a
                        href="#top"
                        className="inline-flex items-center gap-2 select-none no-underline shrink-0"
                        aria-label="Shuriko VPN Home"
                    >
                        <ShurikoMark size={22} />
                        <span className="inline-flex items-baseline">
                            <span className="font-display text-base font-bold tracking-[0.14em] text-text-primary">
                                SHURI
                            </span>
                            <span className="font-display text-base font-bold tracking-[0.14em] text-crimson">
                                KO
                            </span>
                            <span className="ml-2 font-mono text-xs font-semibold tracking-[0.12em] text-text-muted uppercase">
                                VPN
                            </span>
                        </span>
                    </a>

                    <nav className="hidden lg:flex items-center gap-1" aria-label="Primary">
                        {NAV_LINKS.map((link) => {
                            const isActive = activeSection === link.id;
                            return (
                                <a
                                    key={link.href}
                                    href={link.href}
                                    aria-current={isActive ? 'location' : undefined}
                                    className={`btn-sm rounded-inner text-[13px] font-medium no-underline transition-colors ${
                                        isActive
                                            ? 'bg-band text-text-primary'
                                            : 'text-text-secondary hover:text-text-primary hover:bg-band/60'
                                    }`}
                                >
                                    {link.label}
                                </a>
                            );
                        })}
                    </nav>

                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={onToggleTheme}
                            className="btn-icon rounded-inner bg-band border border-border text-text-secondary hover:text-text-primary hover:border-text-muted cursor-pointer transition-colors"
                            aria-label={
                                theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
                            }
                        >
                            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                        </button>

                        <a
                            href="#download"
                            className="hidden sm:inline-flex btn-md rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-display text-xs font-semibold tracking-wide no-underline transition-colors"
                        >
                            Download Free
                        </a>

                        <button
                            ref={mobileToggleRef}
                            type="button"
                            onClick={() => setMobileOpen((prev) => !prev)}
                            className="lg:hidden btn-icon rounded-inner bg-band border border-border text-text-primary cursor-pointer"
                            aria-label="Toggle navigation menu"
                            aria-expanded={mobileOpen}
                            aria-controls="mobile-nav-panel"
                        >
                            {mobileOpen ? <X size={17} /> : <Menu size={17} />}
                        </button>
                    </div>
                </div>
            </div>

            <AnimatePresence>
                {mobileOpen && (
                    <motion.nav
                        id="mobile-nav-panel"
                        aria-label="Mobile navigation"
                        initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                        animate={{
                            opacity: 1,
                            y: 0,
                            transition: { duration: 0.18, ease: [0.23, 1, 0.32, 1] },
                        }}
                        exit={
                            reducedMotion
                                ? { opacity: 0 }
                                : {
                                      opacity: 0,
                                      y: -4,
                                      transition: { duration: 0.14, ease: [0.23, 1, 0.32, 1] },
                                  }
                        }
                        className="lg:hidden origin-top bg-surface border-b border-border p-4"
                    >
                        <div className="max-w-[1280px] mx-auto grid grid-cols-2 gap-3">
                            {[...NAV_LINKS, { href: '#faq', id: 'faq', label: 'FAQ' }].map(
                                (link) => (
                                    <a
                                        key={link.href}
                                        href={link.href}
                                        onClick={() => setMobileOpen(false)}
                                        className="btn-md justify-start rounded-inner bg-band border border-border-subtle text-xs font-medium text-text-secondary hover:text-text-primary no-underline"
                                    >
                                        {link.label}
                                    </a>
                                ),
                            )}
                            <a
                                href="#download"
                                onClick={() => setMobileOpen(false)}
                                className="col-span-2 btn-md rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-display text-xs font-semibold tracking-wide no-underline"
                            >
                                Download Shuriko Free, 2 GB/mo
                            </a>
                        </div>
                    </motion.nav>
                )}
            </AnimatePresence>
        </header>
    );
}

export default Navbar;
