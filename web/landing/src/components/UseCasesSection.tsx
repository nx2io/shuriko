// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { motion } from 'framer-motion';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
    ArrowLeft,
    ArrowRight,
    Code2,
    type LucideIcon,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    Wifi,
} from 'lucide-react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { USE_CASES } from '../data/landingData.ts';
import { ensureScrollTrigger } from '../hooks/useLenisGsap.ts';

interface UseCasesSectionProps {
    reducedMotion: boolean;
}

const USE_CASE_ICONS: Record<string, LucideIcon> = {
    wifi: Wifi,
    daily: Sparkles,
    split: SlidersHorizontal,
    open: Code2,
};

export function UseCasesSection({ reducedMotion }: UseCasesSectionProps) {
    const [activeIndex, setActiveIndex] = useState(0);
    const [isPinnedMode, setIsPinnedMode] = useState(false);

    const sectionRef = useRef<HTMLElement | null>(null);
    const viewportRef = useRef<HTMLDivElement | null>(null);
    const trackRef = useRef<HTMLDivElement | null>(null);
    const progressBarRef = useRef<HTMLDivElement | null>(null);
    const cardRefs = useRef<(HTMLElement | null)[]>([]);
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const scrollTriggerRef = useRef<ScrollTrigger | null>(null);
    const activeIndexRef = useRef(0);

    const total = USE_CASES.length;
    const activeCase = USE_CASES[activeIndex] ?? USE_CASES[0];

    // Desktop (>=1024px & motion allowed): GSAP ScrollTrigger pinned horizontal scroll.
    // Mobile / Tablet / Reduced motion: native horizontal snap-scroll carousel.
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const desktopQuery = window.matchMedia('(min-width: 1024px)');

        let ctx: gsap.Context | null = null;
        let refreshRaf = 0;

        const teardown = () => {
            if (refreshRaf) window.cancelAnimationFrame(refreshRaf);
            scrollTriggerRef.current = null;
            ctx?.revert();
            ctx = null;
        };

        const setup = () => {
            teardown();
            const section = sectionRef.current;
            const viewport = viewportRef.current;
            const track = trackRef.current;
            if (!section || !viewport || !track) return;

            const enablePinned = desktopQuery.matches && !reducedMotion;
            setIsPinnedMode(enablePinned);

            if (!enablePinned) {
                if (progressBarRef.current) {
                    const initialScale = (activeIndexRef.current + 1) / Math.max(1, total);
                    progressBarRef.current.style.transform = `scaleX(${initialScale})`;
                }
                return;
            }

            // Reset native horizontal scroll before GSAP takes over transform
            viewport.scrollLeft = 0;
            ensureScrollTrigger();

            ctx = gsap.context(() => {
                const getMaxTravel = () => Math.max(0, track.scrollWidth - viewport.clientWidth);

                const tween = gsap.to(track, {
                    x: () => -getMaxTravel(),
                    ease: 'none',
                    scrollTrigger: {
                        trigger: section,
                        pin: true,
                        pinSpacing: true,
                        scrub: 0.65,
                        anticipatePin: 1,
                        invalidateOnRefresh: true,
                        start: 'top top+=56',
                        end: () => `+=${Math.max(getMaxTravel(), 420)}`,
                        onUpdate: (self) => {
                            if (progressBarRef.current) {
                                const minBar = 1 / Math.max(1, total);
                                const scaled = minBar + self.progress * (1 - minBar);
                                progressBarRef.current.style.transform = `scaleX(${scaled})`;
                            }
                            const nextIdx = Math.min(
                                total - 1,
                                Math.max(0, Math.round(self.progress * (total - 1))),
                            );
                            if (nextIdx !== activeIndexRef.current) {
                                activeIndexRef.current = nextIdx;
                                setActiveIndex(nextIdx);
                            }
                        },
                    },
                });

                scrollTriggerRef.current = tween.scrollTrigger ?? null;
            }, sectionRef);

            refreshRaf = window.requestAnimationFrame(() => {
                ScrollTrigger.refresh();
            });
        };

        setup();
        desktopQuery.addEventListener('change', setup);
        return () => {
            desktopQuery.removeEventListener('change', setup);
            teardown();
        };
    }, [reducedMotion, total]);

    // Sync active card and progress bar during native horizontal scroll (mobile / reduced motion)
    useEffect(() => {
        if (isPinnedMode) return;
        const viewport = viewportRef.current;
        if (!viewport) return;

        let rafId = 0;
        const syncFromScroll = () => {
            rafId = 0;
            const maxScroll = Math.max(1, viewport.scrollWidth - viewport.clientWidth);
            const ratio = Math.min(1, Math.max(0, viewport.scrollLeft / maxScroll));

            if (progressBarRef.current) {
                const minBar = 1 / Math.max(1, total);
                const scaled = minBar + ratio * (1 - minBar);
                progressBarRef.current.style.transform = `scaleX(${scaled})`;
            }

            const nextIdx = Math.min(
                total - 1,
                Math.max(0, Math.round(ratio * (total - 1))),
            );
            if (nextIdx !== activeIndexRef.current) {
                activeIndexRef.current = nextIdx;
                setActiveIndex(nextIdx);
            }
        };

        const onScroll = () => {
            if (rafId) return;
            rafId = window.requestAnimationFrame(syncFromScroll);
        };

        viewport.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            viewport.removeEventListener('scroll', onScroll);
            if (rafId) window.cancelAnimationFrame(rafId);
        };
    }, [isPinnedMode, total]);

    const jumpToCard = (idx: number) => {
        const clamped = Math.min(total - 1, Math.max(0, idx));
        activeIndexRef.current = clamped;
        setActiveIndex(clamped);

        const st = scrollTriggerRef.current;
        if (isPinnedMode && st) {
            const progress = total > 1 ? clamped / (total - 1) : 0;
            const targetY = st.start + (st.end - st.start) * progress;
            window.scrollTo({
                top: targetY,
                behavior: reducedMotion ? 'auto' : 'smooth',
            });
            return;
        }

        const viewport = viewportRef.current;
        const card = cardRefs.current[clamped];
        if (!viewport || !card) return;
        const targetLeft =
            card.offsetLeft - Math.max(0, (viewport.clientWidth - card.offsetWidth) / 2);
        viewport.scrollTo({
            left: Math.max(0, targetLeft),
            behavior: reducedMotion ? 'auto' : 'smooth',
        });
    };

    const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        let nextIdx: number | null = null;
        if (event.key === 'ArrowRight') {
            nextIdx = (activeIndex + 1) % total;
        } else if (event.key === 'ArrowLeft') {
            nextIdx = (activeIndex - 1 + total) % total;
        } else if (event.key === 'Home') {
            nextIdx = 0;
        } else if (event.key === 'End') {
            nextIdx = total - 1;
        }
        if (nextIdx === null) return;
        event.preventDefault();
        jumpToCard(nextIdx);
        tabRefs.current[nextIdx]?.focus();
    };

    return (
        <section
            ref={sectionRef}
            data-scroll-pinned="true"
            className="bg-canvas border-b border-border-subtle py-14 sm:py-16 lg:py-12 lg:min-h-[calc(100svh-56px)] flex flex-col justify-center overflow-x-clip"
        >
            <div className="w-full flex flex-col gap-8 sm:gap-10">
                {/* Section Header + Quick-Jump Pills & Prev/Next Controls */}
                <div className="max-w-[1280px] w-full mx-auto px-4 sm:px-8 flex flex-col gap-6">
                    <div className="flex flex-wrap items-end justify-between gap-6">
                        <div className="max-w-[56ch] flex flex-col gap-3">
                            <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson-text">
                                EVERYDAY PRIVACY · BUILT FOR REAL LIFE
                            </span>
                            <h2 className="font-display text-2xl sm:text-4xl font-bold leading-[1.1] tracking-tight text-text-primary m-0">
                                Fast Protection Wherever You Connect
                            </h2>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                            {/* Quick-Jump Persona Pills */}
                            <div
                                className="segmented-track relative isolate flex-wrap rounded-inner bg-band border border-border"
                                role="tablist"
                                aria-label="Everyday VPN workflows"
                                onKeyDown={handleTabKeyDown}
                            >
                                {USE_CASES.map((item, idx) => {
                                    const isActive = idx === activeIndex;
                                    return (
                                        <button
                                            key={item.id}
                                            ref={(el) => {
                                                tabRefs.current[idx] = el;
                                            }}
                                            type="button"
                                            role="tab"
                                            id={`usecase-tab-${item.id}`}
                                            aria-selected={isActive}
                                            aria-controls={`usecase-card-${item.id}`}
                                            tabIndex={isActive ? 0 : -1}
                                            onClick={() => jumpToCard(idx)}
                                            className={`relative btn-tab rounded-xs font-display text-xs font-semibold border-0 cursor-pointer transition-colors ${
                                                isActive
                                                    ? 'text-[#fcfbf7]'
                                                    : 'bg-transparent text-text-secondary hover:text-text-primary'
                                            }`}
                                        >
                                            {isActive && (
                                                <motion.span
                                                    layoutId="usecase-active-pill"
                                                    transition={
                                                        reducedMotion
                                                            ? { duration: 0 }
                                                            : {
                                                                  type: 'spring',
                                                                  duration: 0.34,
                                                                  bounce: 0,
                                                              }
                                                    }
                                                    className="absolute inset-0 z-0 rounded-xs bg-crimson"
                                                />
                                            )}
                                            <span className="relative z-10">{item.persona}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Prev / Next Horizontal Controls */}
                            <div className="inline-flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => jumpToCard(activeIndex - 1)}
                                    disabled={activeIndex === 0}
                                    aria-label="Previous use case"
                                    className="btn-icon rounded-inner bg-surface hover:bg-surface-high border border-border text-text-primary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    <ArrowLeft size={15} aria-hidden="true" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => jumpToCard(activeIndex + 1)}
                                    disabled={activeIndex === total - 1}
                                    aria-label="Next use case"
                                    className="btn-icon rounded-inner bg-surface hover:bg-surface-high border border-border text-text-primary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    <ArrowRight size={15} aria-hidden="true" />
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Horizontal Scroll Progress Bar + Live Counter */}
                    <div className="flex items-center gap-4">
                        <div className="seal-rail-track flex-1 h-[2px] rounded-full">
                            <div
                                ref={progressBarRef}
                                style={{ transform: `scaleX(${1 / Math.max(1, total)})` }}
                                className="seal-rail-fill h-full w-full origin-left"
                            />
                        </div>
                        <span className="font-mono text-xs font-semibold text-text-muted tabular-nums shrink-0">
                            {activeCase.number} / 0{total}
                        </span>
                    </div>
                </div>

                {/* Full-Bleed Horizontal Scroll Track */}
                <div
                    ref={viewportRef}
                    aria-label="Everyday VPN use cases horizontal showcase"
                    className={
                        isPinnedMode
                            ? 'w-full overflow-hidden'
                            : 'w-full overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar'
                    }
                >
                    <div
                        ref={trackRef}
                        className="flex items-stretch gap-5 sm:gap-6 w-max px-4 sm:px-[max(2rem,calc((100%_-_1280px)_/_2_+_2rem))] py-1"
                    >
                        {USE_CASES.map((item, idx) => {
                            const isActive = idx === activeIndex;
                            const CardIcon = USE_CASE_ICONS[item.id] ?? ShieldCheck;
                            return (
                                <article
                                    key={item.id}
                                    ref={(el) => {
                                        cardRefs.current[idx] = el;
                                    }}
                                    id={`usecase-card-${item.id}`}
                                    role="tabpanel"
                                    aria-labelledby={`usecase-tab-${item.id}`}
                                    data-active={isActive ? 'true' : 'false'}
                                    onClick={() => {
                                        if (!isActive) jumpToCard(idx);
                                    }}
                                    className={`w-[86vw] sm:w-[74vw] lg:w-[min(56vw,680px)] shrink-0 snap-center rounded-section bg-surface border p-6 sm:p-8 flex flex-col justify-between gap-6 transition-[border-color,opacity] duration-300 ease-[var(--ease-out)] ${
                                        isActive
                                            ? 'border-crimson/55 opacity-100'
                                            : reducedMotion
                                              ? 'border-border opacity-100 cursor-pointer'
                                              : 'border-border opacity-60 hover:opacity-90 cursor-pointer'
                                    }`}
                                >
                                    <div className="flex flex-col gap-5">
                                        {/* Top Row: Step + Persona + Protection Pill */}
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <div className="inline-flex items-center gap-2.5">
                                                <span
                                                    data-active={isActive ? 'true' : 'false'}
                                                    className="step-badge"
                                                >
                                                    {item.number}
                                                </span>
                                                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-crimson-text">
                                                    <CardIcon
                                                        size={13}
                                                        className="shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                    <span>{item.persona}</span>
                                                </span>
                                            </div>

                                            <span className="badge-pill rounded-xs bg-emerald-container text-emerald font-mono text-xs font-bold">
                                                <ShieldCheck
                                                    size={12}
                                                    className="shrink-0"
                                                    aria-hidden="true"
                                                />
                                                <span>{item.highlightValue}</span>
                                            </span>
                                        </div>

                                        {/* Main Narrative */}
                                        <div className="flex flex-col gap-3">
                                            <h3 className="font-display text-2xl sm:text-3xl font-bold leading-tight tracking-tight text-text-primary m-0">
                                                {item.title}
                                            </h3>
                                            <p className="font-display text-base sm:text-lg font-medium leading-snug text-text-primary/90 m-0 max-w-[46ch]">
                                                {item.summary}
                                            </p>
                                            <p className="text-sm sm:text-base leading-relaxed text-text-secondary m-0 max-w-[54ch]">
                                                {item.detail}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Bottom Metric Tiles */}
                                    <div className="pt-5 border-t border-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                        <div className="p-4 rounded-card bg-band border border-border-subtle flex flex-col justify-center gap-1">
                                            <span className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
                                                {item.metricLabel}
                                            </span>
                                            <span className="font-display text-2xl font-bold text-text-primary">
                                                {item.metric}
                                            </span>
                                        </div>
                                        <div className="p-4 rounded-card bg-band border border-border-subtle flex flex-col justify-center gap-1.5">
                                            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-emerald">
                                                <ShieldCheck size={12} aria-hidden="true" />
                                                <span>{item.highlightLabel}</span>
                                            </span>
                                            <span className="font-display text-sm sm:text-base font-bold text-text-primary">
                                                {item.highlightValue}
                                            </span>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
}

export default UseCasesSection;
