#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Shuriko VPN — X (Twitter) 3:1 Header Banner Generator
 *
 *   brand    → full-bleed dark obsidian, asanoha pattern faded in from the top
 *              and bottom edges (app `WagaraMask.TOP_FADE`/`BOTTOM_FADE` pair),
 *              centred tagline + url (avatar already carries logo and name)
 *   personal → washi light background, editorial left-rail lockup
 *
 * Layout is authored at 1500 × 500 CSS px (X's upload spec) and rasterised
 * once at the 4K master scale (device scale 2.56 → 3840 × 1280), so every
 * size variant is a clean Lanczos downscale of a single crisp render.
 *
 * Output (`public/marketing/`):
 *   shuriko_x_banner_brand_1500x500.png      ← X upload
 *   shuriko_x_banner_brand_3000x1000.png     ← 2x
 *   shuriko_x_banner_brand_3840x1280.png     ← 4K master
 *   shuriko_x_banner_personal_*.png          ← same three sizes
 *
 * Usage:
 *   bun public/studio/images/generate-x-banners.ts
 *   bun public/studio/images/generate-x-banners.ts --only brand
 *   bun public/studio/images/generate-x-banners.ts --only personal
 *   bun public/studio/images/generate-x-banners.ts --preview
 */
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import {
    COLORS,
    FONTS,
    FONTS_DIR,
    type LogoSvgData,
    MARKETING_DIR,
    loadLogoSvg,
} from '@studio/tokens.mjs';

const execFileAsync = promisify(execFile);

const CHROMIUM_BIN = '/usr/bin/chromium';
const WASHI_BACKGROUND = join(MARKETING_DIR, 'shuriko_seigaiha_light_16x9.png');

/** Authoring space — X's recommended header size. */
const DESIGN_WIDTH = 1500;
const DESIGN_HEIGHT = 500;
/** 4K master width; the browser rasterises at 3840 / 1500 = 2.56x. */
const MASTER_WIDTH = 3840;
const MASTER_HEIGHT = 1280;
const MASTER_SCALE = MASTER_WIDTH / DESIGN_WIDTH;

const LIGHT = COLORS.light;
const DARK = COLORS.dark;

interface BannerContent {
    /** File stem in `public/marketing/`. */
    slug: 'brand' | 'personal';
    /** Support line under the title. */
    tagline: string;
}

const BRAND: BannerContent = {
    slug: 'brand',
    tagline: 'The exit server cannot know who you are.',
};

const PERSONAL: BannerContent = {
    slug: 'personal',
    tagline: '@nx_2io · Building Shuriko VPN',
};

interface SizeVariant {
    suffix: string;
    width: number;
    height: number;
}

const VARIANTS: SizeVariant[] = [
    { suffix: '1500x500', width: 1500, height: 500 },
    { suffix: '3000x1000', width: 3000, height: 1000 },
    { suffix: '3840x1280', width: 3840, height: 1280 },
];

function parseArgs(argv: string[]): {
    only: 'all' | 'brand' | 'personal';
    preview: boolean;
} {
    const opts = {
        only: 'all' as 'all' | 'brand' | 'personal',
        preview: false,
    };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--only' && argv[i + 1]) opts.only = argv[++i] as 'all' | 'brand' | 'personal';
        if (arg === '--preview') opts.preview = true;
    }
    return opts;
}

function fontFaceCss(): string {
    const face = (family: string, weight: number, filename: string): string => {
        const url = pathToFileURL(join(FONTS_DIR, filename)).href;
        return `@font-face {
            font-family: '${family}';
            font-style: normal;
            font-weight: ${weight};
            src: url('${url}') format('truetype');
        }`;
    };
    return [
        face('Space Grotesk', 400, 'space_grotesk.ttf'),
        face('Space Grotesk', 500, 'space_grotesk_medium.ttf'),
        face('Space Grotesk', 600, 'space_grotesk_semibold.ttf'),
        face('Space Grotesk', 700, 'space_grotesk_bold.ttf'),
        face('Plus Jakarta Sans', 400, 'plus_jakarta_sans.ttf'),
        face('Plus Jakarta Sans', 500, 'plus_jakarta_sans_medium.ttf'),
        face('Plus Jakarta Sans', 600, 'plus_jakarta_sans_semibold.ttf'),
        face('Plus Jakarta Sans', 700, 'plus_jakarta_sans_bold.ttf'),
    ].join('\n');
}

function inlineLogo(logo: LogoSvgData, sizePx: number): string {
    const { x, y, width, height } = logo.viewBox;
    return `<svg width="${sizePx}" height="${sizePx}" viewBox="${x} ${y} ${width} ${height}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${logo.inner}</svg>`;
}

/**
 * Seigaiha (overlapping wave arc) SVG pattern for the brand banner,
 * masked with the app's TOP_FADE + BOTTOM_FADE treatment: full presence in
 * the top and bottom 20% strips, quadratically faded to nothing in the centre.
 */
