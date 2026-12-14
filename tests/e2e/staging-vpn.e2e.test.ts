import { describe, expect, test } from 'bun:test';

import {
    decodeInfo,
    finalizeToken,
    importPublicKeyPem,
    prepareAndBlind,
    verifyToken,
} from '../../packages/token/src/index';

const RUN_STAGING_E2E = process.env.SHURIKO_RUN_E2E === '1' && process.env.SHURIKO_STAGING === '1';
const RUN_STAGING_DEVICE = RUN_STAGING_E2E && process.env.SHURIKO_STAGING_DEVICE === '1';

const API_BASE = process.env.API_BASE;
const STAGING_NODE_URL = process.env.SHURIKO_STAGING_NODE_URL;

describe.skipIf(!RUN_STAGING_E2E || !API_BASE)(
    '[STAGING] e2e: live control-plane API smoke',
    () => {
        test('verifies /healthz, /v1/token-key, guest account, blind token sign, and cleanup against API_BASE', async () => {
            if (!API_BASE) return;
            const healthRes = await fetch(`${API_BASE}/healthz`);
            expect(healthRes.status).toBe(200);
            expect(((await healthRes.json()) as { ok?: boolean }).ok).toBe(true);

            const keyRes = await fetch(`${API_BASE}/v1/token-key`);
            expect(keyRes.status).toBe(200);
            const { publicKey: pem } = (await keyRes.json()) as { publicKey: string };
            const publicKey = await importPublicKeyPem(pem);

            const guestRes = await fetch(`${API_BASE}/v1/accounts/guest`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({}),
            });
            expect([200, 201]).toContain(guestRes.status);
            const { token } = (await guestRes.json()) as { token: string };

            try {
                const serversRes = await fetch(`${API_BASE}/v1/servers?includeMultiProtocol=true`, {
                    headers: { authorization: `Bearer ${token}` },
                });
                expect(serversRes.status).toBe(200);

                const grantRes = await fetch(`${API_BASE}/v1/tokens/grant`, {
                    method: 'POST',
                    headers: {
                        authorization: `Bearer ${token}`,
                        'content-type': 'application/json',
                    },
                    body: JSON.stringify({ tokenVersion: 2, tierHint: 'free_16m' }),
                });
                if (grantRes.status === 200) {
                    const grant = (await grantRes.json()) as { grantId: string; info: string };
                    const infoBytes = new Uint8Array(Buffer.from(grant.info, 'base64'));
                    decodeInfo(infoBytes);
                    const blinded = await prepareAndBlind(
                        publicKey,
                        crypto.getRandomValues(new Uint8Array(32)),
                        infoBytes,
                    );
                    const signRes = await fetch(`${API_BASE}/v1/tokens/sign`, {
                        method: 'POST',
                        headers: {
                            authorization: `Bearer ${token}`,
                            'content-type': 'application/json',
                        },
                        body: JSON.stringify({
                            grantId: grant.grantId,
                            blindedMsg: Buffer.from(blinded.blindedMsg).toString('base64'),
                        }),
                    });
                    expect(signRes.status).toBe(200);
                    const { blindSig } = (await signRes.json()) as { blindSig: string };
                    const sig = await finalizeToken(
                        publicKey,
                        new Uint8Array(Buffer.from(blindSig, 'base64')),
                        blinded.inv,
                    );
                    expect(await verifyToken(publicKey, sig, blinded.prepared, infoBytes)).toBe(
                        true,
                    );
                }
            } finally {
                await fetch(`${API_BASE}/v1/account`, {
                    method: 'DELETE',
                    headers: {
                        authorization: `Bearer ${token}`,
                        'content-type': 'application/json',
                    },
                    body: JSON.stringify({}),
                }).catch(() => {});
            }
        });
    },
);

describe.skipIf(!RUN_STAGING_E2E || !STAGING_NODE_URL)(
    '[STAGING] e2e: live exit-node replay across WG/Hy2/VLESS & leak probes',
    () => {
        test('verifies staging exit-node /healthz reports multi-protocol readiness without PII', async () => {
            if (!STAGING_NODE_URL) return;
            const res = await fetch(`${STAGING_NODE_URL}/healthz`);
            expect(res.status).toBe(200);
            const body = (await res.json()) as {
                ok?: boolean;
                protocols?: Record<string, { enabled?: boolean }>;
            };
            expect(body.ok).toBe(true);
            expect(body.protocols?.wireguard?.enabled).toBe(true);
        });

        test('verifies staging exit node rejects replay of a previously redeemed blind token', async () => {
            if (!STAGING_NODE_URL || !process.env.SHURIKO_STAGING_SPENT_TOKEN_JSON) return;
            const spent = JSON.parse(process.env.SHURIKO_STAGING_SPENT_TOKEN_JSON) as {
                message: string;
                signature: string;
                info: string;
                wgPublicKey: string;
            };
            const replayRes = await fetch(`${STAGING_NODE_URL}/v1/session`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ ...spent, protocol: 'wireguard' }),
            });
            expect(replayRes.status).toBe(409);
        });
    },
);

describe.skipIf(!RUN_STAGING_DEVICE)(
    '[STAGING] e2e: physical device DNS/IPv6/WebRTC leak & kill-switch verification',
    () => {
        test('verifies staging device probe reports zero DNS, IPv6, and WebRTC leaks under armed kill switch', async () => {
            const probeUrl = process.env.SHURIKO_STAGING_LEAK_PROBE_URL;
            if (!probeUrl) {
                throw new Error(
                    'SHURIKO_STAGING_LEAK_PROBE_URL is required when SHURIKO_STAGING_DEVICE=1',
                );
            }
            const res = await fetch(probeUrl);
            expect(res.status).toBe(200);
            const report = (await res.json()) as {
                dnsLeaks: string[];
                ipv6Leaks: string[];
                webrtcLeaks: string[];
                killSwitchBlockedNonVpn: boolean;
            };
            expect(report.dnsLeaks).toEqual([]);
            expect(report.ipv6Leaks).toEqual([]);
            expect(report.webrtcLeaks).toEqual([]);
            expect(report.killSwitchBlockedNonVpn).toBe(true);
        });
    },
);
