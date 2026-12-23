// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ArrowRight } from 'lucide-react';
import ShurikoMark from './ShurikoMark.tsx';

function IconX({ size = 14 }: { size?: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
        >
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.253 5.622 5.911-5.622Zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
    );
}

function IconGitHub({ size = 14 }: { size?: number }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
        >
            <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2z" />
        </svg>
    );
}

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

            {/* Structured 6-Column Consumer Footer */}
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-12 flex flex-col gap-12">
                <div className="grid grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr_1fr] gap-8 text-xs">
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
                            Architecture &amp; Guides
                        </span>
                        <a
                            href="/blind-tokens"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Blind-Token Privacy
                        </a>
                        <a
                            href="/protocols"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            WireGuard, Hysteria 2 &amp; VLESS
                        </a>
                        <a
                            href="/locations"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            14 RAM-Only Locations
                        </a>
                        <a
                            href="/free-vpn"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Free Ad-Free VPN &amp; About
                        </a>
                    </div>

                    <div className="flex flex-col gap-3">
                        <span className="font-semibold uppercase tracking-[0.06em] text-text-primary">
                            VPN by OS
                        </span>
                        <a
                            href="/vpn-for-android"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            VPN for Android
                        </a>
                        <a
                            href="/vpn-for-ios"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            VPN for iPhone &amp; iPad
                        </a>
                        <a
                            href="/vpn-for-macos"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            VPN for macOS
                        </a>
                        <a
                            href="/vpn-for-windows"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            VPN for Windows
                        </a>
                        <a
                            href="/vpn-for-linux"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            VPN for Linux
                        </a>
                    </div>

                    <div className="flex flex-col gap-3">
                        <span className="font-semibold uppercase tracking-[0.06em] text-text-primary">
                            Plans &amp; Docs
                        </span>
                        <a
                            href={resolveHref('#pricing')}
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Free &amp; Pro Pricing
                        </a>
                        <a
                            href={resolveHref('#compare')}
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Compare Shuriko VPN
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

                    <div className="flex flex-col gap-3">
                        <span className="font-semibold uppercase tracking-[0.06em] text-text-primary">
                            Contact Us
                        </span>
                        <a
                            href="mailto:privacy@shuriko.cc"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Privacy Questions
                        </a>
                        <a
                            href="mailto:support@shuriko.cc"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Support
                        </a>
                        <a
                            href="mailto:bugs@shuriko.cc"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Bug Reports
                        </a>
                        <a
                            href="mailto:feedback@shuriko.cc"
                            className="text-text-secondary hover:text-text-primary no-underline"
                        >
                            Feedback &amp; Ideas
                        </a>
                        <a
                            href="https://github.com/nx2io/shuriko"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-text-secondary hover:text-text-primary no-underline"
                        >
                            <IconGitHub size={12} />
                            GitHub
                        </a>
                        <a
                            href="https://x.com/ShurikoVPN"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-text-secondary hover:text-text-primary no-underline"
                        >
                            <IconX size={12} />
                            X / Twitter
                        </a>
                    </div>
                </div>

                <div className="pt-6 border-t border-border-subtle flex flex-wrap items-center justify-between gap-4 text-xs text-text-muted">
                    <span>
                        Open-source apps licensed under GNU Affero General Public License v3.0,
                        AGPL-3.0.
                    </span>
                    <div className="flex items-center gap-4">
                        <span>WireGuard® is a registered trademark of Jason A. Donenfeld.</span>
                        <div className="flex items-center gap-2">
                            <a
                                href="https://github.com/nx2io/shuriko"
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Shuriko on GitHub"
                                className="btn-icon rounded-inner bg-band border border-border-subtle text-text-muted hover:text-text-primary hover:border-border no-underline"
                            >
                                <IconGitHub size={14} />
                            </a>
                            <a
                                href="https://x.com/ShurikoVPN"
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label="Shuriko on X"
                                className="btn-icon rounded-inner bg-band border border-border-subtle text-text-muted hover:text-text-primary hover:border-border no-underline"
                            >
                                <IconX size={14} />
                            </a>
                        </div>
                    </div>
                </div>
            </div>
        </footer>
    );
}

export default FinalCtaFooter;
