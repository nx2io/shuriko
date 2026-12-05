// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { AnimatePresence, motion } from 'framer-motion';
import gsap from 'gsap';
import { CheckCircle2, KeyRound, Scissors, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { HANDSHAKE_STAGES } from '../data/landingData.ts';
import { ensureScrollTrigger } from '../hooks/useLenisGsap.ts';

interface WhyBlindSectionProps {
    reducedMotion: boolean;
}

export function WhyBlindSection({ reducedMotion }: WhyBlindSectionProps) {
    const pinContainerRef = useRef<HTMLDivElement | null>(null);
    const railProgressRef = useRef<HTMLDivElement | null>(null);
    const tokenOrbRef = useRef<HTMLDivElement | null>(null);
    const [activeIdx, setActiveIdx] = useState(0);

    useEffect(() => {
        const pinEl = pinContainerRef.current;
        if (!pinEl || reducedMotion) return;

        ensureScrollTrigger();
        const mm = gsap.matchMedia();

        mm.add('(min-width: 1024px)', () => {
            if (railProgressRef.current) {
                gsap.set(railProgressRef.current, { scaleX: 0, transformOrigin: 'left center' });
            }
            if (tokenOrbRef.current) {
                gsap.set(tokenOrbRef.current, { xPercent: 0 });
            }

            const tl = gsap.timeline({
                scrollTrigger: {
                    trigger: pinEl,
                    start: 'top 84px',
                    end: '+=1650',
                    pin: true,
                    scrub: 0.4,
                    anticipatePin: 1,
                    onUpdate: (self) => {
                        const idx = Math.min(2, Math.floor(self.progress * 2.999));
                        setActiveIdx((prev) => (prev === idx ? prev : idx));
                    },
                },
            });

            if (railProgressRef.current) {
                tl.to(railProgressRef.current, { scaleX: 1, ease: 'none', duration: 1 }, 0);
            }
            if (tokenOrbRef.current) {
                tl.fromTo(
                    tokenOrbRef.current,
                    { x: 0 },
                    {
                        x: () => {
                            const parent = tokenOrbRef.current?.parentElement;
                            if (!parent || !tokenOrbRef.current) return 0;
                            return Math.max(
                                0,
                                parent.clientWidth - tokenOrbRef.current.offsetWidth,
                            );
                        },
                        ease: 'none',
                        duration: 1,
                    },
                    0,
                );
            }
        });

        return () => mm.revert();
    }, [reducedMotion]);

    const activeStage = HANDSHAKE_STAGES[activeIdx] ?? HANDSHAKE_STAGES[0];

    return (
        <section id="breakthrough" className="bg-canvas py-20 sm:py-28 overflow-x-clip">
            <div className="max-w-[1280px] mx-auto px-5 sm:px-8 block space-y-12">
                {/* Header + Traditional vs Shuriko Visual Contrast */}
                <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-8 items-end">
                    <div className="flex flex-col gap-3">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                            CORE BREAKTHROUGH · IETF RFC 9474
                        </span>
                        <h2 className="font-display text-3xl sm:text-5xl font-bold leading-[1.06] tracking-tight text-text-primary m-0">
                            Most VPNs say &ldquo;we don&apos;t log.&rdquo; Shuriko severs the link
                            in math.
                        </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-4 rounded-card bg-band border border-border-subtle flex flex-col gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-amber">
                                <XCircle size={13} />
                                <span>Traditional VPNs</span>
                            </span>
                            <div className="font-mono text-xs text-text-secondary leading-relaxed">
                                Account ID → Shared Auth DB → Exit Tunnel IP
                            </div>
                            <span className="text-[11px] text-text-muted">
                                Privacy relies on policy promises.
                            </span>
                        </div>

                        <div className="p-4 rounded-card bg-surface border border-crimson/40 flex flex-col gap-2">
                            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald">
                                <CheckCircle2 size={13} />
                                <span>Shuriko Blind RSA</span>
                            </span>
                            <div className="font-mono text-xs text-text-primary leading-relaxed">
                                Blind Sign ✂️ Unblind in RAM → Verify-Only Node
                            </div>
                            <span className="text-[11px] text-text-secondary">
                                Signer never sees the redeemed token.
                            </span>
                        </div>
                    </div>
                </div>

                {/* Pinned Scroll Story (Desktop >=1024px) / Simplified Interactive Stepper (Mobile & Reduced Motion) */}
                {/* Block wrapper ensures GSAP ScrollTrigger pin-spacer expands document flow cleanly */}
                <div className="block">
                    <div
                        ref={pinContainerRef}
                        className="rounded-section bg-surface border border-border p-5 sm:p-8 shadow-[var(--shadow-elevated)] flex flex-col gap-7"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2 font-mono text-xs text-text-secondary">
                                <KeyRound size={14} className="text-crimson shrink-0" />
                                <span>
                                    {reducedMotion
                                        ? 'Select a stage below to inspect the blind token lifecycle'
                                        : 'Scroll (or tap any station) to trace the token from account to RAM relay'}
                                </span>
                            </div>
                            <span className="px-2.5 py-1 rounded-xs bg-band border border-border-subtle font-mono text-[11px] text-emerald">
                                {activeStage.tokenBadge}
                            </span>
                        </div>

                        {/* Traveling Token Rail (Desktop visual track) */}
                        <div className="hidden lg:block relative pt-3 pb-1" aria-hidden="true">
                            <div className="h-1.5 w-full rounded-full bg-band border border-border-subtle overflow-hidden">
                                <div
                                    ref={railProgressRef}
                                    className="h-full w-full bg-gradient-to-r from-crimson via-amber to-emerald will-change-transform"
                                />
                            </div>
                            <div className="relative -mt-4 w-full">
                                <div
                                    ref={tokenOrbRef}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-mono text-[10px] font-bold shadow-md will-change-transform ${
                                        activeIdx === 0
                                            ? 'bg-crimson-container border-crimson text-on-crimson-container'
                                            : activeIdx === 1
                                              ? 'bg-amber-container border-amber text-amber'
                                              : 'bg-emerald-container border-emerald text-emerald'
                                    }`}
                                >
                                    {activeIdx === 1 ? (
                                        <Scissors size={11} />
                                    ) : (
                                        <KeyRound size={11} />
                                    )}
                                    <span>
                                        {activeIdx === 0
                                            ? 'r^e BLINDED'
                                            : activeIdx === 1
                                              ? 'r⁻¹ UNBLINDING'
                                              : 'RSA-PSS PROOF'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* 3 Accessible Step Stations */}
                        <div
                            className="grid grid-cols-1 md:grid-cols-3 gap-2.5"
                            role="tablist"
                            aria-label="Blind signature protocol stages"
                        >
                            {HANDSHAKE_STAGES.map((stage, idx) => {
                                const isActive = idx === activeIdx;
                                return (
                                    <button
                                        key={stage.id}
                                        type="button"
                                        role="tab"
                                        id={`breakthrough-tab-${stage.id}`}
                                        aria-selected={isActive}
                                        aria-controls={`breakthrough-panel-${stage.id}`}
                                        onClick={() => setActiveIdx(idx)}
                                        className={`p-4 rounded-card border text-left cursor-pointer transition-colors ${
                                            isActive
                                                ? 'bg-selected-row-tint border-crimson text-text-primary'
                                                : 'bg-band border-border-subtle text-text-secondary hover:text-text-primary hover:border-border'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between font-mono text-[11px] font-bold">
                                            <span
                                                className={
                                                    isActive ? 'text-crimson' : 'text-text-muted'
                                                }
                                            >
                                                STEP {stage.step}
                                            </span>
                                            {stage.id === 'unblind' && (
                                                <Scissors size={13} className="text-emerald" />
                                            )}
                                        </div>
                                        <div className="font-display text-base font-bold mt-1">
                                            {stage.shortLabel}
                                        </div>
                                        <div className="font-mono text-[11px] text-text-muted mt-0.5 truncate">
                                            {stage.actor}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Swapping Stage Formula & Visibility Breakdown */}
                        <AnimatePresence mode="wait">
                            <motion.div
                                key={activeStage.id}
                                id={`breakthrough-panel-${activeStage.id}`}
                                role="tabpanel"
                                aria-labelledby={`breakthrough-tab-${activeStage.id}`}
                                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -8 }}
                                transition={{ duration: 0.22, ease: 'easeOut' }}
                                className="rounded-card bg-canvas border border-border p-5 sm:p-6 flex flex-col gap-5"
                            >
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <h3 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                                        {activeStage.title}
                                    </h3>
                                    <span className="font-mono text-xs text-crimson">
                                        {activeStage.actor}
                                    </span>
                                </div>

                                <p className="text-sm sm:text-base text-text-secondary leading-relaxed m-0 max-w-[76ch]">
                                    {activeStage.summary}
                                </p>

                                <div className="p-4 rounded-inner bg-band border border-border-subtle font-mono text-xs sm:text-sm text-emerald overflow-x-auto">
                                    {activeStage.formula}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs sm:text-sm">
                                    <div className="p-4 rounded-inner bg-surface border border-border-subtle">
                                        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-muted">
                                            What Shuriko Server Sees
                                        </div>
                                        <div className="text-text-primary font-medium mt-1.5">
                                            {activeStage.visibleToServer}
                                        </div>
                                    </div>

                                    <div className="p-4 rounded-inner bg-emerald-container/65 border border-emerald/30">
                                        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald">
                                            Mathematically Hidden
                                        </div>
                                        <div className="text-text-primary font-medium mt-1.5">
                                            {activeStage.hiddenFromServer}
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        </AnimatePresence>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default WhyBlindSection;
