// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ChevronDown, ShieldCheck } from 'lucide-react';
import { type KeyboardEvent, useMemo, useRef, useState } from 'react';
import { FAQ_ITEMS, THREAT_MODEL_LIMITS, THREAT_MODEL_PROTECTED } from '../data/landingData.ts';

interface SecurityAndFaqSectionProps {
    reducedMotion: boolean;
}

type FaqCategory = 'all' | 'privacy' | 'plans' | 'apps';

const FAQ_CATEGORIES: { id: FaqCategory; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'privacy', label: 'Privacy' },
    { id: 'plans', label: 'Plans' },
    { id: 'apps', label: 'Apps' },
];

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export function SecurityAndFaqSection({ reducedMotion }: SecurityAndFaqSectionProps) {
    const [tab, setTab] = useState<'protected' | 'limits'>('protected');
    const [faqCategory, setFaqCategory] = useState<FaqCategory>('all');
    const [openFaqId, setOpenFaqId] = useState<string>(FAQ_ITEMS[0]?.id ?? '');
    const protectedTabRef = useRef<HTMLButtonElement | null>(null);
    const limitsTabRef = useRef<HTMLButtonElement | null>(null);
    const faqTabRefs = useRef<(HTMLButtonElement | null)[]>([]);

    const threatEntries = tab === 'protected' ? THREAT_MODEL_PROTECTED : THREAT_MODEL_LIMITS;

    const filteredFaqs = useMemo(() => {
        if (faqCategory === 'all') return FAQ_ITEMS;
        return FAQ_ITEMS.filter((item) => item.category === faqCategory);
    }, [faqCategory]);

    const handleThreatKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'Home') {
            event.preventDefault();
            setTab('protected');
            protectedTabRef.current?.focus();
            return;
        }
        if (event.key === 'End') {
            event.preventDefault();
            setTab('limits');
            limitsTabRef.current?.focus();
            return;
        }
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

    const handleCategorySelect = (cat: FaqCategory) => {
        setFaqCategory(cat);
        const nextItems =
            cat === 'all' ? FAQ_ITEMS : FAQ_ITEMS.filter((item) => item.category === cat);
        if (!nextItems.some((item) => item.id === openFaqId)) {
            setOpenFaqId(nextItems[0]?.id ?? '');
        }
    };

    const handleFaqCategoryKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        const currentIdx = Math.max(
            0,
            FAQ_CATEGORIES.findIndex((cat) => cat.id === faqCategory),
        );
        let nextIdx: number | null = null;
        if (event.key === 'ArrowRight') {
            nextIdx = (currentIdx + 1) % FAQ_CATEGORIES.length;
        } else if (event.key === 'ArrowLeft') {
            nextIdx = (currentIdx - 1 + FAQ_CATEGORIES.length) % FAQ_CATEGORIES.length;
        } else if (event.key === 'Home') {
            nextIdx = 0;
        } else if (event.key === 'End') {
            nextIdx = FAQ_CATEGORIES.length - 1;
        }
        if (nextIdx === null) return;
        event.preventDefault();
        const nextCat = FAQ_CATEGORIES[nextIdx];
        if (!nextCat) return;
        handleCategorySelect(nextCat.id);
        faqTabRefs.current[nextIdx]?.focus();
    };

    return (
        <section
            id="faq"
            className="bg-band border-t border-border-subtle py-12 sm:py-16 overflow-x-clip"
        >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
                {/* Honest Protections & Limits Column */}
                <div id="security" className="flex flex-col gap-6">
                    <div className="flex flex-col gap-2">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson-text">
                            HONEST TRANSPARENCY
                        </span>
                        <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                            What Shuriko Protects &amp; Honest Limits
                        </h2>
                    </div>

                    <div
                        className="segmented-track flex-wrap self-start rounded-inner bg-canvas border border-border"
                        role="tablist"
                        aria-label="Shuriko protections and honest limits"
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
                            className={`btn-tab rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                tab === 'protected'
                                    ? 'bg-emerald-container text-emerald'
                                    : 'bg-transparent text-text-secondary hover:text-text-primary'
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
                            className={`btn-tab rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                tab === 'limits'
                                    ? 'bg-amber-container text-amber'
                                    : 'bg-transparent text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            <AlertTriangle size={14} />
                            <span>Honest Limits</span>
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
                            animate={{
                                opacity: 1,
                                y: 0,
                                transition: { duration: 0.18, ease: EASE_OUT },
                            }}
                            exit={
                                reducedMotion
                                    ? { opacity: 0, transition: { duration: 0.01 } }
                                    : {
                                          opacity: 0,
                                          y: -6,
                                          transition: { duration: 0.14, ease: EASE_OUT },
                                      }
                            }
                            className="flex flex-col gap-3"
                        >
                            {threatEntries.map((entry) => (
                                <div
                                    key={entry.title}
                                    className="p-4 rounded-card bg-surface border border-border-subtle flex flex-col gap-2"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className="font-display text-sm font-bold text-text-primary m-0">
                                            {entry.title}
                                        </h3>
                                        <span
                                            className={`badge-pill rounded-xs font-mono text-xs font-bold tracking-wider shrink-0 ${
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

                    {/* Open-Source & Independent Audit Note */}
                    <div className="p-4 rounded-card bg-canvas border border-border-subtle flex flex-col gap-2">
                        <div className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-crimson-text">
                            <ShieldCheck size={13} />
                            <span>Open-Source &amp; Audit Commitment</span>
                        </div>
                        <p className="text-xs text-text-muted m-0 leading-relaxed">
                            Shuriko&apos;s client apps and core privacy code are publicly
                            inspectable under the AGPL-3.0 open-source license. Because publishing
                            code alone never replaces independent verification, a formal third-party
                            security audit is planned as the network grows.
                        </p>
                    </div>
                </div>

                {/* Categorized Keyboard-Accessible FAQ Accordion Column */}
                <div className="flex flex-col gap-6">
                    <div className="flex flex-col gap-2">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson-text">
                            QUESTIONS &amp; ANSWERS
                        </span>
                        <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                            Frequently Asked Questions
                        </h2>
                    </div>

                    {/* Category Filter Pills */}
                    <div
                        className="segmented-track flex-wrap self-start rounded-inner bg-canvas border border-border"
                        role="tablist"
                        aria-label="Filter questions by topic"
                        onKeyDown={handleFaqCategoryKeyDown}
                    >
                        {FAQ_CATEGORIES.map((cat, idx) => {
                            const active = cat.id === faqCategory;
                            return (
                                <button
                                    key={cat.id}
                                    ref={(el) => {
                                        faqTabRefs.current[idx] = el;
                                    }}
                                    type="button"
                                    role="tab"
                                    id={`faq-category-tab-${cat.id}`}
                                    aria-selected={active}
                                    aria-controls="faq-category-panel"
                                    tabIndex={active ? 0 : -1}
                                    onClick={() => handleCategorySelect(cat.id)}
                                    className={`btn-tab rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                        active
                                            ? 'bg-crimson text-[#fcfbf7]'
                                            : 'bg-transparent text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    {cat.label}
                                </button>
                            );
                        })}
                    </div>

                    <div
                        id="faq-category-panel"
                        role="tabpanel"
                        aria-labelledby={`faq-category-tab-${faqCategory}`}
                        className="divide-y divide-border border-y border-border"
                    >
                        {filteredFaqs.map((item) => {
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

                                    <section
                                        id={panelId}
                                        aria-labelledby={triggerId}
                                        aria-hidden={!isOpen}
                                        inert={!isOpen || undefined}
                                        className={`grid transition-[grid-template-rows,opacity,visibility] duration-200 [transition-timing-function:var(--ease-out)] ${
                                            isOpen
                                                ? 'grid-rows-[1fr] opacity-100 visible'
                                                : 'grid-rows-[0fr] opacity-0 invisible'
                                        }`}
                                    >
                                        <div className="overflow-hidden">
                                            <div className="pb-4 text-sm leading-relaxed text-text-secondary">
                                                {item.answer}
                                            </div>
                                        </div>
                                    </section>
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
