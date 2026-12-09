// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Check, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { FREE_PLAN_FEATURES, PRO_PLAN_FEATURES } from '../data/landingData.ts';

export function PricingSection() {
    const [cadence, setCadence] = useState<'monthly' | 'yearly'>('yearly');

    return (
        <section
            id="pricing"
            className="bg-band border-b border-border-subtle py-16 sm:py-24 overflow-x-clip"
        >
            <div className="max-w-[1080px] mx-auto px-4 sm:px-8 flex flex-col gap-10">
                <div className="flex flex-wrap items-end justify-between gap-6">
                    <div className="max-w-[52ch] flex flex-col gap-3">
                        <p className="text-xs font-semibold tracking-[0.08em] uppercase text-text-muted m-0">
                            Transparent Pricing
                        </p>
                        <h2 className="font-display text-3xl sm:text-4xl font-bold leading-[1.08] tracking-[-0.02em] text-text-primary m-0">
                            Start Free Forever. Upgrade for Unlimited.
                        </h2>
                    </div>

                    <fieldset className="segmented-track flex-wrap rounded-inner bg-canvas border border-border m-0">
                        <legend className="sr-only">Pro billing cadence</legend>
                        <button
                            type="button"
                            onClick={() => setCadence('monthly')}
                            aria-pressed={cadence === 'monthly'}
                            className={`btn-tab rounded-xs text-xs font-semibold border-0 cursor-pointer ${
                                cadence === 'monthly'
                                    ? 'bg-ink-pill-bg text-ink-pill-fg'
                                    : 'bg-transparent text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            <span>Monthly</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setCadence('yearly')}
                            aria-pressed={cadence === 'yearly'}
                            className={`btn-tab gap-2 rounded-xs text-xs font-semibold border-0 cursor-pointer ${
                                cadence === 'yearly'
                                    ? 'bg-ink-pill-bg text-ink-pill-fg'
                                    : 'bg-transparent text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            <span>Yearly</span>
                            <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded-xs font-mono text-[11px] font-bold leading-none ${
                                    cadence === 'yearly'
                                        ? 'bg-crimson text-[#fcfbf7]'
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
                    <div className="rounded-section bg-surface border border-border p-6 sm:p-8 flex flex-col justify-between gap-8">
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold uppercase tracking-[0.08em] text-text-secondary">
                                    Free Tier
                                </span>
                                <span className="badge-pill rounded-xs bg-band text-text-secondary font-mono text-xs font-semibold">
                                    AD-FREE FOREVER
                                </span>
                            </div>

                            <div className="flex items-baseline gap-2">
                                <span className="font-display text-5xl font-bold text-text-primary tabular-nums">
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
                                        className="flex items-start gap-2.5 text-sm text-text-secondary"
                                    >
                                        <Check
                                            size={15}
                                            className="text-text-muted shrink-0 mt-0.5"
                                            aria-hidden="true"
                                        />
                                        <span>{item}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <a
                            href="#download"
                            className="btn-lg w-full rounded-inner bg-surface-high hover:bg-surface-highest border border-border text-sm font-semibold text-text-primary no-underline"
                        >
                            Download Free
                        </a>
                    </div>

                    {/* Shuriko Pro Card */}
                    <div className="rounded-section bg-surface border border-crimson p-6 sm:p-8 flex flex-col justify-between gap-8">
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold uppercase tracking-[0.08em] text-crimson-text">
                                    Shuriko Pro
                                </span>
                                <span className="badge-pill rounded-xs bg-crimson-container text-on-crimson-container font-mono text-xs font-bold">
                                    {cadence === 'yearly' ? 'SAVE 40% YEARLY' : 'FLEXIBLE MONTHLY'}
                                </span>
                            </div>

                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <div className="flex items-baseline gap-2">
                                    <span className="font-display text-5xl font-bold text-text-primary tabular-nums">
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

                            <p className="text-sm text-text-secondary leading-relaxed m-0">
                                {cadence === 'yearly'
                                    ? 'Billed $36.00 once per year for unlimited browsing across up to 5 devices, backed by our 30-day money-back guarantee.'
                                    : 'Flexible $5.00 month-to-month plan with unlimited data across all 10 global locations. Cancel anytime with zero penalties.'}
                            </p>

                            <ul className="m-0 p-0 list-none flex flex-col gap-3 pt-4 border-t border-border-subtle">
                                {PRO_PLAN_FEATURES.map((item) => (
                                    <li
                                        key={item}
                                        className="flex items-start gap-2.5 text-sm text-text-primary"
                                    >
                                        <Check
                                            size={15}
                                            className="text-crimson-text shrink-0 mt-0.5"
                                            aria-hidden="true"
                                        />
                                        <span>{item}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <a
                            href="#download"
                            className="btn-lg w-full rounded-inner bg-crimson hover:bg-crimson-bright text-sm font-semibold text-[#fcfbf7] no-underline"
                        >
                            Get Shuriko Pro
                        </a>
                    </div>
                </div>

                {/* Plain Billing Footer Line */}
                <div className="pt-2 flex flex-wrap items-center justify-between gap-4 text-xs text-text-secondary">
                    <span className="inline-flex items-center gap-2 font-medium text-text-primary">
                        <ShieldCheck
                            size={15}
                            className="text-emerald shrink-0"
                            aria-hidden="true"
                        />
                        <span>
                            30-day money-back guarantee · Cancel anytime · No surprise renewal hikes
                        </span>
                    </span>
                    <span className="text-xs text-text-muted">
                        Available via App Store, Google Play, or direct checkout
                    </span>
                </div>
            </div>
        </section>
    );
}

export default PricingSection;
