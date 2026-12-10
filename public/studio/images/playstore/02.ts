// SPDX-License-Identifier: AGPL-3.0-only
import { FONTS } from '@studio/tokens.mjs';

import {
    ICONS,
    inlineLogo,
    LOGO_DARK_BG,
    type PlaystoreLogos,
    renderSlideShell,
} from '@playstore/shared';

export function renderSlide02(logos: PlaystoreLogos): string {
    const extraCss = `
    .orbit-scene {
        width: 960px;
        height: 1080px;
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .orbit-rings {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
    }
    .center-hub {
        position: relative;
        z-index: 4;
        width: 310px;
        height: 310px;
        border-radius: 50%;
        background: ${LOGO_DARK_BG};
        border: 8px solid #FFFFFF;
        box-shadow: 0 0 0 3px #D93829, 0 28px 60px -16px rgba(16, 21, 26, 0.36);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
    }
    .hub-label {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 22px;
        font-weight: 700;
        letter-spacing: 0.14em;
        color: #00E676;
    }
    .sat-chip {
        position: absolute;
        z-index: 5;
        width: 224px;
        padding: 24px 20px;
        border-radius: 30px;
        background: #FFFFFF;
        border: 2px solid #E2DCD0;
        box-shadow: 0 10px 24px rgba(16, 21, 26, 0.08), 0 26px 48px -18px rgba(16, 21, 26, 0.16);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        text-align: center;
    }
    .sat-chip.dark {
        background: #0F1317;
        border-color: #25303A;
        color: #FFFFFF;
    }
    .sat-icon {
        width: 68px;
        height: 68px;
        border-radius: 20px;
        background: #FDF1EF;
        border: 1.5px solid #F3CBC6;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .sat-icon.green {
        background: #EAF8F0;
        border-color: #BCE5CE;
    }
    .sat-chip.dark .sat-icon {
        background: #1B232C;
        border-color: #2E3A47;
    }
    .sat-title {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 26px;
        font-weight: 700;
        line-height: 1.15;
    }
    .pos-1 { top: 44px; left: 368px; }
    .pos-2 { top: 242px; right: 24px; }
    .pos-3 { bottom: 252px; right: 24px; }
    .pos-4 { bottom: 54px; left: 368px; }
    .pos-5 { bottom: 252px; left: 24px; }
    .pos-6 { top: 242px; left: 24px; }

    .pro-footer-pill {
        margin-bottom: 66px;
        padding: 24px 40px;
        border-radius: 999px;
        background: #0F1317;
        border: 2px solid #25303A;
        color: #F0F4F8;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 27px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        gap: 16px;
        box-shadow: 0 20px 40px -16px rgba(16, 21, 26, 0.3);
    }
    .pro-tag {
        padding: 6px 16px;
        border-radius: 999px;
        background: #D93829;
        color: #FFFFFF;
        font-size: 20px;
        font-weight: 700;
        letter-spacing: 0.06em;
    }
    `;

    const stageHtml = `
    <div class="orbit-scene">
        <svg class="orbit-rings" viewBox="0 0 960 1080" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="480" cy="535" r="245" stroke="#D9D2C4" stroke-width="2.5"/>
            <circle cx="480" cy="535" r="355" stroke="#D9D2C4" stroke-width="2.5" stroke-dasharray="10 10"/>
            <circle cx="480" cy="535" r="455" stroke="#E2DCD0" stroke-width="2"/>
            <line x1="480" y1="210" x2="480" y2="860" stroke="#E5DFD2" stroke-width="2"/>
            <line x1="180" y1="360" x2="780" y2="710" stroke="#E5DFD2" stroke-width="2"/>
            <line x1="780" y1="360" x2="180" y2="710" stroke="#E5DFD2" stroke-width="2"/>
        </svg>

        <div class="center-hub">
            ${inlineLogo(logos.red, 146)}
            <span class="hub-label">AD-FREE</span>
        </div>

        <div class="sat-chip pos-1">
            <div class="sat-icon">${ICONS.ban('#C5281A', 34)}</div>
            <div class="sat-title">Zero Ads</div>
        </div>
        <div class="sat-chip dark pos-2">
            <div class="sat-icon">${ICONS.zap('#FF4D3D', 34)}</div>
            <div class="sat-title">WireGuard&#xAE;</div>
        </div>
        <div class="sat-chip pos-3">
            <div class="sat-icon green">${ICONS.userCheck('#008A3B', 34)}</div>
            <div class="sat-title">Guest Mode</div>
        </div>
        <div class="sat-chip dark pos-4">
            <div class="sat-icon">${ICONS.refresh('#00E676', 34)}</div>
            <div class="sat-title">Monthly Reset</div>
        </div>
        <div class="sat-chip pos-5">
            <div class="sat-icon green">${ICONS.globe('#008A3B', 34)}</div>
            <div class="sat-title">Private DNS</div>
        </div>
        <div class="sat-chip dark pos-6">
            <div class="sat-icon">${ICONS.eyeOff('#FF4D3D', 34)}</div>
            <div class="sat-title">Zero Trackers</div>
        </div>
    </div>

    <div class="pro-footer-pill">
        <span class="pro-tag">SHURIKO PRO</span>
        <span>Go unlimited anytime via Google Play</span>
    </div>`;

    return renderSlideShell({
        logos,
        showBrand: true,
        headlineHtml: '<span class="crimson">2 GB free</span><br />every month',
        sublineHtml: '<p class="hero-subline">No ads &middot; No credit card &middot; No email needed</p>',
        stageHtml,
        extraCss,
    });
}
