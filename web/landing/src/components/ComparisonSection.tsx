// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Check, Minus, X } from 'lucide-react';
import { COMPARISON_FOOTNOTES, COMPARISON_ROWS } from '../data/landingData.ts';

export function ComparisonSection() {
    return (
        <section
            id="compare"
            className="bg-band border-y border-border-subtle py-14 sm:py-20 overflow-x-clip"
        >
            <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col gap-10">
                <div className="max-w-[62ch] flex flex-col gap-3">
                    <p className="text-xs font-semibold tracking-[0.08em] uppercase text-crimson-text m-0">
                        How Shuriko Compares
                    </p>
                    <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                        Built-In Privacy vs. Policy Promises
                    </h2>
                    <p className="text-sm sm:text-base text-text-secondary m-0">
                        Compare Shuriko VPN against ad-supported free VPNs and traditional paid VPNs
                        that rely purely on privacy policies.
                    </p>
                </div>

                <div className="rounded-section bg-surface border border-border overflow-x-auto">
                    <div className="min-w-0">
                        {/* 4-column Desktop Header */}
                        <div className="hidden lg:grid lg:grid-cols-[0.85fr_1.15fr_1fr_1fr] border-b border-border bg-band px-6 py-4 gap-6 text-xs font-bold uppercase tracking-[0.06em]">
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
                                    <div className="p-3.5 lg:p-0 rounded-inner lg:rounded-none bg-selected-row-tint lg:bg-transparent flex items-start gap-2 text-sm text-text-primary min-w-0">
                                        <Check
                                            size={16}
                                            className="text-emerald shrink-0 mt-0.5"
                                            aria-hidden="true"
                                        />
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
                                        <X
                                            size={15}
                                            className="text-amber shrink-0 mt-0.5"
                                            aria-hidden="true"
                                        />
                                        <div className="min-w-0">
                                            <span className="lg:hidden text-xs font-semibold uppercase tracking-[0.06em] text-text-muted block mb-1">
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
                                            aria-hidden="true"
                                        />
                                        <div className="min-w-0">
                                            <span className="lg:hidden text-xs font-semibold uppercase tracking-[0.06em] text-text-muted block mb-1">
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

                {/* Consumer Transparency Footnotes (Ruled Grid, No Extra Card Chrome) */}
                <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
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
