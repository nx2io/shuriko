// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import {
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
import { PRIVACY_STAGES } from '../data/landingData.ts';

interface WhyBlindSectionProps {
    reducedMotion: boolean;
}

export function WhyBlindSection({ reducedMotion }: WhyBlindSectionProps) {
    const [activeIdx, setActiveIdx] = useState(0);
    const [autoPlay, setAutoPlay] = useState(false);
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

    useEffect(() => {
        if (!autoPlay || reducedMotion) return;
        const timer = setInterval(() => {
            setActiveIdx((prev) => (prev + 1) % PRIVACY_STAGES.length);
        }, 3200);
        return () => clearInterval(timer);
    }, [autoPlay, reducedMotion]);

    const activeStage = PRIVACY_STAGES[activeIdx] ?? PRIVACY_STAGES[0];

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
        <section
            id="privacy"
            className="bg-band border-b border-border-subtle py-14 sm:py-20 overflow-x-clip"
        >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col gap-10">
                {/* Header + Policy Promise vs Mathematical Separation Contrast */}
                <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-8 items-end">
                    <div className="flex flex-col gap-3">
                        <p className="text-xs font-semibold tracking-[0.08em] uppercase text-crimson-text m-0">
                            How Blind Privacy Works
                        </p>
                        <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                            Most VPNs say &ldquo;we don&apos;t log.&rdquo; Shuriko makes tracking
                            mathematically impossible.
                        </h2>
                    </div>

                    <div className="rounded-section bg-surface border border-border grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border-subtle">
                        <div className="p-5 flex flex-col gap-1.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-amber">
                                <XCircle size={13} className="shrink-0" aria-hidden="true" />
                                <span>Typical VPNs</span>
                            </span>
                            <div className="font-display text-sm font-bold text-text-primary leading-snug">
                                Account ID tied to session logs
                            </div>
                            <p className="text-xs text-text-muted m-0 leading-relaxed">
                                Privacy relies on policy promises that servers won&apos;t record
                                you.
                            </p>
                        </div>

                        <div className="p-5 flex flex-col gap-1.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.06em] text-emerald">
                                <CheckCircle2 size={13} className="shrink-0" aria-hidden="true" />
                                <span>Shuriko Blind Privacy</span>
                            </span>
                            <div className="font-display text-sm font-bold text-text-primary leading-snug">
                                Plan check isolated from exit tunnel
                            </div>
                            <p className="text-xs text-text-secondary m-0 leading-relaxed">
                                Your billing account and browsing tunnel can never be linked.
                            </p>
                        </div>
                    </div>
                </div>

                {/* Single Flat Interactive 3-Step Ledger (Zero Nested Cards, Zero Blur) */}
                <div className="rounded-section bg-surface border border-border overflow-hidden divide-y divide-border-subtle">
                    {/* Controls Bar */}
                    <div className="px-5 py-4 bg-canvas/55 flex flex-wrap items-center justify-between gap-4">
                        <div
                            role="tablist"
                            aria-label="Blind privacy steps"
                            className="segmented-track flex-wrap rounded-inner bg-band border border-border"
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
                                        className={`btn-tab rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                            isActive
                                                ? 'bg-crimson text-[#fcfbf7]'
                                                : 'bg-transparent text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        {idx + 1}. {stage.shortLabel}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex items-center gap-3">
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald">
                                <KeyRound size={13} className="shrink-0" aria-hidden="true" />
                                <span>{activeStage.statusBadge}</span>
                            </span>
                            {!reducedMotion && (
                                <button
                                    type="button"
                                    onClick={() => setAutoPlay((prev) => !prev)}
                                    className="btn-sm rounded-inner bg-band hover:bg-surface-high border border-border text-xs font-semibold text-text-primary cursor-pointer transition-colors"
                                >
                                    {autoPlay ? (
                                        <>
                                            <Pause
                                                size={12}
                                                className="text-crimson-text"
                                                aria-hidden="true"
                                            />
                                            <span>Pause</span>
                                        </>
                                    ) : (
                                        <>
                                            <Play
                                                size={12}
                                                className="text-crimson-text"
                                                aria-hidden="true"
                                            />
                                            <span>Auto-step</span>
                                        </>
                                    )}
                                </button>
                            )}
                        </div>
                    </div>

                    {/* 3-Node Horizontal Flow Strip (Hairline Divided, Clickable) */}
                    <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border-subtle">
                        <button
                            type="button"
                            onClick={() => selectStage(0)}
                            className={`p-5 text-left border-0 cursor-pointer transition-colors flex flex-col gap-2 ${
                                activeIdx === 0
                                    ? 'bg-selected-row-tint'
                                    : 'bg-transparent hover:bg-band/50'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-text-muted">
                                <span className="inline-flex items-center gap-1.5">
                                    <Server
                                        size={13}
                                        className="text-crimson-text shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>Step 1 · Plan Check</span>
                                </span>
                                <span className="font-mono text-amber">Sealed Pass</span>
                            </div>
                            <div className="font-display text-sm font-bold text-text-primary">
                                Confirms Free or Pro access without seeing your pass
                            </div>
                        </button>

                        <button
                            type="button"
                            onClick={() => selectStage(1)}
                            className={`p-5 text-left border-0 cursor-pointer transition-colors flex flex-col gap-2 ${
                                activeIdx === 1
                                    ? 'bg-selected-row-tint'
                                    : 'bg-transparent hover:bg-band/50'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-text-muted">
                                <span className="inline-flex items-center gap-1.5">
                                    <Smartphone
                                        size={13}
                                        className="text-crimson-text shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>Step 2 · Your Device</span>
                                </span>
                                <span className="inline-flex items-center gap-1 font-mono text-emerald">
                                    <Scissors size={11} aria-hidden="true" />
                                    <span>Unlinkable</span>
                                </span>
                            </div>
                            <div className="font-display text-sm font-bold text-text-primary">
                                Unseals pass offline and erases the link forever
                            </div>
                        </button>

                        <button
                            type="button"
                            onClick={() => selectStage(2)}
                            className={`p-5 text-left border-0 cursor-pointer transition-colors flex flex-col gap-2 ${
                                activeIdx === 2
                                    ? 'bg-selected-row-tint'
                                    : 'bg-transparent hover:bg-band/50'
                            }`}
                        >
                            <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-text-muted">
                                <span className="inline-flex items-center gap-1.5">
                                    <ShieldCheck
                                        size={13}
                                        className="text-emerald shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>Step 3 · VPN Server</span>
                                </span>
                                <span className="font-mono text-emerald">RAM-Only</span>
                            </div>
                            <div className="font-display text-sm font-bold text-text-primary">
                                Opens encrypted tunnel with zero user database
                            </div>
                        </button>
                    </div>

                    {/* Active Step Breakdown Panel (Flat, Hairline-Divided Readout) */}
                    <div
                        id={`privacy-panel-${activeStage.id}`}
                        role="tabpanel"
                        aria-labelledby={`privacy-tab-${activeStage.id}`}
                        className="p-6 flex flex-col gap-5"
                    >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h3 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                                {activeStage.title}
                            </h3>
                            <span className="text-xs font-semibold text-crimson-text">
                                {activeStage.actor}
                            </span>
                        </div>

                        <p className="text-sm sm:text-base text-text-secondary leading-relaxed m-0 max-w-[74ch]">
                            {activeStage.summary}
                        </p>

                        <div className="pt-5 border-t border-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
                            <div className="flex flex-col gap-1">
                                <span className="text-xs font-bold uppercase tracking-[0.06em] text-text-muted">
                                    What Shuriko Sees
                                </span>
                                <span className="text-text-primary font-medium leading-relaxed">
                                    {activeStage.visibleToServer}
                                </span>
                            </div>

                            <div className="flex flex-col gap-1 sm:border-l sm:border-border-subtle sm:pl-6">
                                <span className="text-xs font-bold uppercase tracking-[0.06em] text-emerald">
                                    What Stays Hidden
                                </span>
                                <span className="text-text-primary font-medium leading-relaxed">
                                    {activeStage.hiddenFromServer}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default WhyBlindSection;
