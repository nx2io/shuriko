// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Check, Minus, X } from 'lucide-react';
import { COMPARISON_FOOTNOTES, COMPARISON_ROWS } from '../data/landingData.ts';

export function ComparisonSection() {
    return (
        <section
            id="compare"
            className="bg-band border-y border-border-subtle py-16 sm:py-24 overflow-x-clip"
        >
            <div className="max-w-[1120px] mx-auto px-4 sm:px-8 flex flex-col gap-10">
                <div className="max-w-[58ch] flex flex-col gap-3">
                    <p className="text-xs font-semibold tracking-[0.08em] uppercase text-text-muted m-0">
                        Comparison
                    </p>
                    <h2 className="font-display text-3xl sm:text-4xl font-bold leading-[1.08] tracking-[-0.02em] text-text-primary m-0">
                        Free VPN No Ads vs. Ad-Supported & Paid VPNs
                    </h2>
                    <p className="text-sm sm:text-base text-text-secondary m-0">
                        Compare Shuriko — a free VPN without an account and RAM-only servers — against
                        ad-supported free VPNs and traditional paid VPNs that rely purely on privacy policies.
                    </p>
                </div>

                {/* Open Ruled Ledger Table Directly on Band (No Heavy Outer Card Box) */}
                <div className="border-t border-border divide-y divide-border-subtle">
                    <div className="hidden lg:grid lg:grid-cols-[0.85fr_1.15fr_1fr_1fr] py-3.5 gap-6 text-xs font-semibold uppercase tracking-[0.06em]">
                        <div className="text-text-muted">Privacy Guarantee</div>
                        <div className="text-text-primary">Shuriko VPN</div>
                        <div className="text-text-muted">Ad-Supported Free VPNs</div>
                        <div className="text-text-muted">Traditional Paid VPNs</div>
                    </div>

                    {COMPARISON_ROWS.map((row) => (
                        <div
                            key={row.feature}
                            className="grid grid-cols-1 lg:grid-cols-[0.85fr_1.15fr_1fr_1fr] gap-3 sm:gap-6 py-5 items-start"
                        >
                            <div className="text-sm font-bold text-text-primary min-w-0">
                                {row.feature}
                            </div>

                            <div className="p-3.5 lg:p-0 rounded-inner lg:rounded-none bg-surface lg:bg-transparent flex items-start gap-2 text-sm text-text-primary font-medium min-w-0">
                                <Check
                                    size={15}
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

                {/* Consumer Transparency Footnotes */}
                <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    {COMPARISON_FOOTNOTES.map((note) => (
                        <div key={note.id} className="flex flex-col gap-1 text-xs">
                            <div className="font-mono font-bold text-text-primary">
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
