// SPDX-License-Identifier: AGPL-3.0-only
import { watch } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildClientBundle, buildTailwindCss } from './scripts/build.ts';
import { createLandingServer } from './server.ts';

const srcDir = fileURLToPath(new URL('./src', import.meta.url));

function readFlag(args: string[], name: string): string | undefined {
    const prefix = `--${name}=`;
    for (let index = 0; index < args.length; index += 1) {
        const arg = args[index];
        if (arg === `--${name}`) return args[index + 1];
        if (arg.startsWith(prefix)) return arg.slice(prefix.length);
    }
    return undefined;
}

function describeUrls(port: number, hostname: string): string[] {
    if (hostname !== '0.0.0.0' && hostname !== '::') {
        return [`http://${hostname}:${port}`];
    }
    const urls = [`http://127.0.0.1:${port}`];
    for (const addresses of Object.values(networkInterfaces())) {
        for (const address of addresses ?? []) {
            if (address.family === 'IPv4' && !address.internal) {
                urls.push(`http://${address.address}:${port}`);
            }
        }
    }
    return urls;
}

const port = Number(readFlag(process.argv, 'port') ?? process.env.PORT ?? 4100);
const hostname = readFlag(process.argv, 'host') ?? process.env.HOST ?? '0.0.0.0';

await buildTailwindCss({ minify: false });
await buildClientBundle({ dev: true });

const handle = createLandingServer({
    port,
    hostname,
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

const urls = describeUrls(handle.port, hostname);
console.log(`[Shuriko Landing] Live Bun SSR dev server at ${urls[0]}`);
for (const url of urls.slice(1)) {
    console.log(`[Shuriko Landing] On your network: ${url}`);
}
