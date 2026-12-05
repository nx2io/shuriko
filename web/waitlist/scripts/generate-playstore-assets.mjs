import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { Resvg } from '@resvg/resvg-js'

import {
  PLAY_STORE_IMAGE_ASSETS,
  PLAY_STORE_PHONE_SCREENSHOTS,
  PLAY_STORE_SEARCH_PHRASES,
  PLAY_STORE_TEXT_ASSETS,
} from '../src/utils/playStoreKitData.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const waitlistRoot = join(__dirname, '..')
const repoRoot = join(waitlistRoot, '..', '..')
const fontsDir = join(waitlistRoot, 'public', 'fonts')

const androidPlaystoreDir = join(repoRoot, 'clients', 'android', 'playstore')
const publicPlaystoreDir = join(waitlistRoot, 'public', 'playstore')

const FONT_FILES = [
  join(fontsDir, 'space_grotesk.ttf'),
  join(fontsDir, 'space_grotesk_medium.ttf'),
  join(fontsDir, 'space_grotesk_semibold.ttf'),
  join(fontsDir, 'space_grotesk_bold.ttf'),
  join(fontsDir, 'plus_jakarta_sans.ttf'),
  join(fontsDir, 'plus_jakarta_sans_medium.ttf'),
  join(fontsDir, 'plus_jakarta_sans_semibold.ttf'),
  join(fontsDir, 'plus_jakarta_sans_bold.ttf'),
]

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderShurikenSymbol(cx, cy, size, fill = '#FF4D3D') {
  const scale = size / 24
  const tx = cx - 12 * scale
  const ty = cy - 12 * scale
  return `<g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${scale.toFixed(4)})">
        <path d="M12,1.25 C12.92,6.42 14.28,8.55 15.65,9.92 L12,12 L8.35,9.92 C9.72,8.55 11.08,6.42 12,1.25 Z" fill="${fill}"/>
        <path d="M22.75,12 C17.58,12.92 15.45,14.28 14.08,15.65 L12,12 L14.08,8.35 C15.45,9.72 17.58,11.08 22.75,12 Z" fill="${fill}"/>
        <path d="M12,22.75 C11.08,17.58 9.72,15.45 8.35,14.08 L12,12 L15.65,14.08 C14.28,15.45 12.92,17.58 12,22.75 Z" fill="${fill}"/>
        <path d="M1.25,12 C6.42,11.08 8.55,9.72 9.92,8.35 L12,12 L9.92,15.65 C8.55,14.28 6.42,12.92 1.25,12 Z" fill="${fill}"/>
        <circle cx="12" cy="12" r="2.25" fill="#101418"/>
        <circle cx="12" cy="8.55" r="0.88" fill="#101418"/>
        <circle cx="15.45" cy="12" r="0.88" fill="#101418"/>
        <circle cx="12" cy="15.45" r="0.88" fill="#101418"/>
        <circle cx="8.55" cy="12" r="0.88" fill="#101418"/>
    </g>`
}

function renderFlagBadge(code, x, y, size = 44, rx = 11) {
  const clipId = `flag_${code}_${Math.round(x)}_${Math.round(y)}`
  let inner = `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#1A2128"/>`

  if (code === 'ch') {
    const armW = Math.round(size * 0.19)
    const armL = Math.round(size * 0.58)
    inner = `
            <rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#D52B1E"/>
            <rect x="${x + (size - armW) / 2}" y="${y + (size - armL) / 2}" width="${armW}" height="${armL}" rx="1.5" fill="#FFFFFF"/>
            <rect x="${x + (size - armL) / 2}" y="${y + (size - armW) / 2}" width="${armL}" height="${armW}" rx="1.5" fill="#FFFFFF"/>
        `
  } else if (code === 'is') {
    inner = `
            <rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#02529C"/>
            <rect x="${x + size * 0.28}" y="${y}" width="${size * 0.22}" height="${size}" fill="#FFFFFF"/>
            <rect x="${x}" y="${y + size * 0.39}" width="${size}" height="${size * 0.22}" fill="#FFFFFF"/>
            <rect x="${x + size * 0.33}" y="${y}" width="${size * 0.12}" height="${size}" fill="#DC1E35"/>
            <rect x="${x}" y="${y + size * 0.44}" width="${size}" height="${size * 0.12}" fill="#DC1E35"/>
        `
  } else if (code === 'se') {
    inner = `
            <rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#006AA7"/>
            <rect x="${x + size * 0.3}" y="${y}" width="${size * 0.18}" height="${size}" fill="#FECC02"/>
            <rect x="${x}" y="${y + size * 0.41}" width="${size}" height="${size * 0.18}" fill="#FECC02"/>
        `
  } else if (code === 'de') {
    const h3 = size / 3
    inner = `
            <rect x="${x}" y="${y}" width="${size}" height="${h3 + 0.5}" fill="#000000"/>
            <rect x="${x}" y="${y + h3}" width="${size}" height="${h3 + 0.5}" fill="#DD0000"/>
            <rect x="${x}" y="${y + h3 * 2}" width="${size}" height="${h3}" fill="#FFCE00"/>
        `
  } else if (code === 'nl') {
    const h3 = size / 3
    inner = `
            <rect x="${x}" y="${y}" width="${size}" height="${h3 + 0.5}" fill="#AE1C28"/>
            <rect x="${x}" y="${y + h3}" width="${size}" height="${h3 + 0.5}" fill="#FFFFFF"/>
            <rect x="${x}" y="${y + h3 * 2}" width="${size}" height="${h3}" fill="#21468B"/>
        `
  } else if (code === 'gb') {
    inner = `
            <rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#012169"/>
            <path d="M${x},${y} L${x + size},${y + size} M${x + size},${y} L${x},${y + size}" stroke="#FFFFFF" stroke-width="${size * 0.18}"/>
            <path d="M${x},${y} L${x + size},${y + size} M${x + size},${y} L${x},${y + size}" stroke="#C8102E" stroke-width="${size * 0.09}"/>
            <rect x="${x + size * 0.38}" y="${y}" width="${size * 0.24}" height="${size}" fill="#FFFFFF"/>
            <rect x="${x}" y="${y + size * 0.38}" width="${size}" height="${size * 0.24}" fill="#FFFFFF"/>
            <rect x="${x + size * 0.43}" y="${y}" width="${size * 0.14}" height="${size}" fill="#C8102E"/>
            <rect x="${x}" y="${y + size * 0.43}" width="${size}" height="${size * 0.14}" fill="#C8102E"/>
        `
  } else if (code === 'us') {
    const sh = size / 7
    inner = `
            <rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#B22234"/>
            <rect x="${x}" y="${y + sh}" width="${size}" height="${sh}" fill="#FFFFFF"/>
            <rect x="${x}" y="${y + sh * 3}" width="${size}" height="${sh}" fill="#FFFFFF"/>
            <rect x="${x}" y="${y + sh * 5}" width="${size}" height="${sh}" fill="#FFFFFF"/>
            <rect x="${x}" y="${y}" width="${size * 0.48}" height="${sh * 4}" fill="#3C3B6E"/>
        `
  } else if (code === 'jp') {
    inner = `
            <rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#FFFFFF"/>
            <circle cx="${x + size / 2}" cy="${y + size / 2}" r="${size * 0.28}" fill="#BC002D"/>
        `
  }

  return `<g>
        <defs><clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${rx}"/></clipPath></defs>
        <g clip-path="url(#${clipId})">${inner}</g>
        <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${rx}" fill="none" stroke="rgba(240,244,248,0.12)" stroke-width="1"/>
    </g>`
}

function renderEnsoDialSvg(cx, cy, radius) {
  const outerGlowR = radius * 1.24
  const outerHairlineR = radius * 0.99
  const ringR = radius * 0.9
  const discR = radius * 0.77
  const symbolSize = radius * 0.72
  return `<g>
        <circle cx="${cx}" cy="${cy}" r="${outerGlowR}" fill="url(#vermilionGlow)"/>
        <circle cx="${cx}" cy="${cy + 6}" r="${discR + 8}" fill="rgba(0,0,0,0.45)"/>
        <circle cx="${cx}" cy="${cy}" r="${outerHairlineR}" fill="none" stroke="rgba(240,244,248,0.08)" stroke-width="1.5"/>
        <circle cx="${cx}" cy="${cy}" r="${ringR}" fill="none" stroke="#FF4D3D" stroke-width="${Math.max(4, radius * 0.052).toFixed(1)}"/>
        <circle cx="${cx}" cy="${cy}" r="${discR}" fill="#101418" stroke="rgba(217,56,41,0.28)" stroke-width="1.5"/>
        ${renderShurikenSymbol(cx, cy, symbolSize, '#FF4D3D')}
    </g>`
}

