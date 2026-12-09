// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ArrowRight, Check, Lock, Scissors, Server, ShieldCheck } from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { CLIENT_PLATFORMS, detectClientPlatform } from '../data/landingData.ts';

interface HeroShowcaseProps {
    theme: 'dark' | 'light';
}

interface TearStage {
    id: 'issue' | 'tear' | 'connect';
    label: string;
    sealText: string;
    stubLabel: string;
    stubValue: string;
    passLabel: string;
    passValue: string;
    serverSeesLabel: string;
    serverSees: string;
    hidden: string;
}

const TEAR_STAGES: TearStage[] = [
    {
        id: 'issue',
        label: '1. Issue',
        sealText: 'Sealed',
        stubLabel: 'Account Check',
        stubValue: 'Free 2 GB or Pro plan confirmed',
        passLabel: 'Blinded Pass',
        passValue: 'Scrambled request signed blindly',
        serverSeesLabel: 'Account server sees',
        serverSees: 'Your plan tier (or anonymous Guest quota) and a sealed pass it cannot read.',
        hidden: 'Which VPN location you choose, when you connect, or any browsing traffic.',
    },
    {
        id: 'tear',
        label: '2. Unseal',
        sealText: 'Link Erased',
        stubLabel: 'Account Stub',
        stubValue: 'Left behind, never sent to exits',
        passLabel: 'Anonymous Pass',
        passValue: 'Unsealed locally in device memory',
        serverSeesLabel: 'Happens offline on your device',
        serverSees: 'Zero network calls. Your app strips the temporary seal locally.',
        hidden: 'Any cryptographic link between your billing receipt and the unsealed pass.',
    },
    {
        id: 'connect',
        label: '3. Connect',
        sealText: 'RAM-Only',
        stubLabel: 'User Database',
        stubValue: 'Does not exist on exit servers',
        passLabel: 'WireGuard® Tunnel',
        passValue: 'Valid pass + ephemeral key in RAM',
        serverSeesLabel: 'Exit server sees',
        serverSees: 'A valid anonymous signature and a temporary tunnel key wiped every 30s.',
        hidden: 'Your name, email, payment method, or which account originally requested the pass.',
    },
];

const PROOF_METRICS = [
    { value: '2 GB/mo', label: 'Free forever, zero ads' },
    { value: '0 bytes', label: 'Written to server disk' },
    { value: '10', label: 'RAM-only exit regions' },
    { value: 'AGPL-3.0', label: 'Open-source clients' },
] as const;

