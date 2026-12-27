// SPDX-License-Identifier: AGPL-3.0-only
import { createErrorSender, describeError } from '@vpn/error-report';

/**
 * Reports script errors from our own bundle to Instatus. It does nothing unless the build had
 * INSTATUS_DSN set. It sends no page address, clicks, requests, console output, or visitor id.
 */
export function startErrorReporting(
    options: {
        dsn?: string;
        release?: string;
        target?: Pick<Window, 'addEventListener'>;
        fetch?: (url: string, init: RequestInit) => Promise<unknown>;
    } = {},
): boolean {
    const sender = createErrorSender({
        dsn: options.dsn ?? process.env.INSTATUS_DSN,
        release: (options.release ?? process.env.INSTATUS_RELEASE) || undefined,
        service: 'shuriko-web',
        platform: 'javascript',
        sendMessage: true,
        // No cookies and no Referer header, which would hold the page address.
        fetch: (url, init) =>
            (options.fetch ?? fetch)(url, {
                ...init,
                credentials: 'omit',
                referrerPolicy: 'no-referrer',
            }),
    });
    if (!sender) return false;
    const report = (error: unknown) => {
        // Skips errors from browser extensions and other scripts.
        if (describeError(error).frames.some((frame) => frame.file.startsWith('dist/'))) {
            sender.capture(error);
        }
    };
    const target = options.target ?? window;
    target.addEventListener('error', (event) => report(event.error));
    target.addEventListener('unhandledrejection', (event) => report(event.reason));
    return true;
}
