// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import gsap from 'gsap';
import { type ReactNode, useEffect, useRef } from 'react';

interface MagneticButtonProps {
    href: string;
    className?: string;
    reducedMotion?: boolean;
    strength?: number;
    children: ReactNode;
}

export function MagneticButton({
    href,
    className = '',
    reducedMotion = false,
    strength = 0.28,
    children,
}: MagneticButtonProps) {
    const anchorRef = useRef<HTMLAnchorElement | null>(null);

    useEffect(() => {
        const el = anchorRef.current;
        if (!el || reducedMotion) return;
        if (window.matchMedia('(pointer: coarse)').matches) return;

        const xTo = gsap.quickTo(el, 'x', { duration: 0.45, ease: 'power3.out' });
        const yTo = gsap.quickTo(el, 'y', { duration: 0.45, ease: 'power3.out' });

        const handleMove = (event: MouseEvent) => {
            const rect = el.getBoundingClientRect();
            const relX = event.clientX - (rect.left + rect.width / 2);
            const relY = event.clientY - (rect.top + rect.height / 2);
            xTo(relX * strength);
            yTo(relY * strength);
        };

        const handleLeave = () => {
            xTo(0);
            yTo(0);
        };

        el.addEventListener('mousemove', handleMove);
        el.addEventListener('mouseleave', handleLeave);

        return () => {
            el.removeEventListener('mousemove', handleMove);
            el.removeEventListener('mouseleave', handleLeave);
            gsap.set(el, { x: 0, y: 0 });
        };
    }, [reducedMotion, strength]);

    return (
        <a ref={anchorRef} href={href} className={`will-change-transform ${className}`}>
            {children}
        </a>
    );
}

export default MagneticButton;
