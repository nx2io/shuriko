// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { animate, createDrawable, stagger } from 'animejs';
import { Minus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { COMPARISON_ROWS } from '../data/landingData.ts';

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

                const rows = root.querySelectorAll<HTMLElement>('[data-compare-row]');
                animate(rows, {
                    opacity: [0, 1],
                    translateY: [18, 0],
                    delay: stagger(80),
                    duration: 500,
                    ease: 'outCubic',
                });

                const checks = root.querySelectorAll<SVGPathElement>('[data-check-stroke]');
                if (checks.length > 0) {
                    animate(createDrawable(checks), {
                        draw: ['0 0', '0 1'],
                        delay: stagger(90, { start: 160 }),
                        duration: 520,
                        ease: 'outCubic',
                    });
                }

                observer.disconnect();
            },
            { threshold: 0.2 },
        );

        observer.observe(root);
        return () => observer.disconnect();
    }, [reducedMotion]);

    return (
        <section
            id="compare"
            className="bg-band border-y border-border-subtle py-20 sm:py-28 overflow-x-clip"
        >
            <div className="max-w-[1160px] mx-auto px-5 sm:px-8 flex flex-col gap-10">
                <div className="max-w-[60ch] flex flex-col gap-2.5">
                    <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                        HEAD-TO-HEAD ARCHITECTURE
                    </span>
                    <h2 className="font-display text-3xl sm:text-5xl font-bold leading-[1.06] tracking-tight text-text-primary m-0">
                        Cryptographic Proof vs. Policy Promises
                    </h2>
                </div>

                <div
                    ref={tableRef}
                    className="rounded-section bg-surface border border-border overflow-hidden shadow-[var(--shadow-elevated)]"
                >
                    <div className="hidden md:grid md:grid-cols-[0.9fr_1.05fr_1.05fr] border-b border-border bg-band px-7 py-4 font-mono text-xs font-bold uppercase tracking-wider">
                        <div className="text-text-muted">Security Property</div>
                        <div className="text-crimson">Shuriko VPN</div>
                        <div className="text-text-muted">Traditional &ldquo;No-Log&rdquo; VPNs</div>
                    </div>

                    <div className="divide-y divide-border-subtle">
                        {COMPARISON_ROWS.map((row) => (
                            <div
                                key={row.feature}
                                data-compare-row
                                className="grid grid-cols-1 md:grid-cols-[0.9fr_1.05fr_1.05fr] gap-3 md:gap-6 px-5 sm:px-7 py-5 items-start will-change-transform"
                            >
                                <div className="font-display text-sm font-bold text-text-primary">
                                    {row.feature}
                                </div>

                                <div className="flex items-start gap-2.5 text-sm text-text-primary">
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
                                    <span>{row.shuriko}</span>
                                </div>

                                <div className="flex items-start gap-2.5 text-sm text-text-secondary">
                                    <Minus size={16} className="text-text-muted shrink-0 mt-0.5" />
                                    <span>{row.legacy}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}

export default ComparisonSection;
