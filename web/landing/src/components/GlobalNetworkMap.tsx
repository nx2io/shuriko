// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { animate, createDrawable, stagger } from 'animejs';
import { geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import type { FeatureCollection, Geometry } from 'geojson';
import { Activity, Globe, Lock, Radio, ZoomIn } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldDataJson from 'world-atlas/countries-110m.json';
import { EXIT_NODES } from '../data/landingData.ts';

type TierFilter = 'all' | 'free' | 'pro';
type MapViewport = 'world' | 'europe';

interface GlobalNetworkMapProps {
    reducedMotion: boolean;
}

interface CountryProps {
    name?: string;
}

const MAP_WIDTH = 960;
const MAP_HEIGHT = 480;

export function GlobalNetworkMap({ reducedMotion }: GlobalNetworkMapProps) {
    const [filter, setFilter] = useState<TierFilter>('all');
    const [viewport, setViewport] = useState<MapViewport>('world');
    const [selectedNodeId, setSelectedNodeId] = useState('ch-zrh-01');
    const svgRef = useRef<SVGSVGElement | null>(null);

    const visibleNodes = useMemo(() => {
        return EXIT_NODES.filter((node) => {
            if (viewport === 'europe' && node.region !== 'Europe') return false;
            if (filter === 'free') return node.freeTier;
            if (filter === 'pro') return !node.freeTier;
            return true;
        });
    }, [filter, viewport]);

    const activeNode =
        visibleNodes.find((n) => n.id === selectedNodeId) ?? visibleNodes[0] ?? EXIT_NODES[0];

    // Precompute real Natural Earth 110m country paths & projected relay positions via d3-geo
    const { countryPaths, graticulePath, projectedNodes, pathGenerator } = useMemo(() => {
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

        const projection =
            viewport === 'europe'
                ? geoNaturalEarth1()
                      .center([8, 54])
                      .scale(920)
                      .translate([MAP_WIDTH / 2, MAP_HEIGHT / 2])
                : geoNaturalEarth1().fitExtent(
                      [
                          [16, 20],
                          [MAP_WIDTH - 16, MAP_HEIGHT - 20],
                      ],
                      collection,
                  );

        const generator = geoPath(projection);
        const graticule = generator(geoGraticule10()) ?? '';

        const paths = filteredFeatures.map((feat, idx) => ({
            key: String(feat.id ?? idx),
            d: generator(feat) ?? '',
        }));

        const nodesWithXY = EXIT_NODES.map((node) => {
            const pt = projection(node.coordinates) ?? [0, 0];
            // Prevent Frankfurt & Zurich pins (2.7° apart) from touching at 1x world scale
            const yOffset =
                viewport === 'world'
                    ? node.id === 'de-fra-02'
                        ? -4
                        : node.id === 'ch-zrh-01'
                          ? 4
                          : 0
                    : 0;
            return {
                ...node,
                x: pt[0],
                y: pt[1] + yOffset,
            };
        });

        return {
            countryPaths: paths,
            graticulePath: graticule,
            projectedNodes: nodesWithXY,
            pathGenerator: generator,
        };
    }, [viewport]);

    const visibleProjectedNodes = useMemo(() => {
        return projectedNodes.filter((node) => {
            if (viewport === 'europe' && node.region !== 'Europe') return false;
            if (filter === 'free') return node.freeTier;
            if (filter === 'pro') return !node.freeTier;
            return true;
        });
    }, [projectedNodes, filter, viewport]);

    const activeProjectedNode =
        visibleProjectedNodes.find((n) => n.id === activeNode.id) ?? visibleProjectedNodes[0];

    const connectionArcs = useMemo(() => {
        const peers = visibleProjectedNodes.filter((n) => n.id !== activeNode.id).slice(0, 5);
        return peers.map((peer) => {
            const d =
                pathGenerator({
                    type: 'LineString',
                    coordinates: [activeNode.coordinates, peer.coordinates],
                }) ?? '';
            return {
                id: `${activeNode.id}-${peer.id}`,
                d,
            };
        });
    }, [activeNode, visibleProjectedNodes, pathGenerator]);

    useEffect(() => {
        const svg = svgRef.current;
        if (!svg || reducedMotion || visibleProjectedNodes.length === 0) return;

        const arcs = svg.querySelectorAll<SVGPathElement>('[data-map-arc]');
        const arcAnim =
            connectionArcs.length > 0 && arcs.length > 0
                ? animate(createDrawable(arcs), {
                      draw: ['0 0', '0 1'],
                      delay: stagger(80),
                      duration: 720,
                      ease: 'outCubic',
                  })
                : null;

        const rings = svg.querySelectorAll<SVGCircleElement>('[data-pulse-ring]');
        const ringAnim =
            rings.length > 0
                ? animate(rings, {
                      scale: [1, 2.1],
                      opacity: [0.7, 0],
                      delay: stagger(140),
                      duration: 1900,
                      loop: true,
                      ease: 'outQuad',
                  })
                : null;

        return () => {
            arcAnim?.cancel();
            ringAnim?.cancel();
        };
    }, [connectionArcs, visibleProjectedNodes, reducedMotion]);

    return (
        <section id="network" className="bg-canvas py-20 sm:py-28 overflow-x-clip">
            <div className="max-w-[1280px] mx-auto px-5 sm:px-8 flex flex-col gap-10">
                <div className="flex flex-wrap items-end justify-between gap-6">
                    <div className="max-w-[58ch] flex flex-col gap-2.5">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                            GLOBAL EDGE TOPOLOGY · NATURAL EARTH 110M
                        </span>
                        <h2 className="font-display text-3xl sm:text-5xl font-bold leading-[1.06] tracking-tight text-text-primary m-0">
                            10 RAM-Only Relays. One Blind Token.
                        </h2>
                        <p className="text-sm sm:text-base text-text-secondary m-0">
                            Hover or select any relay marker on the map (or zoom into Central
                            Europe) to inspect node ID, RTT, and load.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() =>
                                setViewport((prev) => (prev === 'world' ? 'europe' : 'world'))
                            }
                            aria-pressed={viewport === 'europe'}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-inner border font-display text-xs font-semibold cursor-pointer transition-colors ${
                                viewport === 'europe'
                                    ? 'bg-surface-high border-crimson text-text-primary'
                                    : 'bg-band border-border text-text-secondary hover:text-text-primary'
                            }`}
                        >
                            <ZoomIn size={14} className="text-crimson" />
                            <span>
                                {viewport === 'europe' ? 'Reset World View' : 'Zoom Europe'}
                            </span>
                        </button>

                        <fieldset
                            className="inline-flex p-1 rounded-inner bg-band border border-border m-0"
                            aria-label="Filter global exit relays"
                        >
                            {(
                                [
                                    { id: 'all', label: 'All' },
                                    { id: 'free', label: 'Free (5)' },
                                    { id: 'pro', label: 'Pro (5)' },
                                ] as const
                            ).map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setFilter(item.id)}
                                    aria-pressed={filter === item.id}
                                    className={`px-3.5 py-1.5 rounded-[6px] font-display text-xs font-semibold cursor-pointer transition-colors ${
                                        filter === item.id
                                            ? 'bg-crimson text-[#fcfbf7]'
                                            : 'text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </fieldset>
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_0.6fr] gap-6 items-stretch">
                    {/* Real d3-geo + world-atlas TopoJSON Map */}
                    <div className="rounded-section bg-map-ocean border border-border p-3 sm:p-5 relative overflow-hidden flex items-center justify-center">
                        <div className="relative w-full aspect-[2/1] overflow-hidden rounded-card">
                            <svg
                                ref={svgRef}
                                viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                                className="w-full h-full block"
                                role="img"
                                aria-label="World map showing 10 Shuriko VPN RAM-only exit relays"
                            >
                                <path
                                    d={graticulePath}
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="0.6"
                                    className="text-border-subtle"
                                />

                                <g>
                                    {countryPaths.map((country) => (
                                        <path
                                            key={country.key}
                                            d={country.d}
                                            className="fill-map-land stroke-map-land-border"
                                            strokeWidth="0.65"
                                        />
                                    ))}
                                </g>

                                <g fill="none">
                                    {connectionArcs.map((arc) => (
                                        <path
                                            key={arc.id}
                                            data-map-arc
                                            d={arc.d}
                                            stroke="currentColor"
                                            strokeWidth="1.6"
                                            strokeLinecap="round"
                                            className="text-crimson/75"
                                        />
                                    ))}
                                </g>

                                <g>
                                    {visibleProjectedNodes.map((node) => {
                                        const isActive = node.id === activeNode.id;
                                        return (
                                            <circle
                                                key={`ring-${node.id}`}
                                                data-pulse-ring
                                                cx={node.x}
                                                cy={node.y}
                                                r={isActive ? 9 : 6}
                                                style={{
                                                    transformOrigin: `${node.x}px ${node.y}px`,
                                                }}
                                                className={
                                                    isActive
                                                        ? 'fill-crimson/40'
                                                        : node.freeTier
                                                          ? 'fill-emerald/30'
                                                          : 'fill-crimson/25'
                                                }
                                            />
                                        );
                                    })}
                                </g>
                            </svg>

                            {/* Tight non-overlapping pin buttons */}
                            {visibleProjectedNodes.map((node) => {
                                const isActive = node.id === activeNode.id;
                                return (
                                    <button
                                        key={node.id}
                                        type="button"
                                        onClick={() => setSelectedNodeId(node.id)}
                                        onMouseEnter={() => setSelectedNodeId(node.id)}
                                        onFocus={() => setSelectedNodeId(node.id)}
                                        aria-label={`${node.city}, ${node.country} (${node.id}, ${node.pingMs} ms)`}
                                        aria-pressed={isActive}
                                        style={{
                                            left: `${(node.x / MAP_WIDTH) * 100}%`,
                                            top: `${(node.y / MAP_HEIGHT) * 100}%`,
                                        }}
                                        className={`absolute -translate-x-1/2 -translate-y-1/2 p-0 bg-transparent border-0 cursor-pointer flex items-center justify-center group ${
                                            isActive ? 'w-3.5 h-3.5 z-20' : 'w-2.5 h-2.5 z-10'
                                        }`}
                                    >
                                        <span
                                            className={`block rounded-full border-[1.5px] transition-transform ${
                                                isActive
                                                    ? 'w-3.5 h-3.5 bg-crimson border-[#fcfbf7] scale-110'
                                                    : node.freeTier
                                                      ? 'w-2.5 h-2.5 bg-emerald border-canvas group-hover:scale-125'
                                                      : 'w-2.5 h-2.5 bg-crimson-bright border-canvas group-hover:scale-125'
                                            }`}
                                        />
                                    </button>
                                );
                            })}

                            {/* Separate pointer-events-none active label layer so it never occludes neighboring pin clicks */}
                            {activeProjectedNode && (
                                <div
                                    aria-hidden="true"
                                    style={{
                                        left: `${(activeProjectedNode.x / MAP_WIDTH) * 100}%`,
                                        top: `${(activeProjectedNode.y / MAP_HEIGHT) * 100}%`,
                                    }}
                                    className="pointer-events-none select-none absolute -translate-x-1/2 -translate-y-[150%] z-30 px-2 py-0.5 rounded-xs bg-surface/95 border border-border font-display text-[11px] font-bold text-text-primary whitespace-nowrap shadow-md"
                                >
                                    {activeProjectedNode.city}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Relay Telemetry Panel */}
                    <div className="rounded-section bg-surface border border-border p-6 flex flex-col justify-between gap-6">
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                                    <Globe size={14} className="text-crimson" />
                                    <span>Relay Telemetry</span>
                                </span>
                                <span
                                    className={`px-2.5 py-0.5 rounded-xs font-mono text-[10px] font-bold uppercase tracking-wider ${
                                        activeNode.freeTier
                                            ? 'bg-emerald-container text-emerald'
                                            : 'bg-crimson-container text-on-crimson-container'
                                    }`}
                                >
                                    {activeNode.freeTier ? 'FREE + PRO' : 'PRO EXCLUSIVE'}
                                </span>
                            </div>

                            <div className="flex items-center gap-3">
                                <img
                                    src={activeNode.flagSrc}
                                    alt=""
                                    width="34"
                                    height="34"
                                    className="rounded-[6px] border border-border-subtle shrink-0 object-cover"
                                />
                                <div>
                                    <h3 className="font-display text-2xl font-bold text-text-primary m-0">
                                        {activeNode.city}, {activeNode.country}
                                    </h3>
                                    <div className="font-mono text-xs text-text-muted mt-0.5">
                                        {activeNode.id} · {activeNode.tag}
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="p-3.5 rounded-inner bg-band border border-border-subtle">
                                    <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-text-muted">
                                        <Radio size={11} className="text-emerald" />
                                        <span>RTT Latency</span>
                                    </div>
                                    <div className="font-display text-xl font-bold text-text-primary mt-1">
                                        {activeNode.pingMs} ms
                                    </div>
                                </div>

                                <div className="p-3.5 rounded-inner bg-band border border-border-subtle">
                                    <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-text-muted">
                                        <Activity size={11} className="text-crimson" />
                                        <span>Relay Load</span>
                                    </div>
                                    <div className="font-display text-xl font-bold text-text-primary mt-1">
                                        {activeNode.load}%
                                    </div>
                                </div>
                            </div>

                            <div className="p-3.5 rounded-inner bg-band border border-border-subtle flex items-center justify-between font-mono text-xs">
                                <span className="inline-flex items-center gap-1.5 text-text-secondary">
                                    <Lock size={13} className="text-emerald" />
                                    <span>Unbound DNS · RAM</span>
                                </span>
                                <span className="text-text-primary font-semibold">
                                    {activeNode.throughputMbps} Mbps
                                </span>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5 pt-3 border-t border-border-subtle">
                            {visibleNodes.map((node) => {
                                const isActive = node.id === activeNode.id;
                                return (
                                    <button
                                        key={node.id}
                                        type="button"
                                        onClick={() => setSelectedNodeId(node.id)}
                                        className={`px-2.5 py-1 rounded-xs font-mono text-[11px] font-semibold border cursor-pointer transition-colors ${
                                            isActive
                                                ? 'bg-crimson text-[#fcfbf7] border-crimson'
                                                : 'bg-band border-border-subtle text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        {node.code} · {node.city}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default GlobalNetworkMap;
