// SPDX-License-Identifier: AGPL-3.0-only
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { useEffect, useState } from 'react';

let scrollTriggerRegistered = false;

export function ensureScrollTrigger() {
    if (typeof window !== 'undefined' && !scrollTriggerRegistered) {
        gsap.registerPlugin(ScrollTrigger);
        scrollTriggerRegistered = true;
    }
}

export function useReducedMotionSafe(): boolean {
    const [reduced, setReduced] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return;
        const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
        setReduced(mql.matches);
        const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
        mql.addEventListener('change', onChange);
        return () => mql.removeEventListener('change', onChange);
    }, []);

    return reduced;
}

export function useLenisGsap(reducedMotion: boolean) {
    useEffect(() => {
        if (typeof window === 'undefined' || reducedMotion) return;

        ensureScrollTrigger();

        const lenis = new Lenis({
            lerp: 0.095,
            smoothWheel: true,
            syncTouch: false,
        });

        const onScroll = () => ScrollTrigger.update();
        lenis.on('scroll', onScroll);

        const tickerCallback = (time: number) => {
            lenis.raf(time * 1000);
        };
        gsap.ticker.add(tickerCallback);
        gsap.ticker.lagSmoothing(0);

        // Anime.js-inspired smooth scroll-in reveals & top progress hairline
        const ctx = gsap.context(() => {
            const progressBar = document.querySelector<HTMLElement>('[data-scroll-progress]');
            if (progressBar) {
                gsap.to(progressBar, {
                    scaleX: 1,
                    ease: 'none',
                    scrollTrigger: {
                        trigger: document.documentElement,
                        start: 'top top',
                        end: 'bottom bottom',
                        scrub: true,
                    },
                });
            }

            const revealSections = gsap.utils.toArray<HTMLElement>(
                'main > section:not(#top):not(#features):not([data-scroll-pinned]), footer',
            );
            for (const section of revealSections) {
                gsap.fromTo(
                    section,
                    { y: 16, opacity: 0.01 },
                    {
                        y: 0,
                        opacity: 1,
                        duration: 0.5,
                        ease: 'power3.out',
                        clearProps: 'transform,opacity',
                        scrollTrigger: {
                            trigger: section,
                            start: 'top 88%',
                            once: true,
                        },
                    },
                );
            }
        });

        let disposed = false;
        const refreshFrame = window.requestAnimationFrame(() => {
            if (!disposed) ScrollTrigger.refresh();
        });

        document.fonts?.ready?.then(() => {
            if (!disposed) ScrollTrigger.refresh();
        });

        const onAnchorClick = (event: MouseEvent) => {
            const target = (event.target as HTMLElement | null)?.closest('a[href^="#"]');
            if (!target) return;
            const href = target.getAttribute('href');
            if (!href || href === '#') return;
            const dest = document.querySelector<HTMLElement>(href);
            if (!dest) return;
            event.preventDefault();
            window.history.pushState(null, '', href);
            window.dispatchEvent(new HashChangeEvent('hashchange'));
            if (dest.hasAttribute('tabindex')) {
                dest.focus({ preventScroll: true });
            }
            ScrollTrigger.refresh();
            lenis.scrollTo(dest, { offset: dest.id === 'main-content' ? 0 : -56, duration: 0.9 });
        };

        document.addEventListener('click', onAnchorClick);

        return () => {
            disposed = true;
            window.cancelAnimationFrame(refreshFrame);
            document.removeEventListener('click', onAnchorClick);
            ctx.revert();
            gsap.ticker.remove(tickerCallback);
            lenis.off('scroll', onScroll);
            lenis.destroy();
        };
    }, [reducedMotion]);
}
