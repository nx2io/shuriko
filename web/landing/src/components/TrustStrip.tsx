// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { animate, stagger } from 'animejs';
import { useEffect, useRef } from 'react';
import { STATS_ITEMS } from '../data/landingData.ts';

interface TrustStripProps {
    reducedMotion: boolean;
}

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

                const cards = el.querySelectorAll<HTMLElement>('[data-stat-item]');
                animate(cards, {
                    opacity: [0, 1],
                    translateY: [14, 0],
                    delay: stagger(70),
                    duration: 540,
                    ease: 'outCubic',
                });

                STATS_ITEMS.forEach((item, idx) => {
                    const node = numberRefs.current[idx];
                    if (!node || item.target === 0) return;
                    const state = { val: 0 };
                    animate(state, {
                        val: item.target,
                        duration: 1150,
                        delay: idx * 70,
                        ease: 'outExpo',
                        onUpdate: () => {
                            node.textContent = `${item.prefix ?? ''}${Math.round(state.val)}${item.suffix}`;
                        },
                    });
                });

                observer.disconnect();
            },
            { threshold: 0.25 },
        );

        observer.observe(el);
        return () => observer.disconnect();
    }, [reducedMotion]);

    return (
        <section
            ref={sectionRef}
            aria-label="Key cryptographic and network metrics"
            className="bg-band border-y border-border-subtle py-9"
        >
            <div className="max-w-[1280px] mx-auto px-5 sm:px-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-6">
                {STATS_ITEMS.map((item, idx) => (
                    <div
                        key={item.id}
                        data-stat-item
                        className="flex flex-col gap-1 will-change-transform"
                    >
                        <span
                            ref={(el) => {
                                numberRefs.current[idx] = el;
                            }}
                            className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-text-primary"
                        >
                            {item.prefix ?? ''}
                            {item.target}
                            {item.suffix}
                        </span>
                        <span className="text-xs font-semibold text-text-secondary">
                            {item.label}
                        </span>
                        <span className="font-mono text-[10px] text-text-muted">
                            {item.monoNote}
                        </span>
                    </div>
                ))}
            </div>
        </section>
    );
}

export default TrustStrip;
