// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, Laptop, Smartphone, Terminal } from 'lucide-react';
import { type KeyboardEvent, useRef, useState } from 'react';
import { CLIENT_PLATFORMS, type ClientPlatform } from '../data/landingData.ts';
import DeviceMockupPicture from './DeviceMockupPicture.tsx';

interface MultiplatformShowcaseProps {
    reducedMotion: boolean;
}

export function MultiplatformShowcase({ reducedMotion }: MultiplatformShowcaseProps) {
    const [activeId, setActiveId] = useState<ClientPlatform['id']>('android');
    const [copied, setCopied] = useState(false);
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

    const activeIndex = Math.max(
        0,
        CLIENT_PLATFORMS.findIndex((p) => p.id === activeId),
    );
    const active = CLIENT_PLATFORMS[activeIndex] ?? CLIENT_PLATFORMS[0];

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
        event.preventDefault();
        const dir = event.key === 'ArrowRight' ? 1 : -1;
        const nextIdx = (activeIndex + dir + CLIENT_PLATFORMS.length) % CLIENT_PLATFORMS.length;
        const nextPlatform = CLIENT_PLATFORMS[nextIdx];
        if (!nextPlatform) return;
        setActiveId(nextPlatform.id);
        setCopied(false);
        tabRefs.current[nextIdx]?.focus();
    };

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(active.command);
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
        } catch {
            setCopied(false);
        }
    };

    return (
        <section
            id="platforms"
            className="bg-seigaiha relative overflow-x-clip bg-canvas py-20 sm:py-28"
        >
            <div className="relative z-10 max-w-[1240px] mx-auto px-5 sm:px-8 flex flex-col gap-10">
                <div className="text-center max-w-[60ch] mx-auto flex flex-col gap-2.5">
                    <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                        FIVE NATIVE OPERATING SYSTEMS
                    </span>
                    <h2 className="font-display text-3xl sm:text-5xl font-bold leading-[1.06] tracking-tight text-text-primary m-0">
                        Same Sumi-e &amp; Washi Craft Everywhere
                    </h2>
                    <p className="text-base text-text-secondary m-0">
                        Shared Kotlin <code className="font-mono text-sm">:core</code> and Swift{' '}
                        <code className="font-mono text-sm">BlindTokenIos</code> drive native kernel
                        tunnels—zero Electron wrappers.
                    </p>
                </div>

                {/* Keyboard-accessible OS Tablist */}
                <div
                    className="flex flex-wrap justify-center gap-2"
                    role="tablist"
                    aria-label="Supported client operating systems"
                    onKeyDown={handleKeyDown}
                >
                    {CLIENT_PLATFORMS.map((platform, idx) => {
                        const isActive = platform.id === active.id;
                        const isMobile = platform.id === 'android' || platform.id === 'ios';
                        return (
                            <button
                                key={platform.id}
                                ref={(el) => {
                                    tabRefs.current[idx] = el;
                                }}
                                type="button"
                                role="tab"
                                id={`platform-tab-${platform.id}`}
                                aria-selected={isActive}
                                aria-controls={`platform-panel-${platform.id}`}
                                tabIndex={isActive ? 0 : -1}
                                onClick={() => {
                                    setActiveId(platform.id);
                                    setCopied(false);
                                }}
                                className={`relative inline-flex items-center gap-2 px-4 py-2.5 rounded-inner border font-display text-xs font-semibold cursor-pointer transition-colors ${
                                    isActive
                                        ? 'text-[#fcfbf7] border-crimson'
                                        : 'bg-surface/90 border-border text-text-secondary hover:text-text-primary'
                                }`}
                            >
                                {isActive && (
                                    <motion.span
                                        layoutId={reducedMotion ? undefined : 'platform-active-bg'}
                                        className="absolute inset-0 rounded-inner bg-crimson -z-10"
                                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                                    />
                                )}
                                {isMobile ? <Smartphone size={14} /> : <Laptop size={14} />}
                                <span>{platform.name}</span>
                            </button>
                        );
                    })}
                </div>

                <AnimatePresence mode="wait">
                    <motion.div
                        key={active.id}
                        id={`platform-panel-${active.id}`}
                        role="tabpanel"
                        aria-labelledby={`platform-tab-${active.id}`}
                        initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -10 }}
                        transition={{ duration: 0.22, ease: 'easeOut' }}
                        className="rounded-section bg-surface/95 backdrop-blur-md border border-border p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-8 items-center shadow-[var(--shadow-elevated)]"
                    >
                        <div className="flex flex-col gap-6">
                            <div>
                                <h3 className="font-display text-2xl sm:text-3xl font-bold text-text-primary m-0">
                                    Shuriko for {active.name}
                                </h3>
                                <p className="text-sm sm:text-base text-text-secondary mt-1.5 mb-0">
                                    {active.tagline}
                                </p>
                            </div>

                            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 m-0">
                                <div className="p-3.5 rounded-inner bg-band border border-border-subtle">
                                    <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-muted">
                                        UI Architecture
                                    </dt>
                                    <dd className="text-xs font-semibold text-text-primary mt-1 m-0">
                                        {active.uiFramework}
                                    </dd>
                                </div>
                                <div className="p-3.5 rounded-inner bg-band border border-border-subtle">
                                    <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-muted">
                                        Tunnel Driver
                                    </dt>
                                    <dd className="text-xs font-semibold text-text-primary mt-1 m-0">
                                        {active.tunnelDriver}
                                    </dd>
                                </div>
                                <div className="p-3.5 rounded-inner bg-band border border-border-subtle">
                                    <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-muted">
                                        Package Format
                                    </dt>
                                    <dd className="text-xs font-semibold text-text-primary mt-1 m-0">
                                        {active.packaging}
                                    </dd>
                                </div>
                                <div className="p-3.5 rounded-inner bg-band border border-border-subtle">
                                    <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-muted">
                                        Billing Providers
                                    </dt>
                                    <dd className="text-xs font-semibold text-text-primary mt-1 m-0">
                                        {active.billing}
                                    </dd>
                                </div>
                            </dl>

                            <div className="rounded-card bg-canvas border border-border p-4 flex flex-col gap-3">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                                        <Terminal size={13} className="text-crimson" />
                                        <span>{active.commandLabel}</span>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleCopy}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xs bg-surface border border-border font-mono text-[11px] text-text-secondary hover:text-text-primary cursor-pointer"
                                    >
                                        {copied ? (
                                            <>
                                                <Check size={12} className="text-emerald" />
                                                <span>Copied</span>
                                            </>
                                        ) : (
                                            <>
                                                <Copy size={12} />
                                                <span>Copy</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                                <pre className="m-0 p-3 rounded-inner bg-band border border-border-subtle font-mono text-xs text-emerald overflow-x-auto">
                                    <code>$ {active.command}</code>
                                </pre>
                            </div>
                        </div>

                        <div className="flex flex-col items-center gap-3">
                            <div className="w-[210px] sm:w-[232px] mockup-shadow">
                                <DeviceMockupPicture
                                    name={active.screenName}
                                    alt={active.screenCaption}
                                />
                            </div>
                            <span className="font-mono text-[11px] text-text-muted text-center">
                                {active.screenCaption}
                            </span>
                        </div>
                    </motion.div>
                </AnimatePresence>
            </div>
        </section>
    );
}

export default MultiplatformShowcase;
