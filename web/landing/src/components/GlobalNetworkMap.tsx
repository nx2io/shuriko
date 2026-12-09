// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { animate } from 'animejs';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { AnimatePresence, motion } from 'framer-motion';
import type { FeatureCollection, Geometry } from 'geojson';
import { Activity, Lock, Radio, RotateCcw, X, ZoomIn } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldDataJson from 'world-atlas/countries-110m.json';
import { EXIT_NODES } from '../data/landingData.ts';
import CountryFlag from './CountryFlag.tsx';

type TierFilter = 'all' | 'free' | 'pro';

interface GlobalNetworkMapProps {
    reducedMotion: boolean;
}

interface CountryProps {
    name?: string;
}

const MAP_WIDTH = 960;
const MAP_HEIGHT = 480;
const ZOOM_SCALE = 2.45;

export function GlobalNetworkMap({ reducedMotion }: GlobalNetworkMapProps) {
    const [filter, setFilter] = useState<TierFilter>('all');
    const [selectedNodeId, setSelectedNodeId] = useState('ch-zrh-01');
    const [isZoomed, setIsZoomed] = useState(false);
    const [popupOpen, setPopupOpen] = useState(true);
    const activeRingRef = useRef<SVGCircleElement | null>(null);
    const prevActiveIdRef = useRef<string | null>(null);

    const visibleNodes = useMemo(() => {
        return EXIT_NODES.filter((node) => {
            if (filter === 'free') return node.freeTier;
            if (filter === 'pro') return !node.freeTier;
            return true;
        });
    }, [filter]);

    const activeNode =
        visibleNodes.find((n) => n.id === selectedNodeId) ?? visibleNodes[0] ?? EXIT_NODES[0];

    // Precompute flat Natural Earth 110m country polygons & server positions (no curves, no lat/lon grid)
    const { countryPaths, projectedNodes } = useMemo(() => {
        const topology = worldDataJson as unknown as Topology<{
            countries: GeometryCollection<CountryProps>;
        }>;
        const allCountries = feature(topology, topology.objects.countries) as FeatureCollection<
            Geometry,
            CountryProps
        >;

        const filteredFeatures = allCountries.features.filter((f) => String(f.id) !== '010');
        const collection: FeatureCollection<Geometry, CountryProps> = {
            type: 'FeatureCollection',
            features: filteredFeatures,
        };

        const projection = geoNaturalEarth1().fitExtent(
            [
                [12, 16],
                [MAP_WIDTH - 12, MAP_HEIGHT - 16],
            ],
            collection,
        );

        const generator = geoPath(projection);

        const paths = filteredFeatures.map((feat, idx) => ({
            key: String(feat.id ?? idx),
            d: generator(feat) ?? '',
        }));

        const nodesWithXY = EXIT_NODES.map((node) => {
            const pt = projection(node.coordinates) ?? [0, 0];
            const yOffset = node.id === 'de-fra-02' ? -4 : node.id === 'ch-zrh-01' ? 4 : 0;
            return {
                ...node,
                x: pt[0],
                y: pt[1] + yOffset,
            };
        });

        return {
            countryPaths: paths,
            projectedNodes: nodesWithXY,
        };
    }, []);

    const visibleProjectedNodes = useMemo(() => {
        return projectedNodes.filter((node) => {
            if (filter === 'free') return node.freeTier;
            if (filter === 'pro') return !node.freeTier;
            return true;
        });
    }, [projectedNodes, filter]);

    const activeProjectedNode =
        visibleProjectedNodes.find((n) => n.id === activeNode.id) ?? visibleProjectedNodes[0];

    // Smooth auto-zoom camera transform centered on the selected location (clamped to map bounds)
    const cameraTransform = useMemo(() => {
        if (!isZoomed || !activeProjectedNode) {
            return { scale: 1, txPct: 0, tyPct: 0 };
        }
        const xPct = (activeProjectedNode.x / MAP_WIDTH) * 100;
        const yPct = (activeProjectedNode.y / MAP_HEIGHT) * 100;
        const minShift = 100 - 100 * ZOOM_SCALE;
        const rawTx = 50 - xPct * ZOOM_SCALE;
        const rawTy = 44 - yPct * ZOOM_SCALE;
        return {
            scale: ZOOM_SCALE,
            txPct: Math.min(0, Math.max(minShift, rawTx)),
            tyPct: Math.min(0, Math.max(minShift, rawTy)),
        };
    }, [isZoomed, activeProjectedNode]);

    // Single non-infinite selection ring on active node change
    useEffect(() => {
        const currentId = activeProjectedNode?.id ?? null;
        if (!currentId) return;

        if (prevActiveIdRef.current === null) {
            prevActiveIdRef.current = currentId;
            return;
        }
        if (prevActiveIdRef.current === currentId) return;
        prevActiveIdRef.current = currentId;

        const ringEl = activeRingRef.current;
        if (!ringEl || reducedMotion) return;

        const ringAnim = animate(ringEl, {
            scale: [1, 2.2],
            opacity: [0.7, 0],
            duration: 650,
            ease: 'outCubic',
        });

        return () => {
            ringAnim.cancel();
        };
    }, [activeProjectedNode?.id, reducedMotion]);

    const handleSelectLocation = (nodeId: string) => {
        setSelectedNodeId(nodeId);
        setIsZoomed(true);
        setPopupOpen(true);
    };

    const handleFilterChange = (nextFilter: TierFilter) => {
        setFilter(nextFilter);
        setIsZoomed(false);
        setPopupOpen(true);
    };

    const invScale = 1 / cameraTransform.scale;

    return (
        <section id="network" className="bg-canvas py-12 sm:py-16 overflow-x-clip">
            <div className="max-w-[1200px] mx-auto px-4 sm:px-8 flex flex-col gap-6">
                {/* Header + Tier Filter */}
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div className="max-w-[56ch] flex flex-col gap-2">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson-text">
                            Global Server Network, 10 Regions
                        </span>
                        <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                            10 RAM-Only Locations. Zero Disk Logs.
                        </h2>
                        <p className="text-sm sm:text-base text-text-secondary m-0">
                            Tap any location to auto-zoom the map and inspect live ping, load, and
                            throughput. 5 regions are Free forever, and all 10 are unlocked in Pro.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {isZoomed ? (
                            <button
                                type="button"
                                onClick={() => setIsZoomed(false)}
                                className="btn-md rounded-inner bg-surface hover:bg-surface-high border border-crimson text-text-primary font-display font-semibold cursor-pointer transition-colors"
                            >
                                <RotateCcw size={13} className="text-crimson" aria-hidden="true" />
                                <span>Reset World View</span>
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={() => {
                                    setIsZoomed(true);
                                    setPopupOpen(true);
                                }}
                                className="btn-md rounded-inner bg-band hover:bg-surface border border-border text-text-secondary hover:text-text-primary font-display font-semibold cursor-pointer transition-colors"
                            >
                                <ZoomIn size={13} className="text-crimson" aria-hidden="true" />
                                <span>Zoom {activeNode.city}</span>
                            </button>
                        )}

                        <div
                            role="group"
                            className="segmented-track flex-wrap rounded-inner bg-band border border-border"
                            aria-label="Filter global server locations"
                        >
                            {(
                                [
                                    { id: 'all', label: 'All (10)' },
                                    { id: 'free', label: 'Free (5)' },
                                    { id: 'pro', label: 'Pro (5)' },
                                ] as const
                            ).map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => handleFilterChange(item.id)}
                                    aria-pressed={filter === item.id}
                                    className={`btn-tab rounded-xs font-display font-semibold border-0 cursor-pointer transition-colors ${
                                        filter === item.id
                                            ? 'bg-crimson text-[#fcfbf7]'
                                            : 'bg-transparent text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Map Container with Hairline Border Only (no shadow, X-scroll list outside) */}
                <div className="flex flex-col gap-4">
                    <div className="relative w-full pb-40 sm:pb-0 sm:aspect-[2/1] overflow-hidden bg-canvas border border-border rounded-section">
                        <div
                            style={{
                                transformOrigin: '0 0',
                                transform: `translate(${cameraTransform.txPct}%, ${cameraTransform.tyPct}%) scale(${cameraTransform.scale})`,
                                transition: reducedMotion
                                    ? 'none'
                                    : 'transform 650ms cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                            className="relative w-full aspect-[2/1] will-change-transform"
                        >
                            <svg
                                viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                                preserveAspectRatio="xMidYMid meet"
                                className="w-full h-full block"
                                role="img"
                                aria-label="World map showing 10 Shuriko VPN RAM-only server locations"
                            >
                                <g>
                                    {countryPaths.map((country) => (
                                        <path
                                            key={country.key}
                                            d={country.d}
                                            className="fill-map-land stroke-map-land-border"
                                            strokeWidth={0.75 / Math.sqrt(cameraTransform.scale)}
                                        />
                                    ))}
                                </g>

                                {activeProjectedNode && (
                                    <g>
                                        <circle
                                            key={`active-ring-${activeProjectedNode.id}`}
                                            ref={activeRingRef}
                                            cx={activeProjectedNode.x}
                                            cy={activeProjectedNode.y}
                                            r={9 * invScale}
                                            opacity={0}
                                            style={{
                                                transformOrigin: `${activeProjectedNode.x}px ${activeProjectedNode.y}px`,
                                            }}
                                            className={
                                                activeProjectedNode.freeTier
                                                    ? 'fill-emerald/40'
                                                    : 'fill-crimson/40'
                                            }
                                        />
                                    </g>
                                )}
                            </svg>

                            {/* Interactive Location Pins (counter-scaled so they stay crisp when zoomed) */}
                            {visibleProjectedNodes.map((node) => {
                                const isActive = node.id === activeNode.id;
                                return (
                                    <button
                                        key={node.id}
                                        type="button"
                                        onClick={() => handleSelectLocation(node.id)}
                                        aria-label={`${node.city}, ${node.country} (${node.pingMs} ms)`}
                                        aria-pressed={isActive}
                                        style={{
                                            left: `${(node.x / MAP_WIDTH) * 100}%`,
                                            top: `${(node.y / MAP_HEIGHT) * 100}%`,
                                            transform: `translate(-50%, -50%) scale(${invScale})`,
                                        }}
                                        className={`absolute p-0 bg-transparent border-0 cursor-pointer flex items-center justify-center group ${
                                            isActive ? 'min-w-7 min-h-7 z-20' : 'w-7 h-7 z-10'
                                        }`}
                                    >
                                        {isActive ? (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-surface/95 border border-crimson">
                                                <CountryFlag code={node.code} size={14} />
                                                <span className="font-display text-xs font-bold text-text-primary whitespace-nowrap">
                                                    {node.city}
                                                </span>
                                            </span>
                                        ) : (
                                            <span
                                                className={`pin-hover-dot block w-3 h-3 rounded-full border-[1.5px] transition-transform duration-150 ${
                                                    node.freeTier
                                                        ? 'bg-emerald border-canvas'
                                                        : 'bg-crimson-bright border-canvas'
                                                }`}
                                            />
                                        )}
                                    </button>
                                );
                            })}
                        </div>

                        {/* Floating Location Popup Card (no shadow, clear below mobile map stage) */}
                        <AnimatePresence mode="wait">
                            {popupOpen && (
                                <motion.div
                                    key={activeNode.id}
                                    initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                                    animate={{
                                        opacity: 1,
                                        y: 0,
                                        transition: {
                                            duration: reducedMotion ? 0 : 0.18,
                                            ease: [0.23, 1, 0.32, 1],
                                        },
                                    }}
                                    exit={
                                        reducedMotion
                                            ? { opacity: 0, transition: { duration: 0 } }
                                            : {
                                                  opacity: 0,
                                                  y: 6,
                                                  transition: {
                                                      duration: 0.14,
                                                      ease: [0.23, 1, 0.32, 1],
                                                  },
                                              }
                                    }
                                    className="absolute bottom-2 inset-x-2 sm:inset-x-auto sm:left-3 sm:bottom-3 sm:w-80 z-30 rounded-card navbar-glass border border-border p-3 flex flex-col gap-3"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <CountryFlag code={activeNode.code} size={26} />
                                            <div className="min-w-0">
                                                <h3 className="font-display text-sm font-bold text-text-primary m-0 truncate">
                                                    {activeNode.city}, {activeNode.country}
                                                </h3>
                                                <div className="font-mono text-xs text-text-muted truncate">
                                                    {activeNode.region}, {activeNode.tag},{' '}
                                                    {activeNode.throughputMbps} Mbps
                                                </div>
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => setPopupOpen(false)}
                                            aria-label="Close location popup"
                                            className="inline-flex items-center justify-center w-7 h-7 rounded-xs text-text-muted hover:text-text-primary hover:bg-band bg-transparent border-0 cursor-pointer shrink-0 transition-colors"
                                        >
                                            <X size={14} aria-hidden="true" />
                                        </button>
                                    </div>

                                    <div className="grid grid-cols-3 gap-2">
                                        <div className="p-2 rounded-inner bg-band/90 border border-border-subtle flex flex-col gap-0.5">
                                            <span className="inline-flex items-center gap-1 font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                                <Radio
                                                    size={11}
                                                    className="text-emerald shrink-0"
                                                    aria-hidden="true"
                                                />
                                                <span>Ping</span>
                                            </span>
                                            <span className="font-display text-xs font-bold text-text-primary">
                                                {activeNode.pingMs} ms
                                            </span>
                                        </div>

                                        <div className="p-2 rounded-inner bg-band/90 border border-border-subtle flex flex-col gap-0.5">
                                            <span className="inline-flex items-center gap-1 font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                                <Activity
                                                    size={11}
                                                    className="text-crimson shrink-0"
                                                    aria-hidden="true"
                                                />
                                                <span>Load</span>
                                            </span>
                                            <span className="font-display text-xs font-bold text-text-primary">
                                                {activeNode.load}%
                                            </span>
                                        </div>

                                        <div className="p-2 rounded-inner bg-band/90 border border-border-subtle flex flex-col gap-0.5">
                                            <span className="inline-flex items-center gap-1 font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                                <Lock
                                                    size={11}
                                                    className="text-emerald shrink-0"
                                                    aria-hidden="true"
                                                />
                                                <span>Tier</span>
                                            </span>
                                            <span
                                                className={`font-mono text-xs font-bold ${
                                                    activeNode.freeTier
                                                        ? 'text-emerald'
                                                        : 'text-crimson-text'
                                                }`}
                                            >
                                                {activeNode.freeTier ? 'Free + Pro' : 'Pro Only'}
                                            </span>
                                        </div>
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>

                    {/* Horizontal X-Axis Snap-Scrolling Flag Location Strip (seamless, no box) */}
                    <div
                        className="flex flex-nowrap items-center gap-2 overflow-x-auto snap-x snap-mandatory no-scrollbar py-1"
                        aria-label="Scrollable server locations"
                    >
                        {visibleNodes.map((node) => {
                            const isActive = node.id === activeNode.id;
                            return (
                                <button
                                    key={node.id}
                                    type="button"
                                    onClick={() => handleSelectLocation(node.id)}
                                    aria-pressed={isActive}
                                    className={`btn-sm shrink-0 snap-start rounded-inner border font-display font-semibold cursor-pointer transition-colors ${
                                        isActive
                                            ? 'bg-selected-row-tint border-crimson text-text-primary'
                                            : 'bg-band/60 border-border-subtle text-text-secondary hover:text-text-primary hover:border-border'
                                    }`}
                                >
                                    <CountryFlag code={node.code} size={14} />
                                    <span>{node.city}</span>
                                    <span className="font-mono text-xs text-emerald">
                                        {node.pingMs}ms
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
}

export default GlobalNetworkMap;