// ============================================================================
// 1. FEATURE GRAPHIC (1,024 x 500 px)
//    Left: Punchy consumer tagline + 3 clean benefit pills
//    Right: Realistically proportioned 9:19.5 smartphone (276px wide)
// ============================================================================
function buildFeatureGraphicSvg() {
  // Phone width = 276px (screen width = 260px). Full 9:19.5 height would be ~598px,
  // placed at y=28 so the top 472px of the sleek smartphone is visible in the 500px banner.
  const px = 686
  const py = 28
  const pw = 280
  const ph = 606
  const sx = px + 8
  const sy = py + 8
  const sw = pw - 16 // 264px
  const scx = sx + sw / 2 // 826

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="500" viewBox="0 0 1024 500">
        <defs>
            <radialGradient id="bgCrimsonGlow" cx="78%" cy="48%" r="58%">
                <stop offset="0%" stop-color="#D93829" stop-opacity="0.26"/>
                <stop offset="55%" stop-color="#D93829" stop-opacity="0.06"/>
                <stop offset="100%" stop-color="#0B0E11" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="leftGlow" cx="15%" cy="22%" r="45%">
                <stop offset="0%" stop-color="#D93829" stop-opacity="0.14"/>
                <stop offset="100%" stop-color="#0B0E11" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="vermilionGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#D93829" stop-opacity="0"/>
                <stop offset="55%" stop-color="#D93829" stop-opacity="0.26"/>
                <stop offset="82%" stop-color="#FF4D3D" stop-opacity="0.14"/>
                <stop offset="100%" stop-color="#D93829" stop-opacity="0"/>
            </radialGradient>
            <clipPath id="fgPhoneClip">
                <rect x="${sx}" y="${sy}" width="${sw}" height="${ph - 16}" rx="30"/>
            </clipPath>
        </defs>

        <!-- Obsidian Canvas -->
        <rect width="1024" height="500" fill="#0B0E11"/>
        <rect width="1024" height="500" fill="url(#bgCrimsonGlow)"/>
        <rect width="1024" height="500" fill="url(#leftGlow)"/>

        <!-- LEFT COLUMN: Consumer Brand & Value Hook -->
        <g transform="translate(56, 52)">
            <!-- App Icon Badge -->
            <rect x="0" y="0" width="46" height="46" rx="13" fill="#13181D" stroke="rgba(240,244,248,0.14)" stroke-width="1.5"/>
            ${renderShurikenSymbol(23, 23, 28, '#FF4D3D')}

            <!-- Wordmark -->
            <text x="60" y="31" font-family="Space Grotesk" font-size="25" font-weight="700" letter-spacing="3.2" fill="#F0F4F8">SHURI<tspan fill="#D93829">KO</tspan></text>
            <rect x="192" y="13" width="42" height="22" rx="6" fill="#1A2128"/>
            <text x="213" y="28" text-anchor="middle" font-family="Space Grotesk" font-size="11" font-weight="700" letter-spacing="1.4" fill="#8292A0">VPN</text>
        </g>

        <!-- Main Consumer Tagline -->
        <text x="56" y="172" font-family="Space Grotesk" font-size="54" font-weight="700" letter-spacing="-1.2" fill="#F0F4F8">Private Internet.</text>
        <text x="56" y="234" font-family="Space Grotesk" font-size="54" font-weight="700" letter-spacing="-1.2" fill="#FF4D3D">Zero Limits.</text>

        <text x="56" y="282" font-family="Plus Jakarta Sans" font-size="18.5" font-weight="500" fill="#8292A0">
            <tspan x="56" dy="0">Blazing-fast Wi-Fi security and private browsing</tspan>
            <tspan x="56" dy="27">with unlimited 24/7 access — and zero logs ever.</tspan>
        </text>

        <!-- 3 Clean Consumer Benefit Rows -->
        <g transform="translate(56, 336)">
            <rect x="0" y="0" width="548" height="48" rx="14" fill="#13181D" stroke="rgba(240,244,248,0.08)"/>
            <circle cx="24" cy="24" r="10" fill="rgba(0,230,118,0.14)"/>
            <path d="M19.5,24 L22.5,27 L28.5,21" fill="none" stroke="#00E676" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
            <text x="46" y="29" font-family="Space Grotesk" font-size="15" font-weight="700" fill="#F0F4F8">Unlimited 24/7 Access</text>
            <text x="216" y="29" font-family="Plus Jakarta Sans" font-size="14" font-weight="500" fill="#8292A0">· No data caps or speed limits</text>

            <rect x="0" y="58" width="548" height="48" rx="14" fill="#13181D" stroke="rgba(240,244,248,0.08)"/>
            <circle cx="24" cy="82" r="10" fill="rgba(217,56,41,0.18)"/>
            <path d="M19.5,82 L22.5,85 L28.5,79" fill="none" stroke="#FF4D3D" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
            <text x="46" y="87" font-family="Space Grotesk" font-size="15" font-weight="700" fill="#F0F4F8">Strict No-Logs Policy</text>
            <text x="208" y="87" font-family="Plus Jakarta Sans" font-size="14" font-weight="500" fill="#8292A0">· Your activity is never tracked or stored</text>
        </g>

        <!-- RIGHT COLUMN: Realistic 9:19.5 Smartphone Frame -->
        <!-- Side hardware buttons -->
        <rect x="${px + pw}" y="142" width="3.5" height="36" rx="1.75" fill="#2A3440"/>
        <rect x="${px + pw}" y="194" width="3.5" height="68" rx="1.75" fill="#2A3440"/>
        <!-- Outer phone chassis -->
        <rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="36" fill="#050709" stroke="#2A3440" stroke-width="2.5"/>

        <g clip-path="url(#fgPhoneClip)">
            <rect x="${sx}" y="${sy}" width="${sw}" height="${ph - 16}" fill="#0B0E11"/>

            <!-- Status Bar & Punch-hole Camera -->
            <text x="${sx + 18}" y="${sy + 21}" font-family="Space Grotesk" font-size="10.5" font-weight="600" fill="#8292A0">09:41</text>
            <circle cx="${scx}" cy="${sy + 16}" r="5" fill="#040507"/>
            <text x="${sx + sw - 54}" y="${sy + 21}" font-family="Space Grotesk" font-size="10" font-weight="600" fill="#8292A0">5G · 100%</text>

            <!-- HomeTopBar -->
            <text x="${sx + 18}" y="${sy + 48}" font-family="Space Grotesk" font-size="16" font-weight="700" letter-spacing="1.8" fill="#F0F4F8">SHURI<tspan fill="#D93829">KO</tspan></text>
            <rect x="${sx + 104}" y="${sy + 36}" width="26" height="14" rx="4" fill="#1A2128"/>
            <text x="${sx + 117}" y="${sy + 46}" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="7.5" font-weight="700" fill="#52616E">VPN</text>
            <rect x="${sx + sw - 42}" y="${sy + 30}" width="26" height="26" rx="7" fill="#13181D"/>
            <circle cx="${sx + sw - 29}" cy="${sy + 43}" r="5" fill="none" stroke="#8292A0" stroke-width="1.6"/>

            <!-- StatusChip: PROTECTED -->
            <rect x="${scx - 48}" y="${sy + 66}" width="96" height="22" rx="11" fill="rgba(0,230,118,0.12)"/>
            <circle cx="${scx - 34}" cy="${sy + 77}" r="3.2" fill="#00E676"/>
            <text x="${scx + 6}" y="${sy + 81}" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="9.5" font-weight="700" letter-spacing="0.4" fill="#00E676">PROTECTED</text>

            <!-- Countdown Timer -->
            <text x="${scx}" y="${sy + 120}" text-anchor="middle" font-family="Space Grotesk" font-size="30" font-weight="700" fill="#F0F4F8">05:59:42</text>

            <!-- EnsoConnectButton -->
            ${renderEnsoDialSvg(scx, sy + 206, 66)}

            <text x="${scx}" y="${sy + 292}" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="10.5" font-weight="700" letter-spacing="0.6" fill="#FF4D3D">STEALTH ACTIVE</text>
            <text x="${scx}" y="${sy + 307}" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="9.5" font-weight="500" fill="#52616E">tap to disconnect</text>

            <!-- CurrentServerCard -->
            <rect x="${sx + 14}" y="${sy + 324}" width="${sw - 28}" height="46" rx="12" fill="#13181D"/>
            ${renderFlagBadge('ch', sx + 24, sy + 334, 26, 7)}
            <text x="${sx + 58}" y="${sy + 345}" font-family="Plus Jakarta Sans" font-size="12" font-weight="600" fill="#F0F4F8">Switzerland</text>
            <circle cx="${sx + 61}" cy="${sy + 357}" r="2.5" fill="#00E676"/>
            <text x="${sx + 68}" y="${sy + 360}" font-family="Plus Jakarta Sans" font-size="9.5" font-weight="500" fill="#52616E">Node ch-zrh-01 · 18% load</text>
            <rect x="${sx + sw - 66}" y="${sy + 337}" width="42" height="20" rx="5" fill="#1A2128"/>
            <text x="${sx + sw - 45}" y="${sy + 350}" text-anchor="middle" font-family="Space Grotesk" font-size="9.5" font-weight="600" fill="#00E676">24 ms</text>

            <!-- TelemetryStrip -->
            <rect x="${sx + 14}" y="${sy + 378}" width="${sw - 28}" height="48" rx="12" fill="#13181D"/>
            <text x="${sx + (sw - 28) * 0.28 + 14}" y="${sy + 395}" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="8" font-weight="600" fill="#52616E">DOWNSTREAM</text>
            <text x="${sx + (sw - 28) * 0.28 + 14}" y="${sy + 412}" text-anchor="middle" font-family="Space Grotesk" font-size="11.5" font-weight="700" fill="#00E676">↓ 38.4 Mbps</text>
            <line x1="${scx}" y1="${sy + 386}" x2="${scx}" y2="${sy + 418}" stroke="rgba(240,244,248,0.06)" stroke-width="1"/>
            <text x="${sx + (sw - 28) * 0.72 + 14}" y="${sy + 395}" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="8" font-weight="600" fill="#52616E">UPSTREAM</text>
            <text x="${sx + (sw - 28) * 0.72 + 14}" y="${sy + 412}" text-anchor="middle" font-family="Space Grotesk" font-size="11.5" font-weight="700" fill="#FF4D3D">↑ 14.2 Mbps</text>
        </g>
    </svg>`
}

// ============================================================================
// 2. OUTER 1080x1920 PROMO FRAME WITH REALISTIC 9:19.5 PHONE & HEADLINE ONLY
//    - Zero stray filler text (no numbered pills, no subheadlines, no tag pills)
//    - Realistic modern Android flagship chassis: 688 x 1524 px (9:19.9 ratio)
//    - Screen viewport: x=212..868 (width=656), y=296..1796 (height=1500)
// ============================================================================
function wrapPhonePromoFrame({ headline, screenSvgContent }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
        <defs>
            <radialGradient id="topPromoGlow" cx="50%" cy="18%" r="58%">
                <stop offset="0%" stop-color="#D93829" stop-opacity="0.22"/>
                <stop offset="60%" stop-color="#D93829" stop-opacity="0.04"/>
                <stop offset="100%" stop-color="#0B0E11" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="vermilionGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#D93829" stop-opacity="0"/>
                <stop offset="56%" stop-color="#D93829" stop-opacity="0.26"/>
                <stop offset="85%" stop-color="#FF4D3D" stop-opacity="0.14"/>
                <stop offset="100%" stop-color="#D93829" stop-opacity="0"/>
            </radialGradient>
            <clipPath id="androidScreenClip">
                <rect x="212" y="296" width="656" height="1500" rx="54"/>
            </clipPath>
        </defs>

        <!-- Background Canvas -->
        <rect width="1080" height="1920" fill="#0B0E11"/>
        <rect width="1080" height="1920" fill="url(#topPromoGlow)"/>

        <!-- Single Clean Benefit Headline Only (Zero Stray Filler Text) -->
        <text x="540" y="176" text-anchor="middle" font-family="Space Grotesk" font-size="56" font-weight="700" letter-spacing="-1.2" fill="#F0F4F8">${escapeXml(headline)}</text>

        <!-- Realistic 9:19.5 Smartphone Drop Shadow & Hardware Buttons -->
        <rect x="186" y="286" width="708" height="1540" rx="72" fill="rgba(0,0,0,0.55)"/>
        <!-- Side Power & Volume Buttons -->
        <rect x="884" y="560" width="5" height="86" rx="2.5" fill="#2A3440"/>
        <rect x="884" y="684" width="5" height="156" rx="2.5" fill="#2A3440"/>

        <!-- Metallic Outer Chassis & Thin Dark Bezel (688 x 1532 px -> 9:20 ratio) -->
        <rect x="196" y="280" width="688" height="1532" rx="68" fill="#050709" stroke="#2A3440" stroke-width="3.5"/>
        <rect x="200" y="284" width="680" height="1524" rx="64" fill="none" stroke="rgba(240,244,248,0.08)" stroke-width="1"/>
        <!-- Top Speaker Slit -->
        <rect x="496" y="286" width="88" height="4" rx="2" fill="#1A2128"/>

        <!-- Clipped Native Android Screen Canvas (x: 212..868, y: 296..1796, 656x1500) -->
        <g clip-path="url(#androidScreenClip)">
            <rect x="212" y="296" width="656" height="1500" fill="#0B0E11"/>

            <!-- Android System Status Bar & Punch-Hole Camera -->
            <text x="252" y="340" font-family="Space Grotesk" font-size="18" font-weight="600" fill="#8292A0">09:41</text>
            <circle cx="540" cy="328" r="10" fill="#030405" stroke="#13181D" stroke-width="1.5"/>
            <g transform="translate(716, 322)">
                <text x="0" y="18" font-family="Space Grotesk" font-size="16" font-weight="600" fill="#8292A0">5G</text>
                <rect x="30" y="2" width="40" height="20" rx="5" fill="#1A2128"/>
                <text x="50" y="16" text-anchor="middle" font-family="Space Grotesk" font-size="11" font-weight="700" fill="#F0F4F8">VPN</text>
                <text x="78" y="18" font-family="Space Grotesk" font-size="16" font-weight="600" fill="#8292A0">100%</text>
            </g>

            ${screenSvgContent}

            <!-- Android Bottom Gesture Pill -->
            <rect x="466" y="1772" width="148" height="6" rx="3" fill="rgba(240,244,248,0.24)"/>
        </g>
    </svg>`
}

