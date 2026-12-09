// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import gsap from 'gsap';
import { ArrowDown, ArrowRight, Check, ShieldCheck } from 'lucide-react';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { CLIENT_PLATFORMS, detectClientPlatform } from '../data/landingData.ts';
import { ensureScrollTrigger } from '../hooks/useLenisGsap.ts';

interface HeroShowcaseProps {
    theme: 'dark' | 'light';
    reducedMotion: boolean;
}

const HEADLINE_WORDS = [
    { text: 'Privacy', tone: 'primary' },
    { text: 'that', tone: 'primary' },
    { text: 'doesn’t', tone: 'primary' },
    { text: 'ask', tone: 'primary' },
    { text: 'for', tone: 'primary' },
    { text: 'trust.', tone: 'crimson' },
] as const;

const HERO_GUARANTEES = [
    '2 GB/mo Free Forever',
    'No Ads or Trackers',
    'No Email Needed to Start',
    'Android, iOS, Mac, Win & Linux',
];

export function HeroShowcase({ theme, reducedMotion }: HeroShowcaseProps) {
    const [detectedPlatformName, setDetectedPlatformName] = useState<string | null>(null);
    const sectionRef = useRef<HTMLElement | null>(null);
    const targetPosRef = useRef({ x: 0, y: 0 });
    const currentPosRef = useRef({ x: 0, y: 0 });
    const initializedPosRef = useRef(false);
    const rafRef = useRef<number | null>(null);

    useEffect(() => {
        const root = sectionRef.current;
        if (!root || reducedMotion) return;

        ensureScrollTrigger();

        const ctx = gsap.context(() => {
            const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

            tl.fromTo(
                '[data-hero-eyebrow]',
                { y: 12, opacity: 0 },
                { y: 0, opacity: 1, duration: 0.45 },
            )
                .fromTo(
                    '[data-hero-word]',
                    { yPercent: 105, opacity: 0 },
                    {
                        yPercent: 0,
                        opacity: 1,
                        duration: 0.65,
                        stagger: 0.055,
                        clearProps: 'transform',
                    },
                    '-=0.25',
                )
                .fromTo(
                    '[data-hero-fade]',
                    { y: 16, opacity: 0 },
                    {
                        y: 0,
                        opacity: 1,
                        duration: 0.5,
                        stagger: 0.08,
                        clearProps: 'transform',
                    },
                    '-=0.32',
                );

            // Subtle anime.js-inspired scroll-scrubbed lift on exit
            gsap.to('[data-hero-content]', {
                y: -36,
                opacity: 0.55,
                ease: 'none',
                scrollTrigger: {
                    trigger: root,
                    start: 'top top',
                    end: 'bottom top',
                    scrub: true,
                },
            });
        }, root);

        return () => ctx.revert();
    }, [reducedMotion]);

    useEffect(() => {
        const detectedId = detectClientPlatform();
        if (!detectedId) return;
        const match = CLIENT_PLATFORMS.find((p) => p.id === detectedId);
        if (match) {
            setDetectedPlatformName(match.name);
        }
    }, []);

    useEffect(() => {
        return () => {
            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
            }
        };
    }, []);

    const tickCursor = () => {
        const root = sectionRef.current;
        if (!root) {
            rafRef.current = null;
            return;
        }

        const dx = targetPosRef.current.x - currentPosRef.current.x;
        const dy = targetPosRef.current.y - currentPosRef.current.y;

        currentPosRef.current.x += dx * 0.14;
        currentPosRef.current.y += dy * 0.14;

        root.style.setProperty('--cursor-x', `${currentPosRef.current.x.toFixed(1)}px`);
        root.style.setProperty('--cursor-y', `${currentPosRef.current.y.toFixed(1)}px`);

        if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) {
            rafRef.current = requestAnimationFrame(tickCursor);
        } else {
            currentPosRef.current.x = targetPosRef.current.x;
            currentPosRef.current.y = targetPosRef.current.y;
            root.style.setProperty('--cursor-x', `${currentPosRef.current.x.toFixed(1)}px`);
            root.style.setProperty('--cursor-y', `${currentPosRef.current.y.toFixed(1)}px`);
            rafRef.current = null;
        }
    };

    const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
        if (reducedMotion || event.pointerType !== 'mouse') return;
        const root = sectionRef.current;
        if (!root) return;

        const rect = root.getBoundingClientRect();
        const nextX = event.clientX - rect.left;
        const nextY = event.clientY - rect.top;

        targetPosRef.current.x = nextX;
        targetPosRef.current.y = nextY;

        if (!initializedPosRef.current) {
            initializedPosRef.current = true;
            currentPosRef.current.x = nextX;
            currentPosRef.current.y = nextY;
            root.style.setProperty('--cursor-x', `${nextX.toFixed(1)}px`);
            root.style.setProperty('--cursor-y', `${nextY.toFixed(1)}px`);
        }

        if (root.dataset.cursorActive !== 'true') {
            root.dataset.cursorActive = 'true';
        }

        if (rafRef.current === null) {
            rafRef.current = requestAnimationFrame(tickCursor);
        }
    };

    const handlePointerLeave = () => {
        const root = sectionRef.current;
        if (root) {
            root.dataset.cursorActive = 'false';
        }
        initializedPosRef.current = false;
    };

    return (
        <section
            id="top"
            ref={sectionRef}
            data-theme-mode={theme}
            data-cursor-active="false"
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            className="hero-spotlight relative overflow-hidden min-h-screen sm:min-h-[100svh] flex flex-col items-center justify-center pt-20 pb-20 sm:pt-24 sm:pb-24"
        >
            {/* Interactive Mouse-Cursor Background Layers (pure CSS, zero canvas/img) */}
            <div aria-hidden="true" className="hero-cursor-layer hero-cursor-glow" />
            <div aria-hidden="true" className="hero-cursor-layer hero-cursor-grid" />

            <div
                data-hero-content
                className="relative z-10 max-w-195 mx-auto px-4 sm:px-8 flex flex-col items-center text-center gap-5"
            >
                <div
                    data-hero-eyebrow
                    className="badge-pill rounded-full bg-surface border border-border font-mono font-medium tracking-wider uppercase text-text-secondary"
                >
                    <span
                        className="w-1.5 h-1.5 rounded-full bg-emerald shrink-0"
                        aria-hidden="true"
                    />
                    <span>No-Logs VPN, WireGuard®, Free Forever</span>
                </div>

                <h1
                    aria-label="Privacy that doesn’t ask for trust."
                    className="font-display text-4xl sm:text-5xl lg:text-7xl font-bold leading-none tracking-[-0.03em] m-0"
                >
                    <span aria-hidden="true" className="inline">
                        {HEADLINE_WORDS.map((word) => (
                            <span
                                key={word.text}
                                className="inline-block overflow-hidden align-bottom mx-[0.11em] py-0.5"
                            >
                                <span
                                    data-hero-word
                                    className={`inline-block ${
                                        word.tone === 'crimson'
                                            ? 'text-crimson'
                                            : 'text-text-primary'
                                    }`}
                                >
                                    {word.text}
                                </span>
                            </span>
                        ))}
                    </span>
                </h1>

                <p
                    data-hero-fade
                    className="text-base sm:text-[17px] leading-[1.6] text-text-secondary max-w-[54ch] m-0"
                >
                    Fast WireGuard® encryption with unlinkable blind-token privacy that
                    mathematically prevents us from tying your account to your browsing. Start with
                    an ad-free 2&nbsp;GB/month Free plan, no credit card or email required.
                </p>

                <div
                    data-hero-fade
                    className="flex flex-wrap items-center justify-center gap-3 pt-1"
                >
                    <a
                        href="#download"
                        className="btn-lg rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-display font-semibold tracking-wide no-underline transition-colors"
                    >
                        <span>
                            {detectedPlatformName
                                ? `Download Free for ${detectedPlatformName}`
                                : 'Download Shuriko Free'}
                        </span>
                        <ArrowRight size={15} />
                    </a>

                    <a
                        href="#privacy"
                        className="btn-lg rounded-inner bg-surface hover:bg-surface-high border border-border text-text-primary font-display font-semibold no-underline transition-colors"
                    >
                        <ShieldCheck size={15} className="text-crimson" />
                        <span>How Blind Privacy Works</span>
                    </a>
                </div>

                <ul
                    data-hero-fade
                    className="m-0 pt-3 p-0 list-none flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-text-secondary"
                    aria-label="Key Shuriko guarantees"
                >
                    {HERO_GUARANTEES.map((item) => (
                        <li key={item} className="inline-flex items-center gap-1.5">
                            <Check size={13} className="text-emerald shrink-0" />
                            <span>{item}</span>
                        </li>
                    ))}
                </ul>
            </div>

            {/* Bottom Scroll Cue anchored cleanly inside the full-height hero */}
            <a
                href="#privacy"
                data-hero-fade
                aria-label="Scroll to see how Shuriko works"
                className="relative z-10 mt-10 sm:mt-0 sm:absolute sm:bottom-8 sm:left-1/2 sm:-translate-x-1/2 inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest text-text-muted hover:text-text-primary no-underline transition-colors"
            >
                <span>Scroll to explore</span>
                <ArrowDown size={12} className="text-crimson" />
            </a>
        </section>
    );
}

export default HeroShowcase;
