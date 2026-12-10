// SPDX-License-Identifier: AGPL-3.0-only
import { execFile } from 'node:child_process';
import { stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { COLORS, FONTS, FONTS_DIR, type LogoSvgData, MARKETING_DIR, REPO_ROOT } from '@studio/tokens.mjs';

const execFileAsync = promisify(execFile);

export const PLAYSTORE_DIR = join(REPO_ROOT, 'clients', 'android', 'playstore');
export const BG_LIGHT_16X9_URL = pathToFileURL(join(MARKETING_DIR, 'shuriko_asanoha_light_16x9.png')).href;
export const BG_LIGHT_9X16_URL = pathToFileURL(join(MARKETING_DIR, 'shuriko_asanoha_light_9x16.png')).href;
export const LOGO_DARK_BG = '#1C2327';

const CHROMIUM_BIN = '/usr/bin/chromium';

export interface PlaystoreLogos {
    red: LogoSvgData;
    white: LogoSvgData;
}

export interface RenderJob {
    name: string;
    filename: string;
    width: number;
    height: number;
    html: string;
}

export interface SlideShellOptions {
    logos: PlaystoreLogos;
    showBrand?: boolean;
    headlineHtml: string;
    pillHtml?: string;
    sublineHtml?: string;
    stageHtml: string;
    extraCss?: string;
}

export function fontFaceCss(): string {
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

export function inlineLogo(logo: LogoSvgData, sizePx: number, extraClass = ''): string {
    const { x, y, width, height } = logo.viewBox;
    return `<svg class="${extraClass}" width="${sizePx}" height="${sizePx}" viewBox="${x} ${y} ${width} ${height}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${logo.inner}</svg>`;
}

export function flagSvg(code: string, size = 34): string {
    const c = code.toUpperCase();
    let inner = '';
    if (c === 'CH') {
        inner =
            '<path fill="#d80027" d="M0 0h512v512H0z"/><path fill="#eeeeee" d="M304 208h112v96H304v112h-96V304H96v-96h112V96h96z"/>';
    } else if (c === 'DE') {
        inner =
            '<path fill="#d80027" d="M0 136h512v240H0z"/><path fill="#ffda44" d="M0 344h512v168H0z"/><path fill="#222222" d="M0 0h512v168H0z"/>';
    } else if (c === 'NL') {
        inner =
            '<path fill="#eeeeee" d="M0 136h512v240H0z"/><path fill="#0052b4" d="M0 344h512v168H0z"/><path fill="#a2001d" d="M0 0h512v168H0z"/>';
    } else if (c === 'JP') {
        inner =
            '<path fill="#f5f5f5" d="M0 0h512v512H0z"/><path fill="#d80027" d="M256 368a112 112 0 1 0 0-224 112 112 0 0 0 0 224"/>';
    } else if (c === 'SE') {
        inner =
            '<path fill="#0052b4" d="M0 0h512v512H0z"/><path fill="#ffda44" d="M512 288v-64H192V0h-64v224H0v64h128v224h64V288z"/>';
    } else if (c === 'US') {
        inner =
            '<path fill="#eeeeee" d="M0 0h512v512H0z"/><path fill="#d80027" d="M0 122.4V55.7h512v66.7zM0 256v-66.8h512V256zm0 133.6v-66.8h512v66.8zM0 512h512v-55.7H0z"/><path fill="#0052b4" d="M0 0h256v256H0z"/>';
    } else if (c === 'GB') {
        inner =
            '<path fill="#0052b4" d="M0 0h512v512H0z"/><path fill="#eeeeee" d="M464 512h48v-48L304 256 512 48V0h-48L256 208 48 0H0v48l208 208L0 464v48h48l208-208z"/><path fill="#eeeeee" d="M512 320V192H320V0H192v192H0v128h192v192h128V320z"/><path fill="#d80027" d="M512 288v-64H288V0h-64v224H0v64h224v224h64V288z"/>';
    }
    return `<svg width="${size}" height="${size}" viewBox="0 0 512 512" style="border-radius:${Math.round(size * 0.24)}px;display:block;flex-shrink:0" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
}

/**
 * Exact replica of Shuriko Android's `SignalBarsIcon` (`StatusChip.kt:L266-288`).
 * 3 vertical rounded-pill bars with height fractions [0.42, 0.70, 1.0].
 */
export function signalBarsSvg(activeBars: 1 | 2 | 3, color: string, size = 18): string {
    const barW = size * 0.22;
    const gap = size * 0.17;
    const fractions = [0.42, 0.7, 1.0];
    const rects = fractions
        .map((fraction, idx) => {
            const barH = size * fraction;
            const x = idx * (barW + gap);
            const y = size - barH;
            const rx = barW / 2;
            const opacity = idx < activeBars ? '1' : '0.28';
            return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barW.toFixed(2)}" height="${barH.toFixed(2)}" rx="${rx.toFixed(2)}" fill="${color}" fill-opacity="${opacity}" />`;
        })
        .join('');
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg" style="display:block;flex-shrink:0" aria-hidden="true">${rects}</svg>`;
}

