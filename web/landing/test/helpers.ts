// SPDX-License-Identifier: AGPL-3.0-only
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildClientBundle, buildTailwindCss } from '../scripts/build.ts';
import {
    type CreateLandingServerOptions,
    createLandingServer,
    type LandingServerHandle,
    MemoryDeletionStore,
} from '../server.ts';

export const LANDING_ROOT = join(import.meta.dir, '..');
export const LANDING_PUBLIC_DIR = join(LANDING_ROOT, 'public');

export interface StartedTestServer {
    handle: LandingServerHandle;
    baseUrl: string;
    stop: () => Promise<void>;
}

export async function ensureLandingAssetsBuilt(): Promise<void> {
    if (
        !existsSync(join(LANDING_PUBLIC_DIR, 'styles.css')) ||
        !existsSync(join(LANDING_PUBLIC_DIR, 'dist', 'client.js'))
    ) {
        await buildTailwindCss({ minify: false });
        await buildClientBundle({ dev: false });
    }
}

export function startTestLandingServer(
    options: CreateLandingServerOptions = {},
): StartedTestServer {
    const handle = createLandingServer({
        port: 0,
        hostname: '127.0.0.1',
        dev: false,
        deletionStore: options.deletionStore ?? new MemoryDeletionStore(),
        releaseIndexUrl: null,
        statusPageUrl: null,
        ...options,
    });
    const baseUrl = `http://127.0.0.1:${handle.port}`;
    return {
        handle,
        baseUrl,
        stop: () => handle.stop(true),
    };
}

export async function withTestLandingServer<T>(
    options: CreateLandingServerOptions,
    run: (ctx: StartedTestServer) => Promise<T>,
): Promise<T> {
    const started = startTestLandingServer(options);
    try {
        return await run(started);
    } finally {
        await started.stop();
    }
}

export interface RecordedUpstreamCall {
    url: string;
    method: string;
    body: string;
}

export function createMockApiFetch(
    handler: (
        url: string,
        init: RequestInit | undefined,
        calls: RecordedUpstreamCall[],
    ) => Response | Promise<Response>,
): { fetch: typeof globalThis.fetch; calls: RecordedUpstreamCall[] } {
    const calls: RecordedUpstreamCall[] = [];
    const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        const body = typeof init?.body === 'string' ? init.body : '';
        calls.push({ url, method, body });
        return handler(url, init, calls);
    }) as typeof globalThis.fetch;
    return { fetch: fetchFn, calls };
}

export async function withTempDir<T>(
    prefix: string,
    run: (dir: string) => Promise<T> | T,
): Promise<T> {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    try {
        return await run(dir);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}
