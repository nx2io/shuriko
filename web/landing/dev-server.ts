// SPDX-License-Identifier: AGPL-3.0-only
import { watch } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildClientBundle, buildTailwindCss } from './scripts/build.ts';
import { createLandingServer } from './server.ts';

const srcDir = fileURLToPath(new URL('./src', import.meta.url));
const port = Number(process.env.PORT || 4100);

await buildTailwindCss({ minify: false });
await buildClientBundle({ dev: true });

const handle = createLandingServer({
    port,
    hostname: '0.0.0.0',
    dev: true,
});

let timer: ReturnType<typeof setTimeout> | undefined;
let building = false;
let queued = false;

async function rebuild() {
    if (building) {
        queued = true;
        return;
    }
    building = true;
    try {
        await buildTailwindCss({ minify: false });
        await buildClientBundle({ dev: true });
        handle.notifyReload();
    } catch (error) {
        console.error('[Shuriko Landing] Dev rebuild failed:', error);
    } finally {
        building = false;
        if (queued) {
            queued = false;
            await rebuild();
        }
    }
}

watch(srcDir, { recursive: true }, () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
        timer = undefined;
        void rebuild();
    }, 1000);
});

console.log(`[Shuriko Landing] Live Bun SSR dev server at http://127.0.0.1:${handle.port}`);
