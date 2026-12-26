import { describe, expect, test } from 'bun:test';

import { reconnectFirestore } from '../../backend/api/src/infra/firebase';
import { FirestoreAccounts } from '../../backend/api/src/infra/firestore';
import { parseServiceAccount } from '../../backend/api/src/infra/google';
import { hashDeviceQuotaKey } from '../../backend/api/src/shared/access';
import { utcMonthKey } from '../../backend/api/src/shared/quota';
import {
    call,
    createSignedInAccount,
    createTestApi,
    mintUnlinkableToken,
} from '../../backend/api/src/testing';

const RUN_INTEGRATION = process.env.SHURIKO_RUN_INTEGRATION === '1';
const RUN_STAGING = RUN_INTEGRATION && process.env.SHURIKO_STAGING === '1';

const STAGING_FIREBASE_PROJECT =
    process.env.SHURIKO_STAGING_FIREBASE_PROJECT_ID ?? process.env.FIREBASE_PROJECT_ID;
const STAGING_SERVICE_ACCOUNT =
    process.env.SHURIKO_STAGING_GOOGLE_SERVICE_ACCOUNT ?? process.env.GOOGLE_SERVICE_ACCOUNT;

describe.skipIf(!RUN_INTEGRATION)('integration: guest quota persistence & Play Integrity', () => {
    const deviceId = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

    test('persists guest quota across logout, account deletion, upgrade, and resets on UTC month rollover', async () => {
        const api = await createTestApi();
        const oneGiB = 1024 * 1024 * 1024;

        // 1. Create guest with deviceId and report 1 GiB usage
        const guest1 = await createSignedInAccount(api.app, {
            guest: true,
            deviceId,
        });
        expect(guest1.account.isGuest).toBe(true);
        expect(guest1.quota?.usedBytes).toBe(0);

        const report1 = await call(api.app, 'POST', '/v1/quota/report', {
            token: guest1.token,
            headers: { 'x-device-id': deviceId },
            body: { deltaBytes: oneGiB },
        });
        expect(report1.status).toBe(200);
        const quotaAfterReport = (await report1.json()) as { usedBytes: number; exceeded: boolean };
        expect(quotaAfterReport.usedBytes).toBe(oneGiB);
        expect(quotaAfterReport.exceeded).toBe(false);

        // 2. Logout flushes additional 512 MiB
        const halfGiB = 512 * 1024 * 1024;
        const logoutRes = await call(api.app, 'DELETE', '/v1/sessions', {
            token: guest1.token,
            headers: { 'x-device-id': deviceId },
            body: { deltaBytes: halfGiB },
        });
        expect(logoutRes.status).toBe(200);

        // 3. Re-creating guest on same deviceId resumes/retains 1.5 GiB
        const guestResumed = await createSignedInAccount(api.app, {
            guest: true,
            deviceId,
        });
        expect(guestResumed.quota?.usedBytes).toBe(oneGiB + halfGiB);

        // 4. Deleting guest account flushes quota to device ledger; brand-new guest inherits 1.5 GiB
        const delRes = await call(api.app, 'DELETE', '/v1/account', {
            token: guestResumed.token,
            headers: { 'x-device-id': deviceId },
            body: {},
        });
        expect(delRes.status).toBe(200);

        const guestAfterDelete = await createSignedInAccount(api.app, {
            guest: true,
            deviceId,
        });
        expect(guestAfterDelete.account.id).not.toBe(guestResumed.account.id);
        expect(guestAfterDelete.quota?.usedBytes).toBe(oneGiB + halfGiB);

        // 5. Upgrade guest -> email account and push over 5 GiB cap
        const upgradedRes = await call(api.app, 'POST', '/v1/accounts/upgrade', {
            token: guestAfterDelete.token,
            headers: { 'x-forwarded-for': '198.51.100.88' },
            body: { email: 'upgraded-guest@example.com', password: 'correct-horse-battery' },
        });
        expect(upgradedRes.status).toBe(200);
        const upgraded = (await upgradedRes.json()) as {
            token: string;
            account: { isGuest: boolean; email: string };
            quota: { usedBytes: number };
        };
        expect(upgraded.account.isGuest).toBe(false);
        expect(upgraded.account.email).toBe('upgraded-guest@example.com');
        expect(upgraded.quota.usedBytes).toBe(oneGiB + halfGiB);

        const capReport = await call(api.app, 'POST', '/v1/quota/report', {
            token: upgraded.token,
            body: { deltaBytes: 3 * oneGiB + halfGiB },
        });
        expect(capReport.status).toBe(200);
        const capped = (await capReport.json()) as { usedBytes: number; exceeded: boolean };
        expect(capped.usedBytes).toBe(5 * oneGiB);
        expect(capped.exceeded).toBe(true);

        const blockedGrant = await call(api.app, 'POST', '/v1/tokens/grant', {
            token: upgraded.token,
            body: { tokenVersion: 2, tierHint: 'free_16m' },
        });
        expect(blockedGrant.status).toBe(403);
        const blockedBody = (await blockedGrant.json()) as { error: string };
        expect(blockedBody.error).toBe('quota_exceeded');

        // 6. Advance clock to next UTC month -> quota resets and grants succeed again
        api.clock.set(Date.parse('2026-11-01T00:05:00Z'));
        const nextMonthMinted = await mintUnlinkableToken(api, upgraded.token, {
            tokenVersion: 2,
            tierHint: 'free_16m',
        });
        expect(nextMonthMinted.tokens.length).toBe(1);
    });

    test('enforces strict Play Integrity and deviceId binding for Android guests in production', async () => {
        const api = await createTestApi({
            appEnv: 'production',
            appCheck: {
                async verify(token, options) {
                    if (options?.strict) {
                        return token === 'valid-play-integrity-token';
                    }
                    return token === null || token === 'valid-play-integrity-token';
                },
            },
        });

        // Android guest without App Check -> 401 app_check_required
        const missingAppCheck = await call(api.app, 'POST', '/v1/accounts/guest', {
            headers: {
                'x-client-platform': 'android',
                'x-forwarded-for': '198.51.100.11',
            },
            body: { deviceId },
        });
        expect(missingAppCheck.status).toBe(401);
        expect(await missingAppCheck.json()).toEqual({ error: 'app_check_required' });

        // Android guest with valid App Check but missing deviceId -> 400 device_id_required
        const missingDevice = await call(api.app, 'POST', '/v1/accounts/guest', {
            headers: {
                'x-client-platform': 'android',
                'x-firebase-appcheck': 'valid-play-integrity-token',
                'x-forwarded-for': '198.51.100.12',
            },
            body: {},
        });
        expect(missingDevice.status).toBe(400);
        expect(await missingDevice.json()).toEqual({ error: 'device_id_required' });

        // Valid Android guest succeeds
        const validAndroidGuest = await call(api.app, 'POST', '/v1/accounts/guest', {
            headers: {
                'x-client-platform': 'android',
                'x-firebase-appcheck': 'valid-play-integrity-token',
                'x-forwarded-for': '198.51.100.13',
            },
            body: { deviceId },
        });
        expect(validAndroidGuest.status).toBe(201);
        const androidSession = (await validAndroidGuest.json()) as { token: string };

        // Android guest quota & token grant also require strict App Check in prod
        const deniedQuota = await call(api.app, 'GET', '/v1/quota', {
            token: androidSession.token,
            headers: { 'x-client-platform': 'android' },
        });
        expect(deniedQuota.status).toBe(401);

        const allowedQuota = await call(api.app, 'GET', '/v1/quota', {
            token: androidSession.token,
            headers: {
                'x-client-platform': 'android',
                'x-firebase-appcheck': 'valid-play-integrity-token',
            },
        });
        expect(allowedQuota.status).toBe(200);

        // Non-Android (Desktop/iOS) guest remains permitted without Play Integrity token
        const desktopGuest = await call(api.app, 'POST', '/v1/accounts/guest', {
            headers: {
                'x-client-platform': 'desktop',
                'x-forwarded-for': '198.51.100.14',
            },
            body: { deviceId: 'fedcba9876543210fedcba9876543210' },
        });
        expect(desktopGuest.status).toBe(201);
    });
});

