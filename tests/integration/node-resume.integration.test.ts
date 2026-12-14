import { describe, expect, test } from 'bun:test';

import {
    call,
    createSignedInAccount,
    createTestApi,
    mintUnlinkableToken,
} from '../../backend/api/src/testing';
import { HttpCentralRedeemer } from '../../backend/node-agent/src/infra/redeem-client';
import { generateWireGuardKeyPair } from '../../backend/node-agent/src/infra/wireguard';
import {
    createTestNode,
    FakeHysteriaDriver,
    FakeXrayDriver,
    jsonRequest,
    testHysteriaConfig,
    testVlessConfig,
    tokenBody,
} from '../../backend/node-agent/src/testing';

const RUN_INTEGRATION = process.env.SHURIKO_RUN_INTEGRATION === '1';

describe.skipIf(!RUN_INTEGRATION)('integration: same-node session resume & TTL/idle caps', () => {
    function createCountingRedeemer(api: Awaited<ReturnType<typeof createTestApi>>) {
        let redeemCount = 0;
        const redeemer = new HttpCentralRedeemer({
            apiBase: 'http://api.local',
            nodeSecret: api.config.nodeSecret,
            retryDelayMs: 0,
            fetchImpl: (input, init) => {
                redeemCount += 1;
                const url = typeof input === 'string' ? input : input.toString();
                return api.app.handle(new Request(url, init));
            },
        });
        return {
            redeemer,
            getRedeemCount: () => redeemCount,
        };
    }

    test('same-node resume within 30m consumes 0 tokens and DELETE /v1/session purges secret immediately', async () => {
        const api = await createTestApi();
        const { token } = await createSignedInAccount(api.app);
        const minted = await mintUnlinkableToken(api, token, {
            tokenVersion: 2,
            tierHint: 'free_16m',
        });

        const { redeemer, getRedeemCount } = createCountingRedeemer(api);
        const xray = new FakeXrayDriver();
        const hysteria = new FakeHysteriaDriver();
        const clientWg = await generateWireGuardKeyPair();
        const { node, driver } = await createTestNode({
            publicKey: api.publicKey,
            clock: api.clock,
            idleMs: 30 * 60 * 1000,
            xray,
            vlessConfig: testVlessConfig(),
            hysteria,
            hysteriaConfig: testHysteriaConfig(),
            redeemer,
        });

        // Open WireGuard session -> 1 central redeem
        const openRes = await node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: minted.prepared,
                        signature: minted.signature,
                        info: minted.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientWg.publicKey },
                ),
            ),
        );
        expect(openRes.status).toBe(200);
        const { sessionSecret } = (await openRes.json()) as { sessionSecret: string };
        expect(getRedeemCount()).toBe(1);

        // Advance 20 minutes (< 30m idle window) -> resume via VLESS & Hysteria2 consumes 0 tokens
        api.clock.set(api.clock.now() + 20 * 60 * 1000);
        const resumeVless = await node.app.handle(
            jsonRequest('/v1/session/resume', {
                sessionSecret,
                protocol: 'vless',
            }),
        );
        expect(resumeVless.status).toBe(200);
        expect(((await resumeVless.json()) as { protocol: string }).protocol).toBe('vless');
        expect(getRedeemCount()).toBe(1);

        api.clock.set(api.clock.now() + 25 * 60 * 1000);
        const resumeHy2 = await node.app.handle(
            jsonRequest('/v1/session/resume', {
                sessionSecret,
                protocol: 'hysteria2',
            }),
        );
        expect(resumeHy2.status).toBe(200);
        const hy2Body = (await resumeHy2.json()) as { protocol: string; auth: string };
        expect(hy2Body.protocol).toBe('hysteria2');
        expect(getRedeemCount()).toBe(1);

        await node.hysteriaAuthApp.handle(
            jsonRequest('/internal/hysteria/auth', { addr: '127.0.0.1:9000', auth: hy2Body.auth }),
        );

        // Voluntary DELETE /v1/session purges sessionSecret and cleans up all protocol credentials
        const delRes = await node.app.handle(
            jsonRequest('/v1/session', { sessionSecret }, 'DELETE'),
        );
        expect(delRes.status).toBe(200);
        expect(driver.installed.size).toBe(0);
        expect(xray.users.size).toBe(0);
        expect(hysteria.kicked.length).toBe(1);
        expect(node.sessions.size).toBe(0);

        // Subsequent resume with purged secret fails with 401 session_not_found
        const afterClose = await node.app.handle(
            jsonRequest('/v1/session/resume', {
                sessionSecret,
                protocol: 'wireguard',
                wgPublicKey: clientWg.publicKey,
            }),
        );
        expect(afterClose.status).toBe(401);
        expect(await afterClose.json()).toEqual({ error: 'session_not_found' });
    });

    test('rejects resume after >30m idle, >6h free hard cap, >24h paid hard cap, or on different node', async () => {
        const api = await createTestApi();
        const freeAccount = await createSignedInAccount(api.app, { email: 'free-cap@example.com' });
        const freeMint = await mintUnlinkableToken(api, freeAccount.token, {
            tokenVersion: 2,
            tierHint: 'free_256m',
            count: 2,
        });

        const { redeemer } = createCountingRedeemer(api);
        const clientWg1 = await generateWireGuardKeyPair();
        const clientWg2 = await generateWireGuardKeyPair();

        const nodeA = await createTestNode({
            nodeId: 'de-fra-01',
            publicKey: api.publicKey,
            clock: api.clock,
            idleMs: 30 * 60 * 1000,
            redeemer,
        });
        const nodeB = await createTestNode({
            nodeId: 'nl-ams-01',
            publicKey: api.publicKey,
            clock: api.clock,
            idleMs: 30 * 60 * 1000,
            redeemer,
        });

        // Session 1: >30m idle rejected
        const s1 = await nodeA.node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: freeMint.tokens[0].prepared,
                        signature: freeMint.tokens[0].signature,
                        info: freeMint.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientWg1.publicKey },
                ),
            ),
        );
        const s1Body = (await s1.json()) as { sessionSecret: string };

        // Different node cannot resume Node A's sessionSecret
        const wrongNode = await nodeB.node.app.handle(
            jsonRequest('/v1/session/resume', {
                sessionSecret: s1Body.sessionSecret,
                protocol: 'wireguard',
                wgPublicKey: clientWg1.publicKey,
            }),
        );
        expect(wrongNode.status).toBe(401);
        expect(await wrongNode.json()).toEqual({ error: 'session_not_found' });

        // Advance 31 minutes without activity -> idle expired
        api.clock.set(api.clock.now() + 31 * 60 * 1000);
        const idleRejected = await nodeA.node.app.handle(
            jsonRequest('/v1/session/resume', {
                sessionSecret: s1Body.sessionSecret,
                protocol: 'wireguard',
                wgPublicKey: clientWg1.publicKey,
            }),
        );
        expect(idleRejected.status).toBe(401);
        expect(await idleRejected.json()).toEqual({ error: 'session_expired' });

        // Session 2: Free 6h hard cap even with continuous activity every 20m
        // Mint after the 31m advance so quantized token expiry is 12h away, isolating the 6h session hard cap.
        const freeMint2 = await mintUnlinkableToken(api, freeAccount.token, {
            tokenVersion: 2,
            tierHint: 'free_256m',
        });
        const s2 = await nodeA.node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: freeMint2.prepared,
                        signature: freeMint2.signature,
                        info: freeMint2.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientWg2.publicKey },
                ),
            ),
        );
        const s2Body = (await s2.json()) as { sessionSecret: string };
        for (let step = 0; step < 17; step++) {
            api.clock.set(api.clock.now() + 20 * 60 * 1000);
            const active = await nodeA.node.app.handle(
                jsonRequest('/v1/session/resume', {
                    sessionSecret: s2Body.sessionSecret,
                    protocol: 'wireguard',
                    wgPublicKey: clientWg2.publicKey,
                }),
            );
            expect(active.status).toBe(200);
        }
        // Cross 6h mark (17*20m = 5h40m + 21m = 6h01m)
        api.clock.set(api.clock.now() + 21 * 60 * 1000);
        const freeCapRejected = await nodeA.node.app.handle(
            jsonRequest('/v1/session/resume', {
                sessionSecret: s2Body.sessionSecret,
                protocol: 'wireguard',
                wgPublicKey: clientWg2.publicKey,
            }),
        );
        expect(freeCapRejected.status).toBe(401);
        expect(await freeCapRejected.json()).toEqual({ error: 'session_expired' });

        // Session 3: Paid 24h hard cap
        const paidAccount = await createSignedInAccount(api.app, { email: 'paid-cap@example.com' });
        await call(api.app, 'POST', '/v1/billing/dev', {
            token: paidAccount.token,
            body: { days: 30 },
        });
        const paidMint = await mintUnlinkableToken(api, paidAccount.token, { tokenVersion: 2 });
        const clientWg3 = await generateWireGuardKeyPair();
        const s3 = await nodeA.node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: paidMint.prepared,
                        signature: paidMint.signature,
                        info: paidMint.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientWg3.publicKey },
                ),
            ),
        );
        expect(s3.status).toBe(200);
        const s3Body = (await s3.json()) as { sessionSecret: string };

        // Keep alive every 25m across 23h50m, then cross 24h
        for (let step = 0; step < 57; step++) {
            api.clock.set(api.clock.now() + 25 * 60 * 1000);
            const ok = await nodeA.node.app.handle(
                jsonRequest('/v1/session/resume', {
                    sessionSecret: s3Body.sessionSecret,
                    protocol: 'wireguard',
                    wgPublicKey: clientWg3.publicKey,
                }),
            );
            expect(ok.status).toBe(200);
        }
        api.clock.set(api.clock.now() + 25 * 60 * 1000);
        const paidCapRejected = await nodeA.node.app.handle(
            jsonRequest('/v1/session/resume', {
                sessionSecret: s3Body.sessionSecret,
                protocol: 'wireguard',
                wgPublicKey: clientWg3.publicKey,
            }),
        );
        expect(paidCapRejected.status).toBe(401);
        expect(await paidCapRejected.json()).toEqual({ error: 'session_expired' });
    });
});
