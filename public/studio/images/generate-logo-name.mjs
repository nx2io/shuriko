#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Shuriko — Logo & Brand Name PNG generator.
 *
 * Outputs (transparent backgrounds, ready to drop into any layout):
 *   public/studio/images/logo.png            — official symbol mark (symbol-red.svg), 1024×1024
 *   public/studio/images/name.png            — "SHURIKO" wordmark (Space Grotesk Bold), 1600×480
 *   public/studio/images/logo-name-light.png — website-style lockup for light backgrounds, tight crop
 *   public/studio/images/logo-name-dark.png  — website-style lockup for dark backgrounds, tight crop
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { COLORS, FONT_FILES, FONTS, LOGOS_DIR, REPO_ROOT, loadLogoSvg } from '../tokens.mjs';

const requireFromLanding = createRequire(join(REPO_ROOT, 'web', 'landing', 'package.json'));
const { Resvg } = requireFromLanding('@resvg/resvg-js');

const OUT_DIR = dirname(fileURLToPath(import.meta.url));

function render(svg, width) {
    const resvg = new Resvg(svg, {
        fitTo: { mode: 'width', value: width },
        font: {
            fontFiles: FONT_FILES,
            loadSystemFonts: false,
            defaultFontFamily: FONTS.display,
        },
    });
    return resvg.render().asPng();
}

// 1) Logo — official Shuriko symbol, transparent background
const logoSvg = await readFile(join(LOGOS_DIR, 'symbol-red.svg'), 'utf8');
const logoPng = render(logoSvg, 1024);
await writeFile(join(OUT_DIR, 'logo.png'), logoPng);

// 2) Brand name — SHURIKO wordmark, transparent background
const NAME_W = 1600;
const NAME_H = 480;
const nameSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${NAME_W}" height="${NAME_H}" viewBox="0 0 ${NAME_W} ${NAME_H}">
    <text
        x="${NAME_W / 2}"
        y="334"
        text-anchor="middle"
        font-family="${FONTS.display}"
        font-size="272"
        font-weight="700"
        letter-spacing="14"
        fill="${COLORS.light.textPrimary}"
    >SHURIKO</text>
</svg>`;
const namePng = render(nameSvg, NAME_W);
await writeFile(join(OUT_DIR, 'name.png'), namePng);

// 3) Combined lockups — matches the website navbar: symbol + SHURIKO + VPN
// Tight crop: content itself occupies 1795×264 at (64, 64) in the layout space below.
const PAD = 64;
const SYMBOL_SIZE = 264;
const SYMBOL_GAP = 96;
const WORD_GAP = 72;
const NAME_SIZE = 240;
const VPN_SIZE = 168;
const BASELINE = 280;
const symbol = await loadLogoSvg('red');
const symbolX = PAD;
const nameX = symbolX + SYMBOL_SIZE + SYMBOL_GAP;
const vpnX = nameX + 1044 + WORD_GAP;
const CROP_X = 64;
const CROP_Y = 64;
const CROP_W = 1795;
const CROP_H = 264;

function renderLockup(nameColor, vpnColor) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CROP_W}" height="${CROP_H}" viewBox="${CROP_X} ${CROP_Y} ${CROP_W} ${CROP_H}">
        <svg x="${symbolX}" y="${PAD}" width="${SYMBOL_SIZE}" height="${SYMBOL_SIZE}" viewBox="${symbol.viewBox.x} ${symbol.viewBox.y} ${symbol.viewBox.width} ${symbol.viewBox.height}">
            ${symbol.inner}
        </svg>
        <text
            x="${nameX}"
            y="${BASELINE}"
            font-family="${FONTS.display}"
            font-size="${NAME_SIZE}"
            font-weight="700"
            letter-spacing="${NAME_SIZE * 0.04}"
            fill="${nameColor}"
        >SHURIKO</text>
        <text
            x="${vpnX}"
            y="${BASELINE}"
            font-family="${FONTS.display}"
            font-size="${VPN_SIZE}"
            font-weight="500"
            letter-spacing="${VPN_SIZE * 0.04}"
            fill="${vpnColor}"
        >VPN</text>
    </svg>`;
    return render(svg, CROP_W);
}

const lightLockup = renderLockup('#1c1917', '#b3261a');
await writeFile(join(OUT_DIR, 'logo-name-light.png'), lightLockup);
const darkLockup = renderLockup('#f4efe6', '#f06354');
await writeFile(join(OUT_DIR, 'logo-name-dark.png'), darkLockup);

console.log(`Generated ${join(OUT_DIR, 'logo.png')} (1024×1024, ${Math.round(logoPng.byteLength / 1024)} KB)`);
console.log(`Generated ${join(OUT_DIR, 'name.png')} (${NAME_W}×${NAME_H}, ${Math.round(namePng.byteLength / 1024)} KB)`);
console.log(`Generated ${join(OUT_DIR, 'logo-name-light.png')} (${CROP_W}×${CROP_H}, ${Math.round(lightLockup.byteLength / 1024)} KB)`);
console.log(`Generated ${join(OUT_DIR, 'logo-name-dark.png')} (${CROP_W}×${CROP_H}, ${Math.round(darkLockup.byteLength / 1024)} KB)`);
