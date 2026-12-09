// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { animate } from 'animejs';
import { ArrowUpRight, Laptop, Smartphone } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { CLIENT_PLATFORMS, STATS_ITEMS, TRUST_PILLS } from '../data/landingData.ts';

interface TrustStripProps {
    reducedMotion: boolean;
}

const OS_PILL_ORDER: Array<'android' | 'ios' | 'macos' | 'windows' | 'linux'> = [
    'android',
    'ios',
    'macos',
    'windows',
    'linux',
];

export function TrustStrip({ reducedMotion }: TrustStripProps) {
    const sectionRef = useRef<HTMLElement | null>(null);
    const numberRefs = useRef<(HTMLSpanElement | null)[]>([]);
    const animatedOnce = useRef(false);

    useEffect(() => {
        const el = sectionRef.current;
        if (!el || reducedMotion || animatedOnce.current) return;

        const observer = new IntersectionObserver(
            (entries) => {
                const entry = entries[0];
                if (!entry?.isIntersecting || animatedOnce.current) return;
                animatedOnce.current = true;

                STATS_ITEMS.forEach((item, idx) => {
                    const node = numberRefs.current[idx];
                    if (!node || item.target === 0) return;
                    const state = { val: 0 };
                    animate(state, {
                        val: item.target,
                        duration: 1050,
                        delay: idx * 60,
                        ease: 'outExpo',
                        onUpdate: () => {
                            node.textContent = `${item.prefix ?? ''}${Math.round(state.val)}${item.suffix}`;
                        },
                    });
                });

                observer.disconnect();
            },
            { threshold: 0.2 },
        );

        observer.observe(el);
        return () => observer.disconnect();
    }, [reducedMotion]);

    const orderedPlatforms = OS_PILL_ORDER.map((id) =>
        CLIENT_PLATFORMS.find((platform) => platform.id === id),
    ).filter((platform): platform is NonNullable<typeof platform> => Boolean(platform));

    return (
        <section
            ref={sectionRef}
            aria-label="Key privacy, network, and platform highlights"
            className="bg-band border-y border-border-subtle"
        >
            {/* Row 1: 6-Metric Proof Grid */}
            <div className="max-w-345 mx-auto px-4 sm:px-8 py-6 sm:py-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-6 lg:gap-0 lg:divide-x lg:divide-border-subtle">
                {STATS_ITEMS.map((item, idx) => (
                    <div
                        key={item.id}
                        data-stat-item
                        className="flex flex-col gap-1 lg:px-6 first:lg:pl-0 last:lg:pr-0"
                    >
                        <span
                            ref={(el) => {
                                numberRefs.current[idx] = el;
                            }}
                            className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-text-primary tabular-nums"
                        >
                            {item.prefix ?? ''}
                            {item.target}
                            {item.suffix}
                        </span>
                        <span className="text-xs font-semibold text-text-secondary">
                            {item.label}
                        </span>
                        <span className="font-mono text-xs text-text-muted">{item.subNote}</span>
                    </div>
                ))}
            </div>

            {/* Row 2: Quick OS Download Anchors + Privacy Guarantees */}
            <div className="border-t border-border-subtle bg-canvas/55">
                <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-text-muted mr-1">
                            Apps for every device:
                        </span>
                        {orderedPlatforms.map((platform) => {
                            const isMobile = platform.id === 'android' || platform.id === 'ios';
                            return (
                                <a
                                    key={platform.id}
                                    href="#download"
                                    className="badge-pill rounded-xs bg-surface border border-border-subtle hover:border-border text-xs font-medium text-text-secondary hover:text-text-primary no-underline transition-colors"
                                >
                                    {isMobile ? (
                                        <Smartphone size={12} className="text-crimson shrink-0" />
                                    ) : (
                                        <Laptop size={12} className="text-crimson shrink-0" />
                                    )}
                                    <span>{platform.name}</span>
                                </a>
                            );
                        })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-text-muted mr-1">
                            Built-in safeguards:
                        </span>
                        {TRUST_PILLS.map((pill) => (
                            <a
                                key={pill.label}
                                href={pill.href}
                                title={pill.detail}
                                className="badge-pill rounded-full bg-surface border border-border hover:border-crimson/50 font-mono text-xs font-semibold text-text-secondary hover:text-text-primary no-underline transition-colors"
                            >
                                <span>{pill.label}</span>
                                <ArrowUpRight size={12} className="text-crimson shrink-0" />
                            </a>
                        ))}
                    </div>
                </div>
            </div>
        </section>
    );
}

export default TrustStrip;
