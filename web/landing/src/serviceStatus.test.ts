// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import {
    createServiceStatusLoader,
    parseLocationHealth,
    parseOverallHealth,
    STATUS_PAGE_URL,
    UNKNOWN_SERVICE_STATUS,
} from './serviceStatus.ts';

const SUMMARY_UP = { page: { name: 'Shuriko', url: STATUS_PAGE_URL, status: 'UP' } };
const COMPONENTS = {
    components: [
        { name: 'Website', status: 'OPERATIONAL', group: null },
        { name: 'Germany Nodes', status: 'OPERATIONAL', group: { name: 'Location' } },
        { name: 'Hong Kong Nodes', status: 'PARTIALOUTAGE', group: { name: 'Location' } },
        { name: 'Japan Nodes', status: 'MAJOROUTAGE', group: { name: 'Location' } },
        { name: 'Brazil Nodes', status: 'UNDERMAINTENANCE', group: { name: 'Location' } },
        { name: 'Canada Nodes', status: 'SOMETHINGNEW', group: { name: 'Location' } },
        { name: 'Atlantis Nodes', status: 'OPERATIONAL', group: { name: 'Location' } },
        { name: 'Location', status: 'OPERATIONAL', group: null },
    ],
};

function createClock() {
    let time = 0;
    return {
        now: () => time,
        advance: (ms: number) => {
            time += ms;
        },
    };
}

function createStatusHost() {
    const calls: string[] = [];
    const host = { online: true, componentsOnline: true, summary: SUMMARY_UP as unknown };
    const fetchFn = (async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        if (!host.online) throw new Error('offline');
        if (url.endsWith('/summary.json')) return Response.json(host.summary);
        if (!host.componentsOnline) return new Response('nope', { status: 500 });
        return Response.json(COMPONENTS);
    }) as typeof globalThis.fetch;
    return { host, calls, fetch: fetchFn };
}

describe('service status', () => {
    test('maps page statuses and treats anything else as unknown', () => {
        expect(parseOverallHealth(SUMMARY_UP)).toBe('operational');
        expect(parseOverallHealth({ page: { status: 'HASISSUES' } })).toBe('issues');
        expect(parseOverallHealth({ page: { status: 'UNDERMAINTENANCE' } })).toBe('maintenance');
        expect(parseOverallHealth({ page: { status: 'constructor' } })).toBe('unknown');
        expect(parseOverallHealth(null)).toBe('unknown');
        expect(parseOverallHealth([])).toBe('unknown');
    });

    test('keeps only exit countries with a known component status', () => {
        expect(parseLocationHealth(COMPONENTS)).toEqual({
            Germany: 'operational',
            'Hong Kong': 'issues',
            Japan: 'down',
            Brazil: 'maintenance',
        });
        expect(parseLocationHealth({ components: 'nope' })).toEqual({});
        expect(parseLocationHealth(undefined)).toEqual({});
    });

    test('shares one lookup between concurrent requests and serves it while fresh', async () => {
        const clock = createClock();
        const { calls, fetch } = createStatusHost();
        const load = createServiceStatusLoader({ pageUrl: STATUS_PAGE_URL, fetch, now: clock.now });

        const [first, second] = await Promise.all([load(), load()]);
        expect(first.overall).toBe('operational');
        expect(first.locations.Germany).toBe('operational');
        expect(second).toEqual(first);
        expect(calls).toEqual([
            `${STATUS_PAGE_URL}/summary.json`,
            `${STATUS_PAGE_URL}/v2/components.json`,
        ]);

        clock.advance(59_000);
        await load();
        expect(calls).toHaveLength(2);
    });

    test('serves the last answer while refreshing, then picks up the new one', async () => {
        const clock = createClock();
        const { host, fetch } = createStatusHost();
        const load = createServiceStatusLoader({ pageUrl: STATUS_PAGE_URL, fetch, now: clock.now });
        await load();

        host.summary = { page: { status: 'HASISSUES' } };
        clock.advance(61_000);
        expect((await load()).overall).toBe('operational');
        await Bun.sleep(0);
        expect((await load()).overall).toBe('issues');
    });

    test('stops claiming a status once the answer is too old, and backs off while offline', async () => {
        const clock = createClock();
        const { host, calls, fetch } = createStatusHost();
        const load = createServiceStatusLoader({ pageUrl: STATUS_PAGE_URL, fetch, now: clock.now });
        await load();

        host.online = false;
        clock.advance(4 * 60_000);
        expect((await load()).overall).toBe('operational');
        await Bun.sleep(0);
        clock.advance(2 * 60_000);
        expect(await load()).toEqual(UNKNOWN_SERVICE_STATUS);
        await Bun.sleep(0);

        const callsAfterFailure = calls.length;
        clock.advance(10_000);
        expect((await load()).overall).toBe('unknown');
        expect(calls).toHaveLength(callsAfterFailure);

        host.online = true;
        clock.advance(30_000);
        await load();
        await Bun.sleep(0);
        expect((await load()).overall).toBe('operational');
    });

    test('waits for an unreachable host once, then answers without waiting', async () => {
        const clock = createClock();
        const pending: (() => void)[] = [];
        const hangingFetch = (() =>
            new Promise((_, reject) => {
                pending.push(() => reject(new Error('timed out')));
            })) as unknown as typeof globalThis.fetch;
        const load = createServiceStatusLoader({
            pageUrl: STATUS_PAGE_URL,
            fetch: hangingFetch,
            now: clock.now,
        });

        const first = load();
        for (const timeOut of pending.splice(0)) timeOut();
        expect(await first).toEqual(UNKNOWN_SERVICE_STATUS);

        clock.advance(31_000);
        expect(await load()).toEqual(UNKNOWN_SERVICE_STATUS);
        expect(pending).toHaveLength(2);
    });

    test('keeps the overall status and retries soon when only the component list fails', async () => {
        const clock = createClock();
        const { host, fetch } = createStatusHost();
        host.componentsOnline = false;
        const load = createServiceStatusLoader({ pageUrl: STATUS_PAGE_URL, fetch, now: clock.now });
        expect(await load()).toEqual({
            pageUrl: STATUS_PAGE_URL,
            overall: 'operational',
            locations: {},
        });

        host.componentsOnline = true;
        clock.advance(31_000);
        await load();
        await Bun.sleep(0);
        expect((await load()).locations.Germany).toBe('operational');

        host.componentsOnline = false;
        clock.advance(61_000);
        await load();
        await Bun.sleep(0);
        expect((await load()).locations.Germany).toBe('operational');
    });

    test('makes no requests when live lookups are off', async () => {
        const { calls, fetch } = createStatusHost();
        const load = createServiceStatusLoader({ pageUrl: null, fetch });
        expect(await load()).toEqual(UNKNOWN_SERVICE_STATUS);
        expect(calls).toHaveLength(0);
    });
});
