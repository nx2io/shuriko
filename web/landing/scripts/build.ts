// SPDX-License-Identifier: AGPL-3.0-only
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const rootDir = join(import.meta.dir, '..');
const repoDir = join(rootDir, '..', '..');

export async function buildTailwindCss(options?: { minify?: boolean }) {
    const candidates = [
        join(rootDir, 'node_modules', '@tailwindcss', 'cli', 'dist', 'index.mjs'),
        join(repoDir, 'node_modules', '@tailwindcss', 'cli', 'dist', 'index.mjs'),
    ];

    let tailwindBin: string | null = null;
    for (const candidate of candidates) {
        if (await Bun.file(candidate).exists()) {
            tailwindBin = candidate;
            break;
        }
    }

    if (!tailwindBin) {
        throw new Error('Tailwind CLI not found. Run `bun install` from the repository root.');
    }

    const inputCss = join(rootDir, 'src', 'styles', 'main.css');
    const outputCss = join(rootDir, 'public', 'styles.css');
    const shouldMinify = options?.minify ?? process.env.NODE_ENV === 'production';

    const args = [process.execPath, tailwindBin, '-i', inputCss, '-o', outputCss];
    if (shouldMinify) {
        args.push('--minify');
    }

    const result = Bun.spawnSync(args, {
        cwd: rootDir,
        stdout: 'inherit',
        stderr: 'inherit',
    });

    if (result.exitCode !== 0) {
        throw new Error(`Tailwind CSS build exited with code ${result.exitCode}`);
    }
}

function errorReportingDefines(): Record<string, string> {
    return {
        'process.env.INSTATUS_DSN': JSON.stringify(process.env.INSTATUS_DSN?.trim() ?? ''),
        'process.env.INSTATUS_RELEASE': JSON.stringify(process.env.INSTATUS_RELEASE?.trim() ?? ''),
    };
}

export async function buildClientBundle(options?: { dev?: boolean }) {
    const isDev = options?.dev ?? false;
    const distDir = join(rootDir, 'public', 'dist');
    await rm(distDir, { recursive: true, force: true });
    await mkdir(distDir, { recursive: true });

    const clientResult = await Bun.build({
        entrypoints: [join(rootDir, 'src', 'client.tsx')],
        outdir: distDir,
        entryNaming: 'client.js',
        splitting: false,
        target: 'browser',
        format: 'esm',
        minify: !isDev,
        sourcemap: isDev ? 'inline' : 'none',
        tsconfig: join(rootDir, 'tsconfig.json'),
        define: errorReportingDefines(),
    });

    if (!clientResult.success) {
        const messages = clientResult.logs.map((log) => log.message).join('\n');
        throw new Error(`Client hydration bundle failed:\n${messages}`);
    }

    const checkoutResult = await Bun.build({
        entrypoints: [join(rootDir, 'src', 'checkout.tsx')],
        outdir: distDir,
        entryNaming: 'checkout.js',
        splitting: false,
        target: 'browser',
        format: 'esm',
        minify: !isDev,
        sourcemap: isDev ? 'inline' : 'none',
        tsconfig: join(rootDir, 'tsconfig.json'),
        define: errorReportingDefines(),
    });

    if (!checkoutResult.success) {
        const messages = checkoutResult.logs.map((log) => log.message).join('\n');
        throw new Error(`Checkout hydration bundle failed:\n${messages}`);
    }

    // Keep `/client.js` backwards-compatible as a tiny re-export shim to `/dist/client.js`
    await Bun.write(join(rootDir, 'public', 'client.js'), "import './dist/client.js';\n");
}

if (import.meta.main) {
    const mode = process.argv[2] || 'all';
    const isDev = process.argv.includes('--dev');
    if (mode === 'css' || mode === 'all') {
        await buildTailwindCss({ minify: !isDev });
    }
    if (mode === 'client' || mode === 'all') {
        await buildClientBundle({ dev: isDev });
    }
}