export function pingToneAndBars(pingMs: number): { color: string; activeBars: 1 | 2 | 3 } {
    if (pingMs <= 80) return { color: '#00E676', activeBars: 3 };
    if (pingMs <= 160) return { color: '#FFAB00', activeBars: 2 };
    return { color: '#FF4D3D', activeBars: 1 };
}

/**
 * Authentic Shuriko `LatencyBadge` (`StatusChip.kt:L172-219`):
 * SurfaceHigh pill with 3-bar SignalBarsIcon + `"XX ms"` text.
 */
export function latencyBadgeHtml(pingMs: number, variant: 'compact' | 'large' = 'compact'): string {
    const { color, activeBars } = pingToneAndBars(pingMs);
    const isLarge = variant === 'large';
    const iconSize = isLarge ? 22 : 14;
    const fontSize = isLarge ? 21 : 12;
    const pad = isLarge ? '8px 14px' : '4px 8px';
    const radius = isLarge ? '10px' : '6px';
    const gap = isLarge ? '8px' : '5px';
    return `<span style="display:inline-flex;align-items:center;gap:${gap};padding:${pad};border-radius:${radius};background:#1A2128;border:1px solid #26313B;font-family:'${FONTS.display}',sans-serif;font-size:${fontSize}px;font-weight:700;color:${color};white-space:nowrap;flex-shrink:0">${signalBarsSvg(activeBars, color, iconSize)}<span>${pingMs} ms</span></span>`;
}

/**
 * Authentic Shuriko `LoadIndicator` (`StatusChip.kt:L222-263`).
 */
export function loadIndicatorHtml(loadPercent: number, variant: 'compact' | 'large' = 'compact'): string {
    const clamped = Math.max(0, Math.min(100, loadPercent));
    const tone = clamped < 50 ? '#00E676' : clamped < 80 ? '#FFAB00' : '#FF4D3D';
    const isLarge = variant === 'large';
    const trackW = isLarge ? 56 : 34;
    const trackH = isLarge ? 7 : 4.5;
    const fillW = Math.max(4, Math.round((trackW * Math.max(6, clamped)) / 100));
    const fontSize = isLarge ? 18 : 11;
    return `<span style="display:inline-flex;align-items:center;gap:${isLarge ? 10 : 6}px;flex-shrink:0">
        <span style="width:${trackW}px;height:${trackH}px;border-radius:999px;background:#232C35;overflow:hidden;display:inline-flex">
            <span style="width:${fillW}px;height:100%;border-radius:999px;background:${tone}"></span>
        </span>
        <span style="font-family:'${FONTS.display}',sans-serif;font-size:${fontSize}px;font-weight:700;color:#8292A0">${clamped}%</span>
    </span>`;
}

/**
 * Authentic Shuriko `ConnectionStatusChip` (`StatusChip.kt:L40-148`) with Hanko `護` seal badge.
 */
export function hankoProtectedChipHtml(variant: 'compact' | 'large' = 'compact'): string {
    const isLarge = variant === 'large';
    const sealSize = isLarge ? 26 : 16;
    const sealFont = isLarge ? 15 : 10;
    const textFont = isLarge ? 18 : 11;
    const pad = isLarge ? '7px 14px 7px 9px' : '4px 9px 4px 6px';
    const gap = isLarge ? '9px' : '6px';
    return `<span style="display:inline-flex;align-items:center;gap:${gap};padding:${pad};border-radius:10px;background:#11291E;border:1px solid rgba(0,230,118,0.42);font-family:'${FONTS.display}',sans-serif;font-size:${textFont}px;font-weight:700;letter-spacing:0.06em;color:#00E676;white-space:nowrap;width:fit-content">
        <span style="width:${sealSize}px;height:${sealSize}px;border-radius:5px;background:#00E676;color:#0B0E11;font-size:${sealFont}px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;line-height:1">護</span>
        <span>PROTECTED</span>
    </span>`;
}

