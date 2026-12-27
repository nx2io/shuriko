// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { LandingPricingData } from '../data/landingData.ts';
import {
    formatDataAllowance,
    parseLandingPricing,
    planForInterval,
    welcomeOfferLine,
} from '../pricingCatalog.ts';

interface PricingSectionProps {
    pricing?: LandingPricingData;
    allowanceLabel?: string;
}

const PRO_POINTS = [
    'Unlimited data',
    'Up to 5 devices at once',
    '30-day money-back guarantee, cancel anytime',
];

const SHARED_POINTS = [
    'All 15 RAM-only locations',
    'WireGuard® on every device, plus Hysteria 2 and VLESS/REALITY on Android and iOS',
    'Blind passes',
    'Kill Switch',
    'No ads or ad trackers',
];

function PlanPoints({ points }: { points: string[] }) {
    return (
        <ul className="m-0 p-0 list-none flex flex-col gap-3 text-base text-text-primary">
            {points.map((point) => (
                <li key={point} className="flex items-start gap-3">
                    <Check
                        size={18}
                        className="shrink-0 mt-[3px] text-emerald"
                        aria-hidden="true"
                    />
                    {point}
                </li>
            ))}
        </ul>
    );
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
    const yearlySavings =
        pricing?.available && pricing.discountPercent && pricing.discountPercent > 0
            ? pricing.discountPercent
            : null;
    const quotaBytes = pricing?.freeMonthlyQuotaBytes;
    const allowance =
        quotaBytes && quotaBytes > 0
            ? formatDataAllowance(quotaBytes)
            : (allowanceLabel ?? '5 GB / month');
    const freePoints = [
        `${allowance.replace(' / month', ' a month')} of data`,
        'Guest Mode, no email needed',
        'No credit card',
    ];

    const heroPrice = plan ? (plan.introFormattedPrice ?? plan.formattedPrice) : null;
    const renewalLabel = !plan
        ? 'We show the current price before you pay.'
        : plan.introFormattedPrice
          ? `Then ${plan.formattedPrice} / ${plan.interval}`
          : cadence === 'yearly'
            ? 'Billed once per year'
            : 'Billed monthly';

    return (
        <section
            id="pricing"
            className="py-20 sm:py-28 overflow-x-clip"
            data-pricing={pricing?.available ? 'live' : 'unavailable'}
        >
            <div className="page-shell flex flex-col gap-10">
                <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-7">
                    <div className="flex flex-col gap-5">
                        <h2 className="display-2">Start free. Pay to remove the cap.</h2>
                        <p className="lead">
                            Free and Pro use the same servers and the same privacy design. Pro lifts
                            the data limit and covers more devices.
                        </p>
                    </div>

                    <fieldset className="segmented-track self-start lg:self-auto shrink-0 rounded-inner bg-band border border-border m-0">
                        <legend className="sr-only">Pro billing cadence</legend>
                        {(['monthly', 'yearly'] as const).map((item) => (
                            <button
                                key={item}
                                type="button"
                                onClick={() => setCadence(item)}
                                aria-pressed={cadence === item}
                                className={`btn-tab rounded-xs font-semibold border-0 cursor-pointer ${
                                    cadence === item
                                        ? 'bg-ink-pill-bg text-ink-pill-fg'
                                        : 'bg-transparent text-text-secondary hover:text-text-primary'
                                }`}
                            >
                                {item === 'monthly' ? 'Monthly' : 'Yearly'}
                                {item === 'yearly' && yearlySavings ? (
                                    <span>{`-${yearlySavings}%`}</span>
                                ) : null}
                            </button>
                        ))}
                    </fieldset>
                </div>

                <div className="rounded-section bg-surface border border-border">
                    <div className="grid grid-cols-1 md:grid-cols-2">
                        <div className="p-5 sm:p-8 flex flex-col items-start gap-7">
                            <h3 className="display-3">Free</h3>
                            <div className="flex flex-col gap-1.5">
                                <p className="m-0 font-display text-6xl font-bold leading-none tracking-tight text-text-primary tabular-nums">
                                    $0
                                </p>
                                <p className="m-0 text-[15px] text-text-secondary">Free forever</p>
                            </div>
                            <PlanPoints points={freePoints} />
                            <a
                                href="#download"
                                className="btn-lg btn-secondary mt-auto rounded-inner font-semibold no-underline"
                            >
                                Download Free
                            </a>
                        </div>

                        <div className="p-5 sm:p-8 border-t md:border-t-0 md:border-l border-border flex flex-col items-start gap-7">
                            <div className="w-full flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                                <h3 className="display-3">Pro</h3>
                                {cadence === 'yearly' && yearlySavings ? (
                                    <p className="m-0 text-[15px] font-semibold text-emerald">
                                        {`Save ${yearlySavings}% yearly`}
                                    </p>
                                ) : null}
                            </div>
                            <div className="flex flex-col gap-1.5" aria-live="polite">
                                {heroPrice ? (
                                    <p className="m-0 flex items-baseline gap-2 text-text-primary">
                                        <span className="font-display text-6xl font-bold leading-none tracking-tight tabular-nums">
                                            {heroPrice}
                                        </span>
                                        <span className="text-base text-text-secondary">
                                            {cadence === 'yearly' ? '/ year' : '/ month'}
                                        </span>
                                    </p>
                                ) : (
                                    <p className="m-0 min-h-[60px] flex items-end font-display text-3xl font-bold tracking-tight text-text-primary">
                                        Welcome price at checkout
                                    </p>
                                )}
                                <p className="m-0 text-[15px] text-text-secondary">
                                    {renewalLabel}
                                </p>
                            </div>
                            <PlanPoints points={PRO_POINTS} />
                            <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-3">
                                <a
                                    href="#download"
                                    className="btn-lg btn-primary rounded-inner font-semibold no-underline"
                                >
                                    Get Shuriko Pro
                                </a>
                                <p className="m-0 text-sm text-text-secondary">
                                    You upgrade inside the app.
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="px-5 sm:px-8 py-5 border-t border-border flex flex-col sm:flex-row sm:items-baseline gap-x-8 gap-y-2 text-[15px]">
                        <p className="m-0 shrink-0 font-semibold text-text-primary">
                            On both plans
                        </p>
                        <ul className="m-0 p-0 list-none flex flex-wrap gap-x-7 gap-y-2 text-text-secondary">
                            {SHARED_POINTS.map((point) => (
                                <li key={point}>{point}</li>
                            ))}
                        </ul>
                    </div>
                </div>

                {welcomeLine ? (
                    <p className="m-0 text-[15px] leading-relaxed text-text-secondary">
                        {welcomeLine}
                    </p>
                ) : null}
            </div>
        </section>
    );
}

export default PricingSection;
