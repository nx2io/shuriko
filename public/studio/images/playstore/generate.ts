#!/usr/bin/env bun
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Shuriko VPN — Modular Google Play Store Graphics Generator
 *
 * Renders the Play Store Feature Graphic (1024 × 500 px) and 6 showcase
 * screenshots (1080 × 1920 px) as 24-bit opaque RGB PNGs into
 * `clients/android/playstore/`.
 *
 * Usage:
 *   bun public/studio/images/playstore/generate.ts
 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadLogoSvg } from '@studio/tokens.mjs';

import { renderSlide01 } from '@playstore/01';
import { renderSlide02 } from '@playstore/02';
import { renderSlide03 } from '@playstore/03';
import { renderSlide04 } from '@playstore/04';
import { renderSlide05 } from '@playstore/05';
import { renderSlide06 } from '@playstore/06';
import { renderPromotionBanner } from '@playstore/promotion';
import {
    PLAYSTORE_DIR,
    type PlaystoreLogos,
    type RenderJob,
    renderHtmlToPng,
} from '@playstore/shared';

async function main(): Promise<void> {
    await mkdir(PLAYSTORE_DIR, { recursive: true });
    const workDir = await mkdtemp(join(tmpdir(), 'shuriko-playstore-'));

    try {
        const [red, white] = await Promise.all([loadLogoSvg('red'), loadLogoSvg('white')]);
        const logos: PlaystoreLogos = { red, white };

        const jobs: RenderJob[] = [
            {
                name: 'feature_graphic_1024x500',
                filename: 'feature_graphic_1024x500.png',
                width: 1024,
                height: 500,
                html: renderPromotionBanner(logos),
            },
            {
                name: '01_one_tap_privacy_1080x1920',
                filename: '01_one_tap_privacy_1080x1920.png',
                width: 1080,
                height: 1920,
                html: renderSlide01(logos),
            },
            {
                name: '02_free_forever_ad_free_1080x1920',
                filename: '02_free_forever_ad_free_1080x1920.png',
                width: 1080,
                height: 1920,
                html: renderSlide02(logos),
            },
            {
                name: '03_blind_token_privacy_1080x1920',
                filename: '03_blind_token_privacy_1080x1920.png',
                width: 1080,
                height: 1920,
                html: renderSlide03(logos),
            },
            {
                name: '04_ram_only_servers_1080x1920',
                filename: '04_ram_only_servers_1080x1920.png',
                width: 1080,
                height: 1920,
                html: renderSlide04(logos),
            },
            {
                name: '05_kill_switch_split_tunnel_1080x1920',
                filename: '05_kill_switch_split_tunnel_1080x1920.png',
                width: 1080,
                height: 1920,
                html: renderSlide05(logos),
            },
            {
                name: '06_open_source_honest_privacy_1080x1920',
                filename: '06_open_source_honest_privacy_1080x1920.png',
                width: 1080,
                height: 1920,
                html: renderSlide06(logos),
            },
        ];

        for (const job of jobs) {
            await renderHtmlToPng({
                ...job,
                outPath: join(PLAYSTORE_DIR, job.filename),
                workDir,
            });
        }
    } finally {
        await rm(workDir, { recursive: true, force: true });
    }
}

await main();
