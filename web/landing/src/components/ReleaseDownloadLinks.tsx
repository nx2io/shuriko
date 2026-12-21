// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Clock, Download } from 'lucide-react';
import type { ReleasePackageView } from '../releaseCatalog.ts';
import type { ClientPlatform } from '../data/landingData.ts';

interface ReleaseDownloadLinksProps {
    platform: ClientPlatform;
    packages: ReleasePackageView[];
    fallbackAvailable: boolean;
    onDownload?: () => void;
}

const primaryClass =
    'btn-lg rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] text-sm font-semibold no-underline cursor-pointer';
const secondaryClass =
    'btn-md rounded-inner bg-transparent hover:bg-band border border-border-subtle text-text-secondary hover:text-text-primary text-xs font-semibold no-underline';

export function ReleaseDownloadLinks({
    platform,
    packages,
    fallbackAvailable,
    onDownload,
}: ReleaseDownloadLinksProps) {
    if (packages.length > 0) {
        return (
            <div className="flex flex-wrap items-center gap-3">
                {packages.map((pkg, index) => (
                    <a
                        key={pkg.id}
                        href={pkg.href}
                        onClick={onDownload}
                        className={index === 0 ? primaryClass : secondaryClass}
                    >
                        {index === 0 ? <Download size={16} aria-hidden="true" /> : null}
                        <span>{pkg.label}</span>
                    </a>
                ))}
            </div>
        );
    }

    if (fallbackAvailable) {
        return (
            <a href={`/download/${platform.id}`} onClick={onDownload} className={primaryClass}>
                <Download size={16} aria-hidden="true" />
                <span>{platform.primaryCta}</span>
            </a>
        );
    }

    return (
        <span className="badge-pill rounded-inner bg-amber-container border border-amber/35 text-amber text-xs font-bold py-2 px-3">
            <Clock size={14} className="shrink-0" aria-hidden="true" />
            <span>Not available yet</span>
        </span>
    );
}
