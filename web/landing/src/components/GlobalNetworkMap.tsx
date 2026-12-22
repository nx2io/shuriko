// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Activity, Lock, Radio, RotateCcw, X, ZoomIn } from 'lucide-react';
import { useMemo, useState, useRef, useEffect } from 'react';
import { EXIT_NODES } from '../data/landingData.ts';
import {
    EXIT_NODE_POSITIONS,
    MAP_HEIGHT,
    MAP_WIDTH,
    WORLD_COUNTRY_PATHS,
} from '../data/worldMapPaths.ts';
import CountryFlag from './CountryFlag.tsx';

type TierFilter = 'all' | 'free' | 'pro';

interface GlobalNetworkMapProps {
    reducedMotion: boolean;
}

const ZOOM_SCALE = 2.45;

export function GlobalNetworkMap({ reducedMotion }: GlobalNetworkMapProps) {
    const [filter, setFilter] = useState<TierFilter>('all');
    const [selectedNodeId, setSelectedNodeId] = useState('switzerland-zurich-node-01');
    const [isZoomed, setIsZoomed] = useState(false);
    const [popupOpen, setPopupOpen] = useState(true);
    const [marqueePaused, setMarqueePaused] = useState(false);
    const [hoverTimer, setHoverTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
    const marqueeRef = useRef<HTMLDivElement>(null);
    const animFrameRef = useRef<number>(null);
    const lastTimeRef = useRef<number>(0);

    const totalCount = EXIT_NODES.length;
    const freeCount = useMemo(() => EXIT_NODES.filter((node) => node.freeTier).length, []);
    const proCount = totalCount - freeCount;

    const visibleNodes = useMemo(() => {
        return EXIT_NODES.filter((node) => {
            if (filter === 'free') return node.freeTier;
            if (filter === 'pro') return !node.freeTier;
            return true;
        });
    }, [filter]);

    const activeNode =
        visibleNodes.find((n) => n.id === selectedNodeId) ?? visibleNodes[0] ?? EXIT_NODES[0];

    const visibleProjectedNodes = useMemo(() => {
        return visibleNodes.map((node) => {
            const pos = EXIT_NODE_POSITIONS[node.id] ?? { x: 0, y: 0 };
            return { ...node, x: pos.x, y: pos.y };
        });
    }, [visibleNodes]);

    const activeProjectedNode =
        visibleProjectedNodes.find((n) => n.id === activeNode.id) ?? visibleProjectedNodes[0];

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

    useEffect(() => {
        return () => {
            if (hoverTimer) clearTimeout(hoverTimer);
            if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
        };
    }, [hoverTimer]);

    useEffect(() => {
        const el = marqueeRef.current;
        if (!el) return undefined;

        const speedPxPerMs = 0.06;
        const singleWidth = el.scrollWidth / 2;

        const animate = (time: number) => {
            if (marqueePaused || !el) {
                lastTimeRef.current = time;
                return;
            }
            const last = lastTimeRef.current || time;
            const delta = time - last;
            lastTimeRef.current = time;
            el.scrollLeft = (el.scrollLeft + delta * speedPxPerMs) % singleWidth;
            animFrameRef.current = requestAnimationFrame(animate);
        };

        animFrameRef.current = requestAnimationFrame(animate);
        return () => {
            if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
        };
    }, [marqueePaused]);

    const invScale = 1 / cameraTransform.scale;

    return (
        <section id="network" className="bg-canvas py-16 sm:py-24 overflow-x-clip">
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col gap-6">
                {/* Header + Tier Filter */}
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div className="max-w-[54ch] flex flex-col gap-2">
                        <p className="text-xs font-semibold tracking-[0.08em] uppercase text-text-muted m-0">
                            Server Network
                        </p>
                        <h2 className="font-display text-3xl sm:text-4xl font-bold leading-[1.08] tracking-[-0.02em] text-text-primary m-0">
                            {totalCount} RAM-Only Locations. Zero Disk Logs.
                        </h2>
                        <p className="text-sm sm:text-base text-text-secondary m-0">
                            We have {totalCount} RAM-only locations today and are adding more. Every
                            region supports WireGuard®, Hysteria 2, and VLESS/REALITY.{' '}
                            {freeCount === totalCount
                                ? `All ${totalCount} are included on the Free plan. Pro removes the 2 GB cap.`
                                : `${freeCount} regions are on Free; all ${totalCount} are on Pro.`}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {isZoomed ? (
                            <button
                                type="button"
                                onClick={() => setIsZoomed(false)}
                                className="btn-md rounded-inner bg-surface hover:bg-surface-high border border-border-emphasis text-text-primary font-semibold cursor-pointer"
                            >
                                <RotateCcw
                                    size={13}
                                    className="text-crimson-text"
                                    aria-hidden="true"
                                />
                                <span>Reset World View</span>
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={() => {
                                    setIsZoomed(true);
                                    setPopupOpen(true);
                                }}
                                className="btn-md rounded-inner bg-band hover:bg-surface border border-border text-text-secondary hover:text-text-primary font-semibold cursor-pointer"
                            >
                                <ZoomIn
                                    size={13}
                                    className="text-text-secondary"
                                    aria-hidden="true"
                                />
                                <span>Zoom {activeNode.city}</span>
                            </button>
                        )}

                        <fieldset className="segmented-track flex-wrap rounded-inner bg-band border border-border m-0">
                            <legend className="sr-only">Filter global server locations</legend>
                            {(
                                [
                                    { id: 'all', label: `All (${totalCount})` },
                                    { id: 'free', label: `Free (${freeCount})` },
                                    { id: 'pro', label: `Pro (${proCount})` },
                                ] as const
                            ).map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => handleFilterChange(item.id)}
                                    aria-pressed={filter === item.id}
                                    className={`btn-tab rounded-xs font-semibold border-0 cursor-pointer ${
                                        filter === item.id
                                            ? 'bg-ink-pill-bg text-ink-pill-fg'
                                            : 'bg-transparent text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </fieldset>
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
                                    : 'transform 380ms var(--ease-in-out)',
                            }}
                            className="relative w-full aspect-[2/1]"
                        >
                            <svg
                                viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
                                preserveAspectRatio="xMidYMid meet"
                                className="w-full h-full block"
                                role="img"
                                aria-label={`World map showing ${totalCount} Shuriko VPN RAM-only server locations`}
                            >
                                <g>
                                    {WORLD_COUNTRY_PATHS.map((country) => (
                                        <path
                                            key={country.key}
                                            d={country.d}
                                            className="fill-map-land stroke-map-land-border"
                                            strokeWidth={0.75 / Math.sqrt(cameraTransform.scale)}
                                        />
                                    ))}
                                </g>
                            </svg>

                            {/* Interactive Location Pins */}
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
                                            transition: reducedMotion
                                                ? 'none'
                                                : 'transform 380ms var(--ease-in-out)',
                                        }}
                                        className={`absolute p-0 bg-transparent border-0 cursor-pointer flex items-center justify-center group ${
                                            isActive ? 'min-w-11 min-h-11 z-20' : 'w-11 h-11 z-10'
                                        }`}
                                    >
                                        {isActive ? (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-surface border border-crimson">
                                                <CountryFlag code={node.code} size={14} />
                                                <span className="text-xs font-semibold text-text-primary whitespace-nowrap">
                                                    {node.city}
                                                </span>
                                            </span>
                                        ) : (
                                            <span
                                                className={`pin-hover-dot block w-3 h-3 rounded-full border-[1.5px] transition-transform duration-150 [transition-timing-function:var(--ease-out)] ${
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

                        {/* Matte Location Readout Card */}
                        {popupOpen && (
                            <div className="enter-popover absolute bottom-2 inset-x-2 sm:inset-x-auto sm:left-3 sm:bottom-3 sm:w-80 z-30 rounded-card bg-surface border border-border p-3.5 flex flex-col gap-3">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <CountryFlag code={activeNode.code} size={26} />
                                        <div className="min-w-0">
                                            <h3 className="text-sm font-bold text-text-primary m-0 truncate">
                                                {activeNode.city === activeNode.country
                                                    ? activeNode.city
                                                    : `${activeNode.city}, ${activeNode.country}`}
                                            </h3>
                                            <div className="font-mono text-xs text-text-muted truncate">
                                                {activeNode.region}, {activeNode.tag}
                                            </div>
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => setPopupOpen(false)}
                                        aria-label="Close location popup"
                                        className="btn-icon rounded-xs text-text-muted hover:text-text-primary hover:bg-band bg-transparent border-0 cursor-pointer -mr-1.5 -mt-1.5"
                                    >
                                        <X size={14} aria-hidden="true" />
                                    </button>
                                </div>

                                <div className="pt-2.5 border-t border-border-subtle grid grid-cols-3 divide-x divide-border-subtle">
                                    <div className="pr-2 flex flex-col gap-0.5">
                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                                            <Radio
                                                size={11}
                                                className="text-emerald shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span>Typical</span>
                                        </span>
                                        <span className="font-mono text-xs font-bold text-text-primary tabular-nums">
                                            {activeNode.pingMs} ms
                                        </span>
                                    </div>

                                    <div className="px-2.5 flex flex-col gap-0.5">
                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                                            <Activity
                                                size={11}
                                                className="text-crimson-text shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span>Load</span>
                                        </span>
                                        <span className="font-mono text-xs font-bold text-text-primary tabular-nums">
                                            {activeNode.load}%
                                        </span>
                                    </div>

                                    <div className="pl-2.5 flex flex-col gap-0.5">
                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                                            <Lock
                                                size={11}
                                                className="text-emerald shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span>Tier</span>
                                        </span>
                                        <span
                                            className={`text-xs font-bold ${
                                                activeNode.freeTier
                                                    ? 'text-emerald'
                                                    : 'text-crimson-text'
                                            }`}
                                        >
                                            {activeNode.freeTier ? 'Free + Pro' : 'Pro Only'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Continuous looping location strip. Scrolls infinitely by default; pauses + becomes manually scrollable on hover/click, resumes 2s after cursor leaves. */}
                    <nav
                        className="relative overflow-x-auto no-scrollbar py-1"
                        aria-label="Scrollable server locations"
                        onMouseEnter={() => {
                            setMarqueePaused(true);
                            if (hoverTimer) clearTimeout(hoverTimer);
                        }}
                        onMouseLeave={() => {
                            setHoverTimer(setTimeout(() => setMarqueePaused(false), 2000));
                        }}
                    >
                        <div
                            ref={marqueeRef}
                            className={`flex items-center gap-2 shrink-0`}
                        >
                            {visibleNodes.map((node) => (
                                <button
                                    key={node.id}
                                    type="button"
                                    onClick={() => {
                                        handleSelectLocation(node.id);
                                        setMarqueePaused(true);
                                        if (hoverTimer) clearTimeout(hoverTimer);
                                    }}
                                    aria-pressed={node.id === activeNode.id}
                                    className={`btn-sm shrink-0 rounded-inner border font-semibold cursor-pointer ${
                                        node.id === activeNode.id
                                            ? 'bg-ink-pill-bg border-transparent text-ink-pill-fg'
                                            : 'bg-band/60 border-border-subtle text-text-secondary hover:text-text-primary hover:border-border'
                                    }`}
                                >
                                    <CountryFlag code={node.code} size={14} />
                                    <span>{node.city}</span>
                                    <span
                                        className={`font-mono text-xs tabular-nums ${
                                            node.id === activeNode.id ? 'opacity-80' : 'text-text-muted'
                                        }`}
                                    >
                                        {node.pingMs}ms
                                    </span>
                                </button>
                            ))}
                            {visibleNodes.map((node) => (
                                <button
                                    key={`${node.id}-dup`}
                                    type="button"
                                    onClick={() => {
                                        handleSelectLocation(node.id);
                                        setMarqueePaused(true);
                                        if (hoverTimer) clearTimeout(hoverTimer);
                                    }}
                                    aria-pressed={node.id === activeNode.id}
                                    className={`btn-sm shrink-0 rounded-inner border font-semibold cursor-pointer ${
                                        node.id === activeNode.id
                                            ? 'bg-ink-pill-bg border-transparent text-ink-pill-fg'
                                            : 'bg-band/60 border-border-subtle text-text-secondary hover:text-text-primary hover:border-border'
                                    }`}
                                >
                                    <CountryFlag code={node.code} size={14} />
                                    <span>{node.city}</span>
                                    <span
                                        className={`font-mono text-xs tabular-nums ${
                                            node.id === activeNode.id ? 'opacity-80' : 'text-text-muted'
                                        }`}
                                    >
                                        {node.pingMs}ms
                                    </span>
                                </button>
                            ))}
                        </div>
                    </nav>
                </div>
            </div>
        </section>
    );
}

export default GlobalNetworkMap;