// ============================================================================
// SCREENSHOT 01: HOME SCREEN (PROTECTED) — "Instant Privacy in One Tap"
// Matches clients/android/src/main/kotlin/dev/shuriko/vpn/ui/HomeScreen.kt
// ============================================================================
function buildScreenshot01HomeSvg() {
  const screenSvgContent = `
        <!-- HomeTopBar (WordmarkHeader.kt) -->
        <text x="244" y="408" font-family="Space Grotesk" font-size="28" font-weight="700" letter-spacing="3.2" fill="#F0F4F8">SHURI<tspan fill="#D93829">KO</tspan></text>
        <rect x="392" y="387" width="44" height="24" rx="6" fill="#1A2128"/>
        <text x="414" y="404" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="12" font-weight="700" letter-spacing="1" fill="#52616E">VPN</text>

        <!-- Settings Icon Button -->
        <rect x="792" y="376" width="44" height="44" rx="12" fill="#13181D"/>
        <circle cx="814" cy="398" r="8.5" fill="none" stroke="#8292A0" stroke-width="2.4"/>

        <!-- ConnectionStatusChip: PROTECTED (StatusChip.kt) -->
        <rect x="454" y="484" width="172" height="38" rx="19" fill="rgba(0,230,118,0.12)"/>
        <circle cx="478" cy="503" r="5.5" fill="#00E676"/>
        <text x="550" y="509" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="15" font-weight="700" letter-spacing="0.8" fill="#00E676">PROTECTED</text>

        <!-- Hero Countdown Timer (HomeScreen.kt: formatSessionTimer) -->
        <text x="540" y="592" text-anchor="middle" font-family="Space Grotesk" font-size="68" font-weight="700" letter-spacing="-1.5" fill="#F0F4F8">05:59:42</text>

        <!-- EnsoConnectButton (ConnectButton.kt) -->
        ${renderEnsoDialSvg(540, 900, 174)}

        <text x="540" y="1136" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="18" font-weight="700" letter-spacing="1.4" fill="#FF4D3D">STEALTH ACTIVE</text>
        <text x="540" y="1166" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="15" font-weight="500" fill="#8292A0">tap to disconnect</text>

        <!-- CurrentServerCard (ServerRow.kt) -->
        <rect x="244" y="1352" width="592" height="106" rx="20" fill="#13181D"/>
        ${renderFlagBadge('ch', 268, 1379, 52, 13)}
        <text x="338" y="1399" font-family="Plus Jakarta Sans" font-size="22" font-weight="600" fill="#F0F4F8">Switzerland</text>
        <circle cx="345" cy="1424" r="4.5" fill="#00E676"/>
        <text x="358" y="1430" font-family="Plus Jakarta Sans" font-size="16" font-weight="500" fill="#8292A0">Node ch-zrh-01 · 18% load</text>
        <!-- LatencyBadge -->
        <rect x="698" y="1385" width="96" height="40" rx="10" fill="#1A2128"/>
        <rect x="712" y="1407" width="3.5" height="8" rx="1.5" fill="#00E676"/>
        <rect x="718" y="1402" width="3.5" height="13" rx="1.5" fill="#00E676"/>
        <rect x="724" y="1396" width="3.5" height="19" rx="1.5" fill="#00E676"/>
        <text x="760" y="1411" text-anchor="middle" font-family="Space Grotesk" font-size="16" font-weight="600" fill="#00E676">24 ms</text>
        <path d="M808,1398 L815,1405 L808,1412" fill="none" stroke="#8292A0" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>

        <!-- TelemetryStrip (HomeScreen.kt) -->
        <rect x="244" y="1476" width="592" height="136" rx="20" fill="#13181D"/>
        <text x="392" y="1512" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="13" font-weight="600" letter-spacing="0.8" fill="#8292A0">DOWNSTREAM</text>
        <text x="392" y="1552" text-anchor="middle" font-family="Space Grotesk" font-size="28" font-weight="700" fill="#F0F4F8"><tspan fill="#00E676">↓</tspan> 38.4 <tspan font-family="Plus Jakarta Sans" font-size="16" font-weight="500" fill="#8292A0">Mbps</tspan></text>
        <text x="392" y="1584" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="14" font-weight="500" fill="#52616E">142.8 MB</text>

        <line x1="540" y1="1498" x2="540" y2="1590" stroke="rgba(240,244,248,0.07)" stroke-width="1.5"/>

        <text x="688" y="1512" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="13" font-weight="600" letter-spacing="0.8" fill="#8292A0">UPSTREAM</text>
        <text x="688" y="1552" text-anchor="middle" font-family="Space Grotesk" font-size="28" font-weight="700" fill="#F0F4F8"><tspan fill="#FF4D3D">↑</tspan> 14.2 <tspan font-family="Plus Jakarta Sans" font-size="16" font-weight="500" fill="#8292A0">Mbps</tspan></text>
        <text x="688" y="1584" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="14" font-weight="500" fill="#52616E">39.4 MB</text>
    `

  return wrapPhonePromoFrame({
    headline: PLAY_STORE_PHONE_SCREENSHOTS[0].headline,
    screenSvgContent,
  })
}

