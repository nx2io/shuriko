// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Minus } from 'lucide-react';
import { useState } from 'react';
import { EXIT_NODES } from '../data/landingData.ts';
import { locationSlug } from '../data/locationPages.ts';
import {
    EXIT_NODE_POSITIONS,
    MAP_HEIGHT,
    MAP_WIDTH,
    WORLD_COUNTRY_PATHS,
} from '../data/worldMapPaths.ts';
import { LOCATION_HEALTH_LABELS } from '../serviceStatus.ts';
import CountryFlag from './CountryFlag.tsx';
import {
    LocationStatus,
    ServiceStatusLink,
    StatusDot,
    useServiceStatus,
} from './ServiceStatus.tsx';

interface GlobalNetworkMapProps {
    reducedMotion: boolean;
}

const ZOOM_SCALE = 2.45;

const MAP_NODES = EXIT_NODES.map((node) => {
    const position = EXIT_NODE_POSITIONS[node.id] ?? { x: 0, y: 0 };
    return {
        ...node,
        place: node.city === node.country ? node.city : `${node.city}, ${node.country}`,
        xPct: (position.x / MAP_WIDTH) * 100,
        yPct: (position.y / MAP_HEIGHT) * 100,
    };
});

function cameraFor(node: (typeof MAP_NODES)[number], zoomed: boolean) {
    if (!zoomed) return { scale: 1, txPct: 0, tyPct: 0 };
    const minShift = 100 - 100 * ZOOM_SCALE;
    return {
        scale: ZOOM_SCALE,
        txPct: Math.min(0, Math.max(minShift, 50 - node.xPct * ZOOM_SCALE)),
        tyPct: Math.min(0, Math.max(minShift, 44 - node.yPct * ZOOM_SCALE)),
    };
}

export function GlobalNetworkMap({ reducedMotion }: GlobalNetworkMapProps) {
    const { locations } = useServiceStatus();
    const [selectedId, setSelectedId] = useState(MAP_NODES[0]?.id);
    const [zoomed, setZoomed] = useState(false);

    const selected = MAP_NODES.find((node) => node.id === selectedId) ?? MAP_NODES[0];
    const camera = cameraFor(selected, zoomed);
    const cameraTransition = reducedMotion ? 'none' : 'transform 380ms var(--ease-in-out)';

    const selectLocation = (id: string) => {
        setSelectedId(id);
        setZoomed(true);
    };

    return (
        <section id="network" className="bg-band py-20 sm:py-28 overflow-x-clip">
            <div className="page-shell flex flex-col gap-10">
                <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
                    <div className="flex flex-col gap-5">
                        <h2 className="display-2">
                            {MAP_NODES.length} RAM-only locations. Zero disk logs.
                        </h2>
                        <p className="lead">
                            Every location is on the Free plan and runs WireGuard®, Hysteria 2, and
                            VLESS/REALITY. The desktop apps connect with WireGuard® only for now.
                            Pro uses the same cities and removes the 5&nbsp;GB cap.
                        </p>
                    </div>
                    <ServiceStatusLink className="btn-md btn-secondary self-start lg:self-auto shrink-0 rounded-inner font-semibold" />
                </div>

                <div className="flex flex-col gap-5">
                    <div className="relative w-full pb-40 sm:pb-0 sm:aspect-[2/1] overflow-hidden bg-map-ocean border border-border rounded-section">
                        <div
                            style={{
                                transformOrigin: '0 0',
                                transform: `translate(${camera.txPct}%, ${camera.tyPct}%) scale(${camera.scale})`,
                                transition: cameraTransition,
                            }}
                            className="relative w-full aspect-[2/1]"
                        >
                            <svg
                                viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                                preserveAspectRatio="xMidYMid meet"
                                className="w-full h-full block"
                                role="img"
                                aria-label={`World map showing ${MAP_NODES.length} Shuriko VPN RAM-only server locations`}
                            >
                                <g>
                                    {WORLD_COUNTRY_PATHS.map((country) => (
                                        <path
                                            key={country.key}
                                            d={country.d}
                                            className="fill-map-land stroke-map-land-border"
                                            strokeWidth={0.75 / Math.sqrt(camera.scale)}
                                        />
                                    ))}
                                </g>
                            </svg>

                            {MAP_NODES.map((node) => {
                                const isSelected = node.id === selected.id;
                                return (
                                    <button
                                        key={node.id}
                                        type="button"
                                        onClick={() => selectLocation(node.id)}
                                        aria-label={node.place}
                                        aria-pressed={isSelected}
                                        style={{
                                            left: `${node.xPct}%`,
                                            top: `${node.yPct}%`,
                                            transform: `translate(-50%, -50%) scale(${1 / camera.scale})`,
                                            transition: cameraTransition,
                                        }}
                                        className={`absolute w-6 h-6 sm:w-8 sm:h-8 p-0 rounded-full bg-transparent border-0 cursor-pointer flex items-center justify-center group ${
                                            isSelected ? 'z-20' : 'z-10'
                                        }`}
                                    >
                                        <StatusDot
                                            health={locations[node.country] ?? 'unknown'}
                                            className={`pin-hover-dot w-3 h-3 outline-2 transition-[scale] duration-150 ${
                                                isSelected
                                                    ? 'outline-offset-3 outline-text-primary'
                                                    : 'outline-map-ocean'
                                            }`}
                                        />
                                    </button>
                                );
                            })}
                        </div>

                        {zoomed ? (
                            <button
                                type="button"
                                onClick={() => setZoomed(false)}
                                className="btn-sm absolute top-3 right-3 z-30 rounded-inner bg-surface border border-border-emphasis font-semibold text-text-primary cursor-pointer"
                            >
                                <Minus size={14} aria-hidden="true" />
                                World View
                            </button>
                        ) : null}

                        <div
                            aria-live="polite"
                            className="absolute bottom-2 inset-x-2 sm:inset-x-auto sm:left-4 sm:bottom-4 sm:w-72 z-30 rounded-card bg-surface border border-border p-4 flex flex-col gap-3"
                        >
                            <div className="flex items-center gap-3">
                                <CountryFlag code={selected.code} size={26} />
                                <p className="m-0 text-base font-semibold text-text-primary">
                                    {selected.place}
                                </p>
                            </div>
                            <p className="m-0 text-sm text-text-secondary">
                                <LocationStatus country={selected.country} />
                            </p>
                            <a
                                href={`/locations/${locationSlug(selected.city)}`}
                                className="text-link self-start text-sm"
                            >
                                About the {selected.city} server
                            </a>
                        </div>
                    </div>

                    <ul
                        aria-label="Server locations"
                        className="m-0 p-0 list-none grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2"
                    >
                        {MAP_NODES.map((node) => {
                            const isSelected = node.id === selected.id;
                            const health = locations[node.country] ?? 'unknown';
                            return (
                                <li key={node.id}>
                                    <button
                                        type="button"
                                        onClick={() => selectLocation(node.id)}
                                        aria-pressed={isSelected}
                                        className={`btn-md w-full justify-start gap-2.5 px-3 rounded-inner border font-semibold cursor-pointer ${
                                            isSelected
                                                ? 'bg-surface-high border-text-muted text-text-primary'
                                                : 'bg-transparent border-border text-text-secondary hover:text-text-primary hover:border-border-emphasis'
                                        }`}
                                    >
                                        <CountryFlag code={node.code} size={18} />
                                        <span className="flex-1 text-left">{node.city}</span>
                                        <StatusDot health={health} />
                                        <span className="sr-only">
                                            {LOCATION_HEALTH_LABELS[health]}
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            </div>
        </section>
    );
}

export default GlobalNetworkMap;
