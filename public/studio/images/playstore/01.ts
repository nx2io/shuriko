// SPDX-License-Identifier: AGPL-3.0-only
import { FONTS } from '@studio/tokens.mjs';

import {
    flagSvg,
    hankoProtectedChipHtml,
    ICONS,
    inlineLogo,
    latencyBadgeHtml,
    loadIndicatorHtml,
    type PlaystoreLogos,
    renderSlideShell,
} from '@playstore/shared';

export function renderSlide01(logos: PlaystoreLogos): string {
    const extraCss = `
    .stage-panel {
        width: 940px;
        height: 1120px;
        margin-top: 40px;
        border-radius: 52px;
        background: #FFFFFF;
        border: 2px solid #E3DDD1;
        position: relative;
        overflow: hidden;
        box-shadow: 0 24px 56px -22px rgba(16, 21, 26, 0.14);
    }
    .panel-wave {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
    }
    .card-servers {
        position: absolute;
        top: 76px;
        left: 48px;
        width: 745px;
        padding: 22px 24px;
        transform: rotate(-3.2deg);
        display: flex;
        flex-direction: column;
        gap: 13px;
    }
    .s-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 15px 18px;
        border-radius: 18px;
        background: #13181D;
        border: 1.5px solid #232C35;
        gap: 16px;
    }
    .s-row.hi {
        background: #1B1517;
        border-color: rgba(217, 56, 41, 0.48);
    }
    .s-left {
        display: flex;
        align-items: center;
        gap: 18px;
    }
    .s-name {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 26px;
        font-weight: 700;
        color: #F0F4F8;
    }
    .s-meta {
        font-size: 18.5px;
        font-weight: 500;
        color: #6B7C8C;
    }
    .s-right {
        display: flex;
        align-items: center;
        gap: 16px;
    }
    .s-metrics {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 7px;
    }
    .s-tick {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        background: #D93829;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .s-untick {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        background: #0F1317;
        border: 1.5px solid #2A343E;
    }

    .card-connect {
        position: absolute;
        top: 525px;
        right: 46px;
        width: 790px;
        padding: 32px 36px;
        transform: rotate(2.8deg);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 24px;
    }
    .c-left {
        display: flex;
        flex-direction: column;
        gap: 14px;
    }
    .c-loc {
        display: flex;
        align-items: center;
        gap: 14px;
    }
    .c-country {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 36px;
        font-weight: 700;
        color: #FFFFFF;
    }
    .c-proto {
        font-size: 22px;
        font-weight: 500;
        color: #93A4B3;
    }
    .big-start-btn {
        width: 172px;
        height: 172px;
        border-radius: 50%;
        background: #D93829;
        border: 6px solid #1E1315;
        box-shadow: 0 0 0 5px #D93829;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        flex-shrink: 0;
    }
    .big-start-btn span {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 22px;
        font-weight: 700;
        letter-spacing: 0.04em;
        color: #FFFFFF;
    }

    /* Authentic Shuriko TelemetryStrip card */
    .card-telemetry {
        position: absolute;
        bottom: 62px;
        left: 58px;
        width: 750px;
        padding: 26px 34px;
        transform: rotate(-1.8deg);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 24px;
    }
    .t-col {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
    }
    .t-lbl {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 16px;
        font-weight: 700;
        letter-spacing: 0.09em;
        color: #6B7C8C;
    }
    .t-val {
        display: flex;
        align-items: center;
        gap: 10px;
    }
    .t-badge {
        width: 30px;
        height: 30px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .t-badge.down { background: rgba(0, 230, 118, 0.14); }
    .t-badge.up { background: rgba(255, 77, 61, 0.14); }
    .t-speed {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 36px;
        font-weight: 700;
        color: #F0F4F8;
        line-height: 1;
    }
    .t-unit {
        font-size: 20px;
        font-weight: 600;
        color: #8292A0;
    }
    .t-bytes {
        font-size: 18px;
        font-weight: 500;
        color: #6B7C8C;
    }
    .t-divider {
        width: 2px;
        height: 82px;
        background: #232C35;
    }
    `;

    const stageHtml = `
    <div class="stage-panel">
        <svg class="panel-wave" viewBox="0 0 940 1120" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M-20 410 C220 280, 560 440, 960 220 L960 1140 L-20 1140 Z" fill="#C5281A"/>
            <path d="M-20 660 C280 540, 620 710, 960 520 L960 1140 L-20 1140 Z" fill="#AF2115"/>
            <line x1="808" y1="74" x2="848" y2="128" stroke="#10151A" stroke-width="6" stroke-linecap="round"/>
            <line x1="846" y1="68" x2="886" y2="122" stroke="#C5281A" stroke-width="6" stroke-linecap="round"/>
        </svg>

        <div class="obsidian-float card-servers">
            <div class="s-row hi">
                <div class="s-left">
                    ${flagSvg('CH', 44)}
                    <div>
                        <div class="s-name">Switzerland</div>
                        <div class="s-meta">Zurich &middot; ch-zrh-01</div>
                    </div>
                </div>
                <div class="s-right">
                    <div class="s-metrics">
                        ${loadIndicatorHtml(18, 'large')}
                        ${latencyBadgeHtml(24, 'large')}
                    </div>
                    <div class="s-tick">${ICONS.check('#FFFFFF', 18)}</div>
                </div>
            </div>
            <div class="s-row">
                <div class="s-left">
                    ${flagSvg('DE', 44)}
                    <div>
                        <div class="s-name">Germany</div>
                        <div class="s-meta">Frankfurt &middot; de-fra-02</div>
                    </div>
                </div>
                <div class="s-right">
                    <div class="s-metrics">
                        ${loadIndicatorHtml(29, 'large')}
                        ${latencyBadgeHtml(19, 'large')}
                    </div>
                    <div class="s-untick"></div>
                </div>
            </div>
            <div class="s-row">
                <div class="s-left">
                    ${flagSvg('NL', 44)}
                    <div>
                        <div class="s-name">Netherlands</div>
                        <div class="s-meta">Amsterdam &middot; nl-ams-01</div>
                    </div>
                </div>
                <div class="s-right">
                    <div class="s-metrics">
                        ${loadIndicatorHtml(34, 'large')}
                        ${latencyBadgeHtml(22, 'large')}
                    </div>
                    <div class="s-untick"></div>
                </div>
            </div>
        </div>

        <div class="obsidian-accent card-connect">
            <div class="c-left">
                ${hankoProtectedChipHtml('large')}
                <div class="c-loc">
                    ${flagSvg('CH', 40)}
                    <span class="c-country">Switzerland</span>
                </div>
                <div class="c-proto">WireGuard&#xAE; &middot; ChaCha20-Poly1305</div>
            </div>
            <div class="big-start-btn">
                ${inlineLogo(logos.white, 72)}
                <span>PROTECTED</span>
            </div>
        </div>

        <div class="obsidian-float card-telemetry">
            <div class="t-col">
                <span class="t-lbl">DOWNSTREAM</span>
                <div class="t-val">
                    <span class="t-badge down">${ICONS.arrowDown('#00E676', 18)}</span>
                    <span class="t-speed">48.2</span>
                    <span class="t-unit">Mbps</span>
                </div>
                <span class="t-bytes">142.8 MB</span>
            </div>
            <div class="t-divider"></div>
            <div class="t-col">
                <span class="t-lbl">UPSTREAM</span>
                <div class="t-val">
                    <span class="t-badge up">${ICONS.arrowUp('#FF4D3D', 18)}</span>
                    <span class="t-speed">16.4</span>
                    <span class="t-unit">Mbps</span>
                </div>
                <span class="t-bytes">39.4 MB</span>
            </div>
        </div>
    </div>`;

    return renderSlideShell({
        logos,
        showBrand: true,
        headlineHtml: 'Turn on privacy<br />with <span class="crimson">one tap</span>',
        pillHtml: '<span class="hero-callout-pill">Guest Mode &middot; No Email Needed</span>',
        stageHtml,
        extraCss,
    });
}
