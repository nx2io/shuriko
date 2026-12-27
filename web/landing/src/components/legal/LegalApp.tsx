// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Check, Copy } from 'lucide-react';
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
                <div className="page-shell flex flex-col gap-10">
                    {/* Compliance Document Sub-Navigation */}
                    <nav
                        aria-label="Legal & store compliance documents"
                        className="flex flex-wrap items-center justify-between gap-3"
                    >
                        <div className="segmented-track flex-wrap rounded-inner bg-band border border-border">
                            {Object.values(LEGAL_DOCUMENTS).map((item) => {
                                const isActive = item.docType === docConfig.docType;
                                return (
                                    <a
                                        key={item.docType}
                                        href={item.path}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={`btn-tab rounded-xs font-semibold no-underline ${
                                            isActive
                                                ? 'bg-ink-pill-bg text-ink-pill-fg'
                                                : 'bg-transparent text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        <span>{item.shortLabel}</span>
                                    </a>
                                );
                            })}
                        </div>

                        <button
                            type="button"
                            onClick={handleCopyUrl}
                            className="btn-md btn-secondary rounded-inner font-semibold cursor-pointer"
                        >
                            {copiedUrl ? (
                                <Check size={14} className="text-emerald" aria-hidden="true" />
                            ) : (
                                <Copy size={14} aria-hidden="true" />
                            )}
                            {copiedUrl ? 'Copied URL' : 'Copy URL'}
                        </button>
                    </nav>

                    {/* Document Header & Operator Metadata */}
                    <header className="flex flex-col gap-4 pb-8 border-b border-border">
                        <h1 className="display-2 max-w-[26ch]">{docConfig.title}</h1>
                        <p className="lead max-w-[74ch]">{docConfig.subtitle}</p>

                        <dl className="m-0 pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-x-6 gap-y-5 text-[15px] font-medium text-text-primary">
                            <div className="flex flex-col gap-0.5">
                                <dt className="label">Operator</dt>
                                <dd className="m-0">{operatorConfig.operatorName}</dd>
                            </div>
                            <div className="flex flex-col gap-0.5">
                                <dt className="label">Privacy Contact</dt>
                                <dd className="m-0">
                                    <a
                                        href={`mailto:${operatorConfig.contactEmail}`}
                                        className="text-text-primary no-underline hover:underline underline-offset-4"
                                    >
                                        {operatorConfig.contactEmail}
                                    </a>
                                </dd>
                            </div>
                            <div className="flex flex-col gap-0.5">
                                <dt className="label">Jurisdiction</dt>
                                <dd className="m-0">{operatorConfig.jurisdiction}</dd>
                            </div>
                            <div className="flex flex-col gap-0.5">
                                <dt className="label">Effective Date</dt>
                                <dd className="m-0">{operatorConfig.effectiveDate}</dd>
                            </div>
                            <div className="flex flex-col gap-0.5">
                                <dt className="label">Android package</dt>
                                <dd className="m-0">{operatorConfig.packageName}</dd>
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
                                <span className="label">On this page</span>
                                <nav className="flex flex-col gap-1">
                                    {docConfig.toc.map((sec) => {
                                        const isCurrent = activeSectionId === sec.id;
                                        return (
                                            <a
                                                key={sec.id}
                                                href={`#${sec.id}`}
                                                aria-current={isCurrent ? 'location' : undefined}
                                                className={`flex items-baseline gap-2.5 py-1.5 pl-3 border-l-2 text-sm no-underline transition-colors ${
                                                    isCurrent
                                                        ? 'border-crimson text-text-primary font-semibold'
                                                        : 'border-transparent text-text-secondary hover:text-text-primary hover:border-border'
                                                }`}
                                            >
                                                <span className="text-text-muted tabular-nums shrink-0">
                                                    {sec.number}
                                                </span>
                                                <span>{sec.label}</span>
                                            </a>
                                        );
                                    })}
                                </nav>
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
