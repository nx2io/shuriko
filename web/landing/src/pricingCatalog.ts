// SPDX-License-Identifier: AGPL-3.0-only

import type { LandingPlanOffer, LandingPricingData } from './data/landingData.ts';

const PRICE_TEXT = /^[^<>]{1,48}$/;
const CURRENCY = /^[a-z]{3}$/;
const PACKAGE_ID = /^[a-zA-Z0-9_$.-]{1,128}$/;
const ISO_DURATION = /^P\d+[DWMY]$/;

function asRecord(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
}

function priceText(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    return PRICE_TEXT.test(trimmed) ? trimmed : undefined;
}

function positiveInt(value: unknown): number | undefined {
    if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
    const rounded = Math.round(value);
    if (rounded <= 0 || rounded > 100_000_000_000) return undefined;
    return rounded;
}

function optionalPercent(value: unknown): number | undefined {
    if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
    const rounded = Math.round(value);
    if (rounded <= 0 || rounded >= 100) return undefined;
    return rounded;
}

function optionalDuration(value: unknown): string | undefined {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim().toUpperCase();
    return ISO_DURATION.test(trimmed) ? trimmed : undefined;
}

function parsePlan(value: unknown): LandingPlanOffer | null {
    const record = asRecord(value);
    if (!record) return null;
    const id = priceText(record.id);
    const formattedPrice = priceText(record.formattedPrice);
    const currency =
        typeof record.currency === 'string' ? record.currency.trim().toLowerCase() : '';
    const unitAmount = positiveInt(record.unitAmount);
    if (!id || !formattedPrice || !CURRENCY.test(currency) || unitAmount === undefined) return null;
    if (record.interval !== 'month' && record.interval !== 'year') return null;

    const plan: LandingPlanOffer = {
        id,
        interval: record.interval,
        unitAmount,
        currency,
        formattedPrice,
    };

    const packageId = typeof record.packageId === 'string' ? record.packageId.trim() : '';
    if (packageId && PACKAGE_ID.test(packageId)) plan.packageId = packageId;

    const equivalent = priceText(record.equivalentMonthlyFormatted);
    if (equivalent) plan.equivalentMonthlyFormatted = equivalent;

    const introFormattedPrice = priceText(record.introFormattedPrice);
    const introUnitAmount = positiveInt(record.introUnitAmount);
    if (introFormattedPrice && introUnitAmount !== undefined) {
        plan.introFormattedPrice = introFormattedPrice;
        plan.introUnitAmount = introUnitAmount;
        const introPeriodDuration = optionalDuration(record.introPeriodDuration);
        if (introPeriodDuration) plan.introPeriodDuration = introPeriodDuration;
        const introCycleCount = positiveInt(record.introCycleCount);
        if (introCycleCount !== undefined && introCycleCount <= 36) {
            plan.introCycleCount = introCycleCount;
        }
        const introDiscountPercent = optionalPercent(record.introDiscountPercent);
        if (introDiscountPercent !== undefined) plan.introDiscountPercent = introDiscountPercent;
    }

    const trialPeriodDuration = optionalDuration(record.trialPeriodDuration);
    if (trialPeriodDuration) plan.trialPeriodDuration = trialPeriodDuration;
    return plan;
}

/** Accepts the public billing catalog and drops anything that is not a live offer. */
export function parseLandingPricing(raw: unknown): LandingPricingData {
    const empty: LandingPricingData = { available: false, plans: [], discountPercent: null };
    const record = asRecord(raw);
    if (!record || record.available !== true || !Array.isArray(record.plans)) return empty;

    const plans = record.plans
        .map(parsePlan)
        .filter((plan): plan is LandingPlanOffer => plan !== null)
        .filter(
            (plan, index, all) =>
                all.findIndex((other) => other.interval === plan.interval) === index,
        );
    if (plans.length === 0) return empty;

    const discount =
        typeof record.discountPercent === 'number' && Number.isFinite(record.discountPercent)
            ? Math.round(record.discountPercent)
            : null;
    const freeMonthlyQuotaBytes = positiveInt(record.freeMonthlyQuotaBytes);

    return {
        available: true,
        plans,
        discountPercent: discount !== null && discount > 0 && discount < 100 ? discount : null,
        ...(freeMonthlyQuotaBytes ? { freeMonthlyQuotaBytes } : {}),
    };
}

