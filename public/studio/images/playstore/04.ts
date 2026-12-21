// SPDX-License-Identifier: AGPL-3.0-only
import { WORLD_COUNTRY_PATHS } from '@landing/data/worldMapPaths';
import { FONTS } from '@studio/tokens.mjs';

import {
    flagSvg,
    ICONS,
    type PlaystoreLogos,
    renderSlideShell,
    signalBarsSvg,
} from '@playstore/shared';

/** Android `ShurikenBadge` (kamon 剣花菱) — 4-pointed shuriken used as the Pro-tier lock badge. */
function shurikenSvg(color: string, size: number): string {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M12 0 15.22 8.78 24 12 15.22 15.22 12 24 8.78 15.22 0 12 8.78 8.78Z" fill="${color}"/></svg>`;
}

/** Android `LoadIndicator` — 32×4 dp track + tone fill and percentage label (Sumi-e dark). */
function loadIndicatorHtml(loadPercent: number): string {
    const clamped = Math.max(0, Math.min(100, loadPercent));
    const tone = clamped < 50 ? '#2ECC8A' : clamped < 80 ? '#E8A838' : '#F04E3E';
    const fillPct = Math.max(6, clamped);
    return `<div class="load-indicator">
        <span class="load-track"><span class="load-fill" style="width:${fillPct}%;background:${tone}"></span></span>
        <span class="load-pct">${clamped}%</span>
    </div>`;
}

