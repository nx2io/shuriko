// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { renderToReadableStream } from 'react-dom/server';
import type { LandingInitialState } from './data/landingData.ts';
import LandingApp from './LandingApp.tsx';

const DEV_RELOAD_SCRIPT = `<script>
(() => {
    const connect = () => {
        const stream = new EventSource('/__dev/reload');
        stream.onmessage = (event) => {
            if (event.data === 'reload') location.reload();
        };
        stream.onerror = () => {
            stream.close();
            const wait = () => {
                fetch('/healthz', { cache: 'no-store' })
                    .then((response) => {
                        if (response.ok) location.reload();
                        else setTimeout(wait, 250);
                    })
                    .catch(() => setTimeout(wait, 250));
            };
            setTimeout(wait, 250);
        };
    };
    connect();
})();
</script>`;

const PRE_PAINT_THEME_SCRIPT = `<script>
(() => {
    try {
        const saved = localStorage.getItem('shuriko_landing_theme');
        if (saved === 'light' || saved === 'dark') {
            document.documentElement.dataset.theme = saved;
            return;
        }
        const prefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
        document.documentElement.dataset.theme = prefersLight ? 'light' : 'dark';
    } catch {}
})();
</script>`;

function serializeInitialState(state: LandingInitialState): string {
    return JSON.stringify(state).replace(/</g, '\\u003c');
}

export async function renderLandingStream(options: {
    initialState: LandingInitialState;
    dev?: boolean;
}): Promise<ReadableStream<Uint8Array>> {
    const { initialState, dev = false } = options;
    const reactStream = await renderToReadableStream(<LandingApp initialState={initialState} />);

    const encoder = new TextEncoder();
    const headHtml = `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Shuriko VPN — Fast, Private WireGuard® VPN with Unlinkable Sessions</title>
<meta name="description" content="Private WireGuard® VPN with RAM-only servers, unlinkable blind-token privacy, and an ad-free 2 GB/month Free plan across Android, iOS, macOS, Windows, and Linux." />
<link rel="icon" type="image/svg+xml" href="/icons/symbol-red.svg" />
<link rel="preload" href="/fonts/space_grotesk_bold.ttf" as="font" type="font/ttf" crossorigin />
<link rel="preload" href="/fonts/plus_jakarta_sans.ttf" as="font" type="font/ttf" crossorigin />
<link rel="stylesheet" href="/styles.css" />
${PRE_PAINT_THEME_SCRIPT}
</head>
<body class="bg-canvas text-text-primary antialiased overflow-x-clip">
<div id="root">`;

    const tailHtml = `</div>
<script>window.__SHURIKO_INITIAL_STATE__=${serializeInitialState(initialState)};</script>
<script type="module" src="/dist/client.js"></script>
${dev ? DEV_RELOAD_SCRIPT : ''}
</body>
</html>`;

    return new ReadableStream<Uint8Array>({
        async start(controller) {
            const reader = reactStream.getReader();
            try {
                controller.enqueue(encoder.encode(headHtml));
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    if (value) controller.enqueue(value);
                }
                controller.enqueue(encoder.encode(tailHtml));
                controller.close();
            } catch (error) {
                controller.error(error);
            } finally {
                reader.releaseLock();
            }
        },
    });
}

export function renderNotFoundHtml(pathname: string): string {
    const safePath = pathname.replace(/[<>&"']/g, '');
    return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>404 — Shuriko VPN</title>
<link rel="icon" type="image/svg+xml" href="/icons/symbol-red.svg" />
<link rel="stylesheet" href="/styles.css" />
${PRE_PAINT_THEME_SCRIPT}
</head>
<body class="min-h-screen flex items-center justify-center bg-canvas text-text-primary font-sans" style="padding: var(--space-lg);">
<main class="max-w-md w-full bg-surface border border-border rounded-section text-center flex flex-col" style="padding: var(--space-xl); gap: var(--space-md);">
<div class="font-display text-xs font-bold tracking-[0.12em] uppercase text-crimson-text">404 · NOT FOUND</div>
<h1 class="font-display text-2xl font-bold m-0">Page not found</h1>
<p class="text-sm text-text-secondary m-0">No Shuriko VPN page matches <code class="font-mono">${safePath}</code>.</p>
<a href="/" class="btn-md w-full rounded-inner bg-crimson hover:bg-crimson-bright text-white font-display text-sm font-semibold no-underline transition-colors">Return Home</a>
</main>
</body>
</html>`;
}