const ZERO_DECIMAL_CURRENCIES = new Set([
    'bif',
    'clp',
    'djf',
    'gnf',
    'jpy',
    'kmf',
    'krw',
    'mga',
    'pyg',
    'rwf',
    'ugx',
    'vnd',
    'vuv',
    'xaf',
    'xof',
    'xpf',
]);

/** Formats a provider minor-unit amount the same way the billing API formats list prices. */
export function formatMinorUnit(unitAmount: number, currency: string): string {
    const lower = currency.toLowerCase();
    const divisor = ZERO_DECIMAL_CURRENCIES.has(lower) ? 1 : 100;
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: lower.toUpperCase(),
    }).format(unitAmount / divisor);
}

function introCoversYear(plan: LandingPlanOffer): boolean {
    const duration = plan.introPeriodDuration?.toUpperCase();
    if (duration === 'P1Y' || duration === 'P12M') return true;
    if (duration === 'P1M' || duration === 'P30D') return false;
    return plan.interval === 'year';
}

/** Price shown large on the card: always one month, including a yearly welcome divided by 12. */
export function displayedMonthlyPrice(plan: LandingPlanOffer): string {
    if (plan.introFormattedPrice && plan.introUnitAmount) {
        if (introCoversYear(plan)) {
            return formatMinorUnit(Math.round(plan.introUnitAmount / 12), plan.currency);
        }
        return plan.introFormattedPrice;
    }
    if (plan.interval === 'year') {
        return (
            plan.equivalentMonthlyFormatted ??
            formatMinorUnit(Math.round(plan.unitAmount / 12), plan.currency)
        );
    }
    return plan.formattedPrice;
}

export function renewalMonthlyPrice(plan: LandingPlanOffer): string | null {
    if (plan.interval === 'month') return plan.formattedPrice;
    return (
        plan.equivalentMonthlyFormatted ??
        formatMinorUnit(Math.round(plan.unitAmount / 12), plan.currency)
    );
}

export function formatDataAllowance(bytes: number): string {
    const gib = bytes / (1024 * 1024 * 1024);
    if (Number.isFinite(gib) && gib >= 1 && Math.abs(gib - Math.round(gib)) < 0.05) {
        return `${Math.round(gib)} GB / month`;
    }
    const mib = bytes / (1024 * 1024);
    if (Number.isFinite(mib) && mib >= 1) return `${Math.round(mib)} MB / month`;
    return `${Math.max(0, Math.round(bytes))} B / month`;
}

export function planForInterval(
    pricing: LandingPricingData | undefined,
    cadence: 'monthly' | 'yearly',
): LandingPlanOffer | null {
    if (!pricing?.available) return null;
    const interval = cadence === 'yearly' ? 'year' : 'month';
    return pricing.plans.find((plan) => plan.interval === interval) ?? null;
}

/** "first month" / "first 3 months" from the introductory phase, falling back to the plan interval. */
export function welcomeWindowLabel(plan: LandingPlanOffer): string {
    const duration = plan.introPeriodDuration?.toUpperCase();
    const yearlyPhase =
        duration === 'P1Y' || duration === 'P12M' || (!duration && plan.interval === 'year');
    const count = plan.introCycleCount && plan.introCycleCount > 1 ? plan.introCycleCount : 1;
    if (yearlyPhase) return count === 1 ? 'first year' : `first ${count} years`;
    return count === 1 ? 'first month' : `first ${count} months`;
}

export function welcomeOfferLine(pricing: LandingPricingData | undefined): string | null {
    if (!pricing?.available) return null;
    const parts = [...pricing.plans]
        .filter((plan) => plan.introFormattedPrice)
        .sort((a, b) => (a.interval === b.interval ? 0 : a.interval === 'month' ? -1 : 1))
        .map((plan) => {
            const windowLabel = welcomeWindowLabel(plan);
            const perMonth = displayedMonthlyPrice(plan);
            const renewalMonthly = renewalMonthlyPrice(plan);
            if (introCoversYear(plan)) {
                return `${perMonth} per month for the ${windowLabel} (billed ${plan.introFormattedPrice}), then ${renewalMonthly} per month`;
            }
            return `${perMonth} per month for the ${windowLabel}, then ${renewalMonthly} per month`;
        });
    if (parts.length === 0) return null;
    if (parts.length === 1) return `Welcome offer: ${parts[0]}.`;
    return `Welcome offer: ${parts[0]}, or ${parts[1]}.`;
}
