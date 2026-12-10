// SPDX-License-Identifier: AGPL-3.0-only
import { WORLD_COUNTRY_PATHS } from '@landing/data/worldMapPaths';
import { FONTS } from '@studio/tokens.mjs';

import {
    flagSvg,
    ICONS,
    latencyBadgeHtml,
    loadIndicatorHtml,
    type PlaystoreLogos,
    renderSlideShell,
} from '@playstore/shared';

export function renderSlide04(logos: PlaystoreLogos): string {
    const mapPathsSvg = WORLD_COUNTRY_PATHS.map((p) => `<path d="${p.d}" />`).join('');

    const extraCss = `
    .stats-row {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 64px;
        margin-top: 34px;
    }
    .big-stat {
        text-align: center;
    }
    .big-stat strong {
        display: block;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 62px;
        font-weight: 700;
        letter-spacing: -0.03em;
        color: #10151A;
        line-height: 1;
    }
    .big-stat span {
        display: block;
        font-size: 24px;
        font-weight: 600;
        color: #4A5968;
        margin-top: 8px;
    }
    .stat-div {
        width: 2px;
        height: 68px;
        background: #D9D2C4;
    }
    .map-stage-wrap {
        width: 1080px;
        flex: 1;
        margin-top: 42px;
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
    }
    .map-backdrop {
        width: 952px;
        flex: 1;
        border-radius: 52px 52px 0 0;
        background: #0F1317;
        border: 2.5px solid #232C35;
        border-bottom: none;
        position: relative;
        overflow: hidden;
        box-shadow: 0 -8px 40px rgba(16, 21, 26, 0.16);
    }
    .world-svg {
        position: absolute;
        top: 18px;
        left: -60px;
        width: 1080px;
        height: 540px;
    }
    .world-svg path {
        fill: #1C252E;
        stroke: #2A3643;
        stroke-width: 0.7;
    }
    .popout-picker {
        position: absolute;
        top: 410px;
        left: 36px;
        width: 1008px;
        padding: 30px 32px;
        border-radius: 34px;
        background: #131920;
        border: 2.5px solid #2F3C4A;
        box-shadow: 0 28px 66px -14px rgba(0, 0, 0, 0.55);
        display: flex;
        flex-direction: column;
        gap: 16px;
        z-index: 4;
    }
    .opt-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 20px 26px;
        border-radius: 22px;
        background: #C5281A;
        color: #FFFFFF;
    }
    .opt-l {
        display: flex;
        align-items: center;
        gap: 16px;
    }
    .opt-t {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 30px;
        font-weight: 700;
    }
    .opt-tag {
        padding: 8px 18px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.18);
        font-family: '${FONTS.display}', sans-serif;
        font-size: 20px;
        font-weight: 700;
        letter-spacing: 0.06em;
    }
    .p-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 18px 24px;
        border-radius: 20px;
        background: #13181D;
        border: 1.5px solid #232C35;
    }
    .p-row.active {
        background: #1B1517;
        border-color: rgba(217, 56, 41, 0.55);
    }
    .p-left {
        display: flex;
        align-items: center;
        gap: 20px;
    }
    .p-city {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 28px;
        font-weight: 700;
        color: #FFFFFF;
    }
    .p-sub {
        font-size: 20px;
        font-weight: 500;
        color: #7D8E9E;
    }
    .p-right {
        display: flex;
        align-items: center;
        gap: 18px;
    }
    .p-metrics {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 7px;
    }
    .p-check {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        background: #D93829;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }
    .p-uncheck {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        background: #0F1317;
        border: 1.5px solid #2A343E;
        flex-shrink: 0;
    }
    .pro-mini {
        padding: 8px 16px;
        border-radius: 999px;
        background: #2C1819;
        border: 1.5px solid #752520;
        color: #FF6B5B;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 18px;
        font-weight: 700;
        letter-spacing: 0.06em;
    }
    .corner-chip {
        position: absolute;
        z-index: 6;
        width: 96px;
        height: 96px;
        border-radius: 26px;
        background: #FFFFFF;
        border: 2px solid #E2DCD0;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 18px 36px -10px rgba(16, 21, 26, 0.35);
    }
    .chip-tr { top: 44px; right: 34px; }
    .chip-tl { top: 325px; left: 26px; }
    `;

    const stageHtml = `
    <div class="stats-row">
        <div class="big-stat"><strong class="emerald">0</strong><span>Disk Logs</span></div>
        <div class="stat-div"></div>
        <div class="big-stat"><strong class="crimson">RAM</strong><span>Volatile Only</span></div>
        <div class="stat-div"></div>
        <div class="big-stat"><strong>1-Tap</strong><span>Live Switch</span></div>
    </div>

    <div class="map-stage-wrap">
        <div class="corner-chip chip-tr">${ICONS.globe('#C5281A', 44)}</div>
        <div class="corner-chip chip-tl">${ICONS.mapPin('#008A3B', 44)}</div>

        <div class="map-backdrop">
            <svg class="world-svg" viewBox="0 0 960 480" xmlns="http://www.w3.org/2000/svg">
                ${mapPathsSvg}
                <path d="M 275 152 Q 395 85 503 128" fill="none" stroke="#D93829" stroke-width="3" stroke-dasharray="8 7"/>
                <path d="M 503 128 Q 680 70 845 162" fill="none" stroke="#00E676" stroke-width="3" stroke-dasharray="8 7"/>
                <path d="M 503 128 Q 520 100 526 95" fill="none" stroke="#00E676" stroke-width="3"/>
                <circle cx="275" cy="152" r="9" fill="#00E676" stroke="#0F1317" stroke-width="3"/>
                <circle cx="492" cy="112" r="8" fill="#00E676" stroke="#0F1317" stroke-width="3"/>
                <circle cx="504" cy="118" r="9" fill="#00E676" stroke="#0F1317" stroke-width="3"/>
                <circle cx="526" cy="95" r="8" fill="#00E676" stroke="#0F1317" stroke-width="3"/>
                <circle cx="845" cy="162" r="10" fill="#FF4D3D" stroke="#0F1317" stroke-width="3"/>
                <circle cx="503" cy="128" r="18" fill="none" stroke="#D93829" stroke-width="3"/>
                <circle cx="503" cy="128" r="10" fill="#D93829" stroke="#FFFFFF" stroke-width="3"/>
            </svg>
        </div>

        <div class="popout-picker">
            <div class="opt-bar">
                <div class="opt-l">
                    ${ICONS.zap('#FFFFFF', 34)}
                    <span class="opt-t">Optimal Auto-Select</span>
                </div>
                <span class="opt-tag">FASTEST NODE</span>
            </div>
            <div class="p-row active">
                <div class="p-left">
                    ${flagSvg('CH', 48)}
                    <div>
                        <div class="p-city">Switzerland</div>
                        <div class="p-sub">Zurich &middot; ch-zrh-01</div>
                    </div>
                </div>
                <div class="p-right">
                    <div class="p-metrics">
                        ${loadIndicatorHtml(18, 'large')}
                        ${latencyBadgeHtml(24, 'large')}
                    </div>
                    <div class="p-check">${ICONS.check('#FFFFFF', 20)}</div>
                </div>
            </div>
            <div class="p-row">
                <div class="p-left">
                    ${flagSvg('DE', 48)}
                    <div>
                        <div class="p-city">Germany</div>
                        <div class="p-sub">Frankfurt &middot; de-fra-02</div>
                    </div>
                </div>
                <div class="p-right">
                    <div class="p-metrics">
                        ${loadIndicatorHtml(29, 'large')}
                        ${latencyBadgeHtml(19, 'large')}
                    </div>
                    <div class="p-uncheck"></div>
                </div>
            </div>
            <div class="p-row">
                <div class="p-left">
                    ${flagSvg('US', 48)}
                    <div>
                        <div class="p-city">United States</div>
                        <div class="p-sub">New York &middot; us-nyc-01</div>
                    </div>
                </div>
                <div class="p-right">
                    <div class="p-metrics">
                        ${loadIndicatorHtml(45, 'large')}
                        ${latencyBadgeHtml(64, 'large')}
                    </div>
                    <div class="p-uncheck"></div>
                </div>
            </div>
            <div class="p-row">
                <div class="p-left">
                    ${flagSvg('JP', 48)}
                    <div>
                        <div class="p-city">Japan</div>
                        <div class="p-sub">Tokyo &middot; jp-tyo-01</div>
                    </div>
                </div>
                <div class="p-right">
                    <span class="pro-mini">PRO</span>
                    <div class="p-metrics">
                        ${loadIndicatorHtml(41, 'large')}
                        ${latencyBadgeHtml(89, 'large')}
                    </div>
                    <div class="p-uncheck"></div>
                </div>
            </div>
        </div>
    </div>`;

    return renderSlideShell({
        logos,
        showBrand: false,
        headlineHtml: 'Fast <span class="crimson">RAM-only</span><br />global servers',
        stageHtml,
        extraCss,
    });
}
