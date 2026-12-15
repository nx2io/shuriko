// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ArrowLeft, Check, Copy, Lock, Scale, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    LEGAL_DOCUMENTS,
    type LegalDocType,
    type LegalOperatorConfig,
} from '../../legal/legalConfig.ts';
import FinalCtaFooter from '../FinalCtaFooter.tsx';
import Navbar from '../Navbar.tsx';
import AccountDeletionContent from './AccountDeletionContent.tsx';
import DataSafetyContent from './DataSafetyContent.tsx';
import PrivacyPolicyContent from './PrivacyPolicyContent.tsx';
import TermsOfUseContent from './TermsOfUseContent.tsx';

const THEME_STORAGE_KEY = 'shuriko_landing_theme';

interface LegalAppProps {
    docType: LegalDocType;
    operatorConfig: LegalOperatorConfig;
}

const DOC_ICONS = {
    privacy: ShieldCheck,
    terms: Scale,
    'delete-account': Trash2,
    'data-safety': Lock,
} as const;

export function LegalApp({ docType, operatorConfig }: LegalAppProps) {
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');
    const [copiedUrl, setCopiedUrl] = useState(false);

    const docConfig = LEGAL_DOCUMENTS[docType] ?? LEGAL_DOCUMENTS.privacy;
    const [activeSectionId, setActiveSectionId] = useState<string>(docConfig.toc[0]?.id ?? '');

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

    useEffect(() => {
        const sectionEls = docConfig.toc
            .map((sec) => document.getElementById(sec.id))
            .filter((el): el is HTMLElement => el !== null);
        if (sectionEls.length === 0) return;

        const observer = new IntersectionObserver(
            (entries) => {
                const visible = entries
                    .filter((entry) => entry.isIntersecting)
                    .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
                if (visible[0]?.target.id) {
                    setActiveSectionId(visible[0].target.id);
                }
            },
            { rootMargin: '-18% 0px -65% 0px', threshold: [0, 0.25] },
        );

        for (const el of sectionEls) {
            observer.observe(el);
        }
        return () => observer.disconnect();
    }, [docConfig.toc]);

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

    const handleCopyUrl = async () => {
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(window.location.href);
                setCopiedUrl(true);
                setTimeout(() => setCopiedUrl(false), 2000);
            }
        } catch {
            // Ignore clipboard errors.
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
                <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col gap-10">
                    {/* Compliance Document Sub-Navigation */}
                    <nav
                        aria-label="Legal & store compliance documents"
                        className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border-subtle"
                    >
                        <div className="segmented-track flex-wrap rounded-inner bg-band border border-border">
                            {Object.values(LEGAL_DOCUMENTS).map((item) => {
                                const isActive = item.docType === docConfig.docType;
                                const Icon = DOC_ICONS[item.docType];
                                return (
                                    <a
                                        key={item.docType}
                                        href={item.path}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={`btn-tab rounded-xs text-xs font-semibold no-underline ${
                                            isActive
                                                ? 'bg-ink-pill-bg text-ink-pill-fg'
                                                : 'bg-transparent text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        <Icon size={13} aria-hidden="true" />
                                        <span>{item.shortLabel}</span>
                                    </a>
                                );
                            })}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <a
                                href="/"
                                className="btn-sm rounded-inner bg-surface border border-border text-text-secondary hover:text-text-primary no-underline"
                            >
                                <ArrowLeft size={13} aria-hidden="true" />
                                <span>Back to Home</span>
                            </a>
                            <button
                                type="button"
                                onClick={handleCopyUrl}
                                className="btn-sm rounded-inner bg-surface border border-border text-text-secondary hover:text-text-primary cursor-pointer"
                            >
                                {copiedUrl ? (
                                    <>
                                        <Check
                                            size={13}
                                            className="text-emerald"
                                            aria-hidden="true"
                                        />
                                        <span>Copied URL</span>
                                    </>
                                ) : (
                                    <>
                                        <Copy size={13} aria-hidden="true" />
                                        <span>Copy URL ({docConfig.path})</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </nav>

                    {/* Document Header & Operator Metadata */}
                    <header className="flex flex-col gap-4 pb-8 border-b border-border">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="text-xs font-semibold tracking-[0.08em] uppercase text-crimson-text m-0">
                                {docConfig.badge}
                            </p>
                            <span className="font-mono text-xs text-text-muted">
                                Android Package: {operatorConfig.packageName}
                            </span>
                        </div>

                        <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-[1.08] tracking-[-0.025em] text-text-primary m-0">
                            {docConfig.title}
                        </h1>
                        <p className="text-base text-text-secondary leading-relaxed max-w-[72ch] m-0">
                            {docConfig.subtitle}
                        </p>

                        <dl className="m-0 pt-4 border-t border-border-subtle grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="flex flex-col gap-0.5">
                                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    Operator
                                </dt>
                                <dd className="m-0 text-xs sm:text-sm font-semibold text-text-primary">
                                    {operatorConfig.operatorName}
                                </dd>
                            </div>
                            <div className="flex flex-col gap-0.5">
                                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    Privacy Contact
                                </dt>
                                <dd className="m-0 text-xs sm:text-sm font-semibold">
                                    <a
                                        href={`mailto:${operatorConfig.contactEmail}`}
                                        className="text-crimson-text no-underline hover:underline"
                                    >
                                        {operatorConfig.contactEmail}
                                    </a>
                                </dd>
                            </div>
                            <div className="flex flex-col gap-0.5">
                                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    Jurisdiction
                                </dt>
                                <dd className="m-0 text-xs sm:text-sm font-semibold text-text-primary">
                                    {operatorConfig.jurisdiction}
                                </dd>
                            </div>
                            <div className="flex flex-col gap-0.5">
                                <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    Effective Date
                                </dt>
                                <dd className="m-0 text-xs sm:text-sm font-semibold text-text-primary">
                                    {operatorConfig.effectiveDate}
                                </dd>
                            </div>
                        </dl>
                    </header>

                    {/* Sticky TOC Sidebar + Active Legal Document */}
                    <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-10 items-start">
                        <aside
                            className="lg:sticky lg:top-20 flex flex-col gap-6"
                            aria-label="Document table of contents"
                        >
                            <div className="flex flex-col gap-2">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                                    On This Page
                                </span>
                                <nav className="flex flex-col gap-1">
                                    {docConfig.toc.map((sec) => {
                                        const isCurrent = activeSectionId === sec.id;
                                        return (
                                            <a
                                                key={sec.id}
                                                href={`#${sec.id}`}
                                                aria-current={isCurrent ? 'location' : undefined}
                                                className={`flex items-baseline gap-2.5 py-1.5 pl-2.5 border-l-2 text-xs no-underline transition-colors ${
                                                    isCurrent
                                                        ? 'border-crimson text-text-primary font-semibold'
                                                        : 'border-transparent text-text-secondary hover:text-text-primary hover:border-border'
                                                }`}
                                            >
                                                <span className="font-mono text-[11px] font-bold text-crimson-text shrink-0">
                                                    {sec.number}
                                                </span>
                                                <span>{sec.label}</span>
                                            </a>
                                        );
                                    })}
                                </nav>
                            </div>

                            <div className="pt-5 border-t border-border-subtle flex flex-col gap-2">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-muted">
                                    Store Compliance URLs
                                </span>
                                <div className="flex flex-col gap-1.5 text-xs">
                                    {Object.values(LEGAL_DOCUMENTS).map((item) => (
                                        <a
                                            key={item.path}
                                            href={item.path}
                                            className="flex items-center justify-between gap-2 py-1 text-text-secondary hover:text-text-primary no-underline"
                                        >
                                            <span>{item.shortLabel}</span>
                                            <code className="font-mono text-[11px] text-text-muted">
                                                {item.path}
                                            </code>
                                        </a>
                                    ))}
                                </div>
                            </div>
                        </aside>

                        <div className="min-w-0">
                            {docConfig.docType === 'privacy' && (
                                <PrivacyPolicyContent config={operatorConfig} />
                            )}
                            {docConfig.docType === 'terms' && (
                                <TermsOfUseContent config={operatorConfig} />
                            )}
                            {docConfig.docType === 'delete-account' && (
                                <AccountDeletionContent config={operatorConfig} />
                            )}
                            {docConfig.docType === 'data-safety' && (
                                <DataSafetyContent config={operatorConfig} />
                            )}
                        </div>
                    </div>
                </div>
            </main>

            <FinalCtaFooter isSubPage />
        </div>
    );
}

export default LegalApp;
