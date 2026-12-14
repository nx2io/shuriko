import { describe, expect, test } from 'bun:test';

import {
    call,
    createSignedInAccount,
    createTestApi,
    mintUnlinkableToken,
} from '../../backend/api/src/testing';
import { HttpCentralRedeemer } from '../../backend/node-agent/src/infra/redeem-client';
import {
    generateWireGuardKeyPair,
    MemoryDriver,
} from '../../backend/node-agent/src/infra/wireguard';
import {
    createTestNode,
    FakeHysteriaDriver,
    FakeXrayDriver,
    jsonRequest,
    testHysteriaConfig,
    testVlessConfig,
    tokenBody,
} from '../../backend/node-agent/src/testing';

const RUN_E2E = process.env.SHURIKO_RUN_E2E === '1';

describe.skipIf(!RUN_E2E)('e2e: multi-protocol fallback (WG -> Hysteria2 -> VLESS)', () => {
    test('falls back WG -> Hy2 -> VLESS via /v1/session/resume with 0 extra tokens and shared 16 MiB cap', async () => {
        const api = await createTestApi();
        const { token } = await createSignedInAccount(api.app, {
            email: 'multiprotocol-e2e@example.com',
        });

        let redeemCalls = 0;
        const redeemer = new HttpCentralRedeemer({
            apiBase: 'http://api.local',
            nodeSecret: api.config.nodeSecret,
            retryDelayMs: 0,
            fetchImpl: (input, init) => {
                redeemCalls += 1;
                const url = typeof input === 'string' ? input : input.toString();
                return api.app.handle(new Request(url, init));
            },
        });

        const driver = new MemoryDriver();
        const xray = new FakeXrayDriver();
        const hysteria = new FakeHysteriaDriver();
        const serverWg = await generateWireGuardKeyPair();
        const clientWg = await generateWireGuardKeyPair();

        const { node } = await createTestNode({
            publicKey: api.publicKey,
            clock: api.clock,
            idleMs: 30 * 60 * 1000,
            driver,
            xray,
            vlessConfig: testVlessConfig(),
            hysteria,
            hysteriaConfig: testHysteriaConfig(),
            serverPublicKey: serverWg.publicKey,
            redeemer,
        });

        // Node initially reports all three protocols healthy
        const initialHealth = (await (
            await node.app.handle(new Request('http://node.local/healthz'))
        ).json()) as {
            ok: boolean;
            protocols: {
                wireguard: boolean;
                hysteria2: boolean;
                vless: boolean;
            };
        };
        expect(initialHealth.ok).toBe(true);
        expect(initialHealth.protocols.wireguard).toBe(true);
        expect(initialHealth.protocols.hysteria2).toBe(true);
        expect(initialHealth.protocols.vless).toBe(true);

        // Mint 1 free_16m token and open WireGuard session
        const minted = await mintUnlinkableToken(api, token, {
            tokenVersion: 2,
            tierHint: 'free_16m',
        });
        const wgRes = await node.app.handle(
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
        expect(wgRes.status).toBe(200);
        const { sessionSecret } = (await wgRes.json()) as { sessionSecret: string };
        expect(redeemCalls).toBe(1);

        // Simulate 6 MiB transferred on WireGuard before UDP 51820 stalls
        const wgPeer = driver.installed.get(clientWg.publicKey);
        if (wgPeer) {
            wgPeer.rxBytes = 4 * 1024 * 1024;
            wgPeer.txBytes = 2 * 1024 * 1024;
        }
        await node.sweep();

        // Fallback 1: WG -> Hysteria 2 via /v1/session/resume (0 extra tokens)
        const hy2Res = await node.app.handle(
            jsonRequest('/v1/session/resume', {
                sessionSecret,
                protocol: 'hysteria2',
            }),
        );
        expect(hy2Res.status).toBe(200);
        const hy2Body = (await hy2Res.json()) as { protocol: string; auth: string };
        expect(hy2Body.protocol).toBe('hysteria2');
        expect(redeemCalls).toBe(1);

        const hy2AuthRes = await node.hysteriaAuthApp.handle(
            jsonRequest('/internal/hysteria/auth', {
                addr: '198.51.100.33:55123',
                auth: hy2Body.auth,
            }),
        );
        const hy2AuthBody = (await hy2AuthRes.json()) as { ok: boolean; id: string };
        expect(hy2AuthBody.ok).toBe(true);

        // Simulate 6 MiB transferred on Hysteria 2 (cumulative 12 MiB < 16 MiB)
        hysteria.setTraffic(hy2AuthBody.id, 3 * 1024 * 1024, 3 * 1024 * 1024);
        await node.sweep();
        expect(node.sessions.size).toBe(1);

        // Fallback 2: Hysteria 2 -> VLESS + REALITY via /v1/session/resume (still 0 extra tokens)
        hysteria.healthy = false;
        const vlessRes = await node.app.handle(
            jsonRequest('/v1/session/resume', {
                sessionSecret,
                protocol: 'vless',
            }),
        );
        expect(vlessRes.status).toBe(200);
        const vlessBody = (await vlessRes.json()) as { protocol: string; uuid: string };
        expect(vlessBody.protocol).toBe('vless');
        expect(xray.users.size).toBe(1);
        expect(redeemCalls).toBe(1);

        // Simulate another 4 MiB on VLESS -> cumulative 16 MiB hits shared free_16m cap and evicts all protocols
        const vlessEmail = [...xray.users.keys()][0];
        expect(vlessEmail).toBeDefined();
        if (vlessEmail) {
            xray.setTraffic(vlessEmail, 2 * 1024 * 1024, 2 * 1024 * 1024);
        }
        await node.sweep();

        expect(node.sessions.size).toBe(0);
        expect(driver.installed.size).toBe(0);
        expect(xray.users.size).toBe(0);
        expect(hysteria.kicked).toContain(hy2AuthBody.id);

        // Post-eviction resume fails cleanly
        const postEvict = await node.app.handle(
            jsonRequest('/v1/session/resume', {
                sessionSecret,
                protocol: 'vless',
            }),
        );
        expect(postEvict.status).toBe(401);
        expect(await postEvict.json()).toEqual({ error: 'session_not_found' });

        // Unused call check for API healthz
        const apiHealth = await call(api.app, 'GET', '/healthz');
        expect(apiHealth.status).toBe(200);
    });
});
