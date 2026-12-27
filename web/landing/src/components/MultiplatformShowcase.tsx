// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import {
    CLIENT_PLATFORMS,
    type ClientPlatform,
    detectClientPlatform,
} from '../data/landingData.ts';
import type { ReleaseCatalogView } from '../releaseCatalog.ts';
import { ReleaseDetails, SetupSteps } from './ReleaseDetails.tsx';

interface MultiplatformShowcaseProps {
    availableDownloads?: Partial<Record<ClientPlatform['id'], boolean>>;
    releases?: ReleaseCatalogView;
}

const PLATFORM_ORDER: ClientPlatform['id'][] = ['android', 'ios', 'macos', 'windows', 'linux'];

const PLATFORMS = PLATFORM_ORDER.map((id) => CLIENT_PLATFORMS.find((p) => p.id === id)).filter(
    (platform): platform is ClientPlatform => platform !== undefined,
);

export function MultiplatformShowcase({
    availableDownloads,
    releases,
}: MultiplatformShowcaseProps) {
    const [activeId, setActiveId] = useState<ClientPlatform['id']>('android');
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

    useEffect(() => {
        const detected = detectClientPlatform();
        if (detected) setActiveId(detected);
    }, []);

    const activeIndex = Math.max(
        0,
        PLATFORMS.findIndex((platform) => platform.id === activeId),
    );
    const active = PLATFORMS[activeIndex] ?? CLIENT_PLATFORMS[0];
    const fallbackAvailable = Boolean(availableDownloads?.[active.id]);
    const available = fallbackAvailable || Boolean(releases?.packages[active.id]?.length);

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        let nextIndex: number | null = null;
        if (event.key === 'ArrowRight') nextIndex = (activeIndex + 1) % PLATFORMS.length;
        else if (event.key === 'ArrowLeft')
            nextIndex = (activeIndex - 1 + PLATFORMS.length) % PLATFORMS.length;
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = PLATFORMS.length - 1;
        if (nextIndex === null) return;
        const nextPlatform = PLATFORMS[nextIndex];
        if (!nextPlatform) return;
        event.preventDefault();
        setActiveId(nextPlatform.id);
        tabRefs.current[nextIndex]?.focus();
    };

    return (
        <section id="download" className="bg-band py-20 sm:py-28 overflow-x-clip">
            <div className="page-shell flex flex-col gap-10">
                <div className="flex flex-col gap-5">
                    <h2 className="display-2">Get Shuriko on every device</h2>
                    <p className="lead">
                        Native apps for phones and computers, with the Kill Switch built in. Android
                        and iOS switch protocols automatically. Desktop uses WireGuard® only for
                        now.
                    </p>
                </div>

                <div className="flex flex-col gap-4">
                    <div
                        className="segmented-track flex-wrap self-start rounded-inner bg-canvas border border-border"
                        role="tablist"
                        aria-label="Choose your operating system"
                        onKeyDown={handleKeyDown}
                    >
                        {PLATFORMS.map((platform, index) => {
                            const isActive = platform.id === active.id;
                            return (
                                <button
                                    key={platform.id}
                                    ref={(el) => {
                                        tabRefs.current[index] = el;
                                    }}
                                    type="button"
                                    role="tab"
                                    id={`platform-tab-${platform.id}`}
                                    aria-selected={isActive}
                                    aria-controls="platform-panel"
                                    tabIndex={isActive ? 0 : -1}
                                    onClick={() => setActiveId(platform.id)}
                                    className={`btn-tab rounded-xs font-semibold border-0 cursor-pointer ${
                                        isActive
                                            ? 'bg-ink-pill-bg text-ink-pill-fg'
                                            : 'bg-transparent text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    {platform.name}
                                </button>
                            );
                        })}
                    </div>

                    <div
                        id="platform-panel"
                        role="tabpanel"
                        aria-labelledby={`platform-tab-${active.id}`}
                        className="rounded-section bg-surface border border-border grid grid-cols-1 lg:grid-cols-2"
                    >
                        <div className="p-5 sm:p-8 flex flex-col items-start gap-7 min-w-0">
                            <h3 className="display-3">Shuriko for {active.name}</h3>
                            <ReleaseDetails
                                platform={active}
                                releases={releases}
                                fallbackAvailable={fallbackAvailable}
                            />
                        </div>
                        <div className="p-5 sm:p-8 border-t lg:border-t-0 lg:border-l border-border flex flex-col items-start gap-6">
                            <SetupSteps platform={active} available={available} />
                            <a href={`/vpn-for-${active.id}`} className="text-link text-[15px]">
                                More about Shuriko for {active.name}
                            </a>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default MultiplatformShowcase;
