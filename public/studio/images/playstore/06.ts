// SPDX-License-Identifier: AGPL-3.0-only
import { FONTS } from '@studio/tokens.mjs';

import {
    ICONS,
    inlineLogo,
    LOGO_DARK_BG,
    type PlaystoreLogos,
    renderSlideShell,
} from '@playstore/shared';

export function renderSlide06(logos: PlaystoreLogos): string {
    const extraCss = `
    .trust-stage {
        width: 1080px;
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: space-between;
        padding-top: 18px;
    }
    .crest-wrap {
        width: 410px;
        height: 410px;
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .crest-rings {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
    }
    .crest-core {
        position: relative;
        z-index: 3;
        width: 228px;
        height: 228px;
        border-radius: 58px;
        background: ${LOGO_DARK_BG};
        border: 6px solid #FFFFFF;
        box-shadow: 0 0 0 3px #C5281A, 0 26px 54px -16px rgba(16, 21, 26, 0.34);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
    }
    .crest-tag {
        padding: 7px 18px;
        border-radius: 999px;
        background: #C5281A;
        color: #FFFFFF;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 20px;
        font-weight: 700;
        letter-spacing: 0.08em;
    }
    .pillars-list {
        width: 920px;
        display: flex;
        flex-direction: column;
        gap: 18px;
        z-index: 3;
    }
    .pillar {
        padding: 24px 32px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 20px;
    }
    .pl-left {
        display: flex;
        align-items: center;
        gap: 24px;
    }
    .pl-icon {
        width: 68px;
        height: 68px;
        border-radius: 20px;
        background: #1A232C;
        border: 1.5px solid #2C3845;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }
    .pl-title {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 32px;
        font-weight: 700;
        color: #FFFFFF;
    }
    .pl-sub {
        font-size: 22px;
        font-weight: 500;
        color: #93A4B3;
        margin-top: 3px;
    }
    .pl-chip {
        padding: 10px 20px;
        border-radius: 999px;
        background: #132B21;
        border: 1.5px solid #1E5A3E;
        color: #00E676;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 19px;
        font-weight: 700;
        white-space: nowrap;
    }
    .bottom-dome {
        width: 1080px;
        height: 220px;
        position: relative;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        padding-bottom: 54px;
    }
    .dome-svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
    }
    .dome-content {
        position: relative;
        z-index: 3;
        display: flex;
        align-items: center;
        gap: 18px;
        color: #FFFFFF;
    }
    .dome-logo-chip {
        width: 54px;
        height: 54px;
        border-radius: 15px;
        background: ${LOGO_DARK_BG};
        border: 1.5px solid #2D373E;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .dome-text {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 32px;
        font-weight: 700;
        letter-spacing: -0.01em;
    }
    `;

    const stageHtml = `
    <div class="trust-stage">
        <div class="crest-wrap">
            <svg class="crest-rings" viewBox="0 0 470 470" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="235" cy="235" r="175" stroke="#DDD6C8" stroke-width="3"/>
                <circle cx="235" cy="235" r="222" stroke="#DDD6C8" stroke-width="2.5" stroke-dasharray="10 10"/>
            </svg>
            <div class="crest-core">
                ${inlineLogo(logos.red, 112)}
                <span class="crest-tag">AGPL-3.0</span>
            </div>
        </div>

        <div class="pillars-list">
            <div class="obsidian-float pillar">
                <div class="pl-left">
                    <div class="pl-icon">${ICONS.code('#FF5D4E', 34)}</div>
                    <div>
                        <div class="pl-title">100% Open-Source</div>
                        <div class="pl-sub">Inspect client, crypto &amp; server code publicly</div>
                    </div>
                </div>
                <span class="pl-chip">PUBLIC CODE</span>
            </div>
            <div class="obsidian-float pillar">
                <div class="pl-left">
                    <div class="pl-icon">${ICONS.shieldCheck('#00E676', 34)}</div>
                    <div>
                        <div class="pl-title">Diagnostics Off by Default</div>
                        <div class="pl-sub">Zero ad SDKs &middot; Opt-in only in Settings</div>
                    </div>
                </div>
                <span class="pl-chip">OPT-IN ONLY</span>
            </div>
            <div class="obsidian-float pillar">
                <div class="pl-left">
                    <div class="pl-icon">${ICONS.lock('#FF5D4E', 34)}</div>
                    <div>
                        <div class="pl-title">Android Keystore &amp; Instant Delete</div>
                        <div class="pl-sub">Keys encrypted on device &middot; Erase account in 1 tap</div>
                    </div>
                </div>
                <span class="pl-chip" style="background:#2A1718;border-color:#6E2420;color:#FF6B5B">YOUR DATA</span>
            </div>
            <div class="obsidian-float pillar">
                <div class="pl-left">
                    <div class="pl-icon">${ICONS.languages('#FFFFFF', 34)}</div>
                    <div>
                        <div class="pl-title">11 Languages &amp; Washi Themes</div>
                        <div class="pl-sub">EN &middot; 日本語 &middot; العربية &middot; Español &middot; 中文 + RTL support</div>
                    </div>
                </div>
                <span class="pl-chip">GLOBAL UI</span>
            </div>
        </div>

        <div class="bottom-dome">
            <svg class="dome-svg" viewBox="0 0 1080 220" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M-40 120 Q540 -35 1120 120 L1120 220 L-40 220 Z" fill="#C5281A"/>
                <path d="M-40 148 Q540 5 1120 148 L1120 220 L-40 220 Z" fill="#0F1317"/>
            </svg>
            <div class="dome-content">
                <div class="dome-logo-chip">${inlineLogo(logos.red, 34)}</div>
                <span class="dome-text">SHURIKO VPN &middot; Android VpnService Verified</span>
            </div>
        </div>
    </div>`;

    return renderSlideShell({
        logos,
        showBrand: false,
        headlineHtml: 'Open source.<br /><span class="crimson">Honest privacy.</span>',
        stageHtml,
        extraCss,
    });
}