export const APP_ICONS = {
    // Original 4-color Google Chrome wheel icon (exact 120-degree tangent geometry)
    chrome: (size = 78): string => `<svg width="${size}" height="${size}" viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg" style="display:block">
        <rect width="80" height="80" rx="22" fill="#FFFFFF"/>
        <defs>
            <clipPath id="chrome-circle"><circle cx="40" cy="40" r="26"/></clipPath>
        </defs>
        <g clip-path="url(#chrome-circle)">
            <circle cx="40" cy="40" r="26" fill="#34A853"/>
            <path d="M12.5 17.4L29.17 46.25L40 40L40 27.5L70 27.5L70 10L12.5 10Z" fill="#EA4335"/>
            <path d="M40 27.5L70 27.5L70 72L34 75L50.83 46.25L40 40Z" fill="#FBBC05"/>
        </g>
        <circle cx="40" cy="40" r="12.5" fill="#FFFFFF"/>
        <circle cx="40" cy="40" r="9.8" fill="#4285F4"/>
    </svg>`,

    // Original WhatsApp green rounded tile with crisp white chat-bubble & handset
    whatsapp: (size = 78): string => `<svg width="${size}" height="${size}" viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg" style="display:block">
        <rect width="80" height="80" rx="22" fill="#25D366"/>
        <path d="M40 16C26.75 16 16 26.55 16 39.55C16 44.32 17.46 48.77 19.96 52.48L17.45 61.9L27.15 59.42C30.86 61.62 35.28 62.9 40 62.9C53.25 62.9 64 52.35 64 39.35C64 26.35 53.25 16 40 16Z" fill="none" stroke="#FFFFFF" stroke-width="4.4" stroke-linejoin="round"/>
        <path d="M32.4 29.8C31.7 29.8 30.8 30.1 30.1 30.9C29.3 31.8 27.6 33.4 27.6 36.8C27.6 40.2 30.2 43.5 30.6 44C31 44.5 35.6 51.6 42.7 54.4C48.6 56.7 49.8 56.2 51 56.1C52.2 56 54.9 54.5 55.4 53C55.9 51.5 55.9 50.2 55.7 49.9C55.5 49.6 55.1 49.4 54.4 49.1C53.7 48.8 50.2 47.1 49.6 46.8C49 46.6 48.5 46.5 48 47.2C47.5 47.9 46.2 49.5 45.8 50C45.4 50.5 45 50.5 44.3 50.2C43.6 49.9 41.3 49.1 38.6 46.7C36.5 44.8 35.1 42.5 34.7 41.8C34.3 41.1 34.7 40.7 35 40.4C35.3 40.1 35.7 39.6 36 39.2C36.3 38.8 36.4 38.5 36.6 38C36.8 37.5 36.7 37.1 36.5 36.7C36.3 36.4 34.9 32.8 34.3 31.4C33.8 30.1 33.2 29.8 32.4 29.8Z" fill="#FFFFFF"/>
    </svg>`,

    // Original PayPal overlapping double-P monogram inside crisp white rounded tile
    paypal: (size = 78): string => `<svg width="${size}" height="${size}" viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg" style="display:block">
        <rect x="1" y="1" width="78" height="78" rx="21" fill="#FFFFFF" stroke="#D8E0EA" stroke-width="2"/>
        <path d="M51.2 19.5C49.3 17.4 45.6 16.5 40.7 16.5H27.1C26.1 16.5 25.3 17.2 25.1 18.2L19.4 54.4C19.3 55.1 19.8 55.8 20.6 55.8H29L31.1 42.4L31 42.8C31.2 41.8 32 41.1 33 41.1H37.2C45.3 41.1 51.7 37.8 53.6 28.2C53.7 27.9 53.7 27.6 53.8 27.3C54.3 23.7 53.7 21.3 51.2 19.5Z" fill="#003087"/>
        <path d="M53.8 27.3C53.7 27.6 53.7 27.9 53.6 28.2C51.7 37.8 45.3 41.1 37.2 41.1H33C32 41.1 31.2 41.8 31 42.8L28.8 56.9L28.2 60.9C28.1 61.5 28.6 62.1 29.2 62.1H36.4C37.3 62.1 38 61.5 38.2 60.6L38.3 60.2L39.7 51.3L39.8 50.8C40 49.9 40.7 49.3 41.6 49.3H42.7C49.8 49.3 55.3 46.4 56.9 38C57.6 34.5 57.2 31.6 55.3 29.5C54.9 29 54.4 28.6 53.8 27.3Z" fill="#0079C1"/>
        <path d="M51.3 26.3C50.9 26.2 50.5 26.1 50.1 26C49.7 25.9 49.2 25.8 48.7 25.8C47 25.5 45.1 25.4 43 25.4H35.9C35.5 25.4 35.1 25.6 34.8 25.9C34.5 26.2 34.2 26.6 34.1 27.1L32.1 39.8L32 40.2C32.2 39.2 33 38.5 34 38.5H38.2C46.3 38.5 52.7 35.2 54.6 25.6C54.6 25.4 54.7 25.2 54.7 25C54.2 24.7 53.6 24.5 53 24.3C52.5 24.1 51.9 26.5 51.3 26.3Z" fill="#002F86"/>
    </svg>`,

    homeLan: (size = 78): string => `<svg width="${size}" height="${size}" viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg" style="display:block">
        <rect width="80" height="80" rx="22" fill="#4A5968"/>
        <g transform="translate(21,21)" fill="none" stroke="#FFFFFF" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9.5 28.5H6.3a3.2 3.2 0 0 1-3.2-3.2v-8a3.2 3.2 0 0 1 3.2-3.2h25.4a3.2 3.2 0 0 1 3.2 3.2v8a3.2 3.2 0 0 1-3.2 3.2h-3.2"/>
            <path d="M9.5 14.1V4.8a1.6 1.6 0 0 1 1.6-1.6h15.8a1.6 1.6 0 0 1 1.6 1.6v9.3"/>
            <rect x="9.5" y="22.2" width="19" height="12.6" rx="1.6"/>
        </g>
    </svg>`,
};

