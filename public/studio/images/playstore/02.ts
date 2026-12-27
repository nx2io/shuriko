// SPDX-License-Identifier: AGPL-3.0-only
import { FONTS } from '@studio/tokens.mjs';

import {
    ICONS,
    type PlaystoreLogos,
    renderSlideShell,
} from '@playstore/shared';

interface Perk {
    tone: 'red' | 'green';
    icon: (color: string, size: number) => string;
    title: string;
    sub: string;
    width: number;
    left: number;
    top: number;
    rot: number;
}

const PERKS: Perk[] = [
    { tone: 'red', icon: ICONS.ban, title: 'Zero Ads', sub: 'No banners or interruptions', width: 484, left: 0, top: 8, rot: -1.3 },
    { tone: 'red', icon: ICONS.zap, title: 'WireGuard&#xAE;', sub: 'Fast, modern, audited', width: 452, left: 500, top: 110, rot: 1.6 },
    { tone: 'green', icon: ICONS.userCheck, title: 'Guest Mode', sub: 'No signup, no email needed', width: 468, left: 10, top: 304, rot: 1.1 },
    { tone: 'green', icon: ICONS.refresh, title: 'Monthly Reset', sub: '5 GB refilled on the 1st', width: 456, left: 496, top: 400, rot: -1.7 },
    { tone: 'green', icon: ICONS.globe, title: 'Private DNS', sub: 'Encrypted DNS, no leaks', width: 448, left: 0, top: 590, rot: 1.5 },
    { tone: 'red', icon: ICONS.eyeOff, title: 'Zero Trackers', sub: 'No analytics or ad SDKs', width: 460, left: 492, top: 688, rot: -1.2 },
];

export function renderSlide02(_logos: PlaystoreLogos): string {
    const extraCss = `
    .plan-stage {
        width: 952px;
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 28px;
    }
    .plan-kicker {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 22px;
        font-weight: 600;
        letter-spacing: 0.16em;
        color: #4A5968;
        padding-left: 0.16em;
    }
    .perk-board {
        position: relative;
        width: 952px;
        height: 846px;
    }
    .perk-card {
        position: absolute;
        display: flex;
        align-items: center;
        gap: 20px;
        padding: 26px;
        border-radius: 32px;
        background: #FFFFFF;
        border: 2px solid #E2DCD0;
        box-shadow: 0 6px 16px rgba(16, 21, 26, 0.05), 0 24px 44px -22px rgba(16, 21, 26, 0.16);
    }
    .perk-icon {
        width: 90px;
        height: 90px;
        border-radius: 24px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        border: 1.5px solid;
    }
    .perk-icon.red {
        background: #FDF1EF;
        border-color: #F3CBC6;
    }
    .perk-icon.green {
        background: #EAF8F0;
        border-color: #BCE5CE;
    }
    .perk-text {
        min-width: 0;
    }
    .perk-title {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 35px;
        font-weight: 700;
        color: #10151A;
        line-height: 1.12;
        white-space: nowrap;
    }
    .perk-sub {
        margin-top: 7px;
        font-family: '${FONTS.sans}', sans-serif;
        font-size: 22px;
        font-weight: 500;
        color: #4A5968;
        line-height: 1.3;
        white-space: nowrap;
    }
    .pro-footer-pill {
        padding: 24px 42px;
        border-radius: 999px;
        background: #0F1317;
        border: 2px solid #25303A;
        color: #F0F4F8;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 28px;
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

    const perkIconColor = (tone: Perk['tone']) => (tone === 'red' ? '#C5281A' : '#008A3B');

    const perksHtml = PERKS.map(
        (perk) => `
                <div class="perk-card" style="left:${perk.left}px;top:${perk.top}px;width:${perk.width}px;transform:rotate(${perk.rot}deg)">
                    <div class="perk-icon ${perk.tone}">${perk.icon(perkIconColor(perk.tone), 44)}</div>
                    <div class="perk-text">
                        <div class="perk-title">${perk.title}</div>
                        <div class="perk-sub">${perk.sub}</div>
                    </div>
                </div>`,
    ).join('');

    const stageHtml = `
    <div class="plan-stage">
        <div class="plan-kicker">FREE PLAN INCLUDES</div>
        <div class="perk-board">${perksHtml}
        </div>

        <div class="pro-footer-pill">
            <span class="pro-tag">SHURIKO PRO</span>
            <span>Go unlimited anytime via Google Play</span>
        </div>
    </div>`;

    return renderSlideShell({
        logos: _logos,
        showBrand: false,
        headlineHtml: '<span class="crimson">5 GB free</span><br />every month',
        sublineHtml: '<p class="hero-subline">No ads &middot; No credit card &middot; No email needed</p>',
        stageHtml,
        extraCss,
    });
}
