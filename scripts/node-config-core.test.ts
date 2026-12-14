import { describe, expect, test } from 'bun:test';

import {
    assertSafeRenderedEnv,
    buildNodeConfig,
    buildNodeId,
    COUNTRY_PRESETS,
    DEFAULT_MAX_PEERS,
    DEFAULT_NODE_AGENT_PORT,
    DEFAULT_NODE_PORT,
    DEFAULT_TOKEN_PUBLIC_KEY_FILE,
    findCityPreset,
    findCountryPreset,
    formatAgentUrl,
    formatNodeIndex,
    MAX_ALLOWED_PEERS,
    NODE_COUNTRY_REGEX,
    NODE_ID_REGEX,
    NODE_REGION_REGEX,
    parseCliArgs,
    renderNodeEnv,
    suggestCityCode,
    validateApiBaseUrl,
    validateCityCode,
    validateCountryCode,
    validateHostname,
    validateMaxPeers,
    validateNodeIndex,
    validateOptionalCityCode,
    validatePort,
    validateRegion,
} from './node-config-core';

describe('node-config-core naming, validation & rendering', () => {
    test('formats node IDs using <country>-<city-code>-<nn> standard', () => {
        expect(formatNodeIndex(1)).toBe('01');
        expect(formatNodeIndex(9)).toBe('09');
        expect(formatNodeIndex(12)).toBe('12');
        expect(formatNodeIndex(105)).toBe('105');

        expect(buildNodeId('US', 'dal', 1)).toBe('us-dal-01');
        expect(buildNodeId('DE', 'fra', 2)).toBe('de-fra-02');
        expect(buildNodeId('JP', 'tyo', 15)).toBe('jp-tyo-15');
        expect(buildNodeId('US', undefined, 1)).toBe('us-01');
        expect(buildNodeId('DE', '', 3)).toBe('de-03');
        expect(() => buildNodeId('US', 'bad_city!', 1)).toThrow(
            'does not match control-plane pattern',
        );
    });

    test('all built-in country and city presets satisfy control-plane regex constraints', () => {
        for (const country of COUNTRY_PRESETS) {
            expect(NODE_COUNTRY_REGEX.test(country.code)).toBe(true);
            expect(NODE_REGION_REGEX.test(country.defaultRegion)).toBe(true);
            for (const city of country.cities) {
                const id = buildNodeId(country.code, city.code, 1);
                expect(NODE_ID_REGEX.test(id)).toBe(true);
                expect(NODE_REGION_REGEX.test(city.region)).toBe(true);
            }
        }
    });

    test('finds presets by country code, city code, or city name', () => {
        const us = findCountryPreset('us');
        expect(us?.code).toBe('US');
        expect(findCityPreset(us, 'dal')?.region).toBe('us-central');
        expect(findCityPreset(us, 'Dallas')?.code).toBe('dal');
        expect(findCityPreset(us, 'New York')?.code).toBe('nyc');
        expect(findCityPreset(undefined, 'dal')).toBeUndefined();
        expect(findCountryPreset('ZZ')).toBeUndefined();
    });

    test('validates fields and rejects malformed inputs', () => {
        expect(validateCountryCode('de')).toEqual({ ok: true, value: 'DE' });
        expect(validateCountryCode('USA').ok).toBe(false);
        expect(validateCountryCode('12').ok).toBe(false);

        expect(validateCityCode('FRA')).toEqual({ ok: true, value: 'fra' });
        expect(validateCityCode('a').ok).toBe(false);
        expect(validateCityCode('frankfurt').ok).toBe(false);
        expect(validateOptionalCityCode('')).toEqual({ ok: true, value: undefined });
        expect(validateOptionalCityCode(undefined)).toEqual({ ok: true, value: undefined });
        expect(validateOptionalCityCode('dal')).toEqual({ ok: true, value: 'dal' });

        expect(suggestCityCode('Frankfurt')).toBe('fra');
        expect(suggestCityCode('San Jose')).toBe('san');
        expect(suggestCityCode('NY')).toBe('ny');

        expect(validateNodeIndex('01')).toEqual({ ok: true, value: 1 });
        expect(validateNodeIndex('9999')).toEqual({ ok: true, value: 9999 });
        expect(validateNodeIndex('0').ok).toBe(false);
        expect(validateNodeIndex('10000').ok).toBe(false);
        expect(validateNodeIndex('abc').ok).toBe(false);

        expect(validateRegion('US Central')).toEqual({ ok: true, value: 'us-central' });
        expect(validateRegion('invalid_region!').ok).toBe(false);
        expect(validateRegion('a'.repeat(33)).ok).toBe(false);

        expect(validateHostname('203.0.113.10')).toEqual({ ok: true, value: '203.0.113.10' });
        expect(validateHostname('us-dal-01.vpn.example.com')).toEqual({
            ok: true,
            value: 'us-dal-01.vpn.example.com',
        });
        expect(validateHostname('').ok).toBe(false);
        expect(validateHostname('a'.repeat(256)).ok).toBe(false);
        expect(validateHostname('https://us-dal-01.vpn.example.com').ok).toBe(false);
        expect(validateHostname('host with spaces').ok).toBe(false);

        expect(validateApiBaseUrl('https://api.shurikovpn.com/')).toEqual({
            ok: true,
            value: 'https://api.shurikovpn.com',
        });
        expect(validateApiBaseUrl('http://127.0.0.1:3000').ok).toBe(true);
        expect(validateApiBaseUrl('').ok).toBe(false);
        expect(validateApiBaseUrl('not a url').ok).toBe(false);
        expect(validateApiBaseUrl('ftp://api.shurikovpn.com').ok).toBe(false);

        expect(validatePort('51820', 'NODE_PORT')).toEqual({ ok: true, value: 51820 });
        expect(validatePort('0', 'NODE_PORT').ok).toBe(false);
        expect(validatePort('70000', 'NODE_PORT').ok).toBe(false);
        expect(validatePort('abc', 'NODE_PORT').ok).toBe(false);

        expect(validateMaxPeers('500')).toEqual({ ok: true, value: 500 });
        expect(validateMaxPeers(String(MAX_ALLOWED_PEERS))).toEqual({
            ok: true,
            value: MAX_ALLOWED_PEERS,
        });
        expect(validateMaxPeers('0').ok).toBe(false);
        expect(validateMaxPeers(String(MAX_ALLOWED_PEERS + 1)).ok).toBe(false);
        expect(validateMaxPeers('NaN').ok).toBe(false);
    });

    test('formats IPv4, DNS, and IPv6 agent URLs safely', () => {
        expect(formatAgentUrl('203.0.113.10', 3001)).toBe('https://203.0.113.10:3001');
        expect(formatAgentUrl('us-dal-01.vpn.example.com', 3001)).toBe(
            'https://us-dal-01.vpn.example.com:3001',
        );
        expect(formatAgentUrl('2001:db8::1', 3001)).toBe('https://[2001:db8::1]:3001');
        expect(formatAgentUrl('[2001:db8::1]', 3001)).toBe('https://[2001:db8::1]:3001');
        expect(() => formatAgentUrl(`${'a'.repeat(190)}.com`, 3001)).toThrow(
            'must be between 8 and 200',
        );
    });

    test('renders concise identity snippet', () => {
        const config = buildNodeConfig({
            country: 'us',
            cityCode: 'dal',
            index: 1,
            region: 'us-central',
            freeTier: true,
        });

        expect(config.mode).toBe('identity');
        expect(config.nodeId).toBe('us-dal-01');

        const env = renderNodeEnv(config);
        expect(env).toContain('NODE_ID=us-dal-01\n');
        expect(env).toContain('NODE_REGION=us-central\n');
        expect(env).toContain('NODE_COUNTRY=US\n');
        expect(env).toContain('NODE_FREE_TIER=true\n');
        expect(env).not.toContain('API_BASE_URL=');

        const noCityConfig = buildNodeConfig({
            country: 'de',
            index: 2,
            region: 'eu-central',
            freeTier: true,
        });
        expect(noCityConfig.nodeId).toBe('de-02');
        expect(noCityConfig.cityCode).toBeUndefined();
        expect(renderNodeEnv(noCityConfig)).toContain('NODE_ID=de-02\n');
    });

    test('renders full deployment .env with default and custom ports and quotes special chars', () => {
        const defaultConfig = buildNodeConfig(
            {
                country: 'DE',
                cityCode: 'fra',
                index: 2,
                region: 'eu-central',
                freeTier: false,
            },
            {
                hostname: 'de-fra-02.vpn.example.com',
                apiBaseUrl: 'https://api.shurikovpn.com',
                nodeSecret: 'super-secret-value-1234567890',
                tokenPublicKeyFile: DEFAULT_TOKEN_PUBLIC_KEY_FILE,
                nodePort: DEFAULT_NODE_PORT,
                nodeAgentPort: DEFAULT_NODE_AGENT_PORT,
                maxPeers: DEFAULT_MAX_PEERS,
            },
        );

        const defaultEnv = renderNodeEnv(defaultConfig);
        expect(defaultEnv).toContain('NODE_ID=de-fra-02\n');
        expect(defaultEnv).toContain('NODE_REGION=eu-central\n');
        expect(defaultEnv).toContain('NODE_COUNTRY=DE\n');
        expect(defaultEnv).toContain('NODE_HOSTNAME=de-fra-02.vpn.example.com\n');
        expect(defaultEnv).toContain('API_BASE_URL=https://api.shurikovpn.com\n');
        expect(defaultEnv).toContain('NODE_SECRET=super-secret-value-1234567890\n');
        expect(defaultEnv).toContain('NODE_FREE_TIER=false\n');
        expect(defaultEnv).toContain('# MAX_PEERS=500\n');
        expect(defaultEnv).toContain('# NODE_PORT=51820\n');
        expect(defaultEnv).toContain('# NODE_AGENT_URL=https://de-fra-02.vpn.example.com:3001\n');

        const customPortConfig = buildNodeConfig(
            {
                country: 'JP',
                cityCode: 'tyo',
                index: 1,
                region: 'ap-northeast',
                freeTier: true,
            },
            {
                hostname: '203.0.113.10',
                apiBaseUrl: 'https://api.shurikovpn.com',
                nodeSecret: '',
                tokenPublicKeyFile: '/etc/shuriko-node/pub.pem',
                nodePort: 51821,
                nodeAgentPort: 3443,
                maxPeers: 250,
            },
        );
        const customEnv = renderNodeEnv(customPortConfig);
        expect(customEnv).toContain('MAX_PEERS=250\n');
        expect(customEnv).toContain('NODE_PORT=51821\n');
        expect(customEnv).toContain('NODE_AGENT_PORT=3443\n');
        expect(customEnv).toContain('NODE_AGENT_URL=https://203.0.113.10:3443\n');
        expect(customEnv).toContain('NODE_SECRET=replace-with-production-node-secret\n');

        const specialSecretConfig = buildNodeConfig(
            {
                country: 'US',
                cityCode: 'dal',
                index: 1,
                region: 'us-central',
                freeTier: true,
            },
            {
                hostname: 'us-dal-01.vpn.example.com',
                apiBaseUrl: 'https://api.shurikovpn.com',
                nodeSecret: 'sec$with spaces#1',
                tokenPublicKeyFile: '',
                nodePort: DEFAULT_NODE_PORT,
                nodeAgentPort: DEFAULT_NODE_AGENT_PORT,
                maxPeers: DEFAULT_MAX_PEERS,
            },
        );
        const specialEnv = renderNodeEnv(specialSecretConfig);
        expect(specialEnv).toContain('NODE_SECRET="sec$with spaces#1"\n');
        expect(specialEnv).toContain(`TOKEN_PUBLIC_KEY_FILE=${DEFAULT_TOKEN_PUBLIC_KEY_FILE}\n`);
    });

    test('blocks prohibited control-plane environment keys while allowing comments', () => {
        expect(() =>
            assertSafeRenderedEnv('NODE_ID=us-dal-01\nREDIS_URL=redis://localhost'),
        ).toThrow();
        expect(() => assertSafeRenderedEnv('TOKEN_SIGNING_KEY_PEM=secret')).toThrow();
        expect(() => assertSafeRenderedEnv('FIRESTORE_PROJECT_ID=demo')).toThrow();
        expect(() => assertSafeRenderedEnv('FIREBASE_PROJECT_ID=demo')).toThrow();
        expect(() => assertSafeRenderedEnv('GOOGLE_SERVICE_ACCOUNT={}')).toThrow();
        expect(() =>
            assertSafeRenderedEnv('GOOGLE_APPLICATION_CREDENTIALS=/tmp/sa.json'),
        ).toThrow();
        expect(() =>
            assertSafeRenderedEnv(
                '# REDIS_URL=ignored-comment\nNODE_ID=us-dal-01\nNODE_COUNTRY=US\n',
            ),
        ).not.toThrow();
    });

    test('parses CLI arguments accurately and rejects malformed flags', () => {
        const parsed = parseCliArgs([
            '--country',
            'US',
            '--city=dal',
            '--index',
            '3',
            '--region',
            'us-central',
            '--tier',
            'pro',
            '--full',
            '--hostname',
            '198.51.100.5',
            '--api-url',
            'https://api.shurikovpn.com',
            '--node-secret=my-secret',
            '--token-key-file=/tmp/pub.pem',
            '--port=51822',
            '--agent-port=3443',
            '--max-peers',
            '300',
            '--out',
            'infra/systemd/node/.env.us-dal-03',
            '--force',
        ]);

        expect(parsed).toEqual({
            help: false,
            country: 'US',
            city: 'dal',
            index: '3',
            region: 'us-central',
            tier: 'pro',
            full: true,
            hostname: '198.51.100.5',
            apiBaseUrl: 'https://api.shurikovpn.com',
            nodeSecret: 'my-secret',
            tokenPublicKeyFile: '/tmp/pub.pem',
            nodePort: '51822',
            nodeAgentPort: '3443',
            maxPeers: '300',
            out: 'infra/systemd/node/.env.us-dal-03',
            force: true,
        });

        expect(parseCliArgs(['-h']).help).toBe(true);
        expect(parseCliArgs(['-y']).force).toBe(true);
        expect(() => parseCliArgs(['--country'])).toThrow('Missing value for --country');
        expect(() => parseCliArgs(['--country='])).toThrow('Missing value for --country');
        expect(() => parseCliArgs(['--country', '--full'])).toThrow('Missing value for --country');
        expect(() => parseCliArgs(['--tier', 'enterprise'])).toThrow();
        expect(() => parseCliArgs(['--unknown-flag'])).toThrow();
    });
});
