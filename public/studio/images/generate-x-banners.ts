#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Shuriko VPN — X (Twitter) 3:1 Header Banner Generator
 *
 * Renders sibling header banners on the flat Washi seigaiha background
 * `public/marketing/shuriko_seigaiha_light_16x9.png`, mirroring the scale
 * and hierarchy of the 4K GitHub banner.
 *
 *   brand    → SHURIKO VPN · tagline · shuriko.cc
 *   personal → Abdullah Alagi · @nx_2io · shuriko.cc
 *
 * Layout is authored at 1500 × 500 CSS px (X's upload spec) and rasterised
 * once at the 4K master scale (device scale 2.56 → 3840 × 1280), so every
 * size variant is a clean Lanczos downscale of a single crisp render.
 *
 * Styles:
 *   editorial (default) — crimson mark + wordmark lockup on the left rail
 *   dark                — reversed lockup inside an obsidian panel, right half
 *   center              — centred stack (mark / wordmark / tagline / url)
 *
 * Output (`public/marketing/`):
 *   shuriko_x_banner_brand_1500x500.png      ← X upload
 *   shuriko_x_banner_brand_3000x1000.png     ← 2x
 *   shuriko_x_banner_brand_3840x1280.png     ← 4K master
 *   shuriko_x_banner_personal_*.png          ← same three sizes
 *
 * Usage:
 *   bun public/studio/images/generate-x-banners.ts
 *   bun public/studio/images/generate-x-banners.ts --style dark
 *   bun public/studio/images/generate-x-banners.ts --style center --only brand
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
const BACKGROUND_FILE = join(MARKETING_DIR, 'shuriko_seigaiha_light_16x9.png');

/** Authoring space — X's recommended header size. */
const DESIGN_WIDTH = 1500;
const DESIGN_HEIGHT = 500;
/** 4K master width; the browser rasterises at 3840 / 1500 = 2.56x. */
const MASTER_WIDTH = 3840;
const MASTER_HEIGHT = 1280;
const MASTER_SCALE = MASTER_WIDTH / DESIGN_WIDTH;

const LIGHT = COLORS.light;
const DARK = COLORS.dark;

type BannerStyle = 'editorial' | 'dark' | 'center';

interface BannerContent {
    /** File stem in `public/marketing/`. */
    slug: string;
    /** Left edge of the mark (the wordmark follows the 56 px gap). */
    lockupLeft: number;
    /** Wordmark size — tuned so X's mobile crop never cuts a letter. */
    titleSize: number;
    /** Title line: already-split <span> markup. */
    title: string;
    /** Support line under the title. */
    tagline: string;
}

const BRAND: BannerContent = {
    slug: 'brand',
    lockupLeft: 344,
    titleSize: 104,
    title: '<span>SHURIKO</span><span class="accent">VPN</span>',
    tagline: 'Unlinkable WireGuard® VPN &#xB7; RFC 9474 Blind Signatures',
};

const PERSONAL: BannerContent = {
    slug: 'personal',
    lockupLeft: 450,
    titleSize: 96,
    title: '<span>Abdullah</span><span class="accent">Alagi</span>',
    tagline: '<span class="handle">@nx_2io</span> &#xB7; Building Shuriko VPN',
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
    style: BannerStyle;
    urlStyle: 'chip' | 'text';
    only: 'all' | 'brand' | 'personal';
    preview: boolean;
} {
    const opts = {
        style: 'editorial' as BannerStyle,
        urlStyle: 'text' as 'chip' | 'text',
        only: 'all' as 'all' | 'brand' | 'personal',
        preview: false,
    };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--style' && argv[i + 1]) opts.style = argv[++i] as BannerStyle;
        if (arg === '--url-style' && argv[i + 1]) opts.urlStyle = argv[++i] as 'chip' | 'text';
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
 * Three interchangeable compositions. All keep the wordmark inside the
 * central band so the banner still reads on X's mobile centre-crop.
 */
function bannerHtml(
    content: BannerContent,
    logo: LogoSvgData,
    style: BannerStyle,
    urlStyle: 'chip' | 'text',
): string {
    const backgroundUrl = pathToFileURL(BACKGROUND_FILE).href;
    const urlMarkup = urlStyle === 'chip' ? '<div class="url">shuriko.cc</div>' : '<div class="url plain">shuriko.cc</div>';
    const markSize = style === 'center' ? 150 : style === 'dark' ? 126 : 190;

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
${fontFaceCss()}
* {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    -webkit-font-smoothing: antialiased;
}
html, body {
    width: ${DESIGN_WIDTH}px;
    height: ${DESIGN_HEIGHT}px;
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
    width: ${DESIGN_WIDTH}px;
    height: ${DESIGN_HEIGHT}px;
}
.panel {
    display: none;
}
.mark {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
}
.mark svg {
    display: block;
}
.copy {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
}
.title {
    font-family: '${FONTS.display}', sans-serif;
    font-weight: 700;
    line-height: 1;
    letter-spacing: 0.005em;
    color: ${LIGHT.textPrimary};
    display: flex;
    align-items: baseline;
    gap: 26px;
    white-space: nowrap;
}
.title .accent {
    font-weight: 500;
    color: ${LIGHT.crimson};
}
.tagline {
    font-family: '${FONTS.sans}', sans-serif;
    font-weight: 500;
    letter-spacing: 0.01em;
    line-height: 1.3;
    color: ${LIGHT.textSecondary};
    white-space: nowrap;
}
.tagline .handle {
    font-weight: 700;
    color: ${LIGHT.textPrimary};
}
.url {
    display: inline-flex;
    align-items: center;
    height: 46px;
    padding: 0 24px;
    border-radius: 999px;
    border: 2px solid ${LIGHT.crimson};
    background: transparent;
    color: ${LIGHT.crimson};
    font-family: '${FONTS.display}', sans-serif;
    font-size: 23px;
    font-weight: 700;
    letter-spacing: 0.02em;
    white-space: nowrap;
}
.url.plain {
    height: auto;
    padding: 0;
    border: none;
    font-size: 24px;
}

/* ---------- editorial: left-rail lockup ---------- */
.style-editorial .lockup {
    position: absolute;
    left: var(--lockup-left, 345px);
    top: 50%;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    gap: 56px;
}
.style-editorial .title {
    font-size: var(--title-size, 104px);
}
.style-editorial .tagline {
    font-size: 24px;
}

/* ---------- dark: reversed lockup on an obsidian panel ---------- */
.style-dark .panel {
    display: block;
    position: absolute;
    right: 0;
    top: 0;
    width: 800px;
    height: ${DESIGN_HEIGHT}px;
    background: ${DARK.canvas};
}
.style-dark .lockup {
    position: absolute;
    left: 760px;
    top: 50%;
    transform: translateY(-50%);
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 18px;
}
.style-dark .title {
    font-size: 80px;
    color: ${DARK.textPrimary};
}
.style-dark .title .accent {
    color: ${DARK.crimsonBright};
}
.style-dark .tagline {
    font-size: 24px;
    color: ${DARK.textSecondary};
}
.style-dark .tagline .handle {
    color: ${DARK.textPrimary};
}
.style-dark .url {
    border-color: ${DARK.crimsonBright};
    color: ${DARK.crimsonBright};
}
.style-dark .url.plain {
    font-size: 24px;
}

/* ---------- center: centred stack ---------- */
.style-center .lockup {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 22px;
}
.style-center .copy {
    align-items: center;
}
.style-center .title {
    font-size: 88px;
}
.style-center .tagline {
    font-size: 26px;
}
</style>
</head>
<body>
<div class="stage style-${style}" style="--lockup-left: ${content.lockupLeft}px; --title-size: ${content.titleSize}px">
    <div class="panel"></div>
    <div class="lockup">
        <div class="mark">${inlineLogo(logo, markSize)}</div>
        <div class="copy">
            <div class="title">${content.title}</div>
            <div class="tagline">${content.tagline}</div>
            ${urlMarkup}
        </div>
    </div>
</div>
</body>
</html>`;
}

/** Screenshots the HTML at the 4K master scale and flattens it to opaque RGB. */
async function renderMaster(html: string, outPath: string, workDir: string, name: string): Promise<void> {
    const htmlPath = join(workDir, `${name}.html`);
    const rawPath = join(workDir, `${name}.raw.png`);
    await writeFile(htmlPath, html, 'utf8');

    await execFileAsync(CHROMIUM_BIN, [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--hide-scrollbars',
        '--force-device-scale-factor=${MASTER_SCALE}',
        `--window-size=${DESIGN_WIDTH},${DESIGN_HEIGHT}`,
        '--virtual-time-budget=3000',
        `--screenshot=${rawPath}`,
        pathToFileURL(htmlPath).href,
    ]);

    await execFileAsync('magick', [
        rawPath,
        '-crop',
        `${MASTER_WIDTH}x${MASTER_HEIGHT}+0+0`,
        '+repage',
        '-background',
        LIGHT.canvas,
        '-alpha',
        'remove',
        '-alpha',
        'off',
        '-strip',
        `PNG24:${outPath}`,
    ]);
}

/** Lanczos downscale of the master into one published size. */
async function renderVariant(masterPath: string, outPath: string, width: number, height: number): Promise<void> {
    await execFileAsync('magick', [
        masterPath,
        '-filter',
        'Lanczos',
        '-resize',
        `${width}x${height}!`,
        '-strip',
        `PNG24:${outPath}`,
    ]);
}

async function main(): Promise<void> {
    const opts = parseArgs(process.argv.slice(2));
    await mkdir(MARKETING_DIR, { recursive: true });
    const workDir = await mkdtemp(join(tmpdir(), 'shuriko-x-banners-'));

    try {
        const logo =
            opts.style === 'dark'
                ? await loadLogoSvg('white')
                : await loadLogoSvg('red');
        const contents = [BRAND, PERSONAL].filter((c) => opts.only === 'all' || c.slug === opts.only);

        for (const content of contents) {
            const masterPath = join(workDir, `${content.slug}.master.png`);
            await renderMaster(
                bannerHtml(content, logo, opts.style, opts.urlStyle),
                masterPath,
                workDir,
                content.slug,
            );

            const targets = opts.preview
                ? [{ suffix: `style-${opts.style}_1500x500`, width: 1500, height: 500 }]
                : VARIANTS;

            for (const variant of targets) {
                const outPath = join(
                    MARKETING_DIR,
                    opts.preview
                        ? `shuriko_x_banner_${content.slug}_${variant.suffix}.png`
                        : `shuriko_x_banner_${content.slug}_${variant.suffix}.png`,
                );
                await renderVariant(masterPath, outPath, variant.width, variant.height);
                console.log(`Generated ${outPath} (${variant.width}x${variant.height})`);
            }
        }
    } finally {
        await rm(workDir, { recursive: true, force: true });
    }
}

await main();
