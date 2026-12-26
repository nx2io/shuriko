// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Menu, Moon, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ServiceStatusLink } from './ServiceStatus.tsx';
import ShurikoMark from './ShurikoMark.tsx';
import { IconGitHub } from './SocialIcons.tsx';

interface NavbarProps {
    theme: 'dark' | 'light';
    onToggleTheme: () => void;
    isSubPage?: boolean;
}

const NAV_LINKS = [
    { id: 'privacy', label: 'How It Works' },
    { id: 'features', label: 'Features' },
    { id: 'network', label: 'Locations' },
    { id: 'compare', label: 'Compare' },
    { id: 'pricing', label: 'Pricing' },
    { id: 'about', label: 'About' },
];

const MOBILE_LINKS = [
    ...NAV_LINKS,
    { id: 'security', label: 'Limits' },
    { id: 'faq', label: 'FAQ' },
];

export function Navbar({ theme, onToggleTheme, isSubPage = false }: NavbarProps) {
    const [mobileOpen, setMobileOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [activeSection, setActiveSection] = useState<string>('');
    const mobileToggleRef = useRef<HTMLButtonElement | null>(null);
    const hrefFor = (id: string) => (isSubPage ? `/#${id}` : `#${id}`);

    useEffect(() => {
        if (!mobileOpen) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setMobileOpen(false);
                mobileToggleRef.current?.focus();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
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
                className={`border-b transition-colors duration-200 ${
                    scrolled || mobileOpen
                        ? 'bg-surface border-border'
                        : 'bg-canvas border-transparent'
                }`}
            >
                <div className="page-shell h-16 flex items-center justify-between gap-4">
                    <a
                        href={isSubPage ? '/' : '#top'}
                        className="inline-flex items-center gap-2 select-none no-underline shrink-0"
                        aria-label="Shuriko VPN Home"
                    >
                        <ShurikoMark size={24} />
                        <span className="inline-flex items-baseline gap-1.5">
                            <span className="font-display text-xl font-bold tracking-[0.04em] text-text-primary">
                                SHURIKO
                            </span>
                            <span className="font-display text-sm font-medium tracking-[0.04em] text-crimson-text">
                                VPN
                            </span>
                        </span>
                    </a>

                    <nav className="hidden lg:flex items-center" aria-label="Primary">
                        {NAV_LINKS.map((link) => {
                            const isActive = activeSection === link.id;
                            return (
                                <a
                                    key={link.id}
                                    href={hrefFor(link.id)}
                                    aria-current={isActive ? 'location' : undefined}
                                    className={`btn-sm rounded-inner text-sm font-medium no-underline ${
                                        isActive
                                            ? 'bg-surface-high text-text-primary'
                                            : 'text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    {link.label}
                                </a>
                            );
                        })}
                    </nav>

                    <div className="flex items-center gap-2 shrink-0">
                        <ServiceStatusLink
                            compact
                            className="btn-sm hidden lg:inline-flex rounded-inner text-sm font-medium text-text-secondary hover:text-text-primary"
                        />
                        <button
                            type="button"
                            onClick={onToggleTheme}
                            className="btn-icon rounded-inner bg-transparent border border-border text-text-secondary hover:text-text-primary hover:border-border-emphasis cursor-pointer"
                            aria-label={
                                theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
                            }
                        >
                            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                        </button>
                        <a
                            href="https://github.com/nx2io/shuriko"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Shuriko on GitHub"
                            className="btn-icon hidden xl:inline-flex rounded-inner bg-transparent border border-border text-text-secondary hover:text-text-primary hover:border-border-emphasis no-underline"
                        >
                            <IconGitHub />
                        </a>
                        <a
                            href={hrefFor('download')}
                            className="btn-md btn-primary hidden sm:inline-flex rounded-inner font-semibold no-underline"
                        >
                            Download Free
                        </a>
                        <button
                            ref={mobileToggleRef}
                            type="button"
                            onClick={() => setMobileOpen((prev) => !prev)}
                            className="btn-icon lg:hidden rounded-inner bg-transparent border border-border text-text-primary cursor-pointer"
                            aria-label="Toggle navigation menu"
                            aria-expanded={mobileOpen}
                            aria-controls="mobile-nav-panel"
                        >
                            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
                        </button>
                    </div>
                </div>
            </div>

            {mobileOpen && (
                <nav
                    id="mobile-nav-panel"
                    aria-label="Mobile navigation"
                    className="enter-drawer lg:hidden max-h-[calc(100dvh-4rem)] overflow-y-auto bg-surface border-b border-border"
                >
                    <div className="page-shell pt-2 pb-5 flex flex-col gap-5">
                        <ul className="m-0 p-0 list-none grid grid-cols-2 gap-x-6">
                            {MOBILE_LINKS.map((link) => (
                                <li key={link.id} className="border-b border-border">
                                    <a
                                        href={hrefFor(link.id)}
                                        onClick={() => setMobileOpen(false)}
                                        className="min-h-12 flex items-center text-base font-semibold text-text-primary no-underline"
                                    >
                                        {link.label}
                                    </a>
                                </li>
                            ))}
                        </ul>
                        <div className="flex flex-col gap-3">
                            <a
                                href={hrefFor('download')}
                                onClick={() => setMobileOpen(false)}
                                className="btn-lg btn-primary rounded-inner font-semibold no-underline"
                            >
                                Download Shuriko Free
                            </a>
                            <ServiceStatusLink className="btn-lg btn-secondary rounded-inner font-semibold" />
                        </div>
                    </div>
                </nav>
            )}
        </header>
    );
}

export default Navbar;
