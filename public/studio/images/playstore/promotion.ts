// SPDX-License-Identifier: AGPL-3.0-only
import { FONTS } from '@studio/tokens.mjs';

import {
    BG_LIGHT_16X9_URL,
    baseStyles,
    flagSvg,
    hankoProtectedChipHtml,
    ICONS,
    inlineLogo,
    LOGO_DARK_BG,
    latencyBadgeHtml,
    loadIndicatorHtml,
    type PlaystoreLogos,
} from '@playstore/shared';

export function renderPromotionBanner(logos: PlaystoreLogos): string {
    const W = 1024;
    const H = 500;

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
${baseStyles(W, H, BG_LIGHT_16X9_URL)}
.banner {
    width: ${W}px;
    height: ${H}px;
    position: relative;
    overflow: hidden;
    display: flex;
    align-items: center;
}
.right-sweep {
    position: absolute;
    top: -40px;
    right: -30px;
    width: 540px;
    height: 580px;
    pointer-events: none;
}
.left-col {
    position: relative;
    z-index: 2;
    width: 500px;
    padding: 0 0 0 52px;
    display: flex;
    flex-direction: column;
    gap: 20px;
}
.brand-lockup {
    display: flex;
    align-items: center;
    gap: 13px;
}
.brand-icon {
    width: 50px;
    height: 50px;
    border-radius: 14px;
    background: ${LOGO_DARK_BG};
    border: 1.5px solid #2D373E;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 6px 16px rgba(16, 21, 26, 0.16);
}
.wordmark {
    font-family: '${FONTS.display}', sans-serif;
    font-size: 25px;
    letter-spacing: 0.055em;
    line-height: 1;
}
.wordmark .s { font-weight: 700; color: #10151A; }
.wordmark .v { font-weight: 500; color: #C5281A; margin-left: 6px; }

.headline {
    font-family: '${FONTS.display}', sans-serif;
    font-size: 56px;
    font-weight: 700;
    line-height: 1.03;
    letter-spacing: -0.035em;
    color: #10151A;
}
.kicker {
    font-size: 18.5px;
    font-weight: 600;
    color: #4A5968;
    letter-spacing: -0.01em;
}
.pill-row {
    display: flex;
    gap: 10px;
    margin-top: 2px;
}
.tag-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 8px 14px;
    border-radius: 999px;
    background: #FFFFFF;
    border: 1.5px solid #DED7C9;
    font-family: '${FONTS.display}', sans-serif;
    font-size: 13.5px;
    font-weight: 700;
    color: #10151A;
    box-shadow: 0 4px 10px rgba(16, 21, 26, 0.05);
}
.tag-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #008A3B;
}
.tag-dot.red { background: #C5281A; }

.right-stage {
    position: relative;
    z-index: 3;
    flex: 1;
    height: 100%;
}
.float-servers {
    position: absolute;
    top: 30px;
    right: 36px;
    width: 422px;
    padding: 14px 16px;
    border-radius: 22px;
    transform: rotate(-3.2deg);
    display: flex;
    flex-direction: column;
    gap: 9px;
}
.srv-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 9px 12px;
    border-radius: 13px;
    background: #13181D;
    border: 1px solid #232C35;
    gap: 10px;
}
.srv-row.selected {
    background: #1B1517;
    border-color: rgba(217, 56, 41, 0.45);
}
.srv-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
}
.srv-city {
    font-family: '${FONTS.display}', sans-serif;
    font-size: 14.5px;
    font-weight: 700;
    color: #F0F4F8;
    line-height: 1.15;
}
.srv-sub {
    font-size: 11px;
    font-weight: 500;
    color: #6B7C8C;
}
.srv-right {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
}
.srv-metrics {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
}
.srv-check {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #D93829;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}
.srv-uncheck {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #0F1317;
    border: 1px solid #2A343E;
    flex-shrink: 0;
}

/* Authentic Shuriko Protected Home + TelemetryStrip card */
.float-connect {
    position: absolute;
    bottom: 32px;
    right: 50px;
    width: 432px;
    padding: 15px 18px;
    border-radius: 24px;
    border-color: rgba(0, 230, 118, 0.6);
    transform: rotate(2.4deg);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
}
.home-info {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
}
.home-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}
.home-node {
    display: flex;
    align-items: center;
    gap: 8px;
}
.home-country {
    font-family: '${FONTS.display}', sans-serif;
    font-size: 14px;
    font-weight: 700;
    color: #F0F4F8;
}
.telemetry-box {
    display: flex;
    align-items: center;
    background: #13181D;
    border: 1px solid #232C35;
    border-radius: 14px;
    padding: 9px 10px;
    gap: 10px;
}
.t-col {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
}
.t-lbl {
    font-family: '${FONTS.display}', sans-serif;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #6B7C8C;
}
.t-val-row {
    display: flex;
    align-items: center;
    gap: 5px;
}
.t-arrow {
    width: 15px;
    height: 15px;
    border-radius: 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
}
.t-arrow.down { background: rgba(0, 230, 118, 0.14); }
.t-arrow.up { background: rgba(255, 77, 61, 0.14); }
.t-num {
    font-family: '${FONTS.display}', sans-serif;
    font-size: 16px;
    font-weight: 700;
    color: #F0F4F8;
}
.t-unit {
    font-size: 10px;
    font-weight: 600;
    color: #8292A0;
}
.t-div {
    width: 1px;
    height: 30px;
    background: #232C35;
}
.power-orb {
    width: 84px;
    height: 84px;
    border-radius: 50%;
    background: #D93829;
    border: 4px solid #2A191A;
    box-shadow: 0 0 0 3px #D93829;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    flex-shrink: 0;
}
.power-orb span {
    font-family: '${FONTS.display}', sans-serif;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #FFFFFF;
}
</style>
</head>
<body>
<div class="banner">
    <svg class="right-sweep" viewBox="0 0 540 580" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M125 -20 C45 110, 155 245, 75 390 C30 475, 85 550, 140 600 L560 600 L560 -20 Z" fill="#C5281A"/>
        <path d="M210 -20 C140 120, 235 250, 165 405 C120 495, 165 560, 220 600 L560 600 L560 -20 Z" fill="#B02216"/>
    </svg>

    <div class="left-col">
        <div class="brand-lockup">
            <div class="brand-icon">${inlineLogo(logos.red, 30)}</div>
            <div class="wordmark"><span class="s">SHURIKO</span><span class="v">VPN</span></div>
        </div>
        <h1 class="headline">Turn on real<br />privacy in<br /><span class="crimson">one tap</span></h1>
        <p class="kicker">WireGuard&#xAE; &middot; RFC 9474 Blind Tokens &middot; Zero Logs</p>
        <div class="pill-row">
            <span class="tag-pill"><span class="tag-dot"></span>2 GB/mo Free</span>
            <span class="tag-pill"><span class="tag-dot red"></span>Zero Ads</span>
            <span class="tag-pill"><span class="tag-dot red"></span>Open Source</span>
        </div>
    </div>

    <div class="right-stage">
        <div class="obsidian-float float-servers">
            <div class="srv-row selected">
                <div class="srv-left">
                    ${flagSvg('CH', 28)}
                    <div>
                        <div class="srv-city">Switzerland</div>
                        <div class="srv-sub">Zurich &middot; ch-zrh-01</div>
                    </div>
                </div>
                <div class="srv-right">
                    <div class="srv-metrics">
                        ${loadIndicatorHtml(18, 'compact')}
                        ${latencyBadgeHtml(24, 'compact')}
                    </div>
                    <div class="srv-check">${ICONS.check('#FFFFFF', 13)}</div>
                </div>
            </div>
            <div class="srv-row">
                <div class="srv-left">
                    ${flagSvg('DE', 28)}
                    <div>
                        <div class="srv-city">Germany</div>
                        <div class="srv-sub">Frankfurt &middot; de-fra-02</div>
                    </div>
                </div>
                <div class="srv-right">
                    <div class="srv-metrics">
                        ${loadIndicatorHtml(29, 'compact')}
                        ${latencyBadgeHtml(19, 'compact')}
                    </div>
                    <div class="srv-uncheck"></div>
                </div>
            </div>
            <div class="srv-row">
                <div class="srv-left">
                    ${flagSvg('JP', 28)}
                    <div>
                        <div class="srv-city">Japan</div>
                        <div class="srv-sub">Tokyo &middot; jp-tyo-01</div>
                    </div>
                </div>
                <div class="srv-right">
                    <div class="srv-metrics">
                        ${loadIndicatorHtml(41, 'compact')}
                        ${latencyBadgeHtml(89, 'compact')}
                    </div>
                    <div class="srv-uncheck"></div>
                </div>
            </div>
        </div>

        <div class="obsidian-float float-connect">
            <div class="home-info">
                <div class="home-top">
                    ${hankoProtectedChipHtml('compact')}
                    <div class="home-node">
                        ${flagSvg('CH', 20)}
                        <span class="home-country">Zurich</span>
                        ${latencyBadgeHtml(24, 'compact')}
                    </div>
                </div>
                <div class="telemetry-box">
                    <div class="t-col">
                        <span class="t-lbl">DOWNSTREAM</span>
                        <div class="t-val-row">
                            <span class="t-arrow down">${ICONS.arrowDown('#00E676', 10)}</span>
                            <span class="t-num">48.2</span>
                            <span class="t-unit">Mbps</span>
                        </div>
                    </div>
                    <div class="t-div"></div>
                    <div class="t-col">
                        <span class="t-lbl">UPSTREAM</span>
                        <div class="t-val-row">
                            <span class="t-arrow up">${ICONS.arrowUp('#FF4D3D', 10)}</span>
                            <span class="t-num">16.4</span>
                            <span class="t-unit">Mbps</span>
                        </div>
                    </div>
                </div>
            </div>
            <div class="power-orb">
                ${inlineLogo(logos.white, 34)}
                <span>SHURIKO</span>
            </div>
        </div>
    </div>
</div>
</body>
</html>`;
}
