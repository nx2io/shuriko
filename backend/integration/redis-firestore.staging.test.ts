import { describe, expect, test } from 'bun:test';
import { reconnectFirestore } from '../api/src/infra/firebase';
import { FirestoreAccounts } from '../api/src/infra/firestore';
import { parseServiceAccount } from '../api/src/infra/google';
import { RedisKv } from '../api/src/infra/redis';

const RUN_STAGING_INTEGRATION =
    process.env.SHURIKO_RUN_INTEGRATION === '1' && process.env.SHURIKO_STAGING === '1';

const STAGING_REDIS_URL = process.env.SHURIKO_STAGING_REDIS_URL ?? process.env.REDIS_URL;
const STAGING_FIREBASE_PROJECT =
    process.env.SHURIKO_STAGING_FIREBASE_PROJECT_ID ?? process.env.FIREBASE_PROJECT_ID;
const STAGING_SERVICE_ACCOUNT =
    process.env.SHURIKO_STAGING_GOOGLE_SERVICE_ACCOUNT ?? process.env.GOOGLE_SERVICE_ACCOUNT;

describe.skipIf(!RUN_STAGING_INTEGRATION || !STAGING_REDIS_URL)(
    '[STAGING] backend integration: live RedisKv',
    () => {
        test('executes atomic redeemOnce, getDelIfFieldEquals, and incrBy against live Redis', async () => {
            if (!STAGING_REDIS_URL) return;
            const kv = new RedisKv(STAGING_REDIS_URL);
            const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
            const spentKey = `spent:staging-${suffix}`;
            const grantKey = `grant:staging-${suffix}`;
            const budgetKey = `tokbudget:staging-${suffix}`;

            try {
                const nowMs = Date.now();
                expect(await kv.redeemOnce(spentKey, 'redemption-1', 60, nowMs, 15_000)).toBe(
                    'admitted',
                );
                expect(
                    await kv.redeemOnce(spentKey, 'redemption-1', 60, nowMs + 1000, 15_000),
                ).toBe('idempotent_retry');
                expect(
                    await kv.redeemOnce(spentKey, 'redemption-2', 60, nowMs + 1000, 15_000),
                ).toBe('replayed');

                await kv.set(grantKey, JSON.stringify({ accountId: 'acc-1', count: 1 }), 60);
                expect(await kv.getDelIfFieldEquals(grantKey, 'accountId', 'acc-other')).toBeNull();
                const consumed = await kv.getDelIfFieldEquals(grantKey, 'accountId', 'acc-1');
                expect(consumed).not.toBeNull();
                expect(await kv.get(grantKey)).toBeNull();

                expect(await kv.incrBy(budgetKey, 3, 60)).toBe(3);
                expect(await kv.incrBy(budgetKey, 2, 60)).toBe(5);
            } finally {
                await kv.del(spentKey).catch(() => {});
                await kv.del(grantKey).catch(() => {});
                await kv.del(budgetKey).catch(() => {});
            }
        });
    },
);

describe.skipIf(!RUN_STAGING_INTEGRATION || !STAGING_FIREBASE_PROJECT || !STAGING_SERVICE_ACCOUNT)(
    '[STAGING] backend integration: live FirestoreAccounts',
    () => {
        test('persists account CRUD, free quota monotonicity, and cleanup against live Firestore', async () => {
            if (!STAGING_FIREBASE_PROJECT || !STAGING_SERVICE_ACCOUNT) return;
            const serviceAccount = parseServiceAccount(STAGING_SERVICE_ACCOUNT);
            if (!serviceAccount) {
                throw new Error('Invalid staging GOOGLE_SERVICE_ACCOUNT');
            }
            const db = await reconnectFirestore(serviceAccount, STAGING_FIREBASE_PROJECT);
            const accounts = new FirestoreAccounts(db);
            const id = `staging_test_${Date.now()}_${Math.random().toString(16).slice(2)}`;
            const email = `${id}@staging-test.shuriko.invalid`;
            const month = '2026-10';

            try {
                await accounts.create({
                    id,
                    email,
                    passwordHash: null,
                    plan: 'free',
                    accessExpiresAt: null,
                    billingAccountToken: '0123456789abcdef0123456789abcdef',
                    providerExpiresAt: {},
                    createdAt: Date.now(),
                });

                const loaded = await accounts.findById(id);
                expect(loaded?.email).toBe(email);

                const inc1 = await accounts.incrementFreeQuota(id, month, 1024);
                expect(inc1?.freeQuotaUsedBytes).toBe(1024);

                const floor1 = await accounts.setFreeQuotaAtLeast(id, month, 512);
                expect(floor1?.freeQuotaUsedBytes).toBe(1024);

                const floor2 = await accounts.setFreeQuotaAtLeast(id, month, 4096);
                expect(floor2?.freeQuotaUsedBytes).toBe(4096);
            } finally {
                await accounts.delete(id).catch(() => {});
            }
        });
    },
);
