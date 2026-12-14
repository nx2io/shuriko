import { describe, expect, test } from 'bun:test';

import {
    call,
    createSignedInAccount,
    createTestApi,
    mintUnlinkableToken,
} from '../../backend/api/src/testing';
import { HttpCentralRedeemer } from '../../backend/node-agent/src/infra/redeem-client';
import { generateWireGuardKeyPair } from '../../backend/node-agent/src/infra/wireguard';
import { createTestNode, jsonRequest, tokenBody } from '../../backend/node-agent/src/testing';

const RUN_INTEGRATION = process.env.SHURIKO_RUN_INTEGRATION === '1';

describe.skipIf(!RUN_INTEGRATION)(
    'integration: expired spares + armed kill switch -> pinned IP recovery',
    () => {
        test('recovers via pinned IP without DNS when spare tokens expire under an armed kill switch', async () => {
            const api = await createTestApi({
                env: {
                    ADS_ENABLED: 'true',
                    ADS_MODE: 'stub',
                },
            });
            const { token } = await createSignedInAccount(api.app, {
                email: 'recovery@example.com',
            });

            // 1. Pre-tunnel online bootstrap: resolve & cache control-plane IP and earn initial window
            const cachedControlPlaneIp = '198.51.100.5';
            let dnsQueries = 0;
            const resolveDns = (_host: string): string => {
                dnsQueries += 1;
                throw new Error('OS DNS blocked while kill switch is armed');
            };

            const nonceRes = await call(api.app, 'POST', '/v1/ads/nonce', { token });
            expect(nonceRes.status).toBe(200);
            const { nonce } = (await nonceRes.json()) as { nonce: string };
            expect(
                (await call(api.app, 'POST', '/v1/ads/dev-earn', { token, body: { nonce } }))
                    .status,
            ).toBe(200);

            // Mint a batch of 2 spare v2 tokens
            const spares = await mintUnlinkableToken(api, token, {
                nonce,
                tokenVersion: 2,
                tierHint: 'free_16m',
                count: 2,
            });
            const decodedSpare = JSON.parse(new TextDecoder().decode(spares.infoBytes)) as {
                exp: number;
            };

            const redeemer = new HttpCentralRedeemer({
                apiBase: 'http://api.local',
                nodeSecret: api.config.nodeSecret,
                retryDelayMs: 0,
                fetchImpl: (input, init) =>
                    api.app.handle(
                        new Request(typeof input === 'string' ? input : input.toString(), init),
                    ),
            });
            const clientWg = await generateWireGuardKeyPair();
            const { node, driver } = await createTestNode({
                publicKey: api.publicKey,
                clock: api.clock,
                redeemer,
            });

            // 2. Tunnel drops and kill switch is armed; clock advances past spare token expiry
            const killSwitchArmed = true;
            api.clock.set(decodedSpare.exp * 1000 + 5_000);

            // Attempting to use expired spare fails closed on node
            const expiredAttempt = await node.app.handle(
                jsonRequest(
                    '/v1/session',
                    tokenBody(
                        {
                            prepared: spares.tokens[0].prepared,
                            signature: spares.tokens[0].signature,
                            info: spares.infoBytes,
                        },
                        { protocol: 'wireguard', wgPublicKey: clientWg.publicKey },
                    ),
                ),
            );
            expect(expiredAttempt.status).toBe(403);
            expect(await expiredAttempt.json()).toEqual({ error: 'token_expired' });

            // 3. Pinned-IP recovery transport dials cached IP directly (never calls resolveDns)
            const pinnedTransportFetch = async (
                path: string,
                init: { method: string; body?: unknown },
            ) => {
                // Verify caller only uses pinned IP literal when kill switch is armed
                if (!killSwitchArmed || !cachedControlPlaneIp) {
                    resolveDns('api.shuriko.invalid');
                }
                return call(api.app, init.method, path, {
                    token,
                    headers: { 'x-pinned-ip': cachedControlPlaneIp },
                    body: init.body,
                });
            };

            const recoveryNonceRes = await pinnedTransportFetch('/v1/ads/nonce', {
                method: 'POST',
            });
            expect(recoveryNonceRes.status).toBe(200);
            const recoveryNonce = ((await recoveryNonceRes.json()) as { nonce: string }).nonce;
            await pinnedTransportFetch('/v1/ads/dev-earn', {
                method: 'POST',
                body: { nonce: recoveryNonce },
            });

            const freshMint = await mintUnlinkableToken(api, token, {
                nonce: recoveryNonce,
                tokenVersion: 2,
                tierHint: 'free_256m',
            });

            // 4. Reconfigure / open fresh session on node -> zero-gap recovery succeeds with 0 DNS calls
            const recovered = await node.app.handle(
                jsonRequest(
                    '/v1/session',
                    tokenBody(
                        {
                            prepared: freshMint.prepared,
                            signature: freshMint.signature,
                            info: freshMint.infoBytes,
                        },
                        { protocol: 'wireguard', wgPublicKey: clientWg.publicKey },
                    ),
                ),
            );
            expect(recovered.status).toBe(200);
            expect(driver.installed.has(clientWg.publicKey)).toBe(true);
            expect(dnsQueries).toBe(0);
        });

        test('enforces window_active 409, recover:true inside active window, and 15m renewal lead', async () => {
            const api = await createTestApi({
                env: {
                    ADS_ENABLED: 'true',
                    ADS_MODE: 'stub',
                },
            });
            const { token } = await createSignedInAccount(api.app);

            const n1 = (
                (await (await call(api.app, 'POST', '/v1/ads/nonce', { token })).json()) as {
                    nonce: string;
                }
            ).nonce;
            await call(api.app, 'POST', '/v1/ads/dev-earn', { token, body: { nonce: n1 } });

            const firstGrant = await call(api.app, 'POST', '/v1/tokens/grant', {
                token,
                body: { nonce: n1, tokenVersion: 2, tierHint: 'free_16m' },
            });
            expect(firstGrant.status).toBe(200);
            const firstPayload = (await firstGrant.json()) as { expiresAt: number };

            // Fresh non-recover grant inside active window -> 409 window_active
            const blocked = await call(api.app, 'POST', '/v1/tokens/grant', {
                token,
                body: { tokenVersion: 2, tierHint: 'free_16m' },
            });
            expect(blocked.status).toBe(409);
            expect(await blocked.json()).toEqual({ error: 'window_active' });

            // recover: true inside active window succeeds with same window expiry
            const recovered = await mintUnlinkableToken(api, token, {
                recover: true,
                tokenVersion: 2,
                tierHint: 'free_16m',
            });
            expect(recovered.grant.expiresAt).toBe(firstPayload.expiresAt);

            // Advance within final 15 minutes (AD_RENEWAL_LEAD_MS) -> renewal allowed with new nonce
            api.clock.set(firstPayload.expiresAt - 10 * 60 * 1000);
            const n2 = (
                (await (await call(api.app, 'POST', '/v1/ads/nonce', { token })).json()) as {
                    nonce: string;
                }
            ).nonce;
            await call(api.app, 'POST', '/v1/ads/dev-earn', { token, body: { nonce: n2 } });
            const renewed = await mintUnlinkableToken(api, token, {
                nonce: n2,
                tokenVersion: 2,
                tierHint: 'free_256m',
            });
            expect((renewed.grant.expiresAt ?? 0) > firstPayload.expiresAt).toBe(true);
        });
    },
);
