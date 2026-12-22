// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { CheckCircle2, XCircle } from 'lucide-react';

const CONTRAST_ROWS = [
    {
        dimension: 'Authentication',
        typical: 'Your account ID is checked by the same VPN infrastructure that handles traffic.',
        shuriko:
            'Account server signs blinded passes in batches without seeing your server or protocol; exits have no user database.',
    },
    {
        dimension: 'Server storage',
        typical: 'No-log claims depend on configuration discipline and periodic policy audits.',
        shuriko:
            'Diskless RAM-only exits hold ephemeral WireGuard®, Hysteria 2, and VLESS keys in memory only and wipe them on disconnect.',
    },
    {
        dimension: 'Subpoena or breach',
        typical:
            'A compromised node or coerced operator could correlate accounts to active tunnels.',
        shuriko:
            'Even seizing both servers yields nothing linking a billing account to a tunnel, and in-tunnel replenishment hides your ISP IP.',
    },
] as const;

export function WhyBlindSection() {
    return (
        <section
            id="privacy"
            className="bg-band border-b border-border-subtle py-16 sm:py-24 overflow-x-clip"
        >
            <div className="max-w-[1120px] mx-auto px-4 sm:px-8 flex flex-col gap-10">
                <div className="max-w-[54ch] flex flex-col gap-3">
                    <p className="text-xs font-semibold tracking-[0.08em] uppercase text-text-muted m-0">
                        Blind Signatures
                    </p>
                    <h2 className="font-display text-3xl sm:text-4xl font-bold leading-[1.08] tracking-[-0.02em] text-text-primary m-0">
                        A RAM-only VPN with no ads and no account needed.
                    </h2>
                    <p className="text-base text-text-secondary m-0 leading-relaxed">
                        Conventional VPNs ask you to believe they never record who connected.
                        Shuriko removes the technical ability to link you in the first place —
                        with RAM-only exit servers that never write to disk and a free VPN without
                        an account requirement.
                    </p>
                </div>

                {/* Open Hairline-Ruled Comparison Directly on Canvas (Zero Outer Card Box) */}
                <div className="border-t border-border divide-y divide-border-subtle">
                    <div className="hidden md:grid md:grid-cols-[0.7fr_1fr_1fr] gap-8 py-3.5 text-xs font-semibold uppercase tracking-[0.06em]">
                        <span className="text-text-muted">Layer</span>
                        <span className="inline-flex items-center gap-1.5 text-amber">
                            <XCircle size={13} aria-hidden="true" />
                            <span>Typical No-Log VPNs</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-emerald">
                            <CheckCircle2 size={13} aria-hidden="true" />
                            <span>Shuriko Blind Architecture</span>
                        </span>
                    </div>

                    {CONTRAST_ROWS.map((row) => (
                        <div
                            key={row.dimension}
                            className="grid grid-cols-1 md:grid-cols-[0.7fr_1fr_1fr] gap-4 md:gap-8 py-6 items-start"
                        >
                            <div className="font-display text-base font-bold text-text-primary">
                                {row.dimension}
                            </div>
                            <div className="flex flex-col gap-1 text-sm text-text-secondary leading-relaxed">
                                <span className="md:hidden inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-amber">
                                    <XCircle size={12} aria-hidden="true" />
                                    <span>Typical No-Log VPNs</span>
                                </span>
                                <span>{row.typical}</span>
                            </div>
                            <div className="flex flex-col gap-1 text-sm text-text-primary leading-relaxed font-medium">
                                <span className="md:hidden inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-emerald">
                                    <CheckCircle2 size={12} aria-hidden="true" />
                                    <span>Shuriko Blind Architecture</span>
                                </span>
                                <span>{row.shuriko}</span>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

export default WhyBlindSection;