// ============================================================================
// SCREENSHOT 02: SERVER PICKER SCREEN — "Fast Global Servers, Zero Lag"
// Matches clients/android/src/main/kotlin/dev/shuriko/vpn/ui/screens/ServerPickerScreen.kt
// ============================================================================
function buildScreenshot02LocationsSvg() {
  const servers = [
    {
      code: 'ch',
      country: 'Switzerland',
      sub: 'Zurich · ch-zrh-01',
      load: 18,
      ping: '24 ms',
      selected: true,
    },
    {
      code: 'se',
      country: 'Sweden',
      sub: 'Stockholm · se-sto-01',
      load: 22,
      ping: '31 ms',
      selected: false,
    },
    {
      code: 'de',
      country: 'Germany',
      sub: 'Frankfurt · de-fra-02',
      load: 29,
      ping: '19 ms',
      selected: false,
    },
    {
      code: 'nl',
      country: 'Netherlands',
      sub: 'Amsterdam · nl-ams-01',
      load: 34,
      ping: '22 ms',
      selected: false,
    },
    {
      code: 'gb',
      country: 'United Kingdom',
      sub: 'London · gb-lon-01',
      load: 27,
      ping: '28 ms',
      selected: false,
    },
    {
      code: 'us',
      country: 'United States',
      sub: 'New York · us-nyc-01',
      load: 41,
      ping: '74 ms',
      selected: false,
    },
    {
      code: 'jp',
      country: 'Japan',
      sub: 'Tokyo · jp-tyo-01',
      load: 19,
      ping: '112 ms',
      selected: false,
    },
  ]

  const rowsSvg = servers
    .map((s, idx) => {
      const y = 786 + idx * 134
      const bg = s.selected ? 'rgba(217,56,41,0.14)' : '#13181D'
      const fillW = Math.max(8, Math.round((s.load / 100) * 52))
      return `<g>
                <rect x="244" y="${y}" width="592" height="118" rx="20" fill="${bg}"/>
                ${renderFlagBadge(s.code, 268, y + 31, 56, 14)}
                <text x="342" y="${y + 54}" font-family="Plus Jakarta Sans" font-size="21" font-weight="600" fill="#F0F4F8">${escapeXml(s.country)}</text>
                <text x="342" y="${y + 84}" font-family="Plus Jakarta Sans" font-size="15.5" font-weight="500" fill="#8292A0">${escapeXml(s.sub)}</text>

                <!-- LoadIndicator (StatusChip.kt) -->
                <rect x="652" y="${y + 42}" width="52" height="6" rx="3" fill="#232C35"/>
                <rect x="652" y="${y + 42}" width="${fillW}" height="6" rx="3" fill="#00E676"/>
                <text x="754" y="${y + 50}" text-anchor="end" font-family="Space Grotesk" font-size="15" font-weight="600" fill="#8292A0">${s.load}%</text>
                <text x="754" y="${y + 82}" text-anchor="end" font-family="Plus Jakarta Sans" font-size="15" font-weight="500" fill="#8292A0">${s.ping}</text>

                ${
                  s.selected
                    ? `<circle cx="794" cy="${y + 59}" r="15" fill="#D93829"/>
                           <path d="M787,${y + 59} L792,${y + 64} L802,${y + 54}" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`
                    : `<circle cx="794" cy="${y + 59}" r="15" fill="#0E1216" stroke="rgba(240,244,248,0.14)" stroke-width="1.5"/>`
                }
            </g>`
    })
    .join('\n')

  const screenSvgContent = `
        <!-- ScreenTopBar: Exit Locations (ServerPickerScreen.kt) -->
        <rect x="244" y="372" width="44" height="44" rx="12" fill="#13181D"/>
        <path d="M259,391 L266,398 L273,391" fill="none" stroke="#F0F4F8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <text x="308" y="403" font-family="Space Grotesk" font-size="28" font-weight="700" fill="#F0F4F8">Exit Locations</text>
        <rect x="792" y="372" width="44" height="44" rx="12" fill="#13181D"/>
        <path d="M821,394 A8,8 0 1,1 814,386 M821,386 L821,394 L813,394" fill="none" stroke="#F0F4F8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>

        <!-- Compact Search Bar -->
        <rect x="244" y="436" width="592" height="58" rx="16" fill="#13181D" stroke="rgba(240,244,248,0.08)"/>
        <circle cx="276" cy="463" r="9" fill="none" stroke="#8292A0" stroke-width="2.2"/>
        <line x1="283" y1="470" x2="290" y2="477" stroke="#8292A0" stroke-width="2.2" stroke-linecap="round"/>
        <text x="306" y="471" font-family="Plus Jakarta Sans" font-size="18" font-weight="500" fill="#52616E">Search locations</text>

        <!-- Filter Chips -->
        <rect x="244" y="512" width="150" height="44" rx="22" fill="#D93829"/>
        <text x="319" y="540" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#FFFFFF">All Locations</text>

        <rect x="408" y="512" width="114" height="44" rx="22" fill="#13181D" stroke="rgba(240,244,248,0.08)"/>
        <text x="465" y="540" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#8292A0">Fastest</text>

        <rect x="536" y="512" width="126" height="44" rx="22" fill="#13181D" stroke="rgba(240,244,248,0.08)"/>
        <text x="599" y="540" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#8292A0">Low Load</text>

        <!-- OPTIMAL SERVER Section -->
        <text x="252" y="592" font-family="Plus Jakarta Sans" font-size="14" font-weight="600" letter-spacing="0.8" fill="#8292A0">OPTIMAL SERVER</text>
        <rect x="244" y="608" width="592" height="118" rx="22" fill="#13181D" stroke="rgba(240,244,248,0.10)" stroke-width="1.5"/>
        ${renderFlagBadge('is', 268, 639, 56, 14)}
        <text x="342" y="662" font-family="Plus Jakarta Sans" font-size="21" font-weight="600" fill="#F0F4F8">Iceland</text>
        <text x="342" y="692" font-family="Plus Jakarta Sans" font-size="15.5" font-weight="500" fill="#8292A0">Reykjavik · is-rek-01</text>
        <rect x="652" y="650" width="52" height="6" rx="3" fill="#232C35"/>
        <rect x="652" y="650" width="10" height="6" rx="3" fill="#00E676"/>
        <text x="754" y="658" text-anchor="end" font-family="Space Grotesk" font-size="15" font-weight="600" fill="#8292A0">14%</text>
        <text x="754" y="690" text-anchor="end" font-family="Plus Jakarta Sans" font-size="15" font-weight="500" fill="#8292A0">48 ms</text>
        <circle cx="794" cy="667" r="15" fill="#0E1216" stroke="rgba(240,244,248,0.14)" stroke-width="1.5"/>

        <!-- ALL LOCATIONS Section -->
        <text x="252" y="768" font-family="Plus Jakarta Sans" font-size="14" font-weight="600" letter-spacing="0.8" fill="#8292A0">ALL LOCATIONS</text>
        <text x="828" y="768" text-anchor="end" font-family="Space Grotesk" font-size="14" font-weight="600" fill="#8292A0">10</text>
        ${rowsSvg}
    `

  return wrapPhonePromoFrame({
    headline: PLAY_STORE_PHONE_SCREENSHOTS[1].headline,
    screenSvgContent,
  })
}

