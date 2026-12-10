// SPDX-License-Identifier: AGPL-3.0-only
import { FONTS } from '@studio/tokens.mjs';

import { ICONS, type PlaystoreLogos, renderSlideShell } from '@playstore/shared';

export function renderSlide03(logos: PlaystoreLogos): string {
    const extraCss = `
    .sep-stage {
        width: 950px;
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        position: relative;
        padding-bottom: 70px;
    }
    .node-card {
        width: 850px;
        padding: 42px 46px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 28px;
        position: relative;
        z-index: 3;
    }
    .node-card.top {
        transform: rotate(-2deg);
    }
    .node-card.bottom {
        transform: rotate(1.8deg);
    }
    .nc-left {
        display: flex;
        align-items: center;
        gap: 28px;
    }
    .nc-icon {
        width: 98px;
        height: 98px;
        border-radius: 28px;
        background: #1B232C;
        border: 2px solid #2E3B47;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }
    .nc-icon.red {
        background: #2A1617;
        border-color: #6B231E;
    }
    .nc-icon.green {
        background: #12291F;
        border-color: #1F5B40;
    }
    .nc-kicker {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 20px;
        font-weight: 700;
        letter-spacing: 0.1em;
        color: #FF5D4E;
        margin-bottom: 6px;
    }
    .nc-kicker.green { color: #00E676; }
    .nc-title {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 40px;
        font-weight: 700;
        color: #FFFFFF;
        line-height: 1.1;
    }
    .nc-sub {
        font-size: 24px;
        font-weight: 500;
        color: #96A6B5;
        margin-top: 8px;
    }
    .nc-badge {
        padding: 12px 22px;
        border-radius: 999px;
        background: #1B232C;
        border: 1.5px solid #2F3C4A;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 20px;
        font-weight: 700;
        color: #D5E0EA;
        white-space: nowrap;
    }

    .barrier-zone {
        width: 100%;
        height: 360px;
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .barrier-svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
    }
    .unlink-medallion {
        position: relative;
        z-index: 4;
        display: flex;
        align-items: center;
        gap: 24px;
        padding: 28px 44px;
        border-radius: 999px;
        background: #C5281A;
        border: 6px solid #FFFFFF;
        box-shadow: 0 22px 46px -14px rgba(197, 40, 26, 0.45);
        color: #FFFFFF;
    }
    .unlink-circle {
        width: 78px;
        height: 78px;
        border-radius: 50%;
        background: #FFFFFF;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }
    .unlink-text-top {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 34px;
        font-weight: 700;
        letter-spacing: -0.015em;
        line-height: 1.1;
    }
    .unlink-text-sub {
        font-size: 22px;
        font-weight: 500;
        color: #FFE2DF;
        margin-top: 4px;
    }

    .bottom-chips {
        margin-top: 46px;
        display: flex;
        gap: 18px;
    }
    .spec-chip {
        padding: 16px 26px;
        border-radius: 999px;
        background: #FFFFFF;
        border: 2px solid #DED8CA;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 23px;
        font-weight: 700;
        color: #10151A;
        box-shadow: 0 8px 20px rgba(16, 21, 26, 0.06);
    }
    `;

    const stageHtml = `
    <div class="sep-stage">
        <div class="obsidian-float node-card top">
            <div class="nc-left">
                <div class="nc-icon red">${ICONS.lock('#FF5D4E', 46)}</div>
                <div>
                    <div class="nc-kicker">ACCOUNT CHECK</div>
                    <div class="nc-title">Sealed Blind Pass</div>
                    <div class="nc-sub">Plan verified without seeing your tunnel</div>
                </div>
            </div>
            <span class="nc-badge">BLINDED</span>
        </div>

        <div class="barrier-zone">
            <svg class="barrier-svg" viewBox="0 0 950 360" fill="none" xmlns="http://www.w3.org/2000/svg">
                <line x1="475" y1="0" x2="475" y2="115" stroke="#10151A" stroke-width="5" stroke-dasharray="10 10"/>
                <line x1="475" y1="245" x2="475" y2="360" stroke="#008A3B" stroke-width="5" stroke-dasharray="10 10"/>
                <line x1="40" y1="180" x2="910" y2="180" stroke="#C5281A" stroke-width="3" stroke-dasharray="14 14"/>
            </svg>
            <div class="unlink-medallion">
                <div class="unlink-circle">${ICONS.unlink('#C5281A', 40)}</div>
                <div>
                    <div class="unlink-text-top">Unlinked Offline</div>
                    <div class="unlink-text-sub">Mathematically severed on your phone</div>
                </div>
            </div>
        </div>

        <div class="obsidian-accent node-card bottom" style="border-color:#00E676">
            <div class="nc-left">
                <div class="nc-icon green">${ICONS.shieldCheck('#00E676', 46)}</div>
                <div>
                    <div class="nc-kicker green">RAM-ONLY EXIT NODE</div>
                    <div class="nc-title">Zero User Identity</div>
                    <div class="nc-sub">No email &middot; No account ID &middot; No logs</div>
                </div>
            </div>
            <span class="nc-badge" style="color:#00E676;border-color:#1F5B40;background:#12291F">VERIFIED</span>
        </div>

        <div class="bottom-chips">
            <span class="spec-chip">RFC 9474 Standard</span>
            <span class="spec-chip">RSAPBSSA-SHA384</span>
            <span class="spec-chip">Volatile RAM</span>
        </div>
    </div>`;

    return renderSlideShell({
        logos,
        showBrand: false,
        headlineHtml: 'Account never<br /><span class="crimson">linked to traffic</span>',
        sublineHtml: '<p class="hero-subline slate">Partially blind RSA signatures built into every session</p>',
        stageHtml,
        extraCss,
    });
}
