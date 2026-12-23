// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import ShurikoMark from './ShurikoMark.tsx';

function IconGitHub({ size = 15 }: { size?: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
        >
            <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2z" />
        </svg>
    );
}

interface NavbarProps {
    theme: 'dark' | 'light';
    onToggleTheme: () => void;
    isSubPage?: boolean;
}

const NAV_LINKS = [
    { href: '#privacy', id: 'privacy', label: 'How It Works' },
    { href: '#features', id: 'features', label: 'Features' },
    { href: '#network', id: 'network', label: 'Locations' },
    { href: '#compare', id: 'compare', label: 'Compare' },
    { href: '#download', id: 'download', label: 'Download' },
    { href: '#pricing', id: 'pricing', label: 'Pricing' },
    { href: '#about', id: 'about', label: 'About' },
];

export function Navbar({ theme, onToggleTheme, isSubPage = false }: NavbarProps) {
    const [mobileOpen, setMobileOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [activeSection, setActiveSection] = useState<string>('');
    const mobileToggleRef = useRef<HTMLButtonElement | null>(null);
    const resolveHref = (hashHref: string) => (isSubPage ? `/${hashHref}` : hashHref);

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
            setScrolled(currentY > 24);
            if (currentY <= 120) {
                setActiveSection('');
            }
        };

        handleScroll();
        window.addEventListener('scroll', handleScroll, { passive: true });
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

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
        <header className="fixed top-0 inset-x-0 z-50 w-full">
            <div
                className={`relative w-full border-b transition-colors duration-200 ${
                    scrolled || mobileOpen
                        ? 'bg-surface border-border'
                        : 'bg-canvas border-border-subtle'
                }`}
            >
                <div className="max-w-7xl mx-auto px-4 sm:px-8 h-14 flex items-center justify-between gap-4">
                    <a
                        href={isSubPage ? '/' : '#top'}
                        className="inline-flex items-center gap-2 select-none no-underline shrink-0"
                        aria-label="Shuriko VPN Home"
                    >
                        <ShurikoMark size={22} />
                        <span className="inline-flex items-baseline gap-1.5">
                            <span className="font-display text-xl font-bold tracking-[0.04em] text-text-primary">
                                SHURIKO
                            </span>
                            <span className="font-display text-sm font-medium tracking-[0.04em] text-crimson-text">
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
                                    href={resolveHref(link.href)}
                                    aria-current={isActive ? 'location' : undefined}
                                    className={`btn-sm rounded-inner text-[13px] font-medium no-underline ${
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
                            className="btn-icon rounded-inner bg-band border border-border text-text-secondary hover:text-text-primary hover:border-text-muted cursor-pointer"
                            aria-label={
                                theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
                            }
                        >
                            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                        </button>

                        <a
                            href="https://github.com/nx2io/shuriko"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Shuriko on GitHub"
                            className="hidden sm:inline-flex btn-icon rounded-inner bg-band border border-border text-text-secondary hover:text-text-primary hover:border-text-muted no-underline"
                        >
                            <IconGitHub size={15} />
                        </a>

                        <a
                            href={resolveHref('#download')}
                            className="hidden sm:inline-flex btn-md rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] text-xs font-semibold no-underline"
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

            {mobileOpen && (
                <nav
                    id="mobile-nav-panel"
                    aria-label="Mobile navigation"
                    className="enter-drawer lg:hidden bg-surface border-b border-border p-4"
                >
                    <div className="max-w-[1280px] mx-auto grid grid-cols-2 gap-3">
                        {[...NAV_LINKS, { href: '#faq', id: 'faq', label: 'FAQ' }].map((link) => (
                            <a
                                key={link.href}
                                href={resolveHref(link.href)}
                                className="btn-md justify-start rounded-inner bg-band border border-border-subtle text-xs font-medium text-text-secondary hover:text-text-primary no-underline"
                            >
                                {link.label}
                            </a>
                        ))}
                        <a
                            href={resolveHref('#download')}
                            className="col-span-2 btn-md rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] text-xs font-semibold no-underline"
                        >
                            Download Shuriko Free
                        </a>
                    </div>
                </nav>
            )}
        </header>
    );
}

export default Navbar;
