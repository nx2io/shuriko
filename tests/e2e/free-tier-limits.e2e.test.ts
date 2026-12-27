import { describe, expect, test } from 'bun:test';

import {
    call,
    createSignedInAccount,
    createTestApi,
    makeTestNodeRecord,
    mintUnlinkableToken,
} from '../../backend/api/src/testing';
import { HttpCentralRedeemer } from '../../backend/node-agent/src/infra/redeem-client';
import { generateWireGuardKeyPair } from '../../backend/node-agent/src/infra/wireguard';
import { createTestNode, jsonRequest, tokenBody } from '../../backend/node-agent/src/testing';

const RUN_E2E = process.env.SHURIKO_RUN_E2E === '1';

describe.skipIf(!RUN_E2E)('e2e: free-tier limits, 5 GiB cap, and Pro upgrade', () => {
    test('enforces 16 MiB node session cap, blocks grant at 5 GiB cap, and unlocks unlimited paid access after upgrade', async () => {
        const api = await createTestApi({
            env: {
                ADS_ENABLED: 'true',
                ADS_MODE: 'stub',
            },
        });
        const redeemer = new HttpCentralRedeemer({
            apiBase: 'http://api.local',
            nodeSecret: api.config.nodeSecret,
            retryDelayMs: 0,
            fetchImpl: (input, init) =>
                api.app.handle(
                    new Request(typeof input === 'string' ? input : input.toString(), init),
                ),
        });

        const serverWg = await generateWireGuardKeyPair();
        const clientWg = await generateWireGuardKeyPair();
        const { node, driver } = await createTestNode({
            nodeId: 'eu-ie-01',
            publicKey: api.publicKey,
            clock: api.clock,
            serverPublicKey: serverWg.publicKey,
            redeemer,
        });

        // Register 1 free-tier node and 1 paid-only node
        const freeNode = makeTestNodeRecord({
            id: 'eu-ie-01',
            freeTier: true,
            publicKey: serverWg.publicKey,
        });
        const paidNode = makeTestNodeRecord({
            id: 'us-nyc-01',
            region: 'North America',
            country: 'US',
            freeTier: false,
            endpoint: '203.0.113.50:51820',
            agentUrl: 'https://203.0.113.50:3001',
        });
        await api.kv.set(`node:${freeNode.id}`, JSON.stringify(freeNode), 180);
        await api.kv.set(`node:${paidNode.id}`, JSON.stringify(paidNode), 180);

        // 1. User signs up -> free user only sees freeTier node
        const { token } = await createSignedInAccount(api.app, {
            email: 'free-e2e@example.com',
        });
        const freeServers = (await (
            await call(api.app, 'GET', '/v1/servers?includeMultiProtocol=true', { token })
        ).json()) as { servers: Array<{ id: string }> };
        expect(freeServers.servers.map((s) => s.id)).toEqual(['eu-ie-01']);

        // 2. Earn ad nonce & mint free_16m token
        const nonceRes = await call(api.app, 'POST', '/v1/ads/nonce', { token });
        const { nonce } = (await nonceRes.json()) as { nonce: string };
        await call(api.app, 'POST', '/v1/ads/dev-earn', { token, body: { nonce } });

        const freeMint = await mintUnlinkableToken(api, token, {
            nonce,
            tokenVersion: 2,
            tierHint: 'free_16m',
        });

        const openFree = await node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: freeMint.prepared,
                        signature: freeMint.signature,
                        info: freeMint.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientWg.publicKey },
                ),
            ),
        );
        expect(openFree.status).toBe(200);
        expect(driver.installed.has(clientWg.publicKey)).toBe(true);

        // 3. Transfer >= 16 MiB on node -> sweep evicts free_16m session
        const peer = driver.installed.get(clientWg.publicKey);
        expect(peer).toBeDefined();
        if (peer) {
            peer.rxBytes = 10 * 1024 * 1024;
            peer.txBytes = 6 * 1024 * 1024;
        }
        await node.sweep();
        expect(driver.installed.has(clientWg.publicKey)).toBe(false);

        // 4. Report 5 GiB monthly usage -> next grant is blocked with 403 quota_exceeded
        const fiveGiB = 5 * 1024 * 1024 * 1024;
        const quotaRes = await call(api.app, 'POST', '/v1/quota/report', {
            token,
            body: { deltaBytes: fiveGiB },
        });
        expect(quotaRes.status).toBe(200);
        expect(((await quotaRes.json()) as { exceeded: boolean }).exceeded).toBe(true);

        // Advance past window_active to verify quota_exceeded specifically blocks new grant
        api.clock.set(api.clock.now() + 6 * 3600 * 1000 + 60_000);
        const blockedGrant = await call(api.app, 'POST', '/v1/tokens/grant', {
            token,
            body: { tokenVersion: 2, tierHint: 'free_16m' },
        });
        expect(blockedGrant.status).toBe(403);
        expect(((await blockedGrant.json()) as { error: string }).error).toBe('quota_exceeded');

        // 5. Upgrade to Pro -> immediate paid-node visibility, unlimited quota, & uncapped node session
        const upgradeRes = await call(api.app, 'POST', '/v1/billing/dev', {
            token,
            body: { days: 30 },
        });
        expect(upgradeRes.status).toBe(200);

        // Refresh node heartbeats after 6h clock advance
        await api.kv.set(`node:${freeNode.id}`, JSON.stringify(freeNode), 180);
        await api.kv.set(`node:${paidNode.id}`, JSON.stringify(paidNode), 180);

        const paidServers = (await (
            await call(api.app, 'GET', '/v1/servers?includeMultiProtocol=true', { token })
        ).json()) as { servers: Array<{ id: string }> };
        expect(paidServers.servers.map((s) => s.id).sort()).toEqual(['eu-ie-01', 'us-nyc-01']);

        const paidMint = await mintUnlinkableToken(api, token, { tokenVersion: 2 });
        const openPaid = await node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: paidMint.prepared,
                        signature: paidMint.signature,
                        info: paidMint.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientWg.publicKey },
                ),
            ),
        );
        expect(openPaid.status).toBe(200);
        const paidSession = [...node.sessions.values()][0];
        expect(paidSession?.maxBytes).toBeNull();

        // Even after transferring 4 GiB, paid session stays active across sweep
        const paidPeer = driver.installed.get(clientWg.publicKey);
        if (paidPeer) {
            paidPeer.rxBytes = 4 * 1024 * 1024 * 1024;
        }
        await node.sweep();
        expect(driver.installed.has(clientWg.publicKey)).toBe(true);
    });
});
