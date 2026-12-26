// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import { LEGAL_DOCUMENTS, LEGAL_ROUTE_MAP, resolveLegalOperatorConfig } from './legalConfig.ts';

describe('@vpn/landing legalConfig', () => {
    test('maps canonical legal routes and legacy aliases', () => {
        expect(LEGAL_ROUTE_MAP['/privacy']).toBe('privacy');
        expect(LEGAL_ROUTE_MAP['/privacy.html']).toBe('privacy');
        expect(LEGAL_ROUTE_MAP['/privacy-policy']).toBe('privacy');
        expect(LEGAL_ROUTE_MAP['/terms']).toBe('terms');
        expect(LEGAL_ROUTE_MAP['/terms-of-use']).toBe('terms');
        expect(LEGAL_ROUTE_MAP['/delete-account']).toBe('delete-account');
        expect(LEGAL_ROUTE_MAP['/account-deletion']).toBe('delete-account');
        expect(LEGAL_ROUTE_MAP['/data-safety']).toBe('data-safety');
    });

    test('resolveLegalOperatorConfig applies defaults, env vars, and explicit overrides in order', () => {
        expect(resolveLegalOperatorConfig({})).toEqual({
            operatorName: 'KYRAZO LLC',
            contactEmail: 'privacy@shuriko.cc',
            supportEmail: 'support@shuriko.cc',
            abuseEmail: 'abuse@shuriko.cc',
            jurisdiction: 'Montana, United States',
            effectiveDate: '2026-12-26',
            appName: 'Shuriko VPN',
            packageName: 'dev.shuriko.vpn',
        });

        const resolved = resolveLegalOperatorConfig(
            {
                OPERATOR_LEGAL_NAME: 'Env Operator',
                OPERATOR_CONTACT_EMAIL: 'env@shuriko.cc',
                EFFECTIVE_DATE: '2026-12-01',
            },
            {
                operatorName: 'Override Operator',
            },
        );
        expect(resolved.operatorName).toBe('Override Operator');
        expect(resolved.contactEmail).toBe('env@shuriko.cc');
        expect(resolved.effectiveDate).toBe('2026-12-01');
    });

    test('LEGAL_DOCUMENTS defines metadata and non-empty TOC for every doc type', () => {
        for (const docType of ['privacy', 'terms', 'delete-account', 'data-safety'] as const) {
            const doc = LEGAL_DOCUMENTS[docType];
            expect(doc.docType).toBe(docType);
            expect(doc.path).toBe(`/${docType}`);
            expect(doc.metaTitle.length).toBeGreaterThan(10);
            expect(doc.toc.length).toBeGreaterThanOrEqual(4);
        }
    });
});