// ============================================================================
// SCREENSHOT 03: SETTINGS SCREEN — "You Control Which Apps Connect"
// Matches clients/android/src/main/kotlin/dev/shuriko/vpn/ui/screens/SettingsScreen.kt
// ============================================================================
function buildScreenshot03SettingsSvg() {
  const screenSvgContent = `
        <!-- ScreenTopBar: Settings (SettingsScreen.kt) -->
        <rect x="244" y="372" width="44" height="44" rx="12" fill="#13181D"/>
        <path d="M273,394 L259,394 M265,388 L259,394 L265,400" fill="none" stroke="#F0F4F8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <text x="308" y="396" font-family="Space Grotesk" font-size="26" font-weight="700" fill="#F0F4F8">Settings</text>
        <text x="308" y="420" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="500" fill="#8292A0">Tunnel security, appearance &amp; account</text>
        <rect x="792" y="372" width="44" height="44" rx="12" fill="#13181D"/>
        <rect x="806" y="386" width="16" height="16" rx="4" fill="none" stroke="#8292A0" stroke-width="2"/>

        <!-- APPEARANCE Section -->
        <text x="252" y="462" font-family="Plus Jakarta Sans" font-size="13.5" font-weight="600" letter-spacing="0.8" fill="#8292A0">APPEARANCE</text>
        <rect x="244" y="476" width="592" height="156" rx="20" fill="#13181D"/>
        <text x="272" y="514" font-family="Plus Jakarta Sans" font-size="20" font-weight="600" fill="#F0F4F8">App Theme</text>
        <text x="808" y="514" text-anchor="end" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#8292A0">Dark</text>
        <text x="272" y="540" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="500" fill="#8292A0">Obsidian dark appearance for low-light environments</text>

        <!-- Segmented Control: System | Dark | Light -->
        <rect x="272" y="558" width="536" height="54" rx="14" fill="#0E1216"/>
        <text x="361" y="591" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#8292A0">System</text>
        <rect x="452" y="564" width="176" height="42" rx="10" fill="#1A2128"/>
        <text x="540" y="591" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#F0F4F8">Dark</text>
        <text x="719" y="591" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#8292A0">Light</text>

        <!-- TUNNEL & CRYPTOGRAPHY Section -->
        <text x="252" y="668" font-family="Plus Jakarta Sans" font-size="13.5" font-weight="600" letter-spacing="0.8" fill="#8292A0">TUNNEL &amp; CRYPTOGRAPHY</text>
        <rect x="244" y="682" width="592" height="534" rx="20" fill="#13181D"/>

        <!-- Row 1: Kill Switch -->
        <text x="272" y="726" font-family="Plus Jakarta Sans" font-size="20" font-weight="600" fill="#F0F4F8">Kill Switch</text>
        <text x="272" y="752" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="500" fill="#8292A0">Keep TUN interface locked if path drops unexpectedly</text>
        <rect x="742" y="712" width="66" height="38" rx="19" fill="#D93829"/>
        <circle cx="789" cy="731" r="14" fill="#FFFFFF"/>
        <line x1="272" y1="778" x2="808" y2="778" stroke="rgba(240,244,248,0.06)"/>

        <!-- Row 2: Battery Optimization -->
        <text x="272" y="818" font-family="Plus Jakarta Sans" font-size="20" font-weight="600" fill="#F0F4F8">Battery Optimization</text>
        <text x="272" y="844" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="500" fill="#8292A0">Excluded from restrictions for uninterrupted sessions</text>
        <rect x="708" y="802" width="100" height="34" rx="10" fill="rgba(0,230,118,0.12)"/>
        <text x="758" y="824" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="700" fill="#00E676">Excluded</text>
        <line x1="272" y1="870" x2="808" y2="870" stroke="rgba(240,244,248,0.06)"/>

        <!-- Row 3: VPN Protocol -->
        <text x="272" y="910" font-family="Plus Jakarta Sans" font-size="20" font-weight="600" fill="#F0F4F8">VPN Protocol</text>
        <text x="272" y="936" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="500" fill="#8292A0">Kernel WireGuard tunnel protocol</text>
        <text x="786" y="924" text-anchor="end" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#FF4D3D">Automatic</text>
        <text x="808" y="924" text-anchor="end" font-family="Space Grotesk" font-size="18" font-weight="700" fill="#8292A0">&gt;</text>
        <line x1="272" y1="962" x2="808" y2="962" stroke="rgba(240,244,248,0.06)"/>

        <!-- Row 4: Local Network -->
        <text x="272" y="1002" font-family="Plus Jakarta Sans" font-size="20" font-weight="600" fill="#F0F4F8">Local Network</text>
        <text x="272" y="1028" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="500" fill="#8292A0">Allow LAN printers, casting &amp; local devices</text>
        <text x="786" y="1016" text-anchor="end" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#FF4D3D">Allow LAN</text>
        <text x="808" y="1016" text-anchor="end" font-family="Space Grotesk" font-size="18" font-weight="700" fill="#8292A0">&gt;</text>
        <line x1="272" y1="1054" x2="808" y2="1054" stroke="rgba(240,244,248,0.06)"/>

        <!-- Row 5: DNS Servers -->
        <text x="272" y="1094" font-family="Plus Jakarta Sans" font-size="20" font-weight="600" fill="#F0F4F8">DNS Servers</text>
        <text x="272" y="1120" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="500" fill="#8292A0">1.1.1.1 / 1.0.0.1 encrypted resolver</text>
        <text x="786" y="1108" text-anchor="end" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#FF4D3D">Cloudflare</text>
        <text x="808" y="1108" text-anchor="end" font-family="Space Grotesk" font-size="18" font-weight="700" fill="#8292A0">&gt;</text>
        <line x1="272" y1="1146" x2="808" y2="1146" stroke="rgba(240,244,248,0.06)"/>

        <!-- Row 6: Split Tunneling -->
        <text x="272" y="1182" font-family="Plus Jakarta Sans" font-size="20" font-weight="600" fill="#F0F4F8">Split Tunneling</text>
        <text x="272" y="1204" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="500" fill="#8292A0">Only selected apps route through the VPN</text>
        <text x="786" y="1194" text-anchor="end" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#FF4D3D">Include Apps</text>
        <text x="808" y="1194" text-anchor="end" font-family="Space Grotesk" font-size="18" font-weight="700" fill="#8292A0">&gt;</text>

        <!-- Expandable SplitTunnelAppsCard -->
        <rect x="244" y="1236" width="592" height="516" rx="20" fill="#13181D"/>
        <text x="272" y="1280" font-family="Plus Jakarta Sans" font-size="20" font-weight="600" fill="#F0F4F8">Apps Routed via VPN</text>
        <rect x="698" y="1256" width="110" height="34" rx="17" fill="rgba(217,56,41,0.16)"/>
        <text x="753" y="1278" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="14" font-weight="700" fill="#FF4D3D">3 selected</text>

        <!-- App 1: Signal -->
        <rect x="268" y="1306" width="544" height="92" rx="16" fill="rgba(217,56,41,0.10)"/>
        <rect x="288" y="1328" width="48" height="48" rx="12" fill="#3A76F0"/>
        <text x="312" y="1360" text-anchor="middle" font-family="Space Grotesk" font-size="22" font-weight="700" fill="#FFFFFF">S</text>
        <text x="354" y="1348" font-family="Plus Jakarta Sans" font-size="18.5" font-weight="600" fill="#F0F4F8">Signal</text>
        <text x="354" y="1374" font-family="Plus Jakarta Sans" font-size="14" font-weight="500" fill="#8292A0">org.thoughtcrime.securesms</text>
        <rect x="762" y="1337" width="30" height="30" rx="8" fill="#D93829"/>
        <path d="M770,1352 L775,1357 L785,1346" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>

        <!-- App 2: Chrome -->
        <rect x="268" y="1410" width="544" height="92" rx="16" fill="rgba(217,56,41,0.10)"/>
        <rect x="288" y="1432" width="48" height="48" rx="12" fill="#EA4335"/>
        <text x="312" y="1464" text-anchor="middle" font-family="Space Grotesk" font-size="22" font-weight="700" fill="#FFFFFF">C</text>
        <text x="354" y="1452" font-family="Plus Jakarta Sans" font-size="18.5" font-weight="600" fill="#F0F4F8">Chrome</text>
        <text x="354" y="1478" font-family="Plus Jakarta Sans" font-size="14" font-weight="500" fill="#8292A0">com.android.chrome</text>
        <rect x="762" y="1441" width="30" height="30" rx="8" fill="#D93829"/>
        <path d="M770,1456 L775,1461 L785,1450" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>

        <!-- App 3: Firefox -->
        <rect x="268" y="1514" width="544" height="92" rx="16" fill="rgba(217,56,41,0.10)"/>
        <rect x="288" y="1536" width="48" height="48" rx="12" fill="#FF7139"/>
        <text x="312" y="1568" text-anchor="middle" font-family="Space Grotesk" font-size="22" font-weight="700" fill="#FFFFFF">F</text>
        <text x="354" y="1556" font-family="Plus Jakarta Sans" font-size="18.5" font-weight="600" fill="#F0F4F8">Firefox</text>
        <text x="354" y="1582" font-family="Plus Jakarta Sans" font-size="14" font-weight="500" fill="#8292A0">org.mozilla.firefox</text>
        <rect x="762" y="1545" width="30" height="30" rx="8" fill="#D93829"/>
        <path d="M770,1560 L775,1565 L785,1554" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>

        <!-- App 4: Google Maps (Unchecked) -->
        <rect x="268" y="1618" width="544" height="92" rx="16" fill="#0E1216"/>
        <rect x="288" y="1640" width="48" height="48" rx="12" fill="#34A853"/>
        <text x="312" y="1672" text-anchor="middle" font-family="Space Grotesk" font-size="22" font-weight="700" fill="#FFFFFF">M</text>
        <text x="354" y="1660" font-family="Plus Jakarta Sans" font-size="18.5" font-weight="600" fill="#F0F4F8">Google Maps</text>
        <text x="354" y="1686" font-family="Plus Jakarta Sans" font-size="14" font-weight="500" fill="#8292A0">com.google.android.apps.maps</text>
        <rect x="762" y="1649" width="30" height="30" rx="8" fill="none" stroke="rgba(240,244,248,0.22)" stroke-width="2"/>
    `

  return wrapPhonePromoFrame({
    headline: PLAY_STORE_PHONE_SCREENSHOTS[2].headline,
    screenSvgContent,
  })
}

