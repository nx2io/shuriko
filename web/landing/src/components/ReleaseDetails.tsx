// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Clock, Download } from 'lucide-react';
import type { ClientPlatform } from '../data/landingData.ts';
import { formatReleaseBytes, type ReleaseCatalogView } from '../releaseCatalog.ts';
import { ReleaseChecksums } from './ReleaseChecksums.tsx';

interface ReleaseDetailsProps {
    platform: ClientPlatform;
    releases?: ReleaseCatalogView;
    fallbackAvailable: boolean;
}

/** Index labels read "Android APK" or "Linux (AppImage)". */
function downloadLabel(label: string): string {
    return /^\S+ \(/.test(label) ? `Download for ${label}` : `Download ${label}`;
}

/** Version, download links, and checksums. Shows only what the release index publishes. */
export function ReleaseDetails({ platform, releases, fallbackAvailable }: ReleaseDetailsProps) {
    const packages = releases?.packages[platform.id] ?? [];
    const [primary, ...others] = packages;
    const facts = [
        primary && releases?.version
            ? {
                  label: 'Version',
                  value: `${releases.version}${releases.channel === 'beta' ? ' (beta)' : ''}`,
              }
            : null,
        primary?.bytes ? { label: 'Size', value: formatReleaseBytes(primary.bytes) } : null,
        { label: 'Works on', value: platform.requirements },
        { label: 'Protocols', value: platform.protocols },
    ].filter((fact) => fact !== null);

    return (
        <>
            <dl className="m-0 flex flex-wrap gap-x-10 gap-y-4 text-[15px]">
                {facts.map((fact) => (
                    <div key={fact.label} className="flex flex-col gap-0.5">
                        <dt className="label">{fact.label}</dt>
                        <dd className="m-0 font-medium text-text-primary">{fact.value}</dd>
                    </div>
                ))}
            </dl>

            {primary || fallbackAvailable ? (
                <div className="flex flex-col items-start gap-4">
                    <a
                        href={primary?.href ?? `/download/${platform.id}`}
                        className="btn-lg btn-primary rounded-inner font-semibold no-underline"
                    >
                        <Download size={18} aria-hidden="true" />
                        {primary ? downloadLabel(primary.label) : platform.primaryCta}
                    </a>
                    {others.length > 0 ? (
                        <p className="m-0 flex flex-wrap gap-x-5 gap-y-2 text-[15px]">
                            {others.map((pkg) => (
                                <a key={pkg.id} href={pkg.href} className="text-link">
                                    {pkg.label}
                                </a>
                            ))}
                        </p>
                    ) : null}
                </div>
            ) : (
                <p className="m-0 inline-flex items-center gap-2 text-base font-semibold text-amber">
                    <Clock size={18} className="shrink-0" aria-hidden="true" />
                    Not available yet
                </p>
            )}

            <ReleaseChecksums key={platform.id} packages={packages} />
        </>
    );
}

interface SetupStepsProps {
    platform: ClientPlatform;
    available: boolean;
}

export function SetupSteps({ platform, available }: SetupStepsProps) {
    if (!available) {
        return (
            <p className="m-0 text-[15px] leading-relaxed text-text-secondary text-pretty">
                The {platform.name} app isn’t published yet. It will show up here when it is.
            </p>
        );
    }
    return (
        <div className="flex flex-col gap-4">
            <p className="m-0 text-base font-semibold text-text-primary">Set it up</p>
            <ol className="m-0 p-0 list-none flex flex-col gap-4 text-[15px] leading-relaxed text-text-secondary">
                {platform.setupSteps.map((step, index) => (
                    <li key={step} className="grid grid-cols-[1.5rem_1fr] text-pretty">
                        <span className="font-semibold text-text-primary">{index + 1}.</span>
                        {step}
                    </li>
                ))}
            </ol>
        </div>
    );
}
