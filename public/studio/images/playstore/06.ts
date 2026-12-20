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
        width: 600px;
        height: 420px;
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
    .license-tag {
        position: relative;
        z-index: 3;
        padding: 38px 76px;
        border-radius: 999px;
        background: #C5281A;
        border: 8px solid #FFFFFF;
        box-shadow: 0 0 0 3px #C5281A, 0 26px 54px -16px rgba(197, 40, 26, 0.48);
        color: #FFFFFF;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 86px;
        font-weight: 700;
        letter-spacing: 0.01em;
        line-height: 1;
        white-space: nowrap;
    }
    .pillars-list {
        position: relative;
        width: 1000px;
        height: 708px;
        z-index: 3;
    }
    .pillar {
        position: absolute;
        min-height: 152px;
        padding: 32px 34px;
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
        width: 84px;
        height: 84px;
        border-radius: 24px;
        background: #1A232C;
        border: 1.5px solid #2C3845;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }
    .pl-title {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 36px;
        font-weight: 700;
        color: #FFFFFF;
        line-height: 1.12;
        white-space: nowrap;
    }
    .pl-sub {
        font-size: 24px;
        font-weight: 500;
        color: #93A4B3;
        margin-top: 5px;
        white-space: nowrap;
    }
    .pl-chip {
        padding: 10px 20px;
        border-radius: 999px;
        background: #132B21;
        border: 1.5px solid #1E5A3E;
        color: #00E676;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 20px;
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
            <svg class="crest-rings" viewBox="0 0 600 420" fill="none" xmlns="http://www.w3.org/2000/svg">
                <ellipse cx="300" cy="210" rx="294" ry="204" stroke="#DDD6C8" stroke-width="3"/>
                <ellipse cx="300" cy="210" rx="252" ry="162" stroke="#DDD6C8" stroke-width="2.5" stroke-dasharray="10 10"/>
            </svg>
            <div class="license-tag">AGPL-3.0</div>
        </div>

        <div class="pillars-list">
            <div class="obsidian-float pillar" style="left:0px;top:0px;width:940px;transform:rotate(-1.1deg)">
                <div class="pl-left">
                    <div class="pl-icon">${ICONS.code('#FF5D4E', 42)}</div>
                    <div>
                        <div class="pl-title">100% Open-Source</div>
                        <div class="pl-sub">Inspect client, crypto &amp; server code publicly</div>
                    </div>
                </div>
                <span class="pl-chip">PUBLIC CODE</span>
            </div>
            <div class="obsidian-float pillar" style="left:48px;top:180px;width:952px;transform:rotate(1.25deg)">
                <div class="pl-left">
                    <div class="pl-icon">${ICONS.shieldCheck('#00E676', 42)}</div>
                    <div>
                        <div class="pl-title">Diagnostics Off by Default</div>
                        <div class="pl-sub">Zero ad SDKs &middot; Opt-in only in Settings</div>
                    </div>
                </div>
                <span class="pl-chip">OPT-IN ONLY</span>
            </div>
            <div class="obsidian-float pillar" style="left:20px;top:360px;width:952px;transform:rotate(-0.85deg)">
                <div class="pl-left">
                    <div class="pl-icon">${ICONS.lock('#FF5D4E', 42)}</div>
                    <div>
                        <div class="pl-title">Android Keystore &amp; Instant Delete</div>
                        <div class="pl-sub">Keys encrypted on device &middot; Erase account in 1 tap</div>
                    </div>
                </div>
                <span class="pl-chip" style="background:#2A1718;border-color:#6E2420;color:#FF6B5B">YOUR DATA</span>
            </div>
            <div class="obsidian-float pillar" style="left:76px;top:540px;width:920px;transform:rotate(1.15deg)">
                <div class="pl-left">
                    <div class="pl-icon">${ICONS.languages('#FFFFFF', 42)}</div>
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