// ============================================================================
// SCREENSHOT 04: PRO & UNLIMITED FREE TIER SCREEN — "Unlimited 24/7 Access"
// Matches clients/android/src/main/kotlin/dev/shuriko/vpn/ui/screens/ProScreen.kt
// ============================================================================
function buildScreenshot04ProSvg() {
  const benefits = [
    'All global WireGuard exit locations unlocked',
    'Works across Android, iOS, Windows, and Linux',
    'Rolling 24-hour blind tokens — never watch an ad',
    'Zero-knowledge billing: exit nodes never see your ID',
  ]

  const benefitsSvg = benefits
    .map((b, i) => {
      const y = 602 + i * 56
      return `<g>
                <circle cx="294" cy="${y - 6}" r="13" fill="rgba(0,230,118,0.14)"/>
                <path d="M288,${y - 6} L292.5,${y - 1.5} L301,${y - 10}" fill="none" stroke="#00E676" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
                <text x="322" y="${y}" font-family="Plus Jakarta Sans" font-size="18" font-weight="500" fill="#F0F4F8">${escapeXml(b)}</text>
            </g>`
    })
    .join('\n')

  const screenSvgContent = `
        <!-- ScreenTopBar: Shuriko Pro (ProScreen.kt) -->
        <rect x="244" y="372" width="44" height="44" rx="12" fill="#13181D"/>
        <path d="M273,394 L259,394 M265,388 L259,394 L265,400" fill="none" stroke="#F0F4F8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <text x="308" y="396" font-family="Space Grotesk" font-size="26" font-weight="700" fill="#F0F4F8">Shuriko Pro</text>
        <text x="308" y="420" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="500" fill="#8292A0">Unlinkable high-speed global access</text>

        <!-- Hero Pro Card -->
        <rect x="244" y="452" width="592" height="546" rx="24" fill="#13181D" stroke="rgba(217,56,41,0.55)" stroke-width="1.5"/>
        <circle cx="304" cy="516" r="28" fill="rgba(217,56,41,0.16)"/>
        <path d="M304,499 L308.5,509.5 L320,511 L311.5,518.5 L314,530 L304,524 L294,530 L296.5,518.5 L288,511 L299.5,509.5 Z" fill="#FF4D3D"/>
        <text x="348" y="506" font-family="Plus Jakarta Sans" font-size="14" font-weight="700" letter-spacing="0.8" fill="#D93829">SHURIKO PRO</text>
        <text x="348" y="536" font-family="Space Grotesk" font-size="26" font-weight="700" fill="#F0F4F8">Full network, zero ads</text>

        ${benefitsSvg}

        <!-- Subscribe CTA Button -->
        <rect x="276" y="838" width="528" height="62" rx="14" fill="#D93829"/>
        <text x="540" y="876" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="18.5" font-weight="700" fill="#FFFFFF">Subscribe Monthly via Stripe</text>

        <rect x="276" y="914" width="528" height="58" rx="14" fill="none" stroke="rgba(240,244,248,0.12)" stroke-width="1.5"/>
        <text x="540" y="950" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="17" font-weight="600" fill="#8292A0">Check Subscription Status</text>

        <!-- Free Tier Comparison Card (ProScreen.kt lines 236-260) -->
        <rect x="244" y="1024" width="592" height="236" rx="24" fill="#13181D"/>
        <text x="276" y="1068" font-family="Plus Jakarta Sans" font-size="14" font-weight="700" letter-spacing="0.8" fill="#8292A0">FREE TIER INCLUDED</text>
        <text x="276" y="1104" font-family="Space Grotesk" font-size="24" font-weight="700" fill="#F0F4F8">6-Hour Rewarded Windows</text>
        <text x="276" y="1142" font-family="Plus Jakarta Sans" font-size="16.5" font-weight="500" fill="#8292A0">
            <tspan x="276" dy="0">Free accounts use the exact same blind signature</tspan>
            <tspan x="276" dy="28">cryptography and WireGuard kernel encryption, funded</tspan>
            <tspan x="276" dy="28">by one short ad per 6-hour window — renewable 24/7</tspan>
            <tspan x="276" dy="28">as many times as you want with zero data caps.</tspan>
        </text>

        <!-- Privacy Guarantee Footnote (ProScreen.kt lines 263-283) -->
        <rect x="244" y="1286" width="592" height="148" rx="20" fill="#0E1216"/>
        <circle cx="290" cy="1340" r="14" fill="rgba(0,230,118,0.14)"/>
        <path d="M284,1340 L288.5,1344.5 L297,1336" fill="none" stroke="#00E676" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        <text x="320" y="1334" font-family="Plus Jakarta Sans" font-size="16" font-weight="500" fill="#8292A0">
            <tspan x="320" dy="0">Billing providers only update your account expiry</tspan>
            <tspan x="320" dy="26">while VPN exit nodes verify unlinkable blind tokens</tspan>
            <tspan x="320" dy="26">without ever knowing who you are.</tspan>
        </text>

        <!-- Legal Footer Links -->
        <text x="540" y="1496" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="16" font-weight="600" fill="#8292A0">Terms of Use   ·   Privacy Policy</text>
    `

  return wrapPhonePromoFrame({
    headline: PLAY_STORE_PHONE_SCREENSHOTS[3].headline,
    screenSvgContent,
  })
}

