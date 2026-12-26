// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import { startErrorReporting } from './errorReporting.ts';

const DSN = `https://${'ab'.repeat(18)}@api.example.com/sentry/1`;

function setup(dsn: string) {
    const target = new EventTarget();
    const sent: { url: string; init: RequestInit }[] = [];
    const started = startErrorReporting({
        dsn,
        target: target as unknown as Window,
        fetch: async (url, init) => {
            sent.push({ url, init });
        },
    });
    const fail = (type: string, field: string, error: unknown) =>
        target.dispatchEvent(Object.assign(new Event(type), { [field]: error }));
    return { started, sent, fail };
}

function pageError(message: string, file = 'https://shuriko.example/dist/checkout.js') {
    return { name: 'TypeError', message, stack: `pay@${file}?session=SECRETSECRET:10:22` };
}

describe('startErrorReporting', () => {
    test('is off without a DSN', () => {
        const { started, sent, fail } = setup('');
        fail('error', 'error', pageError('x'));
        expect(started).toBe(false);
        expect(sent).toEqual([]);
    });

    test('sends filtered errors and rejections without the page address', () => {
        const { sent, fail } = setup(DSN);
        fail('error', 'error', pageError('bad session k7Jd92LsPq0XvBn3TzRw'));
        fail('unhandledrejection', 'reason', {
            ...pageError('for person@example.com'),
            name: 'Error',
        });
        expect(sent).toHaveLength(2);
        const text = JSON.stringify(sent.map((item) => item.init.body));
        expect(text).toContain('bad session [id]');
        for (const secret of ['k7Jd92', 'person@', 'SECRET', 'shuriko.example', '"request"']) {
            expect(text).not.toContain(secret);
        }
        expect(sent[0]?.init.credentials).toBe('omit');
        expect(sent[0]?.init.referrerPolicy).toBe('no-referrer');
    });

    test('skips errors from extensions and unreadable scripts', () => {
        const { sent, fail } = setup(DSN);
        fail('error', 'error', pageError('x', 'chrome-extension://abcdef/content.js'));
        fail('error', 'error', undefined);
        expect(sent).toEqual([]);
    });
});
