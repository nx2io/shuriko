// SPDX-License-Identifier: AGPL-3.0-only
import { EXIT_NODES } from './data/landingData.ts';

export const STATUS_PAGE_URL = 'https://status.shuriko.cc';

export type ServiceHealth = 'operational' | 'maintenance' | 'issues' | 'down' | 'unknown';
export type OverallHealth = Exclude<ServiceHealth, 'down'>;

export interface ServiceStatusView {
    pageUrl: string;
    overall: OverallHealth;
    /** Keyed like `ExitNode.country`. Countries the status page does not list are absent. */
    locations: Record<string, ServiceHealth>;
}

export const UNKNOWN_SERVICE_STATUS: ServiceStatusView = {
    pageUrl: STATUS_PAGE_URL,
    overall: 'unknown',
    locations: {},
};

export const OVERALL_HEALTH_LABELS: Record<OverallHealth, string> = {
    operational: 'All systems operational',
    maintenance: 'Maintenance in progress',
    issues: 'Some systems have issues',
    unknown: 'Service status',
};

export const LOCATION_HEALTH_LABELS: Record<ServiceHealth, string> = {
    operational: 'Operational',
    maintenance: 'In maintenance',
    issues: 'Having issues',
    down: 'Down',
    unknown: 'Status not reported',
};

const SUMMARY_HEALTH = new Map<string, OverallHealth>([
    ['UP', 'operational'],
    ['HASISSUES', 'issues'],
    ['UNDERMAINTENANCE', 'maintenance'],
]);

const COMPONENT_HEALTH = new Map<string, ServiceHealth>([
    ['OPERATIONAL', 'operational'],
    ['UNDERMAINTENANCE', 'maintenance'],
    ['DEGRADEDPERFORMANCE', 'issues'],
    ['MINOROUTAGE', 'issues'],
    ['PARTIALOUTAGE', 'issues'],
    ['MAJOROUTAGE', 'down'],
]);

const EXIT_COUNTRIES = new Set(EXIT_NODES.map((node) => node.country));

function asRecord(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
}

/** Reads the page status from Instatus `summary.json`. */
export function parseOverallHealth(payload: unknown): OverallHealth {
    const status = asRecord(asRecord(payload)?.page)?.status;
    return (typeof status === 'string' ? SUMMARY_HEALTH.get(status) : undefined) ?? 'unknown';
}

/** Reads the components named "<Country> Nodes" from Instatus `v2/components.json`. */
export function parseLocationHealth(payload: unknown): Record<string, ServiceHealth> {
    const components = asRecord(payload)?.components;
    if (!Array.isArray(components)) return {};
    const locations: Record<string, ServiceHealth> = {};
    for (const item of components) {
        const component = asRecord(item);
        if (typeof component?.name !== 'string' || typeof component.status !== 'string') continue;
        const country = component.name.trim().replace(/ nodes?$/i, '');
        const health = COMPONENT_HEALTH.get(component.status);
        if (health && EXIT_COUNTRIES.has(country)) locations[country] = health;
    }
    return locations;
}

const FRESH_MS = 60_000;
const MAX_STALE_MS = 5 * 60_000;
const RETRY_MS = 30_000;
const TIMEOUT_MS = 1_500;

/**
 * Serves a recent answer while it refreshes in the background, and `fallback` once the answer
 * is older than `MAX_STALE_MS`. Callers wait only when there is nothing recent to show and the
 * last lookup did not fail, so an unreachable host cannot slow down every page.
 */
function createCachedLookup<T>(
    lookup: () => Promise<T>,
    fallback: T,
    now: () => number,
): () => Promise<T> {
    let value = fallback;
    let loadedAt = Number.NEGATIVE_INFINITY;
    let failedAt = Number.NEGATIVE_INFINITY;
    let inFlight: Promise<void> | null = null;

    const refresh = async (): Promise<void> => {
        try {
            value = await lookup();
            loadedAt = now();
        } catch {
            failedAt = now();
        }
    };

    return async () => {
        const age = now() - loadedAt;
        const isFailing = failedAt > loadedAt;
        if (age >= FRESH_MS && now() - failedAt >= RETRY_MS) {
            inFlight ??= refresh().finally(() => {
                inFlight = null;
            });
            if (age >= MAX_STALE_MS && !isFailing) await inFlight;
        }
        return now() - loadedAt < MAX_STALE_MS ? value : fallback;
    };
}

export interface ServiceStatusLoaderOptions {
    /** `null` turns live lookups off. Pages still link to the default status page. */
    pageUrl: string | null;
    fetch: typeof globalThis.fetch;
    now?: () => number;
}

/** Loads the public status page on the server so visitors never contact the status host. */
export function createServiceStatusLoader({
    pageUrl,
    fetch: fetchImpl,
    now = Date.now,
}: ServiceStatusLoaderOptions): () => Promise<ServiceStatusView> {
    if (!pageUrl) return async () => UNKNOWN_SERVICE_STATUS;

    const getJson = async (path: string): Promise<unknown> => {
        const response = await fetchImpl(`${pageUrl}${path}`, {
            headers: { accept: 'application/json' },
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) throw new Error(`Status page answered ${response.status}`);
        return response.json();
    };

    const loadOverall = createCachedLookup(
        async () => parseOverallHealth(await getJson('/summary.json')),
        UNKNOWN_SERVICE_STATUS.overall,
        now,
    );
    const loadLocations = createCachedLookup(
        async () => parseLocationHealth(await getJson('/v2/components.json')),
        UNKNOWN_SERVICE_STATUS.locations,
        now,
    );

    return async () => {
        const [overall, locations] = await Promise.all([loadOverall(), loadLocations()]);
        return { pageUrl, overall, locations };
    };
}
