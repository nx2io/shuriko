// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Check, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    FREE_PLAN_FEATURES,
    type LandingPricingData,
    PRO_PLAN_FEATURES,
} from '../data/landingData.ts';
import {
    formatDataAllowance,
    parseLandingPricing,
    planForInterval,
    welcomeOfferLine,
    welcomeWindowLabel,
} from '../pricingCatalog.ts';

interface PricingSectionProps {
    pricing?: LandingPricingData;
    allowanceLabel?: string;
}

export function PricingSection({ pricing: initialPricing, allowanceLabel }: PricingSectionProps) {
    const [cadence, setCadence] = useState<'monthly' | 'yearly'>('yearly');
    const [pricing, setPricing] = useState<LandingPricingData | undefined>(initialPricing);

    useEffect(() => {
        let cancelled = false;
        fetch('/api/billing/plans', { headers: { accept: 'application/json' } })
            .then((response) => (response.ok ? response.json() : null))
            .then((body: unknown) => {
                if (cancelled || body == null) return;
                const parsed = parseLandingPricing(body);
                if (parsed.available) setPricing(parsed);
            })
            .catch(() => {
                // Keep the server-rendered catalog when the refresh fails.
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const plan = planForInterval(pricing, cadence);
    const welcomeLine = welcomeOfferLine(pricing);
    const renewalSavings =
        pricing?.available && !welcomeLine && pricing.discountPercent && pricing.discountPercent > 0
            ? pricing.discountPercent
            : null;
    const quotaBytes = pricing?.freeMonthlyQuotaBytes;
    const allowance =
        quotaBytes && quotaBytes > 0
            ? formatDataAllowance(quotaBytes)
            : (allowanceLabel ?? '2 GB / month');
    const freeFeatures = [`${allowance} high-speed encrypted data`, ...FREE_PLAN_FEATURES.slice(1)];

    const heroPrice =
        plan?.introFormattedPrice ??
        (cadence === 'yearly'
            ? (plan?.equivalentMonthlyFormatted ?? plan?.formattedPrice)
            : plan?.formattedPrice);
    const heroUnit = plan
        ? plan.introFormattedPrice
            ? `for the ${welcomeWindowLabel(plan)}`
            : cadence === 'yearly' && plan.equivalentMonthlyFormatted
              ? '/ month'
              : cadence === 'yearly'
                ? '/ year'
                : '/ month'
        : null;
    const renewalLabel = plan
        ? plan.introFormattedPrice
            ? `Then ${plan.formattedPrice} / ${plan.interval}`
            : cadence === 'yearly'
              ? `Billed ${plan.formattedPrice} / year`
              : 'Billed monthly'
        : null;

    const proSummary = !plan
        ? 'Unlimited data, all 10 locations, and 5 devices. The welcome price appears here when live billing responds.'
        : plan.introFormattedPrice
          ? `Welcome price for the ${welcomeWindowLabel(plan)}. Renews at ${plan.formattedPrice} per ${plan.interval}. Cancel anytime.`
          : cadence === 'yearly'
            ? `Billed ${plan.formattedPrice} once per year for unlimited data on up to 5 devices. 30-day money-back guarantee.`
            : `${plan.formattedPrice} each month for unlimited data on all 10 locations. Cancel anytime.`;

    const proBadge = plan?.introFormattedPrice
        ? 'WELCOME OFFER'
        : cadence === 'yearly'
          ? renewalSavings
              ? `SAVE ${renewalSavings}% YEARLY`
              : 'YEARLY'
          : 'MONTHLY';

    return (
        <section
            id="pricing"
            className="bg-band border-b border-border-subtle py-16 sm:py-24 overflow-x-clip"
            data-pricing={pricing?.available ? 'live' : 'unavailable'}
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
                            {renewalSavings ? (
                                <span
                                    className={`inline-flex items-center px-1.5 py-0.5 rounded-xs font-mono text-[11px] font-bold leading-none ${
                                        cadence === 'yearly'
                                            ? 'bg-crimson text-[#fcfbf7]'
                                            : 'bg-emerald-container text-emerald'
                                    }`}
                                >
                                    Save {renewalSavings}%
                                </span>
                            ) : null}
                        </button>
                    </fieldset>
                </div>

                {welcomeLine ? (
                    <p className="m-0 max-w-[68ch] text-sm leading-relaxed text-text-primary">
                        {welcomeLine}
                    </p>
                ) : null}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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
                                    / month · {allowance.replace(' / month', '')} included
                                </span>
                            </div>

                            <p className="text-sm text-text-secondary leading-relaxed m-0">
                                Full WireGuard® encryption and unlinkable blind-token privacy, with
                                zero ads, no credit card, and no email required.
                            </p>

                            <ul className="m-0 p-0 list-none flex flex-col gap-3 pt-4 border-t border-border-subtle">
                                {freeFeatures.map((item) => (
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

                    <div className="rounded-section bg-surface border border-crimson p-6 sm:p-8 flex flex-col justify-between gap-8">
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold uppercase tracking-[0.08em] text-crimson-text">
                                    Shuriko Pro
                                </span>
                                <span className="badge-pill rounded-xs bg-crimson-container text-on-crimson-container font-mono text-xs font-bold">
                                    {proBadge}
                                </span>
                            </div>

                            <div
                                className="flex flex-wrap items-baseline justify-between gap-2"
                                aria-live="polite"
                            >
                                {heroPrice ? (
                                    <div className="flex items-baseline gap-2">
                                        <span className="font-display text-5xl font-bold text-text-primary tabular-nums">
                                            {heroPrice}
                                        </span>
                                        {heroUnit ? (
                                            <span className="font-mono text-xs text-text-muted">
                                                {heroUnit}
                                            </span>
                                        ) : null}
                                    </div>
                                ) : (
                                    <span className="font-display text-3xl font-bold text-text-primary">
                                        Welcome price at checkout
                                    </span>
                                )}
                                {renewalLabel ? (
                                    <span className="font-mono text-xs font-semibold text-text-secondary">
                                        {renewalLabel}
                                    </span>
                                ) : null}
                            </div>

                            <p className="text-sm text-text-secondary leading-relaxed m-0">
                                {proSummary}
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
                        Prices come from live billing. App Store, Google Play, or direct checkout.
                    </span>
                </div>
            </div>
        </section>
    );
}

export default PricingSection;
