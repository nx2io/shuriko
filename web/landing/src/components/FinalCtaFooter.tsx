// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ArrowRight } from 'lucide-react';
import ShurikoMark from './ShurikoMark.tsx';

export function FinalCtaFooter() {
    return (
        <footer className="bg-canvas border-t border-border-subtle overflow-x-clip">
            {/* Direct Final CTA Band */}
            <div className="py-14 sm:py-16 px-4 sm:px-8 border-b border-border-subtle">
                <div className="max-w-[1280px] mx-auto flex flex-col lg:flex-row lg:items-end justify-between gap-8">
                    <div className="max-w-[58ch] flex flex-col gap-3">
                        <p className="text-xs font-semibold tracking-[0.08em] uppercase text-crimson-text m-0">
                            Ready in under a minute
                        </p>
                        <h2 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-text-primary m-0">
                            Stop trusting privacy policies. Switch to verifiable privacy.
                        </h2>
                        <p className="text-base text-text-secondary m-0">
                            Start with 2&nbsp;GB/month ad-free across Android, iOS, macOS, Windows,
                            and Linux, with no credit card or email required.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <a
                            href="#download"
                            className="btn-lg rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-display text-sm font-semibold no-underline transition-colors"
                        >
                            <span>Download Shuriko Free</span>
                            <ArrowRight size={16} aria-hidden="true" />
                        </a>
                        <a
                            href="#pricing"
                            className="btn-lg rounded-inner bg-surface hover:bg-surface-high border border-border text-text-primary font-display text-sm font-semibold no-underline transition-colors"
                        >
                            Compare Plans
                        </a>
                    </div>
                </div>
            </div>

            {/* Structured 5-Column Consumer Footer */}
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-12 flex flex-col gap-12">
                <div className="grid grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr] gap-8 text-xs">
                    <div className="col-span-2 lg:col-span-1 flex flex-col gap-3 max-w-[34ch]">
                        <div className="inline-flex items-center gap-2 select-none">
                            <ShurikoMark size={20} />
                            <span className="inline-flex items-baseline gap-1.5">
                                <span className="font-display text-base font-bold tracking-[0.04em] text-text-primary">
                                    SHURIKO
                                </span>
                                <span className="font-display text-sm font-medium tracking-[0.04em] text-crimson-text">
                                    VPN
                                </span>
                            </span>
                        </div>
                        <p className="text-text-secondary leading-relaxed m-0">
                            Fast WireGuard® VPN with RAM-only servers, unlinkable blind-token
                            privacy, and an ad-free 2 GB/month Free plan across 5 native platforms.
                        </p>
                    </div>

                    <div className="flex flex-col gap-3">
                        <span className="font-semibold uppercase tracking-[0.06em] text-text-primary">
                            Privacy
                        </span>
                        <a
                            href="#privacy"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            How Blind Privacy Works
                        </a>
                        <a
                            href="#features"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Features &amp; Kill Switch
                        </a>
                        <a
                            href="#compare"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Compare Shuriko VPN
                        </a>
                    </div>

                    <div className="flex flex-col gap-3">
                        <span className="font-semibold uppercase tracking-[0.06em] text-text-primary">
                            Network &amp; Plans
                        </span>
                        <a
                            href="#network"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            10 Global Locations
                        </a>
                        <a
                            href="#pricing"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Free 2 GB/mo Plan
                        </a>
                        <a
                            href="#pricing"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Shuriko Pro Pricing
                        </a>
                    </div>

                    <div className="flex flex-col gap-3">
                        <span className="font-semibold uppercase tracking-[0.06em] text-text-primary">
                            Apps
                        </span>
                        <a
                            href="#download"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Android &amp; iOS
                        </a>
                        <a
                            href="#download"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            macOS &amp; Windows
                        </a>
                        <a
                            href="#download"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Linux Desktop
                        </a>
                    </div>

                    <div className="flex flex-col gap-3">
                        <span className="font-semibold uppercase tracking-[0.06em] text-text-primary">
                            Support &amp; Trust
                        </span>
                        <a
                            href="#security"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Protections &amp; Limits
                        </a>
                        <a
                            href="#faq"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Frequently Asked Questions
                        </a>
                        <a
                            href="#download"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Download &amp; Checksums
                        </a>
                    </div>
                </div>

                <div className="pt-6 border-t border-border-subtle flex flex-wrap items-center justify-between gap-4 text-xs text-text-muted">
                    <span>
                        Open-source apps licensed under GNU Affero General Public License v3.0,
                        AGPL-3.0.
                    </span>
                    <span>WireGuard® is a registered trademark of Jason A. Donenfeld.</span>
                </div>
            </div>
        </footer>
    );
}

export default FinalCtaFooter;
