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
            lenis.scrollTo(dest, { offset: -72, duration: 1.05 });
        };

        document.addEventListener('click', onAnchorClick);

        return () => {
            document.removeEventListener('click', onAnchorClick);
            gsap.ticker.remove(tickerCallback);
            lenis.off('scroll', onScroll);
            lenis.destroy();
        };
    }, [reducedMotion]);
}
