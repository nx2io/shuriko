// SPDX-License-Identifier: AGPL-3.0-only

const BROWSER_KEY_PATTERN = /^ib_[A-Za-z0-9_-]{24}$/;

/** Reads the public Instatus browser key. Real users stays off without a valid one. */
export function resolveRealUsersKey(env: Record<string, string | undefined>): string | null {
    const key = env.INSTATUS_BROWSER_KEY?.trim();
    if (!key) return null;
    if (BROWSER_KEY_PATTERN.test(key)) return key;
    console.warn('[Shuriko Landing] INSTATUS_BROWSER_KEY is not valid. Real users is off.');
    return null;
}

/**
 * Instatus Real users tag: page views and speed scores. Use it only on public pages with a fixed
 * address, never on checkout, account, or legal pages. Errors go through `errorReporting.ts`, which
 * filters them, and request capture would record the address of every request on the page.
 */
export function realUsersTag(key: string | null | undefined): string {
    if (!key) return '';
    return `<script async src="https://api.instatus.com/rum.js" data-key="${key}" data-service="shuriko-web" data-errors="off" data-requests="off" referrerpolicy="no-referrer"></script>`;
}
