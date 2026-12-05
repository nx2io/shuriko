// SPDX-License-Identifier: AGPL-3.0-only
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const studioDir = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = join(studioDir, '..', '..');
export const PUBLIC_DIR = join(REPO_ROOT, 'public');
export const LOGOS_DIR = join(PUBLIC_DIR, 'logos');
export const MARKETING_DIR = join(PUBLIC_DIR, 'marketing');
export const FONTS_DIR = join(REPO_ROOT, 'web', 'waitlist', 'public', 'fonts');

export const FONT_FILES = [
    join(FONTS_DIR, 'space_grotesk.ttf'),
    join(FONTS_DIR, 'space_grotesk_medium.ttf'),
    join(FONTS_DIR, 'space_grotesk_semibold.ttf'),
    join(FONTS_DIR, 'space_grotesk_bold.ttf'),
    join(FONTS_DIR, 'plus_jakarta_sans.ttf'),
    join(FONTS_DIR, 'plus_jakarta_sans_medium.ttf'),
    join(FONTS_DIR, 'plus_jakarta_sans_semibold.ttf'),
    join(FONTS_DIR, 'plus_jakarta_sans_bold.ttf'),
];

export const FONTS = {
    display: 'Space Grotesk',
    sans: 'Plus Jakarta Sans',
};

export const COLORS = {
    dark: {
        canvas: '#0F1217',
        surface: '#13181D',
        patternLine: '#1E242D',
        crimson: '#D93829',
        crimsonLogo: '#CC392B',
        crimsonBright: '#FF4D3D',
        emerald: '#00E676',
        textPrimary: '#F0F4F8',
        textSecondary: '#8292A0',
        textMuted: '#52616E',
        border: '#232C35',
    },
    light: {
        canvas: '#F5F1E8',
        surface: '#FFFFFF',
        patternLine: '#E5E1D8',
        crimson: '#C5281A',
        crimsonLogo: '#CC392B',
        crimsonBright: '#D93829',
        emerald: '#008A3B',
        textPrimary: '#10151A',
        textSecondary: '#4A5968',
        textMuted: '#647482',
        border: '#D7E0E8',
    },
};

/**
 * Loads the official Shuriko SVG symbol from `public/logos/` and extracts its
 * viewBox + inner path markup so studio generators never approximate the mark.
 */
export async function loadLogoSvg(variant = 'red') {
    const file = join(LOGOS_DIR, `symbol-${variant}.svg`);
    const raw = await readFile(file, 'utf8');
    const viewBoxMatch = raw.match(/viewBox="([^"]+)"/);
    const innerMatch = raw.match(/<svg[^>]*>([\s\S]*?)<\/svg>/);
    if (!viewBoxMatch || !innerMatch) {
        throw new Error(`Invalid SVG logo format in ${file}`);
    }
    const [vx, vy, vw, vh] = viewBoxMatch[1].split(/\s+/).map(Number);
    return { viewBox: { x: vx, y: vy, width: vw, height: vh }, inner: innerMatch[1] };
}

/**
 * Generates an exact, seamless, zero-glow Japanese Asanoha (hemp-leaf) SVG
 * `<pattern>` definition.
 */
export function asanohaPatternDef(id, strokeColor, size = 144, strokeWidth = 1.6) {
    const w = size;
    const h = size * Math.sqrt(3);
    const hw = w / 2;
    const hh = h / 2;
    const y1 = h / 6;
    const y2 = h / 3;
    const y4 = (2 * h) / 3;
    const y5 = (5 * h) / 6;

    const lines = [
        // Outer hexagon grid
        [0, 0, hw, hh],
        [w, 0, hw, hh],
        [0, h, hw, hh],
        [w, h, hw, hh],
        [0, 0, 0, h],
        [hw, 0, hw, h],
        [w, 0, w, h],
        [0, hh, w, hh],
        // Star centers (top & bottom half-cells)
        [0, 0, hw, y1],
        [w, 0, hw, y1],
        [hw, 0, hw, y1],
        [0, hh, hw, y1],
        [w, hh, hw, y1],
        [0, h, hw, y5],
        [w, h, hw, y5],
        [hw, h, hw, y5],
        [0, hh, hw, y5],
        [w, hh, hw, y5],
        // Side star centers
        [0, y2, hw, hh],
        [0, y2, 0, hh],
        [0, y2, hw, 0],
        [w, y2, hw, hh],
        [w, y2, w, hh],
        [w, y2, hw, 0],
        [0, y4, hw, hh],
        [0, y4, 0, hh],
        [0, y4, hw, h],
        [w, y4, hw, hh],
        [w, y4, w, hh],
        [w, y4, hw, h],
    ];

    const pathD = lines
        .map(([x1, yA, x2, yB]) => `M${x1.toFixed(2)} ${yA.toFixed(2)}L${x2.toFixed(2)} ${yB.toFixed(2)}`)
        .join(' ');

    return `<pattern id="${id}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" patternUnits="userSpaceOnUse">
        <path d="${pathD}" fill="none" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />
    </pattern>`;
}

/**
 * Generates an exact, seamless, zero-glow Japanese Seigaiha (wave) SVG
 * `<pattern>` definition.
 */
export function seigaihaPatternDef(id, bgColor, strokeColor, radius = 64, strokeWidth = 1.6) {
    const w = radius * 2;
    const h = radius;
    const rings = [1.0, 0.78, 0.56, 0.34];
    const centers = [
        [0, 0],
        [w, 0],
        [radius, radius / 2],
        [0, h],
        [w, h],
    ];

    const circles = centers
        .map(([cx, cy]) =>
            rings
                .map(
                    (f, idx) =>
                        `<circle cx="${cx}" cy="${cy}" r="${(radius * f).toFixed(2)}" fill="${idx === 0 ? bgColor : 'none'}" stroke="${strokeColor}" stroke-width="${strokeWidth}" />`,
                )
                .join('\n'),
        )
        .join('\n');

    return `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">
        ${circles}
    </pattern>`;
}
