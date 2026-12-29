import { chmodSync, cpSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { CLIENTS_DIR } from '../config';
import type { HostOs } from '../types';
import { runCommand } from './command';

const WINTUN_VERSION = '0.14.1';
const WINTUN_SHA256 = '07c256185d6ee3652e09fa55c0b673e2624b565e02c4b9091c79ca7d2f24ef51';

export function desktopHelperRelativePath(hostOs: HostOs): string {
    return join(hostOs, hostOs === 'windows' ? 'shuriko-helper.exe' : 'shuriko-helper');
}

/** Build and verify the privileged Go engine that Compose puts in each installer. */
export async function ensureDesktopEngine(hostOs: HostOs, dryRun = false): Promise<void> {
    const resourceRoot = join(CLIENTS_DIR, 'engine', 'build', 'app-resources');
    const helper = join(resourceRoot, desktopHelperRelativePath(hostOs));
    if (!dryRun && !Bun.which('go')) {
        throw new Error('Go is required to build the desktop engine helper (clients/engine/go.mod).');
    }
    if (!dryRun) mkdirSync(join(resourceRoot, hostOs), { recursive: true });
    runCommand(
        ['go', 'build', '-trimpath', '-ldflags=-s -w', '-o', helper, './cmd/shuriko-helper'],
        {
            cwd: join(CLIENTS_DIR, 'engine'),
            env: {
                CGO_ENABLED: '0',
                GOOS: hostOs === 'macos' ? 'darwin' : hostOs,
                GOARCH: process.arch === 'arm64' ? 'arm64' : 'amd64',
            },
            dryRun,
        },
    );
    if (!dryRun && (!existsSync(helper) || statSync(helper).size < 1_000_000)) {
        throw new Error(`Go engine helper was not built correctly: ${helper}`);
    }
    if (!dryRun && hostOs !== 'windows') chmodSync(helper, 0o755);
    if (hostOs === 'windows') await ensureWintun(resourceRoot, dryRun);
}

async function ensureWintun(resourceRoot: string, dryRun: boolean): Promise<void> {
    const destination = join(resourceRoot, 'windows');
    const dll = join(destination, 'wintun.dll');
    const license = join(destination, 'wintun-LICENSE.txt');
    if (dryRun || (existsSync(dll) && existsSync(license))) return;

    const cache = join(CLIENTS_DIR, 'engine', 'build', 'cache');
    mkdirSync(cache, { recursive: true });
    const archive = join(cache, `wintun-${WINTUN_VERSION}.zip`);
    if (!existsSync(archive)) {
        const response = await fetch(`https://www.wintun.net/builds/wintun-${WINTUN_VERSION}.zip`, {
            redirect: 'follow',
        });
        if (!response.ok) throw new Error(`Wintun download failed: HTTP ${response.status}`);
        writeFileSync(archive, new Uint8Array(await response.arrayBuffer()));
    }
    const actualHash = createHash('sha256').update(new Uint8Array(await Bun.file(archive).arrayBuffer())).digest('hex');
    if (actualHash !== WINTUN_SHA256) {
        throw new Error(`Wintun checksum mismatch: expected ${WINTUN_SHA256}, got ${actualHash}`);
    }
    const extracted = join(cache, `wintun-${WINTUN_VERSION}`);
    mkdirSync(extracted, { recursive: true });
    if (process.platform === 'win32') {
        runCommand([
            'powershell.exe', '-NoProfile', '-NonInteractive', '-Command',
            `Expand-Archive -LiteralPath '${archive.replaceAll("'", "''")}' -DestinationPath '${extracted.replaceAll("'", "''")}' -Force`,
        ]);
    } else {
        runCommand(['python3', '-m', 'zipfile', '-e', archive, extracted]);
    }
    const arch = process.arch === 'arm64' ? 'arm64' : 'amd64';
    const root = join(extracted, 'wintun');
    cpSync(join(root, 'bin', arch, 'wintun.dll'), dll);
    cpSync(join(root, 'LICENSE.txt'), license);
    if (!existsSync(dll) || !existsSync(license)) {
        throw new Error('Wintun DLL or redistribution license is missing after extraction.');
    }
}
