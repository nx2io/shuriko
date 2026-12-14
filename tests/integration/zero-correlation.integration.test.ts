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

describe.skipIf(!RUN_INTEGRATION)('integration: end-to-end API + Node zero-correlation', () => {
    test('produces zero PII/token correlation across sign, redeem, session, resume, hysteria auth, and close', async () => {
        const api = await createTestApi();
        const email = 'zero-corr-user@example.com';
        const password = 'super-secret-password-99';
        const clientIp = '198.51.100.77';
        const { account, token } = await createSignedInAccount(api.app, {
            email,
            password,
            headers: { 'x-forwarded-for': clientIp },
        });
        await call(api.app, 'POST', '/v1/billing/dev', { token, body: { days: 30 } });

        const minted = await mintUnlinkableToken(api, token, {
            tokenVersion: 2,
            headers: { 'x-forwarded-for': clientIp },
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

        const clientWg = await generateWireGuardKeyPair();
        const { node, log: nodeLog } = await createTestNode({
            publicKey: api.publicKey,
            clock: api.clock,
            xray: new FakeXrayDriver(),
            vlessConfig: testVlessConfig(),
            hysteria: new FakeHysteriaDriver(),
            hysteriaConfig: testHysteriaConfig(),
            redeemer,
        });

        // 1. Open WireGuard session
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
                'POST',
                { 'x-forwarded-for': '203.0.113.88' },
            ),
        );
        expect(openRes.status).toBe(200);
        const { sessionSecret } = (await openRes.json()) as { sessionSecret: string };

        // 2. Resume with VLESS and Hysteria2 + loopback Hysteria auth
        const vlessRes = await node.app.handle(
            jsonRequest('/v1/session/resume', { sessionSecret, protocol: 'vless' }),
        );
        expect(vlessRes.status).toBe(200);
        const { uuid: vlessUuid } = (await vlessRes.json()) as { uuid: string };

        const hy2Res = await node.app.handle(
            jsonRequest('/v1/session/resume', { sessionSecret, protocol: 'hysteria2' }),
        );
        expect(hy2Res.status).toBe(200);
        const { auth: hy2Auth } = (await hy2Res.json()) as { auth: string };

        const hy2Callback = await node.hysteriaAuthApp.handle(
            jsonRequest('/internal/hysteria/auth', {
                addr: '203.0.113.88:44321',
                auth: hy2Auth,
            }),
        );
        expect(hy2Callback.status).toBe(200);
        expect(((await hy2Callback.json()) as { ok: boolean }).ok).toBe(true);

        // 3. Close session voluntarily
        const closeRes = await node.app.handle(
            jsonRequest('/v1/session', { sessionSecret }, 'DELETE'),
        );
        expect(closeRes.status).toBe(200);

        // Audit logs: sensitive routes suppressed, zero PII/secrets/IPs/token identifiers
        const apiLogText = api.log.text();
        const nodeLogText = nodeLog.text();
        const combinedLogs = `${apiLogText}\n${nodeLogText}`;
        const preparedB64 = Buffer.from(minted.prepared).toString('base64');

        expect(apiLogText).not.toContain('/v1/tokens/sign');
        expect(apiLogText).not.toContain('/v1/internal/tokens/redeem');
        expect(nodeLogText).not.toContain('/v1/session');
        expect(nodeLogText).not.toContain('/internal/hysteria/auth');

        for (const forbidden of [
            email,
            account.id,
            password,
            clientIp,
            '203.0.113.88',
            preparedB64,
            minted.blindedMsg,
            minted.blindSig,
            minted.tokenHash,
            clientWg.publicKey,
            sessionSecret,
            vlessUuid,
            hy2Auth,
        ]) {
            expect(combinedLogs).not.toContain(forbidden);
        }

        // Audit API KV & Accounts storage: zero co-storage between user identity and connection tokens
        const kvDump = (await api.kv.values()).join('\n');
        const accountsDump = (await api.accounts.values()).join('\n');
        expect(kvDump).not.toContain(email);
        expect(kvDump).not.toContain(preparedB64);
        expect(kvDump).not.toContain(minted.blindSig);
        expect(kvDump).not.toContain(clientWg.publicKey);
        expect(kvDump).not.toContain(sessionSecret);

        expect(accountsDump).toContain(email);
        expect(accountsDump).not.toContain(minted.tokenHash);
        expect(accountsDump).not.toContain(preparedB64);
        expect(accountsDump).not.toContain(minted.blindSig);
        expect(accountsDump).not.toContain(clientWg.publicKey);
        expect(accountsDump).not.toContain(sessionSecret);
    });
});
