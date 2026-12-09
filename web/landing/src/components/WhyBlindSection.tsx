// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { AnimatePresence, motion } from 'framer-motion';
import {
    ArrowRight,
    CheckCircle2,
    KeyRound,
    Pause,
    Play,
    Scissors,
    Server,
    ShieldCheck,
    Smartphone,
    XCircle,
} from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { PLAN_MODE_SPECS, type PlanModeSpec, PRIVACY_STAGES } from '../data/landingData.ts';

interface WhyBlindSectionProps {
    reducedMotion: boolean;
}

export function WhyBlindSection({ reducedMotion }: WhyBlindSectionProps) {
    const [activeIdx, setActiveIdx] = useState(0);
    const [autoPlay, setAutoPlay] = useState(false);
    const [planModeId, setPlanModeId] = useState<PlanModeSpec['id']>('free');
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

    useEffect(() => {
        if (!autoPlay || reducedMotion) return;
        const timer = setInterval(() => {
            setActiveIdx((prev) => (prev + 1) % PRIVACY_STAGES.length);
        }, 3200);
        return () => clearInterval(timer);
    }, [autoPlay, reducedMotion]);

    const activeStage = PRIVACY_STAGES[activeIdx] ?? PRIVACY_STAGES[0];
    const activePlanMode =
        PLAN_MODE_SPECS.find((mode) => mode.id === planModeId) ?? PLAN_MODE_SPECS[0];

    const selectStage = (idx: number) => {
        setAutoPlay(false);
        setActiveIdx(idx);
    };

    const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, idx: number) => {
        const count = PRIVACY_STAGES.length;
        let nextIdx: number | null = null;
        if (event.key === 'ArrowRight') {
            nextIdx = (idx + 1) % count;
        } else if (event.key === 'ArrowLeft') {
            nextIdx = (idx - 1 + count) % count;
        } else if (event.key === 'Home') {
            nextIdx = 0;
        } else if (event.key === 'End') {
            nextIdx = count - 1;
        }
        if (nextIdx === null) return;
        event.preventDefault();
        selectStage(nextIdx);
        tabRefs.current[nextIdx]?.focus();
    };

    return (
        <section id="privacy" className="bg-canvas py-12 sm:py-16 overflow-x-clip">
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col gap-8 sm:gap-12">
                {/* Header + Typical VPN vs Shuriko Visual Contrast */}
                <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-8 items-end">
                    <div className="flex flex-col gap-3">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson-text">
                            HOW BLIND PRIVACY WORKS
                        </span>
                        <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                            Most VPNs say &ldquo;we don&apos;t log.&rdquo; Shuriko makes tracking
                            mathematically impossible.
                        </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="p-4 rounded-card bg-band border border-border-subtle flex flex-col gap-2">
                            <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-amber">
                                <XCircle size={13} className="shrink-0" />
                                <span>Typical VPNs</span>
                            </span>
                            <div className="font-display text-xs font-semibold text-text-primary leading-relaxed">
                                Account ID tied to active session logs
                            </div>
                            <span className="text-xs text-text-muted">
                                Privacy relies on policy promises that servers won&apos;t record
                                you.
                            </span>
                        </div>

                        <div className="p-4 rounded-card bg-surface border border-crimson/40 flex flex-col gap-2">
                            <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-emerald">
                                <CheckCircle2 size={13} className="shrink-0" />
                                <span>Shuriko Blind Privacy</span>
                            </span>
                            <div className="font-display text-xs font-semibold text-text-primary leading-relaxed">
                                Account check separated from server connection
                            </div>
                            <span className="text-xs text-text-secondary">
                                Your billing account and browsing tunnel can never be linked.
                            </span>
                        </div>
                    </div>
                </div>

                {/* Interactive 3-Step Blind Privacy Story */}
                <div className="rounded-section bg-surface border border-border overflow-hidden flex flex-col">
                    {/* Signature Vermilion Seal Rail */}
                    <div aria-hidden="true" className="seal-rail-track h-[2px] w-full">
                        <div
                            style={{
                                transform: `scaleX(${(activeIdx + 1) / PRIVACY_STAGES.length})`,
                            }}
                            className="seal-rail-fill h-full w-full origin-left transition-transform duration-300 ease-[var(--ease-out)]"
                        />
                    </div>

                    <div className="p-5 sm:p-6 flex flex-col gap-5">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-2 text-xs sm:text-sm text-text-secondary">
                                <KeyRound size={15} className="text-crimson shrink-0" />
                                <span>
                                    See how Shuriko verifies your plan without ever knowing which
                                    server you connect to
                                </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                                <span className="badge-pill rounded-xs bg-band border border-border-subtle font-mono text-xs text-emerald">
                                    {activeStage.statusBadge}
                                </span>
                                {!reducedMotion && (
                                    <button
                                        type="button"
                                        onClick={() => setAutoPlay((prev) => !prev)}
                                        className="btn-sm rounded-inner bg-band hover:bg-surface-high border border-border font-mono text-xs font-semibold text-text-primary cursor-pointer transition-colors"
                                    >
                                        {autoPlay ? (
                                            <>
                                                <Pause size={12} className="text-crimson" />
                                                <span>Pause</span>
                                            </>
                                        ) : (
                                            <>
                                                <Play size={12} className="text-crimson" />
                                                <span>Play Steps</span>
                                            </>
                                        )}
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* 3-Node Plain-English Flow Diagram */}
                        <div className="rounded-card bg-band border border-border-subtle p-4 sm:p-5 grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr] gap-4 items-center">
                            <div
                                className={`p-4 rounded-inner border transition-colors ${
                                    activeIdx === 0
                                        ? 'bg-crimson-container/45 border-crimson'
                                        : 'bg-surface border-border-subtle'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2 font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                    <span className="inline-flex items-center gap-2">
                                        <Server size={13} className="text-crimson shrink-0" />
                                        <span>1. Plan Check</span>
                                    </span>
                                    <span className="text-amber">Sealed Pass</span>
                                </div>
                                <div className="font-display text-sm font-bold text-text-primary mt-2">
                                    Confirms Free or Pro access without seeing your pass
                                </div>
                            </div>

                            <div
                                aria-hidden="true"
                                className={`hidden md:flex items-center justify-center px-1 transition-colors ${
                                    activeIdx === 0 ? 'text-crimson-text' : 'text-text-muted'
                                }`}
                            >
                                <ArrowRight size={14} />
                            </div>

                            <div
                                className={`p-4 rounded-inner border transition-colors ${
                                    activeIdx === 1
                                        ? 'bg-amber-container/45 border-amber'
                                        : 'bg-surface border-border-subtle'
                                }`}
                            >
                                <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                    <Smartphone size={13} className="text-crimson shrink-0" />
                                    <span>2. Your Device</span>
                                </div>
                                <div className="font-display text-sm font-bold text-text-primary mt-2">
                                    {activeIdx === 1
                                        ? 'Unseals pass offline & erases the link forever'
                                        : 'Removes temporary seal locally in app memory'}
                                </div>
                            </div>

                            <div className="badge-pill justify-center rounded-full bg-emerald-container border border-emerald/40 font-mono text-xs font-bold text-emerald">
                                <Scissors size={12} className="shrink-0" />
                                <span>UNLINKABLE</span>
                            </div>

                            <div
                                className={`p-4 rounded-inner border transition-colors ${
                                    activeIdx === 2
                                        ? 'bg-emerald-container/45 border-emerald'
                                        : 'bg-surface border-border-subtle'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2 font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                    <span className="inline-flex items-center gap-2">
                                        <ShieldCheck size={13} className="text-emerald shrink-0" />
                                        <span>3. VPN Server</span>
                                    </span>
                                    <span className="text-emerald">RAM-ONLY</span>
                                </div>
                                <div className="font-display text-sm font-bold text-text-primary mt-2">
                                    Opens encrypted tunnel with zero user database
                                </div>
                            </div>
                        </div>

                        {/* Accessible 3-Step Segmented Tablist */}
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div
                                role="tablist"
                                aria-label="Blind privacy steps"
                                className="segmented-track relative isolate flex-wrap rounded-inner bg-band border border-border self-start"
                            >
                                {PRIVACY_STAGES.map((stage, idx) => {
                                    const isActive = idx === activeIdx;
                                    return (
                                        <button
                                            key={stage.id}
                                            ref={(el) => {
                                                tabRefs.current[idx] = el;
                                            }}
                                            type="button"
                                            role="tab"
                                            id={`privacy-tab-${stage.id}`}
                                            aria-selected={isActive}
                                            aria-controls={`privacy-panel-${stage.id}`}
                                            tabIndex={isActive ? 0 : -1}
                                            onClick={() => selectStage(idx)}
                                            onKeyDown={(event) => handleTabKeyDown(event, idx)}
                                            className={`relative btn-tab rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                                isActive
                                                    ? 'text-[#fcfbf7]'
                                                    : 'bg-transparent text-text-secondary hover:text-text-primary'
                                            }`}
                                        >
                                            {isActive && (
                                                <motion.span
                                                    layoutId="whyblind-stage-pill"
                                                    transition={
                                                        reducedMotion
                                                            ? { duration: 0 }
                                                            : {
                                                                  type: 'spring',
                                                                  duration: 0.34,
                                                                  bounce: 0,
                                                              }
                                                    }
                                                    className="absolute inset-0 z-0 rounded-xs bg-crimson"
                                                />
                                            )}
                                            <span className="relative z-10">
                                                {stage.step} {stage.shortLabel}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>

                            <span className="font-mono text-xs font-semibold text-text-muted tabular-nums">
                                {activeStage.step} / 0{PRIVACY_STAGES.length}
                            </span>
                        </div>

                        {/* Active Step Breakdown Panel */}
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.div
                                key={activeStage.id}
                                id={`privacy-panel-${activeStage.id}`}
                                role="tabpanel"
                                aria-labelledby={`privacy-tab-${activeStage.id}`}
                                initial={
                                    reducedMotion
                                        ? false
                                        : { opacity: 0, y: 8, filter: 'blur(3px)' }
                                }
                                animate={{
                                    opacity: 1,
                                    y: 0,
                                    filter: 'blur(0px)',
                                    transition: reducedMotion
                                        ? { duration: 0 }
                                        : { type: 'spring', duration: 0.34, bounce: 0 },
                                }}
                                exit={
                                    reducedMotion
                                        ? { opacity: 0, transition: { duration: 0 } }
                                        : {
                                              opacity: 0,
                                              y: -4,
                                              filter: 'blur(2px)',
                                              transition: {
                                                  duration: 0.14,
                                                  ease: [0.23, 1, 0.32, 1],
                                              },
                                          }
                                }
                                className="rounded-card bg-canvas border border-border-subtle p-5 sm:p-6 flex flex-col gap-4"
                            >
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <h3 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                                        {activeStage.title}
                                    </h3>
                                    <span className="font-mono text-xs text-crimson-text">
                                        {activeStage.actor}
                                    </span>
                                </div>

                                <p className="text-sm sm:text-base text-text-secondary leading-relaxed m-0 max-w-[76ch]">
                                    {activeStage.summary}
                                </p>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm pt-2 border-t border-border-subtle">
                                    <div className="p-4 rounded-inner bg-surface border border-border-subtle flex flex-col gap-1.5">
                                        <div className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                            What Shuriko Sees
                                        </div>
                                        <div className="text-text-primary font-medium">
                                            {activeStage.visibleToServer}
                                        </div>
                                    </div>

                                    <div className="p-4 rounded-inner bg-emerald-container/65 border border-emerald/30 flex flex-col gap-1.5">
                                        <div className="font-mono text-xs font-bold uppercase tracking-wider text-emerald">
                                            What Stays Hidden
                                        </div>
                                        <div className="text-text-primary font-medium">
                                            {activeStage.hiddenFromServer}
                                        </div>
                                    </div>
                                </div>
                            </motion.div>
                        </AnimatePresence>
                    </div>
                </div>

                {/* Tier Privacy Parity Toggle (Free Plan vs Pro Plan) */}
                <div className="bento-card p-5 sm:p-6 flex flex-col gap-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-col gap-1">
                            <span className="font-mono text-xs font-bold uppercase tracking-wider text-crimson-text">
                                IDENTICAL PRIVACY ON EVERY PLAN
                            </span>
                            <h3 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                                Same Encryption &amp; Blind Privacy on Free and Pro
                            </h3>
                        </div>

                        <div
                            role="group"
                            aria-label="Compare privacy guarantees across Free and Pro plans"
                            className="segmented-track relative isolate flex-wrap rounded-inner bg-band border border-border"
                        >
                            {PLAN_MODE_SPECS.map((mode) => {
                                const isActive = mode.id === activePlanMode.id;
                                return (
                                    <button
                                        key={mode.id}
                                        type="button"
                                        onClick={() => setPlanModeId(mode.id)}
                                        aria-pressed={isActive}
                                        className={`relative btn-tab rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                            isActive
                                                ? 'text-[#fcfbf7]'
                                                : 'bg-transparent text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        {isActive && (
                                            <motion.span
                                                layoutId="whyblind-plan-pill"
                                                transition={
                                                    reducedMotion
                                                        ? { duration: 0 }
                                                        : {
                                                              type: 'spring',
                                                              duration: 0.34,
                                                              bounce: 0,
                                                          }
                                                }
                                                className="absolute inset-0 z-0 rounded-xs bg-crimson"
                                            />
                                        )}
                                        <span className="relative z-10">{mode.shortLabel}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                            key={activePlanMode.id}
                            initial={
                                reducedMotion ? false : { opacity: 0, y: 8, filter: 'blur(3px)' }
                            }
                            animate={{
                                opacity: 1,
                                y: 0,
                                filter: 'blur(0px)',
                                transition: reducedMotion
                                    ? { duration: 0 }
                                    : { type: 'spring', duration: 0.34, bounce: 0 },
                            }}
                            exit={
                                reducedMotion
                                    ? { opacity: 0, transition: { duration: 0 } }
                                    : {
                                          opacity: 0,
                                          y: -4,
                                          filter: 'blur(2px)',
                                          transition: { duration: 0.14, ease: [0.23, 1, 0.32, 1] },
                                      }
                            }
                            className="grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-6 items-center"
                        >
                            <div className="flex flex-col gap-3">
                                <span className="self-start badge-pill rounded-xs bg-emerald-container text-emerald font-mono text-xs font-bold tracking-wider">
                                    {activePlanMode.badge}
                                </span>
                                <h4 className="font-display text-lg sm:text-xl font-bold text-text-primary m-0">
                                    {activePlanMode.headline}
                                </h4>
                                <p className="text-sm text-text-secondary leading-relaxed m-0">
                                    {activePlanMode.summary}
                                </p>
                                <div className="pt-1 text-xs text-text-muted">
                                    <strong className="text-text-primary">Best for:</strong>{' '}
                                    {activePlanMode.bestFor}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {activePlanMode.specs.map((spec) => (
                                    <div
                                        key={spec.label}
                                        className="p-4 rounded-inner bg-band border border-border-subtle flex flex-col gap-1"
                                    >
                                        <span className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                            {spec.label}
                                        </span>
                                        <span className="font-display text-sm font-bold text-text-primary">
                                            {spec.value}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </motion.div>
                    </AnimatePresence>
                </div>
            </div>
        </section>
    );
}

export default WhyBlindSection;
