// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { animate, stagger } from 'animejs';
import { useEffect, useRef } from 'react';
import { USE_CASES } from '../data/landingData.ts';

interface UseCasesSectionProps {
    reducedMotion: boolean;
}

export function UseCasesSection({ reducedMotion }: UseCasesSectionProps) {
    const gridRef = useRef<HTMLDivElement | null>(null);
    const ranRef = useRef(false);

    useEffect(() => {
        const el = gridRef.current;
        if (!el || reducedMotion || ranRef.current) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (!entries[0]?.isIntersecting || ranRef.current) return;
                ranRef.current = true;
                const cards = el.querySelectorAll<HTMLElement>('[data-usecase-card]');
                animate(cards, {
                    opacity: [0, 1],
                    translateY: [16, 0],
                    delay: stagger(75),
                    duration: 500,
                    ease: 'outCubic',
                });
                observer.disconnect();
            },
            { threshold: 0.2 },
        );

        observer.observe(el);
        return () => observer.disconnect();
    }, [reducedMotion]);

    return (
        <section className="bg-band border-y border-border-subtle py-20 sm:py-24 overflow-x-clip">
            <div className="max-w-[1280px] mx-auto px-5 sm:px-8 flex flex-col gap-12">
                <div className="max-w-[54ch] flex flex-col gap-2">
                    <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                        BUILT FOR REAL WORKFLOWS
                    </span>
                    <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-text-primary m-0">
                        Everyday Speed Meets Verifiable Isolation
                    </h2>
                </div>

                <div ref={gridRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
                    {USE_CASES.map((item) => (
                        <article
                            key={item.number}
                            data-usecase-card
                            className="pt-5 border-t border-border flex flex-col gap-3 will-change-transform"
                        >
                            <span className="font-mono text-xs font-bold text-crimson">
                                {item.number}
                            </span>
                            <h3 className="font-display text-lg font-bold text-text-primary m-0">
                                {item.title}
                            </h3>
                            <p className="text-sm font-semibold text-text-primary/90 m-0">
                                {item.summary}
                            </p>
                            <p className="text-xs leading-relaxed text-text-secondary m-0">
                                {item.detail}
                            </p>
                        </article>
                    ))}
                </div>
            </div>
        </section>
    );
}

export default UseCasesSection;
