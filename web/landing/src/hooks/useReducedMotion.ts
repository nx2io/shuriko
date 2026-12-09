// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';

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