export const ICONS = {
    shieldCheck: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>`,
    lock: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
    unlink: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71"/><path d="m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71"/><line x1="8" x2="8" y1="2" y2="5"/><line x1="2" x2="5" y1="8" y2="8"/><line x1="16" x2="16" y1="19" y2="22"/><line x1="19" x2="22" y1="16" y2="16"/></svg>`,
    eyeOff: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>`,
    zap: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>`,
    globe: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`,
    userCheck: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></svg>`,
    ban: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/></svg>`,
    refresh: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>`,
    mapPin: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>`,
    check: (c = 'currentColor', s = 24): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
    code: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
    server: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/></svg>`,
    languages: (c = 'currentColor', s = 32): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>`,
    arrowDown: (c = 'currentColor', s = 18): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16"/><path d="m19 13-7 7-7-7"/></svg>`,
    arrowUp: (c = 'currentColor', s = 18): string =>
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V4"/><path d="m5 11 7-7 7 7"/></svg>`,
};

export function baseStyles(width: number, height: number, bgUrl: string): string {
    const p = COLORS.light;
    return `
        ${fontFaceCss()}
        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            -webkit-font-smoothing: antialiased;
        }
        html, body {
            width: ${width}px;
            height: ${height}px;
            overflow: hidden;
            background-color: ${p.canvas};
            background-image: url('${bgUrl}');
            background-size: cover;
            background-position: center;
            background-repeat: no-repeat;
            font-family: '${FONTS.sans}', sans-serif;
            color: ${p.textPrimary};
            position: relative;
        }
        .display { font-family: '${FONTS.display}', sans-serif; }
        .crimson { color: #C5281A !important; }
        .crimson-bright { color: #FF4D3D !important; }
        .emerald { color: #008A3B !important; }
        .emerald-bright { color: #00E676 !important; }

        .obsidian-float {
            background: #0F1317;
            color: #F0F4F8;
            border: 2px solid #242E38;
            border-radius: 30px;
            box-shadow: 0 10px 24px rgba(16, 21, 26, 0.16), 0 36px 68px -18px rgba(16, 21, 26, 0.34);
        }
        .obsidian-accent {
            background: #0F1317;
            color: #F0F4F8;
            border: 2.5px solid #D93829;
            border-radius: 30px;
            box-shadow: 0 12px 28px rgba(16, 21, 26, 0.2), 0 38px 72px -16px rgba(16, 21, 26, 0.38);
        }
        .white-float {
            background: #FFFFFF;
            color: #10151A;
            border: 2px solid #E2DCD0;
            border-radius: 28px;
            box-shadow: 0 6px 18px rgba(16, 21, 26, 0.06), 0 24px 44px -16px rgba(16, 21, 26, 0.14);
        }
    `;
}

