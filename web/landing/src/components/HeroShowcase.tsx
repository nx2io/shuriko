// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ArrowRight, Check, Lock, Scissors, Server, ShieldCheck, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CLIENT_PLATFORMS, detectClientPlatform } from '../data/landingData.ts';

interface HeroShowcaseProps {
    theme: 'dark' | 'light';
}

type AuditPerspective = 'account' | 'exit';

const PROOF_METRICS = [
    { value: '2 GB/mo', label: 'Free forever, zero ads' },
    { value: '0 bytes', label: 'Written to server disk' },
    { value: '10', label: 'RAM-only exit regions' },
    { value: 'AGPL-3.0', label: 'Open-source clients' },
] as const;

export function HeroShowcase({ theme }: HeroShowcaseProps) {
    const [detectedPlatformName, setDetectedPlatformName] = useState<string | null>(null);
    const [perspective, setPerspective] = useState<AuditPerspective>('exit');

    useEffect(() => {
        const detectedId = detectClientPlatform();
        if (!detectedId) return;
        const match = CLIENT_PLATFORMS.find((p) => p.id === detectedId);
        if (match) {
            setDetectedPlatformName(match.name);
        }
    }, []);

    return (
        <section
            id="top"
            data-theme-mode={theme}
            className="bg-canvas border-b border-border-subtle pt-24 pb-14 sm:pt-30 sm:pb-20"
        >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-10 lg:gap-14 items-center">
                {/* Left Column: Direct Pitch, Primary Action & Proof Strip */}
                <div className="flex flex-col items-start gap-6">
                    <p className="text-xs font-semibold tracking-[0.08em] uppercase text-crimson-text m-0">
                        WireGuard® VPN · Blind-Token Privacy · RAM-Only Exits
                    </p>

                    <h1 className="font-display text-4xl sm:text-5xl lg:text-[60px] font-bold leading-[1.04] tracking-[-0.025em] text-text-primary m-0">
                        Privacy that doesn’t ask for trust.
                    </h1>

                    <p className="text-base sm:text-[17px] leading-[1.6] text-text-secondary max-w-[50ch] m-0">
                        Shuriko splits plan verification from your VPN session using cryptographic
                        blind tokens. Even our own servers cannot connect your account to where you
                        browse. Start with 2&nbsp;GB/month free, no email or credit card required.
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                        <a
                            href="#download"
                            className="btn-lg rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-display font-semibold tracking-wide no-underline transition-colors"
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
                            className="btn-lg rounded-inner bg-surface hover:bg-surface-high border border-border text-text-primary font-display font-semibold no-underline transition-colors"
                        >
                            <ShieldCheck
                                size={15}
                                className="text-crimson-text"
                                aria-hidden="true"
                            />
                            <span>How Blind Privacy Works</span>
                        </a>
                    </div>

                    <dl className="m-0 pt-6 border-t border-border-subtle w-full grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4">
                        {PROOF_METRICS.map((metric) => (
                            <div key={metric.label} className="flex flex-col gap-0.5">
                                <dt className="order-2 text-xs text-text-muted">{metric.label}</dt>
                                <dd className="order-1 m-0 font-display text-lg sm:text-xl font-bold tracking-tight text-text-primary tabular-nums">
                                    {metric.value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>

                {/* Right Column: Signature Matte Ledger — Blind-Token Unlinkability Inspector */}
                <aside
                    aria-label="Blind-token server visibility proof"
                    className="rounded-section bg-surface border border-border overflow-hidden flex flex-col"
                >
                    {/* Header Bar + Perspective Switcher */}
                    <div className="px-5 py-4 border-b border-border-subtle bg-band flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-col gap-0.5">
                            <span className="text-xs font-semibold tracking-[0.06em] uppercase text-text-muted">
                                Cryptographic Separation
                            </span>
                            <span className="font-display text-sm font-bold text-text-primary">
                                What each Shuriko server can see
                            </span>
                        </div>

                        <div
                            role="group"
                            aria-label="Inspect server visibility"
                            className="segmented-track rounded-inner bg-canvas border border-border"
                        >
                            <button
                                type="button"
                                onClick={() => setPerspective('account')}
                                aria-pressed={perspective === 'account'}
                                className={`btn-tab rounded-xs font-display font-semibold border-0 cursor-pointer transition-colors ${
                                    perspective === 'account'
                                        ? 'bg-crimson text-[#fcfbf7]'
                                        : 'bg-transparent text-text-secondary hover:text-text-primary'
                                }`}
                            >
                                Account Server
                            </button>
                            <button
                                type="button"
                                onClick={() => setPerspective('exit')}
                                aria-pressed={perspective === 'exit'}
                                className={`btn-tab rounded-xs font-display font-semibold border-0 cursor-pointer transition-colors ${
                                    perspective === 'exit'
                                        ? 'bg-crimson text-[#fcfbf7]'
                                        : 'bg-transparent text-text-secondary hover:text-text-primary'
                                }`}
                            >
                                VPN Exit Server
                            </button>
                        </div>
                    </div>

                    {/* Three-Party Chain (Flat Hairline Rows, Zero Nested Boxes) */}
                    <div className="divide-y divide-border-subtle">
                        <div className="px-5 py-4 flex items-start gap-3.5">
                            <Server
                                size={16}
                                className={`shrink-0 mt-0.5 ${
                                    perspective === 'account'
                                        ? 'text-crimson-text'
                                        : 'text-text-muted'
                                }`}
                                aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1 flex flex-col gap-1">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-display text-sm font-bold text-text-primary">
                                        1. Account &amp; Plan Server
                                    </span>
                                    <span className="font-mono text-xs text-text-muted">
                                        Signs sealed pass
                                    </span>
                                </div>
                                <p className="text-xs leading-relaxed text-text-secondary m-0">
                                    Confirms Free or Pro entitlement and signs a blinded pass it
                                    cannot read or recognize later.
                                </p>
                            </div>
                        </div>

                        <div className="px-5 py-4 flex items-start gap-3.5 bg-band/45">
                            <Smartphone
                                size={16}
                                className="text-text-secondary shrink-0 mt-0.5"
                                aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1 flex flex-col gap-1">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-display text-sm font-bold text-text-primary">
                                        2. Your Device (Offline)
                                    </span>
                                    <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-emerald">
                                        <Scissors size={12} aria-hidden="true" />
                                        <span>Link erased</span>
                                    </span>
                                </div>
                                <p className="text-xs leading-relaxed text-text-secondary m-0">
                                    Removes the temporary seal locally in memory. The unsealed pass
                                    remains valid, with zero tie back to your account.
                                </p>
                            </div>
                        </div>

                        <div className="px-5 py-4 flex items-start gap-3.5">
                            <Lock
                                size={16}
                                className={`shrink-0 mt-0.5 ${
                                    perspective === 'exit' ? 'text-emerald' : 'text-text-muted'
                                }`}
                                aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1 flex flex-col gap-1">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="font-display text-sm font-bold text-text-primary">
                                        3. RAM-Only Exit Server
                                    </span>
                                    <span className="font-mono text-xs text-emerald">
                                        30s key wipe
                                    </span>
                                </div>
                                <p className="text-xs leading-relaxed text-text-secondary m-0">
                                    Verifies the cryptographic signature and opens your WireGuard®
                                    tunnel in volatile memory, with no user database on disk.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Ledger Readout Footer */}
                    <div className="px-5 py-4 border-t border-border bg-band grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                        <div className="flex flex-col gap-1">
                            <span className="font-semibold uppercase tracking-[0.06em] text-text-muted">
                                {perspective === 'account'
                                    ? 'Account server sees'
                                    : 'Exit server sees'}
                            </span>
                            <span className="font-medium text-text-primary leading-relaxed">
                                {perspective === 'account'
                                    ? 'Your plan tier (or anonymous Guest quota) and a scrambled blind request.'
                                    : 'A valid anonymous pass and a temporary WireGuard® tunnel key.'}
                            </span>
                        </div>
                        <div className="flex flex-col gap-1 sm:border-l sm:border-border-subtle sm:pl-4">
                            <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-[0.06em] text-emerald">
                                <Check size={12} aria-hidden="true" />
                                <span>Mathematically hidden</span>
                            </span>
                            <span className="font-medium text-text-primary leading-relaxed">
                                {perspective === 'account'
                                    ? 'Which VPN location you pick, when you connect, or any traffic.'
                                    : 'Your name, email, billing receipt, or which account signed the pass.'}
                            </span>
                        </div>
                    </div>
                </aside>
            </div>
        </section>
    );
}

export default HeroShowcase;