function seigaihaPatternSvg(
    waveRadius: number,
    strokeColor: string,
    canvasWidth: number,
    canvasHeight: number,
): string {
    const r = waveRadius;
    const colStep = r * 2;
    const rowStep = r * 0.55;
    // Build all arc paths as a single tiled <path> inside the pattern cell
    // Each cell is colStep × rowStep; arcs are drawn at (r, r) relative to the cell origin
    const ringRatios = [1.0, 0.74, 0.48, 0.24];
    const arcs = ringRatios.map((ratio) => {
        const cr = r * ratio;
        // arc from ~195° sweep 150° — same params as the Compose implementation
        const startDeg = 195;
        const sweepDeg = 150;
        const startRad = (startDeg * Math.PI) / 180;
        const endRad = ((startDeg + sweepDeg) * Math.PI) / 180;
        const x1 = r + cr * Math.cos(startRad);
        const y1 = r + cr * Math.sin(startRad);
        const x2 = r + cr * Math.cos(endRad);
        const y2 = r + cr * Math.sin(endRad);
        return `M${x1.toFixed(2)} ${y1.toFixed(2)} A${cr.toFixed(2)} ${cr.toFixed(2)} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
    }).join(' ');

    // Fade: fully opaque in the outer 20% (0–0.20, 0.80–1.0), zero in the centre band
    return `<defs>
        <pattern id="sg" width="${colStep.toFixed(1)}" height="${rowStep.toFixed(1)}" patternUnits="userSpaceOnUse">
            <path d="${arcs}" fill="none" stroke="${strokeColor}" stroke-width="1.8" stroke-linecap="round" />
        </pattern>
        <linearGradient id="edgeFade" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0"    stop-color="#fff" stop-opacity="1" />
            <stop offset="0.20" stop-color="#fff" stop-opacity="0" />
            <stop offset="0.80" stop-color="#fff" stop-opacity="0" />
            <stop offset="1"    stop-color="#fff" stop-opacity="1" />
        </linearGradient>
        <mask id="edgeMask" maskUnits="userSpaceOnUse" x="0" y="0" width="${canvasWidth}" height="${canvasHeight}">
            <rect x="0" y="0" width="${canvasWidth}" height="${canvasHeight}" fill="url(#edgeFade)" />
        </mask>
    </defs>
    <rect width="${canvasWidth}" height="${canvasHeight}" fill="url(#sg)" mask="url(#edgeMask)" />`;
}

/**
 * Brand banner: pure atmosphere — seigaiha pattern fading in from top/bottom 20%
 * edges + tagline in the lower third + url. No logo or wordmark (avatar carries both).
 * Authored at 3840×1280 master (MASTER_SCALE=2.56).
 */
function brandBannerHtml(content: BannerContent, _logo: LogoSvgData): string {
    const S = MASTER_SCALE; // 2.56

    // Wave radius 32px design-space → tighter than the asanoha, matches app tile sizes
    const pattern = seigaihaPatternSvg(
        Math.round(32 * S),
        DARK.patternLine,
        MASTER_WIDTH,
        MASTER_HEIGHT,
    );

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
${fontFaceCss()}
* { box-sizing: border-box; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
html, body {
    width: ${MASTER_WIDTH}px;
    height: ${MASTER_HEIGHT}px;
    overflow: hidden;
    background: ${DARK.canvas};
    font-family: '${FONTS.sans}', sans-serif;
}
.stage {
    position: relative;
    width: ${MASTER_WIDTH}px;
    height: ${MASTER_HEIGHT}px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    padding-bottom: ${Math.round(110 * S)}px;
    gap: ${Math.round(22 * S)}px;
}
.bg { position: absolute; inset: 0; pointer-events: none; }
.tagline {
    position: relative;
    z-index: 1;
    font-family: '${FONTS.display}', sans-serif;
    font-weight: 700;
    font-size: ${Math.round(52 * S)}px;
    letter-spacing: 0.01em;
    color: ${DARK.textPrimary};
    white-space: nowrap;
}
.url {
    position: relative;
    z-index: 1;
    font-family: '${FONTS.display}', sans-serif;
    font-weight: 600;
    font-size: ${Math.round(22 * S)}px;
    letter-spacing: 0.12em;
    color: ${DARK.crimsonBright};
    text-transform: lowercase;
}
</style>
</head>
<body>
<div class="stage">
    <svg class="bg" width="${MASTER_WIDTH}" height="${MASTER_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
        ${pattern}
    </svg>
    <div class="tagline">${content.tagline}</div>
    <div class="url">shuriko.cc</div>
</div>
</body>
</html>`;
}

function personalBannerHtml(content: BannerContent, logo: LogoSvgData): string {
    const backgroundUrl = pathToFileURL(WASHI_BACKGROUND).href;
    const S = MASTER_SCALE;
    const logoSvg = inlineLogo(logo, Math.round(190 * S));
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
${fontFaceCss()}
* { box-sizing: border-box; margin: 0; padding: 0; -webkit-font-smoothing: antialiased; }
html, body {
    width: ${MASTER_WIDTH}px;
    height: ${MASTER_HEIGHT}px;
    overflow: hidden;
    background-color: ${LIGHT.canvas};
    background-image: url('${backgroundUrl}');
    background-size: cover;
    background-position: center;
    background-repeat: no-repeat;
    font-family: '${FONTS.sans}', sans-serif;
    color: ${LIGHT.textPrimary};
}
.stage {
    position: relative;
    width: ${MASTER_WIDTH}px;
    height: ${MASTER_HEIGHT}px;
}
.lockup {
    position: absolute;
    left: ${Math.round(450 * S)}px;
    top: 50%;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    gap: ${Math.round(56 * S)}px;
}
.mark { flex: none; display: flex; align-items: center; justify-content: center; }
.mark svg { display: block; }
.copy { display: flex; flex-direction: column; align-items: flex-start; gap: ${Math.round(16 * S)}px; }
.title {
    font-family: '${FONTS.display}', sans-serif;
    font-weight: 700;
    font-size: ${Math.round(96 * S)}px;
    line-height: 1;
    letter-spacing: 0.005em;
    color: ${LIGHT.textPrimary};
    display: flex;
    align-items: baseline;
    gap: ${Math.round(26 * S)}px;
    white-space: nowrap;
}
.title .accent { font-weight: 500; color: ${LIGHT.crimson}; }
.tagline {
    font-family: '${FONTS.sans}', sans-serif;
    font-weight: 500;
    font-size: ${Math.round(24 * S)}px;
    letter-spacing: 0.01em;
    color: ${LIGHT.textSecondary};
    white-space: nowrap;
}
.tagline .handle { font-weight: 700; color: ${LIGHT.textPrimary}; }
.url {
    font-family: '${FONTS.display}', sans-serif;
    font-weight: 700;
    font-size: ${Math.round(22 * S)}px;
    letter-spacing: 0.03em;
    color: ${LIGHT.crimson};
}
</style>
</head>
<body>
<div class="stage">
    <div class="lockup">
        <div class="mark">${logoSvg}</div>
        <div class="copy">
            <div class="title"><span>Abdullah</span><span class="accent">Alagi</span></div>
            <div class="tagline"><span class="handle">@nx_2io</span> · Building Shuriko VPN</div>
            <div class="url">shuriko.cc</div>
        </div>
    </div>
</div>
</body>
</html>`;
}

/** Screenshots the HTML at the 4K master scale and flattens it to opaque RGB. */
async function renderMaster(
    html: string,
    outPath: string,
    workDir: string,
    name: string,
    bgColor: string,
): Promise<void> {
    const htmlPath = join(workDir, `${name}.html`);
    const rawPath = join(workDir, `${name}.raw.png`);
    await writeFile(htmlPath, html, 'utf8');

    await execFileAsync(CHROMIUM_BIN, [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--hide-scrollbars',
        `--window-size=${MASTER_WIDTH},${MASTER_HEIGHT}`,
        '--virtual-time-budget=3000',
        `--screenshot=${rawPath}`,
        pathToFileURL(htmlPath).href,
    ]);

    await execFileAsync('magick', [
        rawPath,
        '-background', bgColor,
        '-alpha', 'remove',
        '-alpha', 'off',
        '-strip',
        `PNG24:${outPath}`,
    ]);
}

/** Lanczos downscale of the master into one published size. */
async function renderVariant(masterPath: string, outPath: string, width: number, height: number): Promise<void> {
    await execFileAsync('magick', [
        masterPath,
        '-filter', 'Lanczos',
        '-resize', `${width}x${height}!`,
        '-strip',
        `PNG24:${outPath}`,
    ]);
}

async function main(): Promise<void> {
    const opts = parseArgs(process.argv.slice(2));
    await mkdir(MARKETING_DIR, { recursive: true });
    const workDir = await mkdtemp(join(tmpdir(), 'shuriko-x-banners-'));

    try {
        const logoWhite = await loadLogoSvg('white');
        const logoRed   = await loadLogoSvg('red');

        const jobs: Array<{ content: BannerContent; html: string; bgColor: string }> = [];

        if (opts.only === 'all' || opts.only === 'brand') {
            jobs.push({ content: BRAND, html: brandBannerHtml(BRAND, logoWhite), bgColor: DARK.canvas });
        }
        if (opts.only === 'all' || opts.only === 'personal') {
            jobs.push({ content: PERSONAL, html: personalBannerHtml(PERSONAL, logoRed), bgColor: LIGHT.canvas });
        }

        for (const { content, html, bgColor } of jobs) {
            const masterPath = join(workDir, `${content.slug}.master.png`);
            await renderMaster(html, masterPath, workDir, content.slug, bgColor);

            const targets = opts.preview
                ? [{ suffix: '1500x500_preview', width: 1500, height: 500 }]
                : VARIANTS;

            for (const variant of targets) {
                const outPath = join(
                    MARKETING_DIR,
                    `shuriko_x_banner_${content.slug}_${variant.suffix}.png`,
                );
                await renderVariant(masterPath, outPath, variant.width, variant.height);
                console.log(`✓  ${outPath}  (${variant.width}×${variant.height})`);
            }
        }
    } finally {
        await rm(workDir, { recursive: true, force: true });
    }
}

await main();
