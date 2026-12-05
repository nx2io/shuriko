// SPDX-License-Identifier: AGPL-3.0-only
import { extname, join, resolve, sep } from 'node:path';
import { CLIENT_PLATFORMS, EXIT_NODES, INITIAL_LANDING_STATE } from './src/data/landingData.ts';
import { renderLandingStream, renderNotFoundHtml } from './src/render.tsx';

const publicDir = resolve(join(import.meta.dir, 'public'));

const MIME_TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.ttf': 'font/ttf',
    '.woff2': 'font/woff2',
    '.txt': 'text/plain; charset=utf-8',
};

function resolvePublicFile(rawPathname: string): string | null {
    if (rawPathname.includes('..') || rawPathname.includes('\\')) {
        return null;
    }
    let decoded: string;
    try {
        decoded = decodeURIComponent(rawPathname);
    } catch {
        return null;
    }
    if (decoded.includes('..') || decoded.includes('\\') || decoded.includes('\0')) {
        return null;
    }
    const rel = decoded.replace(/^\/+/, '');
    if (!rel) return null;
    const candidate = resolve(publicDir, rel);
    if (!candidate.startsWith(publicDir + sep)) {
        return null;
    }
    return candidate;
}

export interface LandingServerHandle {
    server: ReturnType<typeof Bun.serve>;
    port: number;
    notifyReload: () => void;
    stop: (closeActiveConnections?: boolean) => Promise<void>;
}

export function createLandingServer(options?: {
    port?: number;
    hostname?: string;
    dev?: boolean;
}): LandingServerHandle {
    const port = options?.port ?? Number(process.env.PORT || 4100);
    const hostname = options?.hostname ?? '0.0.0.0';
    const dev = options?.dev ?? false;

    const reloadClients = new Set<ReadableStreamDefaultController<Uint8Array>>();
    const encoder = new TextEncoder();

    const server = Bun.serve({
        port,
        hostname,
        async fetch(request) {
            const url = new URL(request.url);
            const { pathname } = url;

            if (request.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
                const stream = await renderLandingStream({
                    initialState: INITIAL_LANDING_STATE,
                    dev,
                });
                return new Response(stream, {
                    status: 200,
                    headers: {
                        'content-type': 'text/html; charset=utf-8',
                        'cache-control': 'no-cache',
                    },
                });
            }

            if (request.method === 'GET' && pathname === '/healthz') {
                return Response.json(
                    {
                        ok: true,
                        service: 'shuriko-landing',
                        runtime: 'bun',
                        bunVersion: Bun.version,
                        ssr: 'react-19',
                    },
                    {
                        headers: { 'cache-control': 'no-store' },
                    },
                );
            }

            if (request.method === 'GET' && pathname === '/api/status') {
                return Response.json(
                    {
                        protocol: INITIAL_LANDING_STATE.protocol,
                        freeAllowance: INITIAL_LANDING_STATE.freeAllowance,
                        nodes: EXIT_NODES.map((node) => ({
                            id: node.id,
                            country: node.country,
                            city: node.city,
                            freeTier: node.freeTier,
                            pingMs: node.pingMs,
                            load: node.load,
                        })),
                        platforms: CLIENT_PLATFORMS.map((platform) => platform.id),
                    },
                    {
                        headers: { 'cache-control': 'no-store' },
                    },
                );
            }

            if (dev && request.method === 'GET' && pathname === '/__dev/reload') {
                let clientController: ReadableStreamDefaultController<Uint8Array> | null = null;
                const sseStream = new ReadableStream<Uint8Array>({
                    start(controller) {
                        clientController = controller;
                        reloadClients.add(controller);
                        controller.enqueue(encoder.encode(': connected\n\n'));
                    },
                    cancel() {
                        if (clientController) {
                            reloadClients.delete(clientController);
                        }
                    },
                });
                return new Response(sseStream, {
                    headers: {
                        'content-type': 'text/event-stream; charset=utf-8',
                        'cache-control': 'no-cache',
                        connection: 'keep-alive',
                    },
                });
            }

            if (request.method === 'GET' || request.method === 'HEAD') {
                const assetPath = resolvePublicFile(pathname);
                if (assetPath) {
                    const file = Bun.file(assetPath);
                    if (await file.exists()) {
                        const ext = extname(assetPath).toLowerCase();
                        const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
                        const isImmutable =
                            ext === '.ttf' ||
                            ext === '.woff2' ||
                            pathname.startsWith('/dist/chunk-');
                        return new Response(request.method === 'HEAD' ? null : file, {
                            status: 200,
                            headers: {
                                'content-type': contentType,
                                'cache-control': dev
                                    ? 'no-store'
                                    : isImmutable
                                      ? 'public, max-age=31536000, immutable'
                                      : 'public, max-age=3600',
                            },
                        });
                    }
                }
            }

            return new Response(renderNotFoundHtml(pathname), {
                status: 404,
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': 'no-store',
                },
            });
        },
    });

    const notifyReload = () => {
        const payload = encoder.encode('data: reload\n\n');
        for (const controller of reloadClients) {
            try {
                controller.enqueue(payload);
            } catch {
                reloadClients.delete(controller);
            }
        }
    };

    return {
        server,
        port: server.port ?? port,
        notifyReload,
        stop: async (closeActiveConnections = false) => {
            for (const controller of reloadClients) {
                try {
                    controller.close();
                } catch {
                    // Ignore already closed SSE streams.
                }
            }
            reloadClients.clear();
            await server.stop(closeActiveConnections);
        },
    };
}

if (import.meta.main) {
    const handle = createLandingServer({
        port: Number(process.env.PORT || 4100),
        hostname: process.env.HOST || '0.0.0.0',
        dev: false,
    });
    console.log(`[Shuriko Landing] Bun SSR serving at http://127.0.0.1:${handle.port}`);
}