describe.skipIf(!RUN_STAGING || !STAGING_FIREBASE_PROJECT || !STAGING_SERVICE_ACCOUNT)(
    '[STAGING] integration: live Firebase device quota ledger',
    () => {
        test('persists monotonic guest device quota in live Firestore', async () => {
            if (!STAGING_FIREBASE_PROJECT || !STAGING_SERVICE_ACCOUNT) return;
            const sa = parseServiceAccount(STAGING_SERVICE_ACCOUNT);
            if (!sa) throw new Error('Invalid staging GOOGLE_SERVICE_ACCOUNT');
            const db = await reconnectFirestore(sa, STAGING_FIREBASE_PROJECT);
            const accounts = new FirestoreAccounts(db);
            const deviceKey = hashDeviceQuotaKey(
                `staging${Date.now().toString(16).padStart(26, '0')}`,
                'staging-salt',
            );
            const month = utcMonthKey(Date.now());

            const inc = await accounts.incrementDeviceQuota(deviceKey, month, 4096, Date.now());
            expect(inc.usedBytes).toBeGreaterThanOrEqual(4096);
            const floor = await accounts.setDeviceQuotaAtLeast(deviceKey, month, 2048, Date.now());
            expect(floor.usedBytes).toBe(inc.usedBytes);
        });
    },
);
