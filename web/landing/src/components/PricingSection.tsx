// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { animate } from 'animejs';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ShieldCheck, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FREE_PLAN_FEATURES, PRO_PLAN_FEATURES } from '../data/landingData.ts';

interface PricingSectionProps {
    reducedMotion: boolean;
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export function PricingSection({ reducedMotion }: PricingSectionProps) {
    const [cadence, setCadence] = useState<'monthly' | 'yearly'>('yearly');
    const priceSpanRef = useRef<HTMLSpanElement | null>(null);
    const currentCentsRef = useRef<number>(300);

    // Smoothly transition Pro monthly equivalent ($5.00 <-> $3.00 / month)
    useEffect(() => {
        const el = priceSpanRef.current;
        const targetCents = cadence === 'yearly' ? 300 : 500;
        if (!el) return;

        if (reducedMotion || currentCentsRef.current === targetCents) {
            currentCentsRef.current = targetCents;
            el.textContent = `$${(targetCents / 100).toFixed(2)}`;
            return;
        }

        const state = { cents: currentCentsRef.current };
        const anim = animate(state, {
            cents: targetCents,
            duration: 420,
            ease: 'outCubic',
            onUpdate: () => {
                el.textContent = `$${(state.cents / 100).toFixed(2)}`;
            },
            onComplete: () => {
                currentCentsRef.current = targetCents;
            },
        });

        return () => {
            anim.cancel();
            currentCentsRef.current = targetCents;
        };
    }, [cadence, reducedMotion]);

    return (
        <section id="pricing" className="bg-canvas py-12 sm:py-16 overflow-x-clip">
            <div className="max-w-[1140px] mx-auto px-4 sm:px-8 flex flex-col gap-8 sm:gap-12">
                <div className="flex flex-wrap items-end justify-between gap-6">
                    <div className="max-w-[54ch] flex flex-col gap-3">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson-text">
                            SIMPLE PLANS · NO SURPRISE RENEWALS
                        </span>
                        <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                            Start Free Forever. Upgrade for Unlimited.
                        </h2>
                    </div>

                    <div
                        role="group"
                        className="relative isolate segmented-track flex-wrap rounded-inner bg-band border border-border"
                        aria-label="Pro billing cadence"
                    >
                        <button
                            type="button"
                            onClick={() => setCadence('monthly')}
                            aria-pressed={cadence === 'monthly'}
                            className={`relative btn-tab rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                cadence === 'monthly'
                                    ? 'bg-crimson text-[#fcfbf7]'
                                    : 'bg-transparent text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            <span>Monthly</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setCadence('yearly')}
                            aria-pressed={cadence === 'yearly'}
                            className={`relative btn-tab gap-2 rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                cadence === 'yearly'
                                    ? 'bg-crimson text-[#fcfbf7]'
                                    : 'bg-transparent text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            <span>Yearly</span>
                            <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-xs font-mono text-xs font-bold leading-none ${
                                    cadence === 'yearly'
                                        ? 'bg-[#fcfbf7]/20 text-[#fcfbf7]'
                                        : 'bg-emerald-container text-emerald'
                                }`}
                            >
                                -40%
                            </span>
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Free Tier Card */}
                    <div className="bento-card p-5 sm:p-6 flex flex-col justify-between gap-8">
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-display text-sm font-bold uppercase tracking-wider text-text-secondary">
                                    Free Tier
                                </span>
                                <span className="badge-pill rounded-xs bg-emerald-container text-emerald font-mono text-xs font-bold tracking-wider">
                                    AD-FREE FOREVER
                                </span>
                            </div>

                            <div className="flex items-baseline gap-2">
                                <span className="font-display text-5xl font-bold text-text-primary">
                                    $0
                                </span>
                                <span className="font-mono text-xs text-text-muted">
                                    / month · 2 GB included
                                </span>
                            </div>

                            <p className="text-sm text-text-secondary leading-relaxed m-0">
                                Full WireGuard® encryption and unlinkable blind-token privacy, with
                                zero ads, no credit card, and no email required.
                            </p>

                            <ul className="m-0 p-0 list-none flex flex-col gap-3 pt-4 border-t border-border-subtle">
                                {FREE_PLAN_FEATURES.map((item) => (
                                    <li
                                        key={item}
                                        className="flex items-start gap-2 text-sm text-text-secondary"
                                    >
                                        <Check size={16} className="text-emerald shrink-0 mt-0.5" />
                                        <span>{item}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <a
                            href="#download"
                            className="btn-lg w-full rounded-inner bg-surface-high hover:bg-surface-highest border border-border font-display text-sm font-semibold text-text-primary no-underline transition-colors"
                        >
                            Download Free
                        </a>
                    </div>

                    {/* Shuriko Pro Card */}
                    <div className="relative rounded-section bg-surface border border-crimson/70 overflow-hidden p-5 sm:p-6 flex flex-col justify-between gap-8">
                        <div
                            aria-hidden="true"
                            className="seal-rail-fill absolute top-0 left-0 right-0 h-[2px]"
                        />
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-crimson-text">
                                    <Sparkles size={14} />
                                    <span>Shuriko Pro</span>
                                </span>
                                <span className="badge-pill rounded-xs bg-crimson-container text-on-crimson-container font-mono text-xs font-bold tracking-wider">
                                    {cadence === 'yearly' ? 'SAVE 40% YEARLY' : 'FLEXIBLE MONTHLY'}
                                </span>
                            </div>

                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <div className="flex items-baseline gap-2">
                                    <span
                                        ref={priceSpanRef}
                                        className="font-display text-5xl font-bold text-text-primary tabular-nums"
                                    >
                                        {cadence === 'yearly' ? '$3.00' : '$5.00'}
                                    </span>
                                    <span className="font-mono text-xs text-text-muted">
                                        / month
                                    </span>
                                </div>
                                <span className="font-mono text-xs font-semibold text-text-secondary">
                                    {cadence === 'yearly'
                                        ? 'Billed $36.00 / year'
                                        : 'Billed monthly'}
                                </span>
                            </div>

                            <AnimatePresence mode="wait">
                                <motion.p
                                    key={cadence}
                                    initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                                    animate={{
                                        opacity: 1,
                                        y: 0,
                                        transition: { duration: 0.16, ease: EASE_OUT },
                                    }}
                                    exit={
                                        reducedMotion
                                            ? { opacity: 0, transition: { duration: 0.01 } }
                                            : {
                                                  opacity: 0,
                                                  y: -4,
                                                  transition: { duration: 0.14, ease: EASE_OUT },
                                              }
                                    }
                                    className="text-sm text-text-secondary leading-relaxed m-0"
                                >
                                    {cadence === 'yearly'
                                        ? 'Billed $36.00 once per year for unlimited browsing across up to 5 devices, backed by our 30-day money-back guarantee.'
                                        : 'Flexible $5.00 month-to-month plan with unlimited data across all 10 global locations. Cancel anytime with zero penalties.'}
                                </motion.p>
                            </AnimatePresence>

                            <ul className="m-0 p-0 list-none flex flex-col gap-3 pt-4 border-t border-border-subtle">
                                {PRO_PLAN_FEATURES.map((item) => (
                                    <li
                                        key={item}
                                        className="flex items-start gap-2 text-sm text-text-secondary"
                                    >
                                        <Check size={16} className="text-crimson shrink-0 mt-0.5" />
                                        <span>{item}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <a
                            href="#download"
                            className="btn-lg w-full rounded-inner bg-crimson hover:bg-crimson-bright font-display text-sm font-semibold text-[#fcfbf7] no-underline transition-colors"
                        >
                            Get Shuriko Pro
                        </a>
                    </div>
                </div>

                {/* Calm Transparent Billing Banner */}
                <div className="rounded-card bg-band border border-border-subtle p-6 flex flex-wrap items-center justify-between gap-4 text-xs text-text-secondary">
                    <span className="inline-flex items-center gap-2 font-medium text-text-primary">
                        <ShieldCheck size={16} className="text-emerald shrink-0" />
                        <span>
                            30-day money-back guarantee · Cancel anytime · No surprise renewal hikes
                        </span>
                    </span>
                    <span className="font-mono text-xs text-text-muted">
                        Available via App Store, Google Play, or direct checkout
                    </span>
                </div>
            </div>
        </section>
    );
}

export default PricingSection;
