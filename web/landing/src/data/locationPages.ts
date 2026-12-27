// SPDX-License-Identifier: AGPL-3.0-only
import { EXIT_NODES } from './landingData.ts';

export interface LocationFaq {
    question: string;
    answer: string;
}

export interface LocationPageSpec {
    slug: string;
    path: string;
    city: string;
    country: string;
    code: string;
    region: string;
    metaTitle: string;
    metaDescription: string;
    keywords: string[];
    headline: string;
    summary: string;
    faqs: LocationFaq[];
}

export function locationSlug(city: string): string {
    return city
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

function locationTitle(city: string): string {
    const withFree = `Free VPN server in ${city} | Shuriko`;
    return withFree.length <= 60 ? withFree : `VPN server in ${city} | Shuriko`;
}

function locationDescription(place: string): string {
    const full = `${place} is a free Shuriko VPN server. All 15 RAM-only locations are on the 5 GB plan. No ads, no email. WireGuard, Hysteria 2, and VLESS/REALITY.`;
    if (full.length <= 160) return full;
    return `${place} is a free Shuriko VPN server on the 5 GB plan. No ads. WireGuard, Hysteria 2, and VLESS/REALITY.`;
}

function buildLocationPage(node: (typeof EXIT_NODES)[number]): LocationPageSpec {
    const place = node.city === node.country ? node.city : `${node.city}, ${node.country}`;
    const slug = locationSlug(node.city);
    const cityKey = node.city.toLowerCase();
    return {
        slug,
        path: `/locations/${slug}`,
        city: node.city,
        country: node.country,
        code: node.code,
        region: node.region,
        metaTitle: locationTitle(node.city),
        metaDescription: locationDescription(place),
        keywords: [
            `free vpn ${cityKey}`,
            `vpn server ${cityKey}`,
            `${node.country.toLowerCase()} vpn`,
            'ram only vpn',
            'vpn no logs',
        ],
        headline: `Free VPN server in ${node.city}.`,
        summary: `${place} is a free VPN server on Shuriko, one of 15 RAM-only locations. The free plan includes this city: 5 GB a month, no ads, and no email to start in Guest Mode. WireGuard, Hysteria 2, and VLESS/REALITY run on this exit. The desktop apps connect with WireGuard only for now. The server keeps the session in memory and does not write connection logs. Pro does not add ${node.city}. It removes the 5 GB cap and covers 5 devices.`,
        faqs: [
            {
                question: `Is the ${node.city} server included on the free plan?`,
                answer: `Yes. ${place} is one of 15 locations on the free plan. The cap is 5 GB a month, with no ads and no email required to start in Guest Mode.`,
            },
            {
                question: `Does the ${node.city} server keep connection logs?`,
                answer: `No. The ${node.city} exit holds the live tunnel in memory, has no user database, and does not write connection logs to disk.`,
            },
        ],
    };
}

export const LOCATION_PAGE_SPECS: readonly LocationPageSpec[] = EXIT_NODES.map(buildLocationPage);

export const LOCATION_PAGE_ROUTE_MAP: Record<string, string> = Object.fromEntries(
    LOCATION_PAGE_SPECS.map((spec) => [spec.path, spec.slug]),
);

export function locationPageBySlug(slug: string): LocationPageSpec | undefined {
    return LOCATION_PAGE_SPECS.find((spec) => spec.slug === slug);
}