/** Android `ServerListRow` ping line — SignalBarsIcon + "<n> ms" in muted bodySmall. */
function pingRowHtml(pingMs: number): string {
    const tone = pingMs <= 80 ? '#2ECC8A' : pingMs <= 160 ? '#E8A838' : '#F04E3E';
    const activeBars = pingMs <= 80 ? 3 : pingMs <= 160 ? 2 : 1;
    return `<div class="ping-row">
        ${signalBarsSvg(activeBars, tone, 28)}
        <span>${pingMs} ms</span>
    </div>`;
}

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
        top: 338px;
        left: 6px;
        width: 1068px;
        padding: 44px 40px 48px;
        border-radius: 48px;
        background: #131920;
        border: 2.5px solid #2F3C4A;
        box-shadow: 0 28px 66px -14px rgba(0, 0, 0, 0.55);
        display: flex;
        flex-direction: column;
        gap: 24px;
        z-index: 4;
    }
    .opt-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 30px 36px;
        border-radius: 32px;
        background: #C5281A;
        color: #FFFFFF;
    }
    .opt-l {
        display: flex;
        align-items: center;
        gap: 24px;
    }
    .opt-t {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 45px;
        font-weight: 700;
    }
    .opt-tag {
        padding: 12px 26px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.18);
        font-family: '${FONTS.display}', sans-serif;
        font-size: 29px;
        font-weight: 700;
        letter-spacing: 0.06em;
    }
    /* Android GroupedServerList + ServerListRow (Sumi-e dark tokens) */
    .srv-group {
        border-radius: 40px;
        overflow: hidden;
        background: #1B1816;
        border: 1.5px solid rgba(244, 239, 230, 0.10);
    }
    .p-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: 162px;
        padding: 30px 36px;
        background: transparent;
    }
    .p-row.active {
        background: rgba(212, 56, 42, 0.13);
    }
    .p-left {
        display: flex;
        align-items: center;
        gap: 30px;
        min-width: 0;
    }
    .p-flag-wrap {
        position: relative;
        width: 76px;
        height: 76px;
        flex-shrink: 0;
    }
    .p-flag {
        display: block;
        width: 76px;
        height: 76px;
        border-radius: 17px;
        overflow: hidden;
        border: 1.5px solid rgba(244, 239, 230, 0.10);
        box-sizing: border-box;
        line-height: 0;
    }
    .p-flag svg {
        border-radius: 0 !important;
    }
    .p-flag.dim {
        opacity: 0.45;
    }
    .lock-badge {
        position: absolute;
        top: -4px;
        right: -4px;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .p-city {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 42px;
        font-weight: 600;
        color: #F4EFE6;
        line-height: 1.15;
    }
    .p-city.muted {
        color: #948B7E;
    }
    .p-sub {
        font-size: 30px;
        font-weight: 500;
        color: #948B7E;
        margin-top: 9px;
        line-height: 1.25;
    }
    .p-right {
        display: flex;
        align-items: center;
        gap: 28px;
        flex-shrink: 0;
    }
    .p-metrics {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 13px;
    }
    .load-indicator {
        display: flex;
        align-items: center;
        gap: 15px;
    }
    .load-track {
        width: 86px;
        height: 10px;
        border-radius: 10px;
        background: #2F2A26;
        overflow: hidden;
        display: inline-flex;
    }
    .load-fill {
        display: block;
        height: 100%;
        border-radius: 10px;
    }
    .load-pct {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 27px;
        font-weight: 600;
        color: #C7BFB3;
        line-height: 1;
        min-width: 52px;
        text-align: right;
    }
    .ping-row {
        display: flex;
        align-items: center;
        gap: 11px;
        font-size: 28px;
        font-weight: 500;
        color: #948B7E;
        line-height: 1.25;
        white-space: nowrap;
    }
    .p-check {
        width: 58px;
        height: 58px;
        border-radius: 50%;
        background: #D4382A;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }
    .p-uncheck {
        width: 58px;
        height: 58px;
        border-radius: 50%;
        background: #141210;
        border: 1.5px solid rgba(244, 239, 230, 0.11);
        box-sizing: border-box;
        flex-shrink: 0;
    }
    .srv-divider {
        height: 1.5px;
        margin-left: 142px;
        background: rgba(244, 239, 230, 0.06);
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
                    ${ICONS.zap('#FFFFFF', 50)}
                    <span class="opt-t">Optimal Auto-Select</span>
                </div>
                <span class="opt-tag">FASTEST NODE</span>
            </div>
            <div class="srv-group">
                <div class="p-row active">
                    <div class="p-left">
                        <span class="p-flag">${flagSvg('CH', 76)}</span>
                        <div>
                            <div class="p-city">Switzerland</div>
                            <div class="p-sub">Zurich &middot; ch-zrh-01</div>
                        </div>
                    </div>
                    <div class="p-right">
                        <div class="p-metrics">
                            ${loadIndicatorHtml(18)}
                            ${pingRowHtml(24)}
                        </div>
                        <div class="p-check">${ICONS.check('#FFFFFF', 30)}</div>
                    </div>
                </div>
                <div class="srv-divider"></div>

                <div class="p-row">
                    <div class="p-left">
                        <span class="p-flag">${flagSvg('DE', 76)}</span>
                        <div>
                            <div class="p-city">Germany</div>
                            <div class="p-sub">Frankfurt &middot; de-fra-02</div>
                        </div>
                    </div>
                    <div class="p-right">
                        <div class="p-metrics">
                            ${loadIndicatorHtml(29)}
                            ${pingRowHtml(19)}
                        </div>
                        <div class="p-uncheck"></div>
                    </div>
                </div>
                <div class="srv-divider"></div>

                <div class="p-row">
                    <div class="p-left">
                        <span class="p-flag">${flagSvg('US', 76)}</span>
                        <div>
                            <div class="p-city">United States</div>
                            <div class="p-sub">New York &middot; us-nyc-01</div>
                        </div>
                    </div>
                    <div class="p-right">
                        <div class="p-metrics">
                            ${loadIndicatorHtml(45)}
                            ${pingRowHtml(64)}
                        </div>
                        <div class="p-uncheck"></div>
                    </div>
                </div>
                <div class="srv-divider"></div>

                <div class="p-row">
                    <div class="p-left">
                        <span class="p-flag-wrap">
                            <span class="p-flag dim">${flagSvg('JP', 76)}</span>
                            <span class="lock-badge">${shurikenSvg('#D4382A', 21)}</span>
                        </span>
                        <div>
                            <div class="p-city muted">Japan</div>
                            <div class="p-sub">Pro &mdash; Upgrade to unlock</div>
                        </div>
                    </div>
                    <div class="p-right">
                        ${shurikenSvg('#D4382A', 42)}
                    </div>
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
