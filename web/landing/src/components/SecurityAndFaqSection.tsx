// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ChevronDown, ShieldCheck } from 'lucide-react';
import { type KeyboardEvent, useRef, useState } from 'react';
import { FAQ_ITEMS, THREAT_MODEL_LIMITS, THREAT_MODEL_PROTECTED } from '../data/landingData.ts';

interface SecurityAndFaqSectionProps {
    reducedMotion: boolean;
}

export function SecurityAndFaqSection({ reducedMotion }: SecurityAndFaqSectionProps) {
    const [tab, setTab] = useState<'protected' | 'limits'>('protected');
    const [openFaqId, setOpenFaqId] = useState<string>(FAQ_ITEMS[0]?.id ?? '');
    const protectedTabRef = useRef<HTMLButtonElement | null>(null);
    const limitsTabRef = useRef<HTMLButtonElement | null>(null);

    const threatEntries = tab === 'protected' ? THREAT_MODEL_PROTECTED : THREAT_MODEL_LIMITS;

    const handleThreatKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        if (tab === 'protected') {
            setTab('limits');
            limitsTabRef.current?.focus();
        } else {
            setTab('protected');
            protectedTabRef.current?.focus();
        }
    };

    return (
        <section
            id="faq"
            className="bg-band border-t border-border-subtle py-20 sm:py-28 overflow-x-clip"
        >
            <div className="max-w-[1280px] mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-start">
                {/* Threat Model Column */}
                <div id="security" className="flex flex-col gap-6">
                    <div className="flex flex-col gap-2">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                            RADICAL TRANSPARENCY · docs/THREAT_MODEL.md
                        </span>
                        <h2 className="font-display text-3xl font-bold tracking-tight text-text-primary m-0">
                            Known Protections &amp; Honest Limits
                        </h2>
                    </div>

                    <div
                        className="inline-flex self-start p-1 rounded-inner bg-canvas border border-border"
                        role="tablist"
                        aria-label="Threat model scope"
                        onKeyDown={handleThreatKeyDown}
                    >
                        <button
                            ref={protectedTabRef}
                            type="button"
                            role="tab"
                            id="threat-tab-protected"
                            aria-selected={tab === 'protected'}
                            aria-controls="threat-panel-content"
                            tabIndex={tab === 'protected' ? 0 : -1}
                            onClick={() => setTab('protected')}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] font-display text-xs font-semibold cursor-pointer transition-colors ${
                                tab === 'protected'
                                    ? 'bg-emerald-container text-emerald'
                                    : 'text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            <ShieldCheck size={14} />
                            <span>Protected</span>
                        </button>
                        <button
                            ref={limitsTabRef}
                            type="button"
                            role="tab"
                            id="threat-tab-limits"
                            aria-selected={tab === 'limits'}
                            aria-controls="threat-panel-content"
                            tabIndex={tab === 'limits' ? 0 : -1}
                            onClick={() => setTab('limits')}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] font-display text-xs font-semibold cursor-pointer transition-colors ${
                                tab === 'limits'
                                    ? 'bg-amber-container text-amber'
                                    : 'text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            <AlertTriangle size={14} />
                            <span>Known Limits</span>
                        </button>
                    </div>

                    <AnimatePresence mode="wait">
                        <motion.div
                            key={tab}
                            id="threat-panel-content"
                            role="tabpanel"
                            aria-labelledby={
                                tab === 'protected' ? 'threat-tab-protected' : 'threat-tab-limits'
                            }
                            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                            transition={{ duration: 0.18 }}
                            className="flex flex-col gap-3"
                        >
                            {threatEntries.map((entry) => (
                                <div
                                    key={entry.title}
                                    className="p-4 rounded-card bg-surface border border-border-subtle flex flex-col gap-1.5"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className="font-display text-sm font-bold text-text-primary m-0">
                                            {entry.title}
                                        </h3>
                                        <span
                                            className={`px-2 py-0.5 rounded-xs font-mono text-[10px] font-bold tracking-wider shrink-0 ${
                                                tab === 'protected'
                                                    ? 'bg-emerald-container text-emerald'
                                                    : 'bg-amber-container text-amber'
                                            }`}
                                        >
                                            {entry.tag}
                                        </span>
                                    </div>
                                    <p className="text-xs leading-relaxed text-text-secondary m-0">
                                        {entry.detail}
                                    </p>
                                </div>
                            ))}
                        </motion.div>
                    </AnimatePresence>

                    <p className="text-xs text-text-muted m-0 leading-relaxed">
                        Status disclosure: publishing open-source code does not attest what a hosted
                        server runs, and no independent third-party security review has been
                        performed yet.
                    </p>
                </div>

                {/* Keyboard-Accessible FAQ Accordion Column */}
                <div className="flex flex-col gap-6">
                    <div className="flex flex-col gap-2">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                            QUESTIONS &amp; ANSWERS
                        </span>
                        <h2 className="font-display text-3xl font-bold tracking-tight text-text-primary m-0">
                            Frequently Asked Questions
                        </h2>
                    </div>

                    <div className="divide-y divide-border border-y border-border">
                        {FAQ_ITEMS.map((item) => {
                            const isOpen = openFaqId === item.id;
                            const panelId = `faq-panel-${item.id}`;
                            const triggerId = `faq-trigger-${item.id}`;
                            return (
                                <div key={item.id}>
                                    <h3 className="m-0">
                                        <button
                                            id={triggerId}
                                            type="button"
                                            aria-expanded={isOpen}
                                            aria-controls={panelId}
                                            onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                                            className="w-full py-4 flex items-center justify-between gap-4 text-left bg-transparent border-0 cursor-pointer"
                                        >
                                            <span className="font-display text-sm sm:text-base font-bold text-text-primary">
                                                {item.question}
                                            </span>
                                            <ChevronDown
                                                size={17}
                                                className={`text-text-secondary shrink-0 transition-transform duration-200 ${
                                                    isOpen ? 'rotate-180 text-crimson' : ''
                                                }`}
                                            />
                                        </button>
                                    </h3>

                                    <AnimatePresence initial={false}>
                                        {isOpen && (
                                            <motion.section
                                                id={panelId}
                                                aria-labelledby={triggerId}
                                                initial={
                                                    reducedMotion ? false : { opacity: 0, y: -4 }
                                                }
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={
                                                    reducedMotion
                                                        ? { opacity: 0 }
                                                        : { opacity: 0, y: -4 }
                                                }
                                                transition={{ duration: 0.18, ease: 'easeOut' }}
                                                className="pb-4 text-sm leading-relaxed text-text-secondary"
                                            >
                                                {item.answer}
                                            </motion.section>
                                        )}
                                    </AnimatePresence>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
}

export default SecurityAndFaqSection;
