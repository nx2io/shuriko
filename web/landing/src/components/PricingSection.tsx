// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { animate } from 'animejs';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface PricingSectionProps {
    reducedMotion: boolean;
}

const FREE_FEATURES = [
    '2 GB / month encrypted WireGuard® data (UTC 1st reset)',
    'Zero ads & zero ad SDKs (ADS_ENABLED=false)',
    'Guest mode (no email required) or Email / Google Sign-In',
    '5 Free Tier RAM-only exit regions with local Unbound DNS',
];

const PRO_FEATURES = [
    'Unlimited monthly bandwidth across all 10 global regions',
    'Rolling 24-hour blind tokens with background rotation',
    'Access to Iceland, Romania, London, Singapore & Tokyo 10Gbps',
    'Native subscription via Google Play, App Store, or Stripe',
];

export function PricingSection({ reducedMotion }: PricingSectionProps) {
    const [cadence, setCadence] = useState<'monthly' | 'yearly'>('yearly');
    const priceSpanRef = useRef<HTMLSpanElement | null>(null);
    const currentCentsRef = useRef<number>(300);

    // Animate price transition ($5.00 <-> $3.00 equivalent/mo from RevenueCat/Stripe plan structure)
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
        <section id="pricing" className="bg-canvas py-20 sm:py-28 overflow-x-clip">
            <div className="max-w-[1120px] mx-auto px-5 sm:px-8 flex flex-col gap-10">
                <div className="flex flex-wrap items-end justify-between gap-6">
                    <div className="max-w-[54ch] flex flex-col gap-2">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                            HONEST PLANS · ZERO AD TRACKERS
                        </span>
                        <h2 className="font-display text-3xl sm:text-5xl font-bold leading-[1.06] tracking-tight text-text-primary m-0">
                            Start Free Forever. Upgrade for Unlimited.
                        </h2>
                    </div>

                    <fieldset
                        className="inline-flex p-1 rounded-inner bg-band border border-border m-0"
                        aria-label="Pro billing cadence"
                    >
                        <button
                            type="button"
                            onClick={() => setCadence('monthly')}
                            aria-pressed={cadence === 'monthly'}
                            className={`relative px-4 py-2 rounded-[6px] font-display text-xs font-semibold cursor-pointer transition-colors ${
                                cadence === 'monthly'
                                    ? 'text-[#fcfbf7]'
                                    : 'text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            {cadence === 'monthly' && (
                                <motion.span
                                    layoutId={reducedMotion ? undefined : 'pricing-cadence-pill'}
                                    className="absolute inset-0 rounded-[6px] bg-crimson -z-10"
                                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                                />
                            )}
                            Monthly
                        </button>

                        <button
                            type="button"
                            onClick={() => setCadence('yearly')}
                            aria-pressed={cadence === 'yearly'}
                            className={`relative inline-flex items-center gap-1.5 px-4 py-2 rounded-[6px] font-display text-xs font-semibold cursor-pointer transition-colors ${
                                cadence === 'yearly'
                                    ? 'text-[#fcfbf7]'
                                    : 'text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            {cadence === 'yearly' && (
                                <motion.span
                                    layoutId={reducedMotion ? undefined : 'pricing-cadence-pill'}
                                    className="absolute inset-0 rounded-[6px] bg-crimson -z-10"
                                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                                />
                            )}
                            <span>Yearly</span>
                            <span
                                className={`px-1.5 py-0.5 rounded-[4px] font-mono text-[10px] font-bold ${
                                    cadence === 'yearly'
                                        ? 'bg-[#fcfbf7]/20 text-[#fcfbf7]'
                                        : 'bg-emerald-container text-emerald'
                                }`}
                            >
                                -40%
                            </span>
                        </button>
                    </fieldset>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Free Tier Card */}
                    <div className="rounded-section bg-surface border border-border p-7 sm:p-8 flex flex-col justify-between gap-7">
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center justify-between">
                                <span className="font-display text-sm font-bold uppercase tracking-wider text-text-secondary">
                                    Free Tier
                                </span>
                                <span className="px-2.5 py-1 rounded-xs bg-emerald-container text-emerald font-mono text-[10px] font-bold tracking-wider">
                                    AD-FREE FOREVER
                                </span>
                            </div>

                            <div className="flex items-baseline gap-2">
                                <span className="font-display text-5xl font-bold text-text-primary">
                                    $0
                                </span>
                                <span className="font-mono text-xs text-text-muted">
                                    / month · 2 GB allowance
                                </span>
                            </div>

                            <p className="text-sm text-text-secondary leading-relaxed m-0">
                                Identical ChaCha20-Poly1305 WireGuard® encryption and RFC 9474 blind
                                signatures as Pro—no credit card and no trackers.
                            </p>

                            <ul className="m-0 p-0 list-none flex flex-col gap-3 pt-4 border-t border-border-subtle">
                                {FREE_FEATURES.map((item) => (
                                    <li
                                        key={item}
                                        className="flex items-start gap-2.5 text-sm text-text-secondary"
                                    >
                                        <Check size={16} className="text-emerald shrink-0 mt-0.5" />
                                        <span>{item}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <a
                            href="#platforms"
                            className="w-full text-center px-5 py-3.5 rounded-inner bg-surface-high hover:bg-surface-highest border border-border font-display text-sm font-semibold text-text-primary no-underline transition-colors"
                        >
                            Download Free Client
                        </a>
                    </div>

                    {/* Shuriko Pro Card */}
                    <div className="rounded-section bg-surface border-2 border-crimson/80 p-7 sm:p-8 flex flex-col justify-between gap-7 shadow-[var(--shadow-elevated)]">
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold uppercase tracking-wider text-crimson">
                                    <Sparkles size={14} />
                                    <span>Shuriko Pro</span>
                                </span>
                                <span className="px-2.5 py-1 rounded-xs bg-crimson-container text-on-crimson-container font-mono text-[10px] font-bold tracking-wider">
                                    {cadence === 'yearly' ? 'SAVE 40% YEARLY' : 'FLEXIBLE MONTHLY'}
                                </span>
                            </div>

                            <div className="flex items-baseline gap-2">
                                <span
                                    ref={priceSpanRef}
                                    className="font-display text-5xl font-bold text-text-primary tabular-nums"
                                >
                                    {cadence === 'yearly' ? '$3.00' : '$5.00'}
                                </span>
                                <span className="font-mono text-xs text-text-muted">/ month</span>
                            </div>

                            <AnimatePresence mode="wait">
                                <motion.p
                                    key={cadence}
                                    initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
                                    transition={{ duration: 0.16 }}
                                    className="text-sm text-text-secondary leading-relaxed m-0"
                                >
                                    {cadence === 'yearly'
                                        ? 'Reference USD rate ($36.00 billed annually); live regional currency pricing is served dynamically in-app via Google Play (RevenueCat), App Store, or Stripe.'
                                        : 'Reference USD month-to-month rate ($5.00/mo); cancel anytime in Google Play, Apple App Store, or your Stripe billing portal.'}
                                </motion.p>
                            </AnimatePresence>

                            <ul className="m-0 p-0 list-none flex flex-col gap-3 pt-4 border-t border-border-subtle">
                                {PRO_FEATURES.map((item) => (
                                    <li
                                        key={item}
                                        className="flex items-start gap-2.5 text-sm text-text-secondary"
                                    >
                                        <Check size={16} className="text-crimson shrink-0 mt-0.5" />
                                        <span>{item}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <a
                            href="#platforms"
                            className="w-full text-center px-5 py-3.5 rounded-inner bg-crimson hover:bg-crimson-bright font-display text-sm font-semibold text-[#fcfbf7] no-underline transition-colors"
                        >
                            Choose Device &amp; Upgrade
                        </a>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default PricingSection;
