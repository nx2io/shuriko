// SPDX-License-Identifier: AGPL-3.0-only
import { FONTS } from '@studio/tokens.mjs';

import { APP_ICONS, ICONS, type PlaystoreLogos, renderSlideShell } from '@playstore/shared';

export function renderSlide05(logos: PlaystoreLogos): string {
    const extraCss = `
    .ctrl-stage {
        width: 1080px;
        flex: 1;
        margin-top: 48px;
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
    }
    .dark-backdrop {
        width: 880px;
        flex: 1;
        border-radius: 52px 52px 0 0;
        background: #0F1317;
        border: 2.5px solid #232C35;
        border-bottom: none;
        padding: 58px 52px 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        box-shadow: 0 24px 60px -18px rgba(16, 21, 26, 0.3);
    }
    .shield-monument {
        width: 176px;
        height: 176px;
        border-radius: 44px;
        background: #162226;
        border: 3px solid #00E676;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .kill-popout {
        position: absolute;
        top: 295px;
        left: 34px;
        width: 1012px;
        padding: 36px 46px;
        border-radius: 34px;
        background: #151C24;
        border: 3px solid #00E676;
        box-shadow: 0 26px 56px -14px rgba(0, 0, 0, 0.52);
        display: flex;
        align-items: center;
        justify-content: space-between;
        z-index: 5;
    }
    .kp-left {
        display: flex;
        align-items: center;
        gap: 24px;
    }
    .kp-icon {
        width: 72px;
        height: 72px;
        border-radius: 20px;
        background: #122C21;
        border: 2px solid #1F5B40;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .kp-title {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 46px;
        font-weight: 700;
        color: #FFFFFF;
        line-height: 1.05;
    }
    .kp-sub {
        font-size: 24px;
        font-weight: 500;
        color: #93A5B5;
        margin-top: 6px;
    }
    .giant-toggle {
        width: 146px;
        height: 80px;
        border-radius: 999px;
        background: #00E676;
        padding: 8px;
        display: flex;
        align-items: center;
        justify-content: flex-end;
        flex-shrink: 0;
    }
    .giant-knob {
        width: 64px;
        height: 64px;
        border-radius: 50%;
        background: #FFFFFF;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
    }

    .split-popout {
        position: absolute;
        top: 525px;
        left: 64px;
        width: 952px;
        padding: 36px 40px;
        border-radius: 34px;
        background: #FFFFFF;
        border: 2.5px solid #E2DCD0;
        box-shadow: 0 28px 60px -16px rgba(0, 0, 0, 0.45);
        transform: rotate(-1.5deg);
        z-index: 6;
        display: flex;
        flex-direction: column;
        gap: 28px;
    }
    .sp-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
    }
    .sp-title {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 36px;
        font-weight: 700;
        color: #10151A;
    }
    .sp-tag {
        padding: 10px 22px;
        border-radius: 999px;
        background: #10151A;
        color: #FFFFFF;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 20px;
        font-weight: 700;
        letter-spacing: 0.05em;
    }
    .apps-4 {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 20px;
    }
    .app-tile {
        padding: 24px 14px;
        border-radius: 24px;
        background: #FAF8F3;
        border: 2px solid #E7E1D4;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 14px;
        text-align: center;
    }
    .app-tile.vpn {
        background: #EAF8F0;
        border-color: #9FD9B8;
    }
    .app-ico-wrap {
        width: 82px;
        height: 82px;
        border-radius: 23px;
        box-shadow: 0 6px 14px rgba(16, 21, 26, 0.1);
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
    }
    .app-lbl {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 23px;
        font-weight: 700;
        color: #10151A;
    }
    .app-state {
        padding: 6px 14px;
        border-radius: 999px;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 16px;
        font-weight: 700;
        letter-spacing: 0.05em;
    }
    .state-vpn { background: #008A3B; color: #FFFFFF; }
    .state-lan { background: #E3DDD1; color: #364554; }

    .dns-strip {
        position: absolute;
        top: 955px;
        left: 64px;
        width: 952px;
        z-index: 6;
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 22px;
    }
    .extra-card {
        padding: 28px 30px;
        border-radius: 28px;
        background: #161E26;
        border: 2px solid #293542;
        display: flex;
        flex-direction: column;
        gap: 12px;
    }
    .ec-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
    }
    .ec-ico {
        width: 56px;
        height: 56px;
        border-radius: 16px;
        background: #22191A;
        border: 1.5px solid #5D2421;
        display: flex;
        align-items: center;
        justify-content: center;
    }
    .ec-ico.green {
        background: #12291F;
        border-color: #1E543B;
    }
    .ec-pill {
        padding: 7px 15px;
        border-radius: 999px;
        background: #C5281A;
        color: #FFFFFF;
        font-family: '${FONTS.display}', sans-serif;
        font-size: 16px;
        font-weight: 700;
        letter-spacing: 0.06em;
    }
    .ec-pill.green {
        background: #132B21;
        border: 1.5px solid #1E5A3E;
        color: #00E676;
    }
    .ec-title {
        font-family: '${FONTS.display}', sans-serif;
        font-size: 29px;
        font-weight: 700;
        color: #FFFFFF;
    }
    .ec-sub {
        font-size: 20px;
        font-weight: 500;
        color: #93A4B3;
        line-height: 1.38;
    }
    `;

    const stageHtml = `
    <div class="ctrl-stage">
        <div class="dark-backdrop">
            <div class="shield-monument">${ICONS.shieldCheck('#00E676', 92)}</div>
        </div>

        <div class="kill-popout">
            <div class="kp-left">
                <div class="kp-icon">${ICONS.lock('#00E676', 36)}</div>
                <div>
                    <div class="kp-title">Kill Switch</div>
                    <div class="kp-sub">Android OS Always-on leak lock</div>
                </div>
            </div>
            <div class="giant-toggle"><div class="giant-knob"></div></div>
        </div>

        <div class="split-popout">
            <div class="sp-head">
                <span class="sp-title">Per-App Split Tunneling</span>
                <span class="sp-tag">INCLUDE OR EXCLUDE</span>
            </div>
            <div class="apps-4">
                <div class="app-tile vpn">
                    <div class="app-ico-wrap">${APP_ICONS.chrome(82)}</div>
                    <div class="app-lbl">Chrome</div>
                    <span class="app-state state-vpn">VPN ON</span>
                </div>
                <div class="app-tile vpn">
                    <div class="app-ico-wrap">${APP_ICONS.whatsapp(82)}</div>
                    <div class="app-lbl">WhatsApp</div>
                    <span class="app-state state-vpn">VPN ON</span>
                </div>
                <div class="app-tile">
                    <div class="app-ico-wrap">${APP_ICONS.paypal(82)}</div>
                    <div class="app-lbl">PayPal</div>
                    <span class="app-state state-lan">DIRECT</span>
                </div>
                <div class="app-tile">
                    <div class="app-ico-wrap">${APP_ICONS.homeLan(82)}</div>
                    <div class="app-lbl">Home LAN</div>
                    <span class="app-state state-lan">LOCAL</span>
                </div>
            </div>
        </div>

        <div class="dns-strip">
            <div class="extra-card">
                <div class="ec-top">
                    <div class="ec-ico">${ICONS.globe('#FF5D4E', 28)}</div>
                    <span class="ec-pill">UNBOUND DNS</span>
                </div>
                <div class="ec-title">Private On-Node DNS</div>
                <div class="ec-sub">No-log Unbound by default, or Cloudflare, Shield &amp; Quad9.</div>
            </div>
            <div class="extra-card">
                <div class="ec-top">
                    <div class="ec-ico green">${ICONS.server('#00E676', 28)}</div>
                    <span class="ec-pill green">LAN CONTROL</span>
                </div>
                <div class="ec-title">Local Network Guard</div>
                <div class="ec-sub">Keep printers reachable at home or block LAN on public Wi-Fi.</div>
            </div>
        </div>
    </div>`;

    return renderSlideShell({
        logos,
        showBrand: false,
        headlineHtml: 'Always-on<br /><span class="crimson">protection</span>',
        sublineHtml: '<p class="hero-subline slate">Kill Switch &middot; Split Tunneling &middot; Private DNS</p>',
        stageHtml,
        extraCss,
    });
}
