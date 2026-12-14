// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import {
    formatDataAllowance,
    parseLandingPricing,
    planForInterval,
    welcomeOfferLine,
    welcomeWindowLabel,
} from './pricingCatalog.ts';

describe('@vpn/landing pricingCatalog', () => {
    test('parseLandingPricing accepts valid catalog, deduplicates intervals, and sanitizes optional fields', () => {
        const parsed = parseLandingPricing({
            available: true,
            discountPercent: 40.4,
            freeMonthlyQuotaBytes: 2 * 1024 * 1024 * 1024,
            plans: [
                {
                    id: 'price_m1',
                    interval: 'month',
                    unitAmount: 500,
                    currency: 'USD',
                    formattedPrice: '$5.00',
                    packageId: '$rc_monthly',
                    introFormattedPrice: '$1.00',
                    introUnitAmount: 100,
                    introPeriodDuration: 'p1m',
                    introCycleCount: 1,
                    introDiscountPercent: 80,
                },
                {
                    id: 'price_m_dup',
                    interval: 'month',
                    unitAmount: 999,
                    currency: 'usd',
                    formattedPrice: '$9.99',
                },
                {
                    id: 'price_y1',
                    interval: 'year',
                    unitAmount: 4799,
                    currency: 'usd',
                    formattedPrice: '$47.99',
                    equivalentMonthlyFormatted: '$4.00',
                    trialPeriodDuration: 'P7D',
                },
                {
                    id: '<script>bad</script>',
                    interval: 'year',
                    unitAmount: 100,
                    currency: 'usd',
                    formattedPrice: '$1.00',
                },
                {
                    id: 'bad_currency',
                    interval: 'year',
                    unitAmount: 100,
                    currency: 'usdx',
                    formattedPrice: '$1.00',
                },
            ],
        });

        expect(parsed.available).toBe(true);
        expect(parsed.discountPercent).toBe(40);
        expect(parsed.freeMonthlyQuotaBytes).toBe(2 * 1024 * 1024 * 1024);
        expect(parsed.plans).toHaveLength(2);
        expect(parsed.plans[0]).toEqual({
            id: 'price_m1',
            interval: 'month',
            unitAmount: 500,
            currency: 'usd',
            formattedPrice: '$5.00',
            packageId: '$rc_monthly',
            introFormattedPrice: '$1.00',
            introUnitAmount: 100,
            introPeriodDuration: 'P1M',
            introCycleCount: 1,
            introDiscountPercent: 80,
        });
        expect(parsed.plans[1]?.trialPeriodDuration).toBe('P7D');
    });

    test('parseLandingPricing returns unavailable for invalid or empty payloads', () => {
        const empty = { available: false, plans: [], discountPercent: null };
        expect(parseLandingPricing(null)).toEqual(empty);
        expect(parseLandingPricing({ available: false, plans: [] })).toEqual(empty);
        expect(parseLandingPricing({ available: true, plans: [] })).toEqual(empty);
        expect(
            parseLandingPricing({
                available: true,
                plans: [
                    {
                        id: 'bad',
                        interval: 'week',
                        unitAmount: 100,
                        currency: 'usd',
                        formattedPrice: '$1',
                    },
                ],
            }),
        ).toEqual(empty);
    });

    test('formatDataAllowance formats GB, MB, and bytes cleanly', () => {
        expect(formatDataAllowance(2 * 1024 * 1024 * 1024)).toBe('2 GB / month');
        expect(formatDataAllowance(500 * 1024 * 1024)).toBe('500 MB / month');
        expect(formatDataAllowance(512)).toBe('512 B / month');
        expect(formatDataAllowance(-50)).toBe('0 B / month');
    });

    test('planForInterval, welcomeWindowLabel, and welcomeOfferLine build consumer offer copy', () => {
        const catalog = parseLandingPricing({
            available: true,
            plans: [
                {
                    id: 'py',
                    interval: 'year',
                    unitAmount: 4799,
                    currency: 'usd',
                    formattedPrice: '$47.99',
                    introFormattedPrice: '$39.99',
                    introUnitAmount: 3999,
                    introPeriodDuration: 'P1Y',
                    introCycleCount: 1,
                },
                {
                    id: 'pm',
                    interval: 'month',
                    unitAmount: 500,
                    currency: 'usd',
                    formattedPrice: '$5.00',
                    introFormattedPrice: '$1.00',
                    introUnitAmount: 100,
                    introPeriodDuration: 'P1M',
                    introCycleCount: 3,
                },
            ],
        });

        const monthly = planForInterval(catalog, 'monthly');
        const yearly = planForInterval(catalog, 'yearly');
        expect(planForInterval(undefined, 'monthly')).toBeNull();
        expect(monthly?.id).toBe('pm');
        expect(yearly?.id).toBe('py');

        if (!monthly || !yearly) {
            throw new Error('expected monthly and yearly plans');
        }
        expect(welcomeWindowLabel(monthly)).toBe('first 3 months');
        expect(welcomeWindowLabel(yearly)).toBe('first year');
        expect(welcomeOfferLine(catalog)).toBe(
            'Welcome offer: $1.00 for the first 3 months, then $5.00 per month, or $39.99 for the first year, then $47.99 per year.',
        );
        expect(welcomeOfferLine({ available: false, plans: [], discountPercent: null })).toBeNull();
    });
});
