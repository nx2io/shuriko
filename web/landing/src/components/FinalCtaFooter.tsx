// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ArrowRight } from 'lucide-react';
import ShurikoMark from './ShurikoMark.tsx';

interface FinalCtaFooterProps {
    isSubPage?: boolean;
}

export function FinalCtaFooter({ isSubPage = false }: FinalCtaFooterProps) {
    const resolveHref = (hashHref: string) => (isSubPage ? `/${hashHref}` : hashHref);

    return (
        <footer className="bg-canvas border-t border-border-subtle overflow-x-clip">
            {/* Final CTA Band with Flat Uniform Asanoha Linework (Landing Home Only) */}
            {!isSubPage && (
                <div className="wagara-asanoha bg-band py-14 sm:py-20 px-4 sm:px-8 border-b border-border-subtle">
                    <div className="max-w-[1280px] mx-auto flex flex-col lg:flex-row lg:items-end justify-between gap-8">
                        <div className="max-w-[54ch] flex flex-col gap-3">
                            <p className="text-xs font-semibold tracking-[0.08em] uppercase text-text-muted m-0">
                                Get Started
                            </p>
                            <h2 className="font-display text-3xl sm:text-4xl font-bold leading-[1.08] tracking-[-0.02em] text-text-primary m-0">
                                Switch to verifiable privacy.
                            </h2>
                            <p className="text-base text-text-secondary m-0">
                                Install the native app for Android, iOS, macOS, Windows, or Linux
                                and connect in Guest Mode right away.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <a
                                href="#download"
                                className="btn-lg rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] text-sm font-semibold no-underline"
                            >
                                <span>Download Shuriko Free</span>
                                <ArrowRight size={16} aria-hidden="true" />
                            </a>
                            <a
                                href="#pricing"
                                className="btn-lg rounded-inner bg-surface hover:bg-surface-high border border-border text-text-primary text-sm font-semibold no-underline"
                            >
                                Compare Plans
                            </a>
                        </div>
                    </div>
                </div>
            )}

            {/* Structured 5-Column Consumer Footer */}
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-12 flex flex-col gap-12">
                <div className="grid grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr] gap-8 text-xs">
                    <div className="col-span-2 lg:col-span-1 flex flex-col gap-3 max-w-[34ch]">
                        <a
                            href={isSubPage ? '/' : '#top'}
                            className="inline-flex items-center gap-2 select-none no-underline"
                        >
                            <ShurikoMark size={20} />
                            <span className="inline-flex items-baseline gap-1.5">
                                <span className="font-display text-base font-bold tracking-[0.04em] text-text-primary">
                                    SHURIKO
                                </span>
                                <span className="font-display text-sm font-medium tracking-[0.04em] text-crimson-text">
                                    VPN
                                </span>
                            </span>
                        </a>
                        <p className="text-text-secondary leading-relaxed m-0">
                            Small, independent VPN with WireGuard®, Hysteria 2, and VLESS/REALITY,
                            RAM-only servers, unlinkable blind-token privacy, and an ad-free Free
                            tier across 5 native platforms.
                        </p>
                    </div>

                    <div className="flex flex-col gap-3">
                        <span className="font-semibold uppercase tracking-[0.06em] text-text-primary">
                            Privacy
                        </span>
                        <a
                            href={resolveHref('#privacy')}
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            How Blind Privacy Works
                        </a>
                        <a
                            href={resolveHref('#features')}
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Features &amp; Kill Switch
                        </a>
                        <a
                            href={resolveHref('#compare')}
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
                            href={resolveHref('#network')}
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            10 Global Locations
                        </a>
                        <a
                            href={resolveHref('#pricing')}
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Free 2 GB/mo Plan
                        </a>
                        <a
                            href={resolveHref('#pricing')}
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
                            href={resolveHref('#download')}
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Android &amp; iOS
                        </a>
                        <a
                            href={resolveHref('#download')}
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            macOS &amp; Windows
                        </a>
                        <a
                            href={resolveHref('#download')}
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Linux Desktop
                        </a>
                        <a
                            href={resolveHref('#about')}
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            About Us
                        </a>
                        <a
                            href={resolveHref('#faq')}
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            FAQ &amp; Threat Model
                        </a>
                    </div>

                    <div className="flex flex-col gap-3">
                        <span className="font-semibold uppercase tracking-[0.06em] text-text-primary">
                            Legal &amp; Compliance
                        </span>
                        <a
                            href="/privacy"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Privacy Policy
                        </a>
                        <a
                            href="/terms"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Terms of Use
                        </a>
                        <a
                            href="/delete-account"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Delete Account &amp; Data
                        </a>
                        <a
                            href="/data-safety"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Play Data Safety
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