export function renderSlideShell({
    logos,
    showBrand = false,
    headlineHtml,
    pillHtml = '',
    sublineHtml = '',
    stageHtml,
    extraCss = '',
}: SlideShellOptions): string {
    const W = 1080;
    const H = 1920;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
${baseStyles(W, H, BG_LIGHT_9X16_URL)}
.canvas {
    width: ${W}px;
    height: ${H}px;
    padding: 88px 64px 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    position: relative;
}
.top-brand {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 34px;
}
.top-brand-mark {
    width: 56px;
    height: 56px;
    border-radius: 16px;
    background: ${LOGO_DARK_BG};
    border: 1.5px solid #2D373E;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 6px 16px rgba(16, 21, 26, 0.16);
}
.top-wordmark {
    font-family: '${FONTS.display}', sans-serif;
    font-size: 32px;
    letter-spacing: 0.06em;
    line-height: 1;
}
.top-wordmark .s { font-weight: 700; color: #10151A; }
.top-wordmark .v { font-weight: 500; color: #C5281A; margin-left: 8px; }

.hero-head {
    font-family: '${FONTS.display}', sans-serif;
    font-size: 98px;
    font-weight: 700;
    line-height: 1.03;
    letter-spacing: -0.036em;
    color: #10151A;
    text-align: center;
    max-width: 940px;
}
.hero-pill-wrap {
    margin-top: 32px;
}
.hero-callout-pill {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 18px 34px;
    border-radius: 999px;
    background: #C5281A;
    color: #FFFFFF;
    font-family: '${FONTS.display}', sans-serif;
    font-size: 30px;
    font-weight: 700;
    letter-spacing: -0.01em;
    box-shadow: 0 12px 26px -10px rgba(197, 40, 26, 0.45);
}
.hero-subline {
    margin-top: 24px;
    font-family: '${FONTS.display}', sans-serif;
    font-size: 34px;
    font-weight: 600;
    color: #008A3B;
    text-align: center;
    letter-spacing: -0.01em;
}
.hero-subline.slate {
    color: #4A5968;
}
.visual-stage {
    flex: 1;
    width: 100%;
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
}
${extraCss}
</style>
</head>
<body>
<div class="canvas">
    ${
        showBrand
            ? `<div class="top-brand">
                <div class="top-brand-mark">${inlineLogo(logos.red, 34)}</div>
                <div class="top-wordmark"><span class="s">SHURIKO</span><span class="v">VPN</span></div>
            </div>`
            : ''
    }
    <h1 class="hero-head">${headlineHtml}</h1>
    ${pillHtml ? `<div class="hero-pill-wrap">${pillHtml}</div>` : ''}
    ${sublineHtml}
    <div class="visual-stage">
        ${stageHtml}
    </div>
</div>
</body>
</html>`;
}

export async function renderHtmlToPng({
    html,
    width,
    height,
    outPath,
    workDir,
    name,
}: {
    html: string;
    width: number;
    height: number;
    outPath: string;
    workDir: string;
    name: string;
}): Promise<void> {
    const htmlPath = join(workDir, `${name}.html`);
    const rawPngPath = join(workDir, `${name}.raw.png`);
    await writeFile(htmlPath, html, 'utf8');

    const fileUrl = pathToFileURL(htmlPath).href;
    await execFileAsync(CHROMIUM_BIN, [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        `--window-size=${width},${height}`,
        '--virtual-time-budget=2000',
        `--screenshot=${rawPngPath}`,
        fileUrl,
    ]);

    await execFileAsync('magick', [
        rawPngPath,
        '-crop',
        `${width}x${height}+0+0`,
        '+repage',
        '-background',
        '#F5F1E8',
        '-alpha',
        'remove',
        '-alpha',
        'off',
        '-strip',
        `PNG24:${outPath}`,
    ]);

    const info = await stat(outPath);
    console.log(`Generated ${outPath} (${width}x${height}, ${Math.round(info.size / 1024)} KB)`);
}
