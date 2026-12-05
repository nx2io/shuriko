// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ArrowRight } from 'lucide-react';
import MagneticButton from './MagneticButton.tsx';

interface FinalCtaFooterProps {
    reducedMotion: boolean;
}

export function FinalCtaFooter({ reducedMotion }: FinalCtaFooterProps) {
    return (
        <footer className="bg-canvas border-t border-border-subtle overflow-x-clip">
            {/* Final CTA with Vermilion Glow Background */}
            <div className="bg-asanoha hero-spotlight relative overflow-hidden py-20 sm:py-28 border-b border-border-subtle">
                <div
                    className="absolute inset-x-0 top-1/2 -translate-y-1/2 mx-auto w-[340px] sm:w-[540px] h-[220px] rounded-full bg-crimson/20 blur-3xl pointer-events-none"
                    aria-hidden="true"
                />
                <div className="relative z-10 max-w-[820px] mx-auto px-5 sm:px-8 text-center flex flex-col items-center gap-5">
                    <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                        ZERO ADS · ZERO POLICY HYPE
                    </span>
                    <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-text-primary m-0">
                        Stop trusting privacy policies. Switch to math.
                    </h2>
                    <p className="text-base text-text-secondary max-w-[52ch] m-0">
                        Start with 2 GB/month completely ad-free across 5 native platforms—or audit
                        and run the AGPL-3.0 stack yourself.
                    </p>
                    <div className="flex flex-wrap justify-center gap-3.5 pt-2">
                        <MagneticButton
                            href="#platforms"
                            reducedMotion={reducedMotion}
                            className="inline-flex items-center gap-2 px-6 py-3.5 rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-display text-sm font-semibold no-underline transition-colors shadow-[0_12px_32px_rgba(212,56,42,0.3)]"
                        >
                            <span>Download Shuriko Free</span>
                            <ArrowRight size={16} />
                        </MagneticButton>
                        <MagneticButton
                            href="#breakthrough"
                            reducedMotion={reducedMotion}
                            strength={0.2}
                            className="inline-flex items-center px-6 py-3.5 rounded-inner bg-surface hover:bg-surface-high border border-border text-text-primary font-display text-sm font-semibold no-underline transition-colors"
                        >
                            Inspect RFC 9474 Proof
                        </MagneticButton>
                    </div>
                </div>
            </div>

            {/* Structured Multi-Column Footer */}
            <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-12 flex flex-col gap-10">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr] gap-8 text-xs">
                    <div className="flex flex-col gap-3 max-w-[34ch]">
                        <div className="inline-flex items-center gap-2.5 select-none">
                            <img src="/icons/symbol-red.svg" alt="" width="20" height="20" />
                            <span className="inline-flex items-baseline">
                                <span className="font-display text-base font-bold tracking-[0.14em] text-text-primary">
                                    SHURI
                                </span>
                                <span className="font-display text-base font-bold tracking-[0.14em] text-crimson">
                                    KO
                                </span>
                                <span className="ml-2 font-mono text-[10px] font-semibold tracking-[0.14em] text-text-muted">
                                    VPN
                                </span>
                            </span>
                        </div>
                        <p className="text-text-secondary leading-relaxed m-0">
                            Unlinkable WireGuard® sessions powered by IETF RFC 9474 blind
                            signatures, RAM-only exit relays, and Sumi-e &amp; Washi native craft.
                        </p>
                    </div>

                    <div className="flex flex-col gap-2.5">
                        <span className="font-mono font-bold uppercase tracking-wider text-text-primary">
                            Protocol
                        </span>
                        <a
                            href="#breakthrough"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Blind Signatures (RFC 9474)
                        </a>
                        <a
                            href="#features"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Unbound DNS &amp; Boot Guard
                        </a>
                        <a
                            href="#compare"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Shuriko vs. Legacy VPNs
                        </a>
                    </div>

                    <div className="flex flex-col gap-2.5">
                        <span className="font-mono font-bold uppercase tracking-wider text-text-primary">
                            Network &amp; Plans
                        </span>
                        <a
                            href="#network"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            10 Global Exit Relays
                        </a>
                        <a
                            href="#pricing"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Free 2 GB/mo &amp; Pro
                        </a>
                        <a
                            href="#security"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Threat Model &amp; Limits
                        </a>
                    </div>

                    <div className="flex flex-col gap-2.5">
                        <span className="font-mono font-bold uppercase tracking-wider text-text-primary">
                            Native Clients
                        </span>
                        <a
                            href="#platforms"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Android &amp; iOS
                        </a>
                        <a
                            href="#platforms"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            macOS, Linux &amp; Windows
                        </a>
                        <a
                            href="#faq"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            FAQ &amp; AGPL-3.0 Source
                        </a>
                    </div>
                </div>

                <div className="pt-6 border-t border-border-subtle flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-text-muted">
                    <span>
                        Licensed under GNU Affero General Public License v3.0 only (AGPL-3.0-only).
                    </span>
                    <span>WireGuard® is a registered trademark of Jason A. Donenfeld.</span>
                </div>
            </div>
        </footer>
    );
}

export default FinalCtaFooter;
