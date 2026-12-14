// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import { INITIAL_LANDING_STATE } from './data/landingData.ts';
import { resolveLegalOperatorConfig } from './legal/legalConfig.ts';
import {
    renderCheckoutStream,
    renderLandingStream,
    renderLegalStream,
    renderNotFoundHtml,
} from './render.tsx';

async function streamToString(stream: ReadableStream<Uint8Array>): Promise<string> {
    return await new Response(stream).text();
}

describe('@vpn/landing React 19 SSR renderer', () => {
    test('renderLandingStream embeds escaped initial state and toggles dev reload script', async () => {
        const prodHtml = await streamToString(
            await renderLandingStream({
                initialState: {
                    ...INITIAL_LANDING_STATE,
                    pricing: {
                        available: true,
                        discountPercent: 40,
                        plans: [
                            {
                                id: 'p</script><script>alert(1)</script>',
                                interval: 'month',
                                unitAmount: 500,
                                currency: 'usd',
                                formattedPrice: '$5.00',
                            },
                        ],
                    },
                },
                dev: false,
                siteOrigin: 'https://shuriko.cc',
            }),
        );
        expect(prodHtml).toContain('<!DOCTYPE html>');
        expect(prodHtml).toContain('window.__SHURIKO_INITIAL_STATE__=');
        expect(prodHtml).toContain('\\u003c/script>');
        expect(prodHtml).not.toContain('<script>alert(1)');
        expect(prodHtml).not.toContain('/__dev/reload');

        const devHtml = await streamToString(
            await renderLandingStream({
                initialState: INITIAL_LANDING_STATE,
                dev: true,
                siteOrigin: 'https://shuriko.cc',
            }),
        );
        expect(devHtml).toContain('/__dev/reload');
    });

    test('renderLegalStream renders all legal doc types and escapes embedded JSON', async () => {
        const baseConfig = resolveLegalOperatorConfig({
            OPERATOR_LEGAL_NAME: 'Shuriko</script> Labs',
        });
        for (const docType of ['privacy', 'terms', 'delete-account', 'data-safety'] as const) {
            const html = await streamToString(
                await renderLegalStream({
                    docType,
                    operatorConfig: baseConfig,
                    dev: false,
                    siteOrigin: 'https://shuriko.cc',
                }),
            );
            expect(html).toContain('window.__SHURIKO_LEGAL_STATE__=');
            expect(html).toContain('\\u003c/script>');
            expect(html).toContain(`href="https://shuriko.cc/${docType}"`);
        }
    });

    test('renderCheckoutStream renders noindex paywall with escaped checkout state', async () => {
        const html = await streamToString(
            await renderCheckoutStream({
                initialState: {
                    sessionToken: 'tok_123456789012345678901234',
                    interval: 'yearly',
                    packageId: '<pkg>',
                },
                dev: false,
            }),
        );
        expect(html).toContain('<meta name="robots" content="noindex, nofollow" />');
        expect(html).toContain('Shuriko Pro Checkout');
        expect(html).toContain('/dist/checkout.js');
        expect(html).toContain('\\u003cpkg>');
    });

    test('renderNotFoundHtml strips unsafe HTML characters from pathname', () => {
        const html = renderNotFoundHtml('/bad"<script>alert(1)</script>');
        expect(html).toContain('Page not found');
        expect(html).not.toContain('<script>alert(1)</script>');
        expect(html).toContain('/badscriptalert(1)/script');
    });
});
