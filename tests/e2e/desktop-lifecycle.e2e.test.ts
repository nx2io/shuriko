import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { createApi } from '../../backend/api/src/app';
import { loadConfig } from '../../backend/api/src/config';
import type { ApiDeps } from '../../backend/api/src/deps';
import { AllowAppCheck } from '../../backend/api/src/infra/app-check';
import { LocalIdentity } from '../../backend/api/src/infra/identity';
import { StaticLimits } from '../../backend/api/src/infra/limits';
import { MemoryAccounts, MemoryKv } from '../../backend/api/src/infra/store';
import { BillingProviderFactory } from '../../backend/api/src/modules/billing/billing.factory';
import { AccountEntitlementRepository } from '../../backend/api/src/modules/billing/entitlement.repository';
import { signerFromPrivateKey } from '../../backend/api/src/modules/tokens/tokens.service';
import { Logger as ApiLogger } from '../../backend/api/src/shared/log';
import { Metrics } from '../../backend/api/src/shared/metrics';
import { hashPassword } from '../../backend/api/src/shared/password';
import { makeTestNodeRecord, manualClock } from '../../backend/api/src/testing';
import { HttpCentralRedeemer } from '../../backend/node-agent/src/infra/redeem-client';
import { generateWireGuardKeyPair } from '../../backend/node-agent/src/infra/wireguard';
import {
    createTestNode,
    FakeXrayDriver,
    testVlessConfig,
} from '../../backend/node-agent/src/testing';
import {
    exportPublicKeyPem,
    finalizeToken,
    importPublicKeyPem,
    prepareAndBlind,
} from '../../packages/token/src/index';
import { loadTestSigningKey } from '../../packages/token/src/test-key';

const RUN_E2E = process.env.SHURIKO_RUN_E2E === '1';

