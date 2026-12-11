// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Site-wide SEO metadata for the Shuriko landing page `<head>`.
 */
export const SITE_META = {
    title: 'Shuriko VPN: free vpn, private vpn and secure vpn for everyday privacy',
    description:
        'Shuriko: vpn, free vpn, private vpn, secure vpn, wireguard vpn, no log vpn, free vpn no ads, open source vpn, vpn no email, vpn for public wi-fi, 2 GB/mo, ad-free.',
    keywords: [
        'vpn',
        'free vpn',
        'private vpn',
        'secure vpn',
        'wireguard vpn',
        'no log vpn',
        'free vpn no ads',
        'open source vpn',
        'vpn no email',
        'vpn for public wi-fi',
        'vpn android ios windows linux',
        'privacy vpn switzerland',
        'ram-only vpn',
        'vpn without signup',
        'kill switch vpn',
    ],
} as const;

export const SITE_KEYWORDS: string = SITE_META.keywords.join(', ');