export function HeroShowcase({ theme }: HeroShowcaseProps) {
    const [detectedPlatformName, setDetectedPlatformName] = useState<string | null>(null);
    const [stageIdx, setStageIdx] = useState(1);
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

    useEffect(() => {
        const detectedId = detectClientPlatform();
        if (!detectedId) return;
        const match = CLIENT_PLATFORMS.find((p) => p.id === detectedId);
        if (match) {
            setDetectedPlatformName(match.name);
        }
    }, []);

    const stage = TEAR_STAGES[stageIdx] ?? TEAR_STAGES[1];
    const isTorn = stageIdx >= 1;

    const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, idx: number) => {
        const count = TEAR_STAGES.length;
        let nextIdx: number | null = null;
        if (event.key === 'ArrowRight') nextIdx = (idx + 1) % count;
        else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + count) % count;
        else if (event.key === 'Home') nextIdx = 0;
        else if (event.key === 'End') nextIdx = count - 1;
        if (nextIdx === null) return;
        event.preventDefault();
        setStageIdx(nextIdx);
        tabRefs.current[nextIdx]?.focus();
    };

    return (
        <section
            id="top"
            data-theme-mode={theme}
            className="bg-canvas border-b border-border-subtle pt-24 pb-16 sm:pt-32 sm:pb-24"
        >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-10 lg:gap-16 items-center">
                {/* Left Column: Direct Pitch, Primary Action & Proof Strip */}
                <div className="flex flex-col items-start gap-6">
                    <p className="text-xs font-semibold tracking-[0.08em] uppercase text-text-muted m-0">
                        Blind-Token WireGuard® VPN
                    </p>

                    <h1 className="font-display text-4xl sm:text-5xl lg:text-[62px] font-bold leading-[1.03] tracking-[-0.03em] text-text-primary m-0">
                        Privacy that doesn’t ask for trust.
                    </h1>

                    <p className="text-base sm:text-[17px] leading-[1.6] text-text-secondary max-w-[48ch] m-0">
                        Shuriko verifies your plan without ever learning which server you connect
                        to. Start with 2&nbsp;GB/month ad-free in Guest Mode, no email or credit
                        card required.
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                        <a
                            href="#download"
                            className="btn-lg rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-semibold no-underline"
                        >
                            <span>
                                {detectedPlatformName
                                    ? `Download Free for ${detectedPlatformName}`
                                    : 'Download Shuriko Free'}
                            </span>
                            <ArrowRight size={15} aria-hidden="true" />
                        </a>

                        <a
                            href="#privacy"
                            className="btn-lg rounded-inner bg-surface hover:bg-surface-high border border-border text-text-primary font-semibold no-underline"
                        >
                            <ShieldCheck
                                size={15}
                                className="text-text-secondary"
                                aria-hidden="true"
                            />
                            <span>How Blind Privacy Works</span>
                        </a>
                    </div>

                    <dl className="m-0 pt-6 border-t border-border-subtle w-full grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4">
                        {PROOF_METRICS.map((metric) => (
                            <div key={metric.label} className="flex flex-col gap-0.5">
                                <dt className="order-2 text-xs text-text-muted">{metric.label}</dt>
                                <dd className="order-1 m-0 font-display text-xl font-bold tracking-tight text-text-primary tabular-nums">
                                    {metric.value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>

                {/* Right Column: Signature Interactive Instrument — Blind-Token Tear-Strip */}
                <aside
                    aria-label="Interactive blind-token unlinkability demonstration"
                    className="rounded-section bg-surface border border-border overflow-hidden flex flex-col"
                >
                    {/* Header Bar with Flat Asanoha Linework + Monochrome Step Switcher */}
                    <div className="wagara-asanoha px-5 py-4 border-b border-border-subtle bg-band flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-col gap-0.5">
                            <span className="text-[11px] font-semibold tracking-[0.08em] uppercase text-text-muted">
                                Cryptographic Separation
                            </span>
                            <span className="text-sm font-semibold text-text-primary">
                                Watch your account unlink from your tunnel
                            </span>
                        </div>

                        <div
                            role="tablist"
                            aria-label="Blind-token lifecycle steps"
                            className="segmented-track rounded-inner bg-canvas border border-border"
                        >
                            {TEAR_STAGES.map((item, idx) => {
                                const isActive = idx === stageIdx;
                                return (
                                    <button
                                        key={item.id}
                                        ref={(el) => {
                                            tabRefs.current[idx] = el;
                                        }}
                                        type="button"
                                        role="tab"
                                        id={`tear-tab-${item.id}`}
                                        aria-selected={isActive}
                                        aria-controls={`tear-panel-${item.id}`}
                                        tabIndex={isActive ? 0 : -1}
                                        onClick={() => setStageIdx(idx)}
                                        onKeyDown={(event) => handleTabKeyDown(event, idx)}
                                        className={`btn-tab rounded-xs font-semibold border-0 cursor-pointer ${
                                            isActive
                                                ? 'bg-ink-pill-bg text-ink-pill-fg'
                                                : 'bg-transparent text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        {item.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Perforated Two-Half Pass (The One Orchestrated Signature Moment) */}
                    <div
                        id={`tear-panel-${stage.id}`}
                        role="tabpanel"
                        aria-labelledby={`tear-tab-${stage.id}`}
                        className="p-5 sm:p-6 flex flex-col gap-5"
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-stretch gap-3 sm:gap-0">
                            {/* Left Half: Account Stub (Shifts -4px on Tear/Connect) */}
                            <div
                                className={`token-tear-pane p-4 rounded-inner sm:rounded-r-none border border-border bg-band flex flex-col justify-between gap-3 ${
                                    stageIdx === 2
                                        ? 'sm:-translate-x-1 opacity-45'
                                        : stageIdx === 1
                                          ? 'sm:-translate-x-1 opacity-65'
                                          : 'sm:translate-x-0 opacity-100'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                                        <Server size={13} aria-hidden="true" />
                                        <span>{stage.stubLabel}</span>
                                    </span>
                                    <span className="font-mono text-[11px] text-text-muted">
                                        {stageIdx === 0 ? 'ACTIVE' : 'DETACHED'}
                                    </span>
                                </div>
                                <div className="text-sm font-semibold text-text-primary leading-snug">
                                    {stage.stubValue}
                                </div>
                            </div>

                            {/* Center Perforation & Vermilion Hanko Tear Seal */}
                            <div className="flex sm:flex-col items-center justify-center gap-1.5 sm:px-2.5">
                                <span
                                    aria-hidden="true"
                                    className="flex-1 h-px sm:h-auto sm:w-px border-t sm:border-t-0 sm:border-l border-dashed border-border-emphasis"
                                />
                                <span
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-xs font-mono text-[11px] font-bold uppercase tracking-wider shrink-0 transition-colors ${
                                        isTorn
                                            ? 'bg-crimson text-[#fcfbf7]'
                                            : 'bg-surface-high text-text-secondary border border-border'
                                    }`}
                                >
                                    <Scissors size={11} aria-hidden="true" />
                                    <span>{stage.sealText}</span>
                                </span>
                                <span
                                    aria-hidden="true"
                                    className="flex-1 h-px sm:h-auto sm:w-px border-t sm:border-t-0 sm:border-l border-dashed border-border-emphasis"
                                />
                            </div>

                            {/* Right Half: Anonymous Tunnel Pass (Shifts +4px on Tear/Connect) */}
                            <div
                                className={`token-tear-pane p-4 rounded-inner sm:rounded-l-none border flex flex-col justify-between gap-3 ${
                                    isTorn
                                        ? 'sm:translate-x-1 border-emerald/55 bg-emerald-container/35'
                                        : 'sm:translate-x-0 border-border bg-canvas'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-emerald">
                                        <Lock size={13} aria-hidden="true" />
                                        <span>{stage.passLabel}</span>
                                    </span>
                                    <span className="font-mono text-[11px] text-emerald">
                                        {stageIdx === 2 ? 'IN RAM' : 'UNLINKED'}
                                    </span>
                                </div>
                                <div className="text-sm font-semibold text-text-primary leading-snug">
                                    {stage.passValue}
                                </div>
                            </div>
                        </div>

                        {/* Hairline-Divided Server Visibility Readout */}
                        <div className="pt-5 border-t border-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                            <div className="flex flex-col gap-1">
                                <span className="font-semibold uppercase tracking-[0.06em] text-text-muted">
                                    {stage.serverSeesLabel}
                                </span>
                                <span className="font-medium text-text-primary leading-relaxed">
                                    {stage.serverSees}
                                </span>
                            </div>
                            <div className="flex flex-col gap-1 sm:border-l sm:border-border-subtle sm:pl-5">
                                <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-[0.06em] text-emerald">
                                    <Check size={12} aria-hidden="true" />
                                    <span>Mathematically hidden</span>
                                </span>
                                <span className="font-medium text-text-primary leading-relaxed">
                                    {stage.hidden}
                                </span>
                            </div>
                        </div>
                    </div>
                </aside>
            </div>
        </section>
    );
}

export default HeroShowcase;