describe.skipIf(!RUN_E2E)('e2e: desktop full lifecycle over local loopback HTTP servers', () => {
    test('completes desktop Google PKCE OAuth, server list, blind token mint, session open/resume/delete, and logout quota flush', async () => {
        const clock = manualClock(Date.parse('2026-10-16T00:00:00Z'));
        const config = loadConfig({
            APP_ENV: 'development',
            NODE_SECRET: 'dev-node-secret',
            IP_HASH_SALT: 'desktop-e2e-salt',
            ARGON2_MEMORY_KIB: '8',
            ARGON2_TIME: '1',
        });
        const { privateKey, publicKey } = await loadTestSigningKey();
        const publicKeyPem = await exportPublicKeyPem(publicKey);
        const signer = await signerFromPrivateKey(privateKey, publicKeyPem, config.kid);
        const log = new ApiLogger();
        const metrics = new Metrics();
        const kv = new MemoryKv(clock);
        const accounts = new MemoryAccounts();
        const dummyHash = await hashPassword('unused', config.argon2);

        let expectedNonce = '';
        const deps: ApiDeps = {
            config,
            accounts,
            kv,
            clock,
            signer,
            billing: BillingProviderFactory.getInstance().gateway(
                config,
                { now: () => clock.now(), serviceAccount: null, applePrivateKeyPem: null },
                log,
                metrics,
            ),
            entitlements: new AccountEntitlementRepository(accounts, clock),
            ads: {
                async verify() {
                    return false;
                },
            },
            limits: new StaticLimits({
                rewardSeconds: config.rewardSeconds,
                paidTokenCapSeconds: config.paidTokenCapSeconds,
                freeMonthlyQuotaBytes: config.freeMonthlyQuotaBytes,
            }),
            appCheck: new AllowAppCheck(),
            log,
            metrics,
            identity: new LocalIdentity(config.argon2, dummyHash),
            googleAuth: {
                isConfigured: true,
                async verify(idToken: string) {
                    if (idToken !== 'mock-google-id-token') return null;
                    return {
                        sub: 'google-sub-desktop-1',
                        email: 'desktop-user@example.com',
                        emailVerified: true,
                        aud: 'desktop-client-id',
                        nonce: expectedNonce,
                    };
                },
            },
            googleOAuth: {
                isConfigured: true,
                clientId: 'desktop-client-id',
                async exchangeCode({ code }) {
                    if (code !== 'mock-google-auth-code') return null;
                    return { idToken: 'mock-google-id-token' };
                },
            },
        };

        const apiApp = createApi(deps);
        const apiServer = Bun.serve({
            hostname: '127.0.0.1',
            port: 0,
            fetch: (req) => apiApp.handle(req),
        });
        const apiBase = `http://127.0.0.1:${apiServer.port}`;

        const serverWg = await generateWireGuardKeyPair();
        const clientWg = await generateWireGuardKeyPair();
        const xray = new FakeXrayDriver();
        const { node, driver } = await createTestNode({
            nodeId: 'eu-ie-01',
            publicKey,
            clock,
            serverPublicKey: serverWg.publicKey,
            xray,
            vlessConfig: testVlessConfig(),
            redeemer: new HttpCentralRedeemer({
                apiBase,
                nodeSecret: config.nodeSecret,
                retryDelayMs: 0,
            }),
        });
        const nodeServer = Bun.serve({
            hostname: '127.0.0.1',
            port: 0,
            fetch: (req) => node.app.handle(req),
        });
        const nodeBase = `http://127.0.0.1:${nodeServer.port}`;

        try {
            const nodeRecord = makeTestNodeRecord({
                id: 'eu-ie-01',
                publicKey: serverWg.publicKey,
                agentUrl: nodeBase,
            });
            await kv.set(`node:${nodeRecord.id}`, JSON.stringify(nodeRecord), 180);

            // 1. Desktop Google PKCE OAuth start -> callback -> complete
            const codeVerifier = 'desktop-pkce-verifier-0123456789abcdef0123456789abcdef';
            const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
            const clientState = 'desktop-client-state-0123456789abcdef';

            const startRes = await fetch(`${apiBase}/v1/sessions/google/desktop/start`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    purpose: 'login',
                    loopbackPort: 49152,
                    codeChallenge,
                    clientState,
                }),
            });
            expect(startRes.status).toBe(200);
            const { authorizeUrl } = (await startRes.json()) as { authorizeUrl: string };
            const authParams = new URL(authorizeUrl).searchParams;
            const serverState = authParams.get('state') ?? '';
            expectedNonce = authParams.get('nonce') ?? '';

            const callbackRes = await fetch(
                `${apiBase}/v1/sessions/google/desktop/callback?state=${encodeURIComponent(serverState)}&code=mock-google-auth-code`,
                { redirect: 'manual' },
            );
            expect(callbackRes.status).toBe(302);
            const redirectLoc = new URL(callbackRes.headers.get('location') ?? '');
            expect(redirectLoc.searchParams.get('state')).toBe(clientState);
            const handoffCode = redirectLoc.searchParams.get('code') ?? '';

            const completeRes = await fetch(`${apiBase}/v1/sessions/google/desktop/complete`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ handoffCode, codeVerifier }),
            });
            expect(completeRes.status).toBe(201);
            const session = (await completeRes.json()) as {
                token: string;
                account: { email: string; googleLinked: boolean };
            };
            expect(session.account.email).toBe('desktop-user@example.com');
            expect(session.account.googleLinked).toBe(true);

            // 2. Fetch servers and mint blind token over real loopback HTTP
            const serversRes = await fetch(`${apiBase}/v1/servers?includeMultiProtocol=true`, {
                headers: { authorization: `Bearer ${session.token}` },
            });
            expect(serversRes.status).toBe(200);
            const serversPayload = (await serversRes.json()) as {
                servers: Array<{ agentUrl: string }>;
            };
            expect(serversPayload.servers[0]?.agentUrl).toBe(nodeBase);

            const keyRes = await fetch(`${apiBase}/v1/token-key`);
            const keyPayload = (await keyRes.json()) as { publicKey: string };
            const importedPubKey = await importPublicKeyPem(keyPayload.publicKey);

            const grantRes = await fetch(`${apiBase}/v1/tokens/grant`, {
                method: 'POST',
                headers: {
                    authorization: `Bearer ${session.token}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ tokenVersion: 2, tierHint: 'free_16m' }),
            });
            expect(grantRes.status).toBe(200);
            const grant = (await grantRes.json()) as { grantId: string; info: string };
            const infoBytes = new Uint8Array(Buffer.from(grant.info, 'base64'));
            const blinded = await prepareAndBlind(
                importedPubKey,
                crypto.getRandomValues(new Uint8Array(32)),
                infoBytes,
            );

            const signRes = await fetch(`${apiBase}/v1/tokens/sign`, {
                method: 'POST',
                headers: {
                    authorization: `Bearer ${session.token}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({
                    grantId: grant.grantId,
                    blindedMsg: Buffer.from(blinded.blindedMsg).toString('base64'),
                }),
            });
            expect(signRes.status).toBe(200);
            const { blindSig } = (await signRes.json()) as { blindSig: string };
            const signature = await finalizeToken(
                importedPubKey,
                new Uint8Array(Buffer.from(blindSig, 'base64')),
                blinded.inv,
            );

            // 3. Open session on real HTTP node server -> resume to VLESS -> DELETE /v1/session
            const openRes = await fetch(`${nodeBase}/v1/session`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    message: Buffer.from(blinded.prepared).toString('base64'),
                    signature: Buffer.from(signature).toString('base64'),
                    info: grant.info,
                    protocol: 'wireguard',
                    wgPublicKey: clientWg.publicKey,
                }),
            });
            expect(openRes.status).toBe(200);
            const { sessionSecret } = (await openRes.json()) as { sessionSecret: string };
            expect(driver.installed.has(clientWg.publicKey)).toBe(true);

            const resumeRes = await fetch(`${nodeBase}/v1/session/resume`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ sessionSecret, protocol: 'vless' }),
            });
            expect(resumeRes.status).toBe(200);
            expect(xray.users.size).toBe(1);

            const closeRes = await fetch(`${nodeBase}/v1/session`, {
                method: 'DELETE',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ sessionSecret }),
            });
            expect(closeRes.status).toBe(200);
            expect(driver.installed.size).toBe(0);
            expect(xray.users.size).toBe(0);

            // 4. Logout with final deltaBytes quota flush -> verifies quota stored & session revoked
            const logoutRes = await fetch(`${apiBase}/v1/sessions`, {
                method: 'DELETE',
                headers: {
                    authorization: `Bearer ${session.token}`,
                    'content-type': 'application/json',
                },
                body: JSON.stringify({ deltaBytes: 1_048_576 }),
            });
            expect(logoutRes.status).toBe(200);
            const logoutPayload = (await logoutRes.json()) as {
                ok: boolean;
                quota?: { usedBytes: number };
            };
            expect(logoutPayload.ok).toBe(true);
            expect(logoutPayload.quota?.usedBytes).toBe(1_048_576);

            const afterLogout = await fetch(`${apiBase}/v1/servers`, {
                headers: { authorization: `Bearer ${session.token}` },
            });
            expect(afterLogout.status).toBe(401);
        } finally {
            nodeServer.stop(true);
            apiServer.stop(true);
        }
    });
});
