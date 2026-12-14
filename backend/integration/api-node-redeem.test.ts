import { describe, expect, test } from 'bun:test';

import {
    call,
    createSignedInAccount,
    createTestApi,
    mintUnlinkableToken,
} from '../api/src/testing';
import { HttpCentralRedeemer } from '../node-agent/src/infra/redeem-client';
import { generateWireGuardKeyPair, MemoryDriver } from '../node-agent/src/infra/wireguard';
import {
    createTestNode,
    FakeHysteriaDriver,
    FakeXrayDriver,
    jsonRequest,
    testHysteriaConfig,
    testVlessConfig,
    tokenBody,
} from '../node-agent/src/testing';

const RUN_INTEGRATION = process.env.SHURIKO_RUN_INTEGRATION === '1';

describe.skipIf(!RUN_INTEGRATION)('backend integration: API <-> Node Agent token redeem', () => {
    function createHttpRedeemer(
        api: Awaited<ReturnType<typeof createTestApi>>,
        options?: {
            nodeSecret?: string;
            fetchImpl?: typeof fetch;
        },
    ) {
        const defaultFetch: typeof fetch = (input, init) => {
            const url = typeof input === 'string' ? input : input.toString();
            return api.app.handle(new Request(url, init));
        };
        return new HttpCentralRedeemer({
            apiBase: 'http://api.local',
            nodeSecret: options?.nodeSecret ?? api.config.nodeSecret,
            retryDelayMs: 0,
            fetchImpl: options?.fetchImpl ?? defaultFetch,
        });
    }

    test('grants, signs, and redeems v2 blind tokens across WireGuard, VLESS, and Hysteria2', async () => {
        const api = await createTestApi();
        const { account, token } = await createSignedInAccount(api.app, {
            email: 'redeem-multi@example.com',
        });
        await call(api.app, 'POST', '/v1/billing/dev', { token, body: { days: 30 } });

        const minted = await mintUnlinkableToken(api, token, {
            tokenVersion: 2,
            count: 3,
        });
        expect(minted.tokens.length).toBe(3);

        const driver = new MemoryDriver();
        const xray = new FakeXrayDriver();
        const hysteria = new FakeHysteriaDriver();
        const serverWg = await generateWireGuardKeyPair();
        const clientWg = await generateWireGuardKeyPair();
        const redeemer = createHttpRedeemer(api);

        const { node, hysteriaAuthApp } = await createTestNode({
            publicKey: api.publicKey,
            clock: api.clock,
            driver,
            xray,
            vlessConfig: testVlessConfig(),
            hysteria,
            hysteriaConfig: testHysteriaConfig(),
            serverPublicKey: serverWg.publicKey,
            redeemer,
        }).then((res) => ({ node: res.node, hysteriaAuthApp: res.node.hysteriaAuthApp }));

        // 1. WireGuard session
        const wgRes = await node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: minted.tokens[0].prepared,
                        signature: minted.tokens[0].signature,
                        info: minted.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientWg.publicKey },
                ),
            ),
        );
        expect(wgRes.status).toBe(200);
        const wgBody = (await wgRes.json()) as { protocol: string; sessionSecret: string };
        expect(wgBody.protocol).toBe('wireguard');
        expect(driver.installed.has(clientWg.publicKey)).toBe(true);

        // 2. VLESS session
        const vlessRes = await node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: minted.tokens[1].prepared,
                        signature: minted.tokens[1].signature,
                        info: minted.infoBytes,
                    },
                    { protocol: 'vless' },
                ),
            ),
        );
        expect(vlessRes.status).toBe(200);
        const vlessBody = (await vlessRes.json()) as { protocol: string; uuid: string };
        expect(vlessBody.protocol).toBe('vless');
        expect(xray.users.size).toBe(1);

        // 3. Hysteria2 session + loopback HTTP auth
        const hy2Res = await node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: minted.tokens[2].prepared,
                        signature: minted.tokens[2].signature,
                        info: minted.infoBytes,
                    },
                    { protocol: 'hysteria2' },
                ),
            ),
        );
        expect(hy2Res.status).toBe(200);
        const hy2Body = (await hy2Res.json()) as { protocol: string; auth: string };
        expect(hy2Body.protocol).toBe('hysteria2');

        const hy2Auth = await hysteriaAuthApp.handle(
            jsonRequest('/internal/hysteria/auth', {
                addr: '198.51.100.77:54321',
                auth: hy2Body.auth,
                tx: 0,
            }),
        );
        expect(hy2Auth.status).toBe(200);
        expect(await hy2Auth.json()).toEqual({ ok: true, id: hy2Body.auth.split(':')[0] });

        // All three spent tombstones exist centrally without any accountId
        for (const item of minted.tokens) {
            const spentValue = await api.kv.get(`spent:${item.tokenHash}`);
            expect(spentValue).not.toBeNull();
            expect(spentValue).not.toContain(account.id);
            expect(spentValue).not.toContain('redeem-multi@example.com');
        }
    });

    test('rejects cross-node replay via central /v1/internal/tokens/redeem', async () => {
        const api = await createTestApi();
        const { token } = await createSignedInAccount(api.app);
        await call(api.app, 'POST', '/v1/billing/dev', { token, body: { days: 30 } });

        const minted = await mintUnlinkableToken(api, token, { tokenVersion: 2 });
        const clientA = await generateWireGuardKeyPair();
        const clientB = await generateWireGuardKeyPair();
        const serverA = await generateWireGuardKeyPair();
        const serverB = await generateWireGuardKeyPair();

        const nodeA = await createTestNode({
            nodeId: 'de-fra-01',
            publicKey: api.publicKey,
            clock: api.clock,
            serverPublicKey: serverA.publicKey,
            redeemer: createHttpRedeemer(api),
        });
        const nodeB = await createTestNode({
            nodeId: 'nl-ams-01',
            publicKey: api.publicKey,
            clock: api.clock,
            serverPublicKey: serverB.publicKey,
            redeemer: createHttpRedeemer(api),
        });

        const first = await nodeA.node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: minted.prepared,
                        signature: minted.signature,
                        info: minted.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientA.publicKey },
                ),
            ),
        );
        expect(first.status).toBe(200);

        const replay = await nodeB.node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: minted.prepared,
                        signature: minted.signature,
                        info: minted.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientB.publicKey },
                ),
            ),
        );
        expect(replay.status).toBe(409);
        expect(await replay.json()).toEqual({ error: 'token_in_use' });
        expect(nodeB.driver.installed.size).toBe(0);
    });

    test('recovers safely via idempotentRetry when first HTTP 200 redeem response is dropped', async () => {
        const api = await createTestApi();
        const { token } = await createSignedInAccount(api.app);
        await call(api.app, 'POST', '/v1/billing/dev', { token, body: { days: 30 } });
        const minted = await mintUnlinkableToken(api, token, { tokenVersion: 2 });
        const clientWg = await generateWireGuardKeyPair();

        let attempts = 0;
        const dropFirstResponseRedeemer = createHttpRedeemer(api, {
            fetchImpl: async (input, init) => {
                attempts += 1;
                const url = typeof input === 'string' ? input : input.toString();
                const res = await api.app.handle(new Request(url, init));
                if (attempts === 1) {
                    throw new Error('simulated dropped HTTP 200 socket reset');
                }
                return res;
            },
        });

        const { node, driver } = await createTestNode({
            publicKey: api.publicKey,
            clock: api.clock,
            metricsToken: 'test-metrics-secret',
            redeemer: dropFirstResponseRedeemer,
        });

        const res = await node.app.handle(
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
        expect(res.status).toBe(200);
        expect(attempts).toBe(2);
        expect(driver.installed.has(clientWg.publicKey)).toBe(true);

        const metricsRes = await node.app.handle(
            new Request('http://node.local/metrics', {
                headers: { authorization: 'Bearer test-metrics-secret' },
            }),
        );
        expect(metricsRes.status).toBe(200);
        const metricsText = await metricsRes.text();
        expect(metricsText).toContain(
            'node_central_redeem_outcomes_total{node_id="local",outcome="admitted"} 1',
        );
    });

    test('evicts active sessions and tombstones when clock advances past token exp', async () => {
        const api = await createTestApi();
        const { token } = await createSignedInAccount(api.app);
        await call(api.app, 'POST', '/v1/billing/dev', { token, body: { days: 30 } });

        const minted = await mintUnlinkableToken(api, token, { tokenVersion: 2, count: 2 });
        const clientWg = await generateWireGuardKeyPair();
        const xray = new FakeXrayDriver();
        const hysteria = new FakeHysteriaDriver();

        const { node, driver } = await createTestNode({
            publicKey: api.publicKey,
            clock: api.clock,
            xray,
            vlessConfig: testVlessConfig(),
            hysteria,
            hysteriaConfig: testHysteriaConfig(),
            redeemer: createHttpRedeemer(api),
        });

        const wgOpen = await node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: minted.tokens[0].prepared,
                        signature: minted.tokens[0].signature,
                        info: minted.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientWg.publicKey },
                ),
            ),
        );
        expect(wgOpen.status).toBe(200);

        const hy2Open = await node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: minted.tokens[1].prepared,
                        signature: minted.tokens[1].signature,
                        info: minted.infoBytes,
                    },
                    { protocol: 'hysteria2' },
                ),
            ),
        );
        const hy2Body = (await hy2Open.json()) as { auth: string };
        await node.hysteriaAuthApp.handle(
            jsonRequest('/internal/hysteria/auth', { addr: '127.0.0.1:1', auth: hy2Body.auth }),
        );

        expect(node.sessions.size).toBe(2);
        expect(node.spentTokens.size).toBe(2);

        const decoded = JSON.parse(new TextDecoder().decode(minted.infoBytes)) as { exp: number };
        api.clock.set(decoded.exp * 1000 + 1_000);
        await node.sweep();

        expect(driver.installed.size).toBe(0);
        expect(hysteria.kicked.length).toBe(1);
        expect(node.sessions.size).toBe(0);
        expect(node.spentTokens.size).toBe(0);
    });

    test('fails closed with 503 redemption_unavailable on central outage or secret mismatch', async () => {
        const api = await createTestApi();
        const { token } = await createSignedInAccount(api.app);
        await call(api.app, 'POST', '/v1/billing/dev', { token, body: { days: 30 } });
        const minted = await mintUnlinkableToken(api, token, { tokenVersion: 2 });
        const clientWg = await generateWireGuardKeyPair();

        const wrongSecretNode = await createTestNode({
            publicKey: api.publicKey,
            clock: api.clock,
            redeemer: createHttpRedeemer(api, { nodeSecret: 'wrong-secret' }),
        });

        const rejected = await wrongSecretNode.node.app.handle(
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
        expect(rejected.status).toBe(503);
        expect(await rejected.json()).toEqual({ error: 'redemption_unavailable' });
        expect(wrongSecretNode.driver.installed.size).toBe(0);
    });

    test('maintains zero-correlation across API and Node Agent logs and storage', async () => {
        const api = await createTestApi();
        const { token } = await createSignedInAccount(api.app, {
            email: 'blind-audit@example.com',
            headers: { 'x-forwarded-for': '198.51.100.222' },
        });
        await call(api.app, 'POST', '/v1/billing/dev', { token, body: { days: 30 } });
        const minted = await mintUnlinkableToken(api, token, { tokenVersion: 2 });
        const clientWg = await generateWireGuardKeyPair();

        const { node, log: nodeLog } = await createTestNode({
            publicKey: api.publicKey,
            clock: api.clock,
            redeemer: createHttpRedeemer(api),
        });

        const open = await node.app.handle(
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
                'POST',
                { 'x-forwarded-for': '203.0.113.199' },
            ),
        );
        expect(open.status).toBe(200);
        const { sessionSecret } = (await open.json()) as { sessionSecret: string };

        const apiLogs = api.log.text();
        const nodeLogs = nodeLog.text();
        const allLogs = `${apiLogs}\n${nodeLogs}`;

        expect(apiLogs).not.toContain('/v1/tokens/sign');
        expect(apiLogs).not.toContain('/v1/internal/tokens/redeem');
        expect(nodeLogs).not.toContain('/v1/session');
        expect(allLogs).not.toContain('blind-audit@example.com');
        expect(allLogs).not.toContain('198.51.100.222');
        expect(allLogs).not.toContain('203.0.113.199');
        expect(allLogs).not.toContain(minted.tokenHash);
        expect(allLogs).not.toContain(minted.blindSig);
        expect(allLogs).not.toContain(clientWg.publicKey);
        expect(allLogs).not.toContain(sessionSecret);
    });
});
