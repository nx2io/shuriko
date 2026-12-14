// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import {
    createDeletionStore,
    DELETION_REQUESTS_COLLECTION,
    emailToDeletionTicketId,
    emailToDocId,
    FirestoreDeletionStore,
    type FirestoreLike,
    isValidEmail,
    MemoryDeletionStore,
    normalizeEmail,
    parseServiceAccountJson,
    sanitizeDeletionInput,
} from './deletionStore.ts';

describe('@vpn/landing deletionStore', () => {
    test('normalizes emails and derives deterministic doc IDs and ticket IDs', () => {
        expect(normalizeEmail('  User@Example.COM ')).toBe('user@example.com');
        expect(isValidEmail('user@example.com')).toBe(true);
        expect(isValidEmail('invalid-email')).toBe(false);
        expect(isValidEmail(`${'a'.repeat(250)}@x.com`)).toBe(false);

        expect(emailToDocId('User@Example.com')).toBe(emailToDocId('user@example.com'));
        expect(emailToDocId('user@example.com')).toMatch(/^[a-f0-9]{64}$/);
        expect(emailToDeletionTicketId('User@Example.com')).toMatch(/^DEL-[0-9A-F]{8}$/);
    });

    test('sanitizeDeletionInput validates email, normalizes scope, and truncates reason', () => {
        expect(() => sanitizeDeletionInput({ email: 'bad' })).toThrow(
            'valid email address associated with your account',
        );

        const clean = sanitizeDeletionInput({
            email: ' Test@Example.COM ',
            scope: 'BOTH',
            reason: `  ${'x'.repeat(600)}  `,
        });
        expect(clean.email).toBe('test@example.com');
        expect(clean.scope).toBe('both');
        expect(clean.reason).toHaveLength(500);

        const fallbackScope = sanitizeDeletionInput({
            email: 'a@b.co',
            scope: 'unknown-scope',
        });
        expect(fallbackScope.scope).toBe('account');
    });

    test('parseServiceAccountJson supports snake_case and camelCase credentials', () => {
        expect(
            parseServiceAccountJson(
                JSON.stringify({
                    client_email: 'svc@proj.iam.gserviceaccount.com',
                    private_key: 'KEY',
                    project_id: 'proj',
                }),
            ),
        ).toEqual({
            clientEmail: 'svc@proj.iam.gserviceaccount.com',
            privateKey: 'KEY',
            projectId: 'proj',
        });

        expect(
            parseServiceAccountJson(
                JSON.stringify({
                    clientEmail: 'c@proj.iam.gserviceaccount.com',
                    privateKey: 'KEY2',
                }),
            ),
        ).toEqual({
            clientEmail: 'c@proj.iam.gserviceaccount.com',
            privateKey: 'KEY2',
            projectId: undefined,
        });

        expect(() => parseServiceAccountJson('{}')).toThrow('missing client_email or private_key');
    });

    test('MemoryDeletionStore and FirestoreDeletionStore persist tickets cleanly', async () => {
        const memStore = new MemoryDeletionStore();
        const memResult = await memStore.requestDeletion({
            email: 'Mem@Example.com',
            scope: 'waitlist',
            reason: 'Done',
        });
        expect(memResult.ok).toBe(true);
        expect(memResult.storage).toBe('memory');
        expect(memResult.record.email).toBe('mem@example.com');
        expect(memStore.deletionRequests.size).toBe(1);

        const writes: Array<{ col: string; docId: string; data: Record<string, unknown> }> = [];
        const fakeDb: FirestoreLike = {
            collection(col) {
                return {
                    doc(docId) {
                        return { id: `${col}/${docId}` };
                    },
                };
            },
            async runTransaction(fn) {
                return fn({
                    set(ref, data) {
                        const [col = '', docId = ''] = String(ref.id).split('/');
                        writes.push({ col, docId, data });
                    },
                });
            },
        };

        const fsStore = new FirestoreDeletionStore(
            fakeDb,
            { fromMillis: (ms) => ({ seconds: Math.floor(ms / 1000) }) },
            DELETION_REQUESTS_COLLECTION,
        );
        const fsResult = await fsStore.requestDeletion({
            email: 'FS@Example.com',
            scope: 'account',
            reason: 'Privacy',
        });
        expect(fsResult.storage).toBe('firestore');
        expect(writes).toHaveLength(1);
        expect(writes[0]?.col).toBe(DELETION_REQUESTS_COLLECTION);
        expect(writes[0]?.data.source).toBe('web-compliance-portal');
        expect(writes[0]?.data.createdAt).toHaveProperty('seconds');
    });

    test('createDeletionStore selects provided store/db or falls back to memory without credentials', async () => {
        const mem = new MemoryDeletionStore();
        expect(createDeletionStore({ store: mem })).toBe(mem);

        const autoStore = createDeletionStore({ env: {} });
        expect(autoStore.mode).toBe('auto');
        const res = await autoStore.requestDeletion({ email: 'auto@example.com' });
        expect(res.storage).toBe('memory');
    });
});
