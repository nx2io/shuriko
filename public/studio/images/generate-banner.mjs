#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Shuriko VPN — Code-Driven 3:1 4K Banner Generator
 *
 * Uses official Shuriko brand tokens (`../tokens.mjs`), bundled `Space Grotesk`
 * and `Plus Jakarta Sans` TTF fonts, the exact `public/logos/symbol-*.svg` mark,
 * and a flat zero-glow geometric pattern (`asanoha` or `seigaiha`).
 *
 * Usage:
 *   bun public/studio/images/generate-banner.mjs
 *   bun public/studio/images/generate-banner.mjs --theme light --pattern seigaiha
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import {
    asanohaPatternDef,
    COLORS,
    FONT_FILES,
    FONTS,
    loadLogoSvg,
    MARKETING_DIR,
    REPO_ROOT,
    seigaihaPatternDef,
} from '../tokens.mjs';

const requireFromWaitlist = createRequire(join(REPO_ROOT, 'web', 'waitlist', 'package.json'));
const { Resvg } = requireFromWaitlist('@resvg/resvg-js');

const WIDTH = 3840;
const HEIGHT = 1280;

function parseArgs(argv) {
    const opts = {
        theme: 'dark',
        pattern: 'asanoha',
        out: join(MARKETING_DIR, 'shuriko_banner_3x1_4k.png'),
    };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--theme' && argv[i + 1]) opts.theme = argv[++i];
        if (arg === '--pattern' && argv[i + 1]) opts.pattern = argv[++i];
        if (arg === '--out' && argv[i + 1]) opts.out = argv[++i];
    }
    return opts;
}

async function renderBannerSvg({ theme, pattern }) {
    const palette = theme === 'light' ? COLORS.light : COLORS.dark;
    const logo = await loadLogoSvg('red');

    // Exact mathematical pattern background — strictly flat, zero glow or vignette
    const patternDef =
        pattern === 'seigaiha'
            ? seigaihaPatternDef('bg-pattern', palette.canvas, palette.patternLine, 72, 1.8)
            : asanohaPatternDef('bg-pattern', palette.patternLine, 148, 1.7);

    // Logo geometry: crisp 460px square centered vertically, left of the wordmark
    const logoSize = 460;
    const logoScale = logoSize / logo.viewBox.width;
    const logoX = 875;
    const logoY = (HEIGHT - logoSize) / 2;
    const logoTransform = `translate(${logoX.toFixed(2)}, ${logoY.toFixed(2)}) scale(${logoScale.toFixed(6)}) translate(${-logo.viewBox.x}, ${-logo.viewBox.y})`;

    // Typography lockup positioned cleanly to the right of the logo
    const textX = 1440;
    const titleY = 668;
    const subtitleY = 768;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
    <defs>
        ${patternDef}
    </defs>

    <!-- Flat Obsidian / Washi base (strictly zero glow) -->
    <rect width="${WIDTH}" height="${HEIGHT}" fill="${palette.canvas}" />
    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg-pattern)" />

    <!-- Official Shuriko Symbol (public/logos/symbol-red.svg) -->
    <g transform="${logoTransform}">
        ${logo.inner}
    </g>

    <!-- Brand Wordmark (Space Grotesk) -->
    <text
        x="${textX}"
        y="${titleY}"
        font-family="${FONTS.display}"
        font-size="224"
        letter-spacing="10"
    ><tspan font-weight="700" fill="${palette.textPrimary}">SHURIKO</tspan><tspan dx="32" font-weight="500" fill="${palette.crimson}">VPN</tspan></text>

    <!-- Tagline (Plus Jakarta Sans) -->
    <text
        x="${textX + 6}"
        y="${subtitleY}"
        font-family="${FONTS.sans}"
        font-size="56"
        font-weight="500"
        letter-spacing="1.2"
        fill="${palette.textSecondary}"
    >Unlinkable WireGuard&#xAE; VPN  &#xB7;  RFC 9474 Blind Signatures</text>
</svg>`;
}

const opts = parseArgs(process.argv.slice(2));
const svg = await renderBannerSvg(opts);

const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: WIDTH },
    font: {
        fontFiles: FONT_FILES,
        loadSystemFonts: false,
        defaultFontFamily: FONTS.sans,
    },
});

const png = resvg.render().asPng();
await mkdir(MARKETING_DIR, { recursive: true });
await writeFile(opts.out, png);
console.log(`Generated ${opts.out} (${WIDTH}x${HEIGHT}, ${Math.round(png.byteLength / 1024)} KB)`);