// ============================================================================
// SCREENSHOT 05: AUTH SCREEN — "Start Instantly with Guest Mode"
// Matches clients/android/src/main/kotlin/dev/shuriko/vpn/ui/screens/AuthScreen.kt
// ============================================================================
function buildScreenshot05AuthSvg() {
  const screenSvgContent = `
        <!-- ShurikoWordmark(large = true) (AuthScreen.kt line 114) -->
        <text x="248" y="438" font-family="Space Grotesk" font-size="34" font-weight="700" letter-spacing="3.8" fill="#F0F4F8">SHURI<tspan fill="#D93829">KO</tspan></text>
        <rect x="434" y="414" width="50" height="26" rx="7" fill="#1A2128"/>
        <text x="459" y="432" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="13" font-weight="700" letter-spacing="1.2" fill="#8292A0">VPN</text>

        <!-- Headline & Subtitle (AuthScreen.kt lines 118-130) -->
        <text x="248" y="504" font-family="Space Grotesk" font-size="31" font-weight="700" fill="#F0F4F8">
            <tspan x="248" dy="0">Zero-link privacy, engineered</tspan>
            <tspan x="248" dy="40">with blind signatures.</tspan>
        </text>
        <text x="248" y="592" font-family="Plus Jakarta Sans" font-size="17" font-weight="500" fill="#8292A0">
            <tspan x="248" dy="0">Your account authorizes anonymous RSA-PSS blind</tspan>
            <tspan x="248" dy="26">tokens. Exit nodes verify the cryptographic signature</tspan>
            <tspan x="248" dy="26">without ever learning who you are.</tspan>
        </text>

        <!-- FlowRow TrustFeaturePills (AuthScreen.kt lines 134-141) -->
        <rect x="248" y="674" width="234" height="44" rx="12" fill="#13181D"/>
        <circle cx="272" cy="696" r="6" fill="#D93829"/>
        <text x="288" y="702" font-family="Plus Jakarta Sans" font-size="15" font-weight="600" fill="#8292A0">RSAPBSSA Blind Tokens</text>

        <rect x="494" y="674" width="184" height="44" rx="12" fill="#13181D"/>
        <circle cx="518" cy="696" r="6" fill="#D93829"/>
        <text x="534" y="702" font-family="Plus Jakarta Sans" font-size="15" font-weight="600" fill="#8292A0">Unlinkable Nodes</text>

        <rect x="248" y="730" width="204" height="44" rx="12" fill="#13181D"/>
        <circle cx="272" cy="752" r="6" fill="#D93829"/>
        <text x="288" y="758" font-family="Plus Jakarta Sans" font-size="15" font-weight="600" fill="#8292A0">WireGuard® Kernel</text>

        <!-- Unified Auth Card (AuthScreen.kt lines 146-381) -->
        <rect x="244" y="808" width="592" height="638" rx="24" fill="#13181D"/>
        <text x="276" y="860" font-family="Space Grotesk" font-size="26" font-weight="700" fill="#F0F4F8">Continue with Email</text>
        <text x="276" y="892" font-family="Plus Jakarta Sans" font-size="15" font-weight="500" fill="#8292A0">Signs in to your account or creates one automatically.</text>

        <!-- Email Field (ShurikoCompactTextField) -->
        <text x="276" y="942" font-family="Plus Jakarta Sans" font-size="14" font-weight="600" fill="#8292A0">Email address</text>
        <rect x="276" y="954" width="528" height="62" rx="14" fill="#0E1216" stroke="rgba(240,244,248,0.12)" stroke-width="1.5"/>
        <text x="300" y="992" font-family="Plus Jakarta Sans" font-size="18" font-weight="500" fill="#F0F4F8">you@domain.com</text>

        <!-- Password Field (ShurikoCompactTextField) -->
        <text x="276" y="1056" font-family="Plus Jakarta Sans" font-size="14" font-weight="600" fill="#8292A0">Password</text>
        <rect x="276" y="1068" width="528" height="62" rx="14" fill="#0E1216" stroke="rgba(240,244,248,0.12)" stroke-width="1.5"/>
        <text x="300" y="1107" font-family="Space Grotesk" font-size="22" font-weight="700" letter-spacing="3" fill="#F0F4F8">••••••••••••</text>

        <!-- Primary Button: Continue to Tunnel -->
        <rect x="276" y="1162" width="528" height="64" rx="14" fill="#D93829"/>
        <text x="540" y="1201" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="18.5" font-weight="700" fill="#FFFFFF">Continue to Tunnel</text>

        <!-- OR Divider -->
        <line x1="276" y1="1264" x2="504" y2="1264" stroke="rgba(240,244,248,0.08)" stroke-width="1.5"/>
        <text x="540" y="1270" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="14" font-weight="600" fill="#8292A0">OR</text>
        <line x1="576" y1="1264" x2="804" y2="1264" stroke="rgba(240,244,248,0.08)" stroke-width="1.5"/>

        <!-- Outlined Guest Button: Continue as Guest -->
        <rect x="276" y="1302" width="528" height="64" rx="14" fill="#1A2128" stroke="#D93829" stroke-opacity="0.55" stroke-width="1.5"/>
        <circle cx="432" cy="1328" r="6" fill="none" stroke="#F0F4F8" stroke-width="2"/>
        <path d="M421,1344 C421,1338 443,1338 443,1344" fill="none" stroke="#F0F4F8" stroke-width="2" stroke-linecap="round"/>
        <text x="554" y="1341" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="18.5" font-weight="700" fill="#F0F4F8">Continue as Guest</text>

        <text x="540" y="1414" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="500" fill="#8292A0">Instant one-tap access — no email required</text>

        <!-- Legal Footer Notice (AuthScreen.kt lines 442-450) -->
        <text x="540" y="1496" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="14.5" font-weight="500" fill="#8292A0">
            <tspan x="540" dy="0">By continuing, you agree to our </tspan>
            <tspan fill="#FF4D3D" font-weight="600">Terms of Use</tspan>
            <tspan x="540" dy="24">and acknowledge our </tspan>
            <tspan fill="#FF4D3D" font-weight="600">Privacy Policy</tspan><tspan>.</tspan>
        </text>
    `

  return wrapPhonePromoFrame({
    headline: PLAY_STORE_PHONE_SCREENSHOTS[4].headline,
    screenSvgContent,
  })
}

