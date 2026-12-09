// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { animate, createDrawable, stagger } from 'animejs';
import { Minus, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { COMPARISON_FOOTNOTES, COMPARISON_ROWS } from '../data/landingData.ts';

interface ComparisonSectionProps {
    reducedMotion: boolean;
}

export function ComparisonSection({ reducedMotion }: ComparisonSectionProps) {
    const tableRef = useRef<HTMLDivElement | null>(null);
    const revealedRef = useRef(false);

    useEffect(() => {
        const root = tableRef.current;
        if (!root || reducedMotion || revealedRef.current) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (!entries[0]?.isIntersecting || revealedRef.current) return;
                revealedRef.current = true;

                const checks = root.querySelectorAll<SVGPathElement>('[data-check-stroke]');
                if (checks.length > 0) {
                    animate(createDrawable(checks), {
                        draw: ['0 0', '0 1'],
                        delay: stagger(80, { start: 80 }),
                        duration: 500,
                        ease: 'outCubic',
                    });
                }

                observer.disconnect();
            },
            { threshold: 0.16 },
        );

        observer.observe(root);
        return () => observer.disconnect();
    }, [reducedMotion]);

    return (
        <section
            id="compare"
            className="bg-band border-y border-border-subtle py-12 sm:py-16 overflow-x-clip"
        >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col gap-8 sm:gap-12">
                <div className="max-w-[62ch] flex flex-col gap-3">
                    <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson-text">
                        HOW SHURIKO COMPARES
                    </span>
                    <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                        Built-In Privacy vs. Policy Promises
                    </h2>
                    <p className="text-sm sm:text-base text-text-secondary m-0">
                        Compare Shuriko VPN against ad-supported free VPNs and traditional paid VPNs
                        that rely purely on privacy policies.
                    </p>
                </div>

                <div
                    ref={tableRef}
                    className="rounded-section bg-surface border border-border overflow-x-auto"
                >
                    <div className="min-w-0">
                        {/* 4-column Desktop Header */}
                        <div className="hidden lg:grid lg:grid-cols-[0.85fr_1.15fr_1fr_1fr] border-b border-border bg-band px-6 py-4 gap-6 font-mono text-xs font-bold uppercase tracking-wider">
                            <div className="text-text-muted">Privacy Guarantee</div>
                            <div className="text-crimson-text">Shuriko VPN</div>
                            <div className="text-text-muted">Ad-Supported Free VPNs</div>
                            <div className="text-text-muted">Traditional Paid VPNs</div>
                        </div>

                        <div className="divide-y divide-border-subtle">
                            {COMPARISON_ROWS.map((row) => (
                                <div
                                    key={row.feature}
                                    className="grid grid-cols-1 lg:grid-cols-[0.85fr_1.15fr_1fr_1fr] gap-3 sm:gap-6 px-4 sm:px-6 py-4 sm:py-5 items-start"
                                >
                                    <div className="font-display text-sm font-bold text-text-primary min-w-0">
                                        {row.feature}
                                    </div>

                                    {/* Highlighted Shuriko Column */}
                                    <div className="p-4 lg:p-0 rounded-inner lg:rounded-none bg-selected-row-tint lg:bg-transparent flex items-start gap-2 text-sm text-text-primary min-w-0">
                                        <svg
                                            viewBox="0 0 20 20"
                                            width="18"
                                            height="18"
                                            fill="none"
                                            aria-hidden="true"
                                            className="text-emerald shrink-0 mt-0.5"
                                        >
                                            <circle
                                                cx="10"
                                                cy="10"
                                                r="9"
                                                stroke="currentColor"
                                                strokeOpacity="0.28"
                                                strokeWidth="1.4"
                                            />
                                            <path
                                                data-check-stroke
                                                d="M5.5 10.3L8.5 13.3L14.6 6.8"
                                                stroke="currentColor"
                                                strokeWidth="2"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            />
                                        </svg>
                                        <span className="min-w-0">
                                            {row.shuriko}
                                            {row.footnoteId !== undefined && (
                                                <sup className="ml-1 font-mono text-xs font-bold text-crimson-text">
                                                    [{row.footnoteId}]
                                                </sup>
                                            )}
                                        </span>
                                    </div>

                                    {/* Ad-Supported Free VPNs */}
                                    <div className="flex items-start gap-2 text-xs sm:text-sm text-text-secondary min-w-0">
                                        <X size={15} className="text-amber shrink-0 mt-0.5" />
                                        <div className="min-w-0">
                                            <span className="lg:hidden font-mono text-xs uppercase tracking-wider text-text-muted block mb-1">
                                                Ad-Supported Free VPNs
                                            </span>
                                            <span>{row.freeAdVpn}</span>
                                        </div>
                                    </div>

                                    {/* Traditional Paid VPNs */}
                                    <div className="flex items-start gap-2 text-xs sm:text-sm text-text-secondary min-w-0">
                                        <Minus
                                            size={15}
                                            className="text-text-muted shrink-0 mt-0.5"
                                        />
                                        <div className="min-w-0">
                                            <span className="lg:hidden font-mono text-xs uppercase tracking-wider text-text-muted block mb-1">
                                                Traditional Paid VPNs
                                            </span>
                                            <span>{row.legacyPaidVpn}</span>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Consumer Transparency Footnotes */}
                <div className="rounded-card bg-surface/75 border border-border-subtle p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    {COMPARISON_FOOTNOTES.map((note) => (
                        <div key={note.id} className="flex flex-col gap-1 text-xs">
                            <div className="font-mono font-bold text-crimson-text">
                                [{note.id}] {note.label}
                            </div>
                            <div className="text-text-muted leading-relaxed">{note.source}</div>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

export default ComparisonSection;
