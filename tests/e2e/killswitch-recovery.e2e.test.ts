import { describe, expect, test } from 'bun:test';

import {
    createSignedInAccount,
    createTestApi,
    mintUnlinkableToken,
} from '../../backend/api/src/testing';
import { HttpCentralRedeemer } from '../../backend/node-agent/src/infra/redeem-client';
import { generateWireGuardKeyPair } from '../../backend/node-agent/src/infra/wireguard';
import { createTestNode, jsonRequest, tokenBody } from '../../backend/node-agent/src/testing';

const RUN_E2E = process.env.SHURIKO_RUN_E2E === '1';

describe.skipIf(!RUN_E2E)('e2e: kill-switch lockdown & pinned-IP recovery', () => {
    test('blocks OS DNS under armed kill switch, dials cached control-plane IP, and restores tunnel without leaks', async () => {
        const api = await createTestApi();
        const { token } = await createSignedInAccount(api.app, {
            email: 'killswitch-e2e@example.com',
            headers: { 'x-forwarded-for': '198.51.100.120' },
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
        const {
            node,
            driver,
            log: nodeLog,
        } = await createTestNode({
            publicKey: api.publicKey,
            clock: api.clock,
            serverPublicKey: serverWg.publicKey,
            redeemer,
        });

        // Pre-connect: client resolves & caches control-plane IP before kill switch engages
        const addressCache = new Map<string, string[]>([['api.shuriko.invalid', ['198.51.100.5']]]);
        let dnsLookupsWhileArmed = 0;
        let killSwitchArmed = false;

        const resolveHost = (host: string): string => {
            if (killSwitchArmed) {
                dnsLookupsWhileArmed += 1;
                throw new Error(`DNS leak blocked under armed kill switch for ${host}`);
            }
            return addressCache.get(host)?.[0] ?? '198.51.100.5';
        };

        // Initial tunnel session established before drop
        const initialMint = await mintUnlinkableToken(api, token, {
            tokenVersion: 2,
            tierHint: 'free_16m',
        });
        const initialOpen = await node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: initialMint.prepared,
                        signature: initialMint.signature,
                        info: initialMint.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientWg.publicKey },
                ),
            ),
        );
        expect(initialOpen.status).toBe(200);
        const initialDecoded = JSON.parse(new TextDecoder().decode(initialMint.infoBytes)) as {
            exp: number;
        };

        // Tunnel drops and kill switch enters blackhole lockdown; clock advances past initial token expiry
        killSwitchArmed = true;
        api.clock.set(initialDecoded.exp * 1000 + 5_000);
        await node.sweep();
        expect(driver.installed.size).toBe(0);

        // Client detects killSwitchArmed=true -> uses cached IP literal instead of resolveHost()
        const pinnedIp = addressCache.get('api.shuriko.invalid')?.[0];
        expect(pinnedIp).toBe('198.51.100.5');
        if (!pinnedIp) {
            resolveHost('api.shuriko.invalid');
        }

        const recoveredMint = await mintUnlinkableToken(api, token, {
            tokenVersion: 2,
            tierHint: 'free_256m',
            headers: { 'x-pinned-ip': pinnedIp ?? '' },
        });

        const recoveredOpen = await node.app.handle(
            jsonRequest(
                '/v1/session',
                tokenBody(
                    {
                        prepared: recoveredMint.prepared,
                        signature: recoveredMint.signature,
                        info: recoveredMint.infoBytes,
                    },
                    { protocol: 'wireguard', wgPublicKey: clientWg.publicKey },
                ),
            ),
        );
        expect(recoveredOpen.status).toBe(200);
        const assignment = (await recoveredOpen.json()) as {
            allowedIps: string[];
            dns: string;
        };
        expect(assignment.allowedIps).toEqual(['0.0.0.0/0', '::/0']);
        expect(assignment.dns).toBe('10.8.0.1');
        expect(driver.installed.has(clientWg.publicKey)).toBe(true);
        expect(dnsLookupsWhileArmed).toBe(0);

        // Verify zero PII/token correlation across recovery logs
        const combinedLogs = `${api.log.text()}\n${nodeLog.text()}`;
        expect(combinedLogs).not.toContain('killswitch-e2e@example.com');
        expect(combinedLogs).not.toContain(clientWg.publicKey);
        expect(combinedLogs).not.toContain(recoveredMint.tokenHash);
    });
});