// ============================================================================
// SCREENSHOT 06: VPN SERVICE & ZERO-LOG DISCLOSURE — "Zero Logs. Ever."
// Matches strings.xml (vpn_disclosure_title / vpn_disclosure_message) & ShurikoModal.kt
// ============================================================================
function buildScreenshot06DisclosureSvg() {
  const screenSvgContent = `
        <!-- Background HomeScreen in DISCONNECTED state (dimmed under modal scrim) -->
        <g opacity="0.38">
            <text x="244" y="408" font-family="Space Grotesk" font-size="28" font-weight="700" letter-spacing="3.2" fill="#F0F4F8">SHURI<tspan fill="#D93829">KO</tspan></text>
            <rect x="392" y="387" width="44" height="24" rx="6" fill="#1A2128"/>
            <text x="414" y="404" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="12" font-weight="700" letter-spacing="1" fill="#52616E">VPN</text>
            <rect x="792" y="376" width="44" height="44" rx="12" fill="#13181D"/>
            <circle cx="814" cy="398" r="8.5" fill="none" stroke="#8292A0" stroke-width="2.4"/>

            <!-- StatusChip: DISCONNECTED -->
            <rect x="442" y="484" width="196" height="38" rx="19" fill="#13181D"/>
            <circle cx="468" cy="503" r="5.5" fill="#52616E"/>
            <text x="550" y="509" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="15" font-weight="700" letter-spacing="0.8" fill="#8292A0">DISCONNECTED</text>

            <text x="540" y="592" text-anchor="middle" font-family="Space Grotesk" font-size="68" font-weight="700" letter-spacing="-1.5" fill="#52616E">00:00:00</text>

            <circle cx="540" cy="900" r="156" fill="none" stroke="rgba(130,146,160,0.38)" stroke-width="3.5"/>
            <circle cx="540" cy="900" r="134" fill="#101418" stroke="rgba(240,244,248,0.06)" stroke-width="1.5"/>
            ${renderShurikenSymbol(540, 900, 120, 'rgba(240,244,248,0.45)')}

            <text x="540" y="1136" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="18" font-weight="700" letter-spacing="1.4" fill="#8292A0">TAP TO VANISH</text>
            <text x="540" y="1166" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="15" font-weight="500" fill="#52616E">Watch a reward ad for 6h connection</text>

            <rect x="244" y="1352" width="592" height="106" rx="20" fill="#13181D"/>
            ${renderFlagBadge('ch', 268, 1379, 52, 13)}
            <text x="338" y="1399" font-family="Plus Jakarta Sans" font-size="22" font-weight="600" fill="#F0F4F8">Switzerland</text>
            <circle cx="345" cy="1424" r="4.5" fill="#00E676"/>
            <text x="358" y="1430" font-family="Plus Jakarta Sans" font-size="16" font-weight="500" fill="#8292A0">Node ch-zrh-01 · 18% load</text>

            <rect x="244" y="1476" width="592" height="136" rx="20" fill="#13181D"/>
            <text x="392" y="1512" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="13" font-weight="600" letter-spacing="0.8" fill="#8292A0">DOWNSTREAM</text>
            <text x="392" y="1552" text-anchor="middle" font-family="Space Grotesk" font-size="28" font-weight="700" fill="#8292A0">↓ 0.0 Mbps</text>
            <text x="392" y="1584" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="14" font-weight="500" fill="#52616E">0 B session</text>
            <line x1="540" y1="1498" x2="540" y2="1590" stroke="rgba(240,244,248,0.07)" stroke-width="1.5"/>
            <text x="688" y="1512" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="13" font-weight="600" letter-spacing="0.8" fill="#8292A0">UPSTREAM</text>
            <text x="688" y="1552" text-anchor="middle" font-family="Space Grotesk" font-size="28" font-weight="700" fill="#8292A0">↑ 0.0 Mbps</text>
            <text x="688" y="1584" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="14" font-weight="500" fill="#52616E">0 B session</text>
        </g>

        <!-- Scrim Overlay (Color.Black.copy(alpha = 0.68f) from ShurikoModal.kt line 155) -->
        <rect x="212" y="352" width="656" height="1444" fill="rgba(0,0,0,0.68)"/>

        <!-- ShurikoVpnDisclosureModal (ShurikoModal.kt lines 412-539) -->
        <rect x="244" y="748" width="592" height="444" rx="24" fill="#13181D" stroke="rgba(240,244,248,0.12)" stroke-width="1.5"/>

        <text x="280" y="808" font-family="Space Grotesk" font-size="26" font-weight="700" fill="#F0F4F8">VPN Service &amp; Zero-Log Disclosure</text>

        <!-- Exact strings.xml vpn_disclosure_message -->
        <text x="280" y="854" font-family="Plus Jakarta Sans" font-size="17.5" font-weight="500" fill="#8292A0">
            <tspan x="280" dy="0">Shuriko VPN uses Android VpnService to route</tspan>
            <tspan x="280" dy="28">traffic through an encrypted WireGuard® tunnel to</tspan>
            <tspan x="280" dy="28">RAM-only exit nodes. Nodes verify anonymous blind</tspan>
            <tspan x="280" dy="28">tokens and never log, inspect, or sell your browsing</tspan>
            <tspan x="280" dy="28">or DNS activity.</tspan>
        </text>

        <!-- Exact strings.xml vpn_disclosure_legal_prefix + links -->
        <text x="280" y="1032" font-family="Plus Jakarta Sans" font-size="17" font-weight="500" fill="#8292A0">
            <tspan x="280" dy="0">By continuing, you agree to our </tspan>
            <tspan fill="#FF4D3D" font-weight="600" text-decoration="underline">Terms of Use</tspan>
            <tspan> and</tspan>
            <tspan x="280" dy="26">acknowledge our </tspan>
            <tspan fill="#FF4D3D" font-weight="600" text-decoration="underline">Privacy Policy</tspan><tspan>.</tspan>
        </text>

        <!-- CompactModalButton actions (Cancel + Agree & Continue) -->
        <rect x="466" y="1104" width="128" height="54" rx="12" fill="none" stroke="rgba(240,244,248,0.16)" stroke-width="1.5"/>
        <text x="530" y="1138" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="16.5" font-weight="600" fill="#F0F4F8">Cancel</text>

        <rect x="610" y="1104" width="190" height="54" rx="12" fill="#D93829"/>
        <text x="705" y="1138" text-anchor="middle" font-family="Plus Jakarta Sans" font-size="16.5" font-weight="700" fill="#FFFFFF">Agree &amp; Continue</text>
    `

  return wrapPhonePromoFrame({
    headline: PLAY_STORE_PHONE_SCREENSHOTS[5].headline,
    screenSvgContent,
  })
}

function renderSvgToPngBuffer(svgString, width) {
  const resvg = new Resvg(svgString, {
    fitTo: {
      mode: 'width',
      value: width,
    },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: false,
      defaultFontFamily: 'Plus Jakarta Sans',
    },
    background: '#0B0E11',
  })
  const pngData = resvg.render()
  return pngData.asPng()
}

export async function generatePlayStoreAssets() {
  await mkdir(androidPlaystoreDir, { recursive: true })
  await mkdir(publicPlaystoreDir, { recursive: true })

  const jobs = [
    {
      filename: 'feature_graphic_1024x500.png',
      width: 1024,
      height: 500,
      svg: buildFeatureGraphicSvg(),
    },
    {
      filename: '01_home_protected_1080x1920.png',
      width: 1080,
      height: 1920,
      svg: buildScreenshot01HomeSvg(),
    },
    {
      filename: '02_exit_locations_1080x1920.png',
      width: 1080,
      height: 1920,
      svg: buildScreenshot02LocationsSvg(),
    },
    {
      filename: '03_tunnel_cryptography_settings_1080x1920.png',
      width: 1080,
      height: 1920,
      svg: buildScreenshot03SettingsSvg(),
    },
    {
      filename: '04_shuriko_pro_entitlement_1080x1920.png',
      width: 1080,
      height: 1920,
      svg: buildScreenshot04ProSvg(),
    },
    {
      filename: '05_blind_signature_auth_1080x1920.png',
      width: 1080,
      height: 1920,
      svg: buildScreenshot05AuthSvg(),
    },
    {
      filename: '06_vpn_disclosure_zero_log_1080x1920.png',
      width: 1080,
      height: 1920,
      svg: buildScreenshot06DisclosureSvg(),
    },
  ]

  const results = []
  for (const job of jobs) {
    const pngBuffer = renderSvgToPngBuffer(job.svg, job.width)
    const androidTarget = join(androidPlaystoreDir, job.filename)
    const publicTarget = join(publicPlaystoreDir, job.filename)
    await writeFile(androidTarget, pngBuffer)
    await writeFile(publicTarget, pngBuffer)
    results.push({
      filename: job.filename,
      width: job.width,
      height: job.height,
      bytes: pngBuffer.byteLength,
    })
  }

  // Copy 512x512 launcher icon into public/playstore so it is downloadable from the web page too
  const iconSrc = join(androidPlaystoreDir, 'ic_launcher-playstore.png')
  const iconDst = join(publicPlaystoreDir, 'ic_launcher-playstore.png')
  try {
    await copyFile(iconSrc, iconDst)
  } catch {
    // Ignore if iconSrc is not found
  }

  // Write machine-readable listing-metadata.json to both directories
  const metadataJson = JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      textAssets: {
        ...PLAY_STORE_TEXT_ASSETS,
        appNameLength: PLAY_STORE_TEXT_ASSETS.appName.length,
        shortDescriptionLength: PLAY_STORE_TEXT_ASSETS.shortDescription.length,
        fullDescriptionLength: PLAY_STORE_TEXT_ASSETS.fullDescription.length,
      },
      searchPhrases: PLAY_STORE_SEARCH_PHRASES,
      imageAssets: PLAY_STORE_IMAGE_ASSETS,
      phoneScreenshots: PLAY_STORE_PHONE_SCREENSHOTS,
      renderedFiles: results,
    },
    null,
    2,
  )

  await writeFile(join(androidPlaystoreDir, 'listing-metadata.json'), metadataJson, 'utf8')
  await writeFile(join(publicPlaystoreDir, 'listing-metadata.json'), metadataJson, 'utf8')

  return results
}

if (process.argv[1] && process.argv[1].endsWith('generate-playstore-assets.mjs')) {
  const generated = await generatePlayStoreAssets()
  console.log('Generated Google Play Store assets:', generated)
}
