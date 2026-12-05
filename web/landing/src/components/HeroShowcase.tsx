// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { motion } from 'framer-motion';
import gsap from 'gsap';
import { ArrowRight, KeyRound, ShieldCheck } from 'lucide-react';
import { Component, lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { ensureScrollTrigger } from '../hooks/useLenisGsap.ts';
import DeviceMockupPicture from './DeviceMockupPicture.tsx';
import MagneticButton from './MagneticButton.tsx';

const LazyRelayGlobe3D = lazy(() => import('./RelayGlobe3D.tsx'));

interface HeroShowcaseProps {
    theme: 'dark' | 'light';
    reducedMotion: boolean;
}

const HEADLINE_WORDS = [
    { text: 'Privacy', accent: false },
    { text: 'that', accent: false },
    { text: 'doesn’t', accent: false },
    { text: 'ask', accent: false },
    { text: 'for', accent: false },
    { text: 'trust.', accent: true },
];

function GlobeStaticFallback() {
    return (
        <div className="w-full h-full flex items-center justify-center opacity-55">
            <DeviceMockupPicture
                name="globe-fallback"
                alt=""
                width={640}
                height={640}
                className="w-full h-full object-contain rounded-full select-none pointer-events-none"
            />
        </div>
    );
}

class GlobeErrorBoundary extends Component<
    { fallback: ReactNode; children: ReactNode },
    { hasError: boolean }
> {
    constructor(props: { fallback: ReactNode; children: ReactNode }) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    override render() {
        if (this.state.hasError) return this.props.fallback;
        return this.props.children;
    }
}

export function HeroShowcase({ theme, reducedMotion }: HeroShowcaseProps) {
    const sectionRef = useRef<HTMLElement | null>(null);
    const [canRenderWebGL, setCanRenderWebGL] = useState(false);

    useEffect(() => {
        if (reducedMotion) {
            setCanRenderWebGL(false);
            return;
        }
        try {
            const canvas = document.createElement('canvas');
            const ok = Boolean(
                window.WebGLRenderingContext &&
                    (canvas.getContext('webgl2') || canvas.getContext('webgl')),
            );
            setCanRenderWebGL(ok);
        } catch {
            setCanRenderWebGL(false);
        }
    }, [reducedMotion]);

    useEffect(() => {
        const root = sectionRef.current;
        if (!root || reducedMotion) return;

        ensureScrollTrigger();

        const ctx = gsap.context(() => {
            gsap.fromTo(
                '[data-hero-word]',
                { yPercent: 112, opacity: 0 },
                {
                    yPercent: 0,
                    opacity: 1,
                    duration: 0.72,
                    stagger: 0.065,
                    ease: 'power3.out',
                },
            );

            gsap.to('[data-hero-phone]', {
                yPercent: -9,
                ease: 'none',
                scrollTrigger: {
                    trigger: root,
                    start: 'top top',
                    end: 'bottom top',
                    scrub: true,
                },
            });

            gsap.to('[data-chip-fast]', {
                yPercent: -42,
                ease: 'none',
                scrollTrigger: {
                    trigger: root,
                    start: 'top top',
                    end: 'bottom top',
                    scrub: true,
                },
            });

            gsap.to('[data-chip-mid]', {
                yPercent: -24,
                ease: 'none',
                scrollTrigger: {
                    trigger: root,
                    start: 'top top',
                    end: 'bottom top',
                    scrub: true,
                },
            });

            gsap.to('[data-chip-slow]', {
                yPercent: 22,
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

    return (
        <section
            id="top"
            ref={sectionRef}
            className="bg-asanoha hero-spotlight relative overflow-x-clip pt-28 sm:pt-32 lg:pt-36 pb-20 sm:pb-28"
        >
            <div className="relative z-10 max-w-[1280px] mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-12 lg:gap-10 items-center">
                {/* Left Editorial Column */}
                <div className="flex flex-col items-start text-left gap-6">
                    <motion.div
                        initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, ease: 'easeOut' }}
                        className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xs bg-surface/90 border border-border font-mono text-[11px] font-medium tracking-wider uppercase text-text-secondary"
                    >
                        <span className="w-1.5 h-1.5 rounded-full bg-crimson" />
                        <span>IETF RFC 9474 · WireGuard® · AGPL-3.0</span>
                    </motion.div>

                    <h1
                        aria-label="Privacy that doesn’t ask for trust."
                        className="font-display text-4xl sm:text-6xl lg:text-[68px] font-bold leading-[1.03] tracking-[-0.03em] text-text-primary m-0"
                    >
                        <span aria-hidden="true" className="inline">
                            {HEADLINE_WORDS.map((word) => (
                                <span
                                    key={word.text}
                                    className="inline-block overflow-hidden align-bottom mr-[0.24em] pb-1"
                                >
                                    <span
                                        data-hero-word
                                        className={`inline-block will-change-transform ${
                                            word.accent ? 'text-crimson' : ''
                                        }`}
                                    >
                                        {word.text}
                                    </span>
                                </span>
                            ))}
                        </span>
                    </h1>

                    <motion.p
                        initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.48, delay: 0.14, ease: 'easeOut' }}
                        className="text-base sm:text-lg leading-relaxed text-text-secondary max-w-[54ch] m-0"
                    >
                        Shuriko VPN mathematically separates your account billing from your
                        WireGuard® exit relay using partially blind RSA signatures. Start with
                        2&nbsp;GB/month completely ad-free—or unlock all 10 RAM-only regions.
                    </motion.p>

                    <motion.div
                        initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.48, delay: 0.22, ease: 'easeOut' }}
                        className="flex flex-wrap items-center gap-3.5 pt-1"
                    >
                        <MagneticButton
                            href="#platforms"
                            reducedMotion={reducedMotion}
                            className="inline-flex items-center gap-2 px-6 py-3.5 rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-display text-sm font-semibold tracking-wide no-underline transition-colors shadow-[0_12px_32px_rgba(212,56,42,0.3)]"
                        >
                            <span>Download Shuriko Free</span>
                            <ArrowRight size={16} />
                        </MagneticButton>

                        <MagneticButton
                            href="#breakthrough"
                            reducedMotion={reducedMotion}
                            strength={0.2}
                            className="inline-flex items-center gap-2 px-5 py-3.5 rounded-inner bg-surface hover:bg-surface-high border border-border text-text-primary font-display text-sm font-semibold no-underline transition-colors"
                        >
                            <KeyRound size={15} className="text-crimson" />
                            <span>Trace Blind Token</span>
                        </MagneticButton>
                    </motion.div>

                    <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-xs text-text-muted">
                        <span>Android</span>
                        <span aria-hidden="true">·</span>
                        <span>iOS</span>
                        <span aria-hidden="true">·</span>
                        <span>macOS</span>
                        <span aria-hidden="true">·</span>
                        <span>Linux</span>
                        <span aria-hidden="true">·</span>
                        <span>Windows</span>
                    </div>
                </div>

                {/* Right Stage: Lazy 3D Relay Globe + Real Client Phone Mockup + Parallax Status Chips */}
                <div className="relative flex items-center justify-center min-h-[460px] sm:min-h-[560px]">
                    {/* Ambient 3D Relay Globe (lazy-loaded with static fallback) */}
                    <div
                        className="absolute inset-0 m-auto w-[310px] h-[310px] sm:w-[440px] sm:h-[440px] pointer-events-none opacity-80"
                        aria-hidden="true"
                    >
                        {canRenderWebGL ? (
                            <GlobeErrorBoundary fallback={<GlobeStaticFallback />}>
                                <Suspense fallback={<GlobeStaticFallback />}>
                                    <LazyRelayGlobe3D theme={theme} />
                                </Suspense>
                            </GlobeErrorBoundary>
                        ) : (
                            <GlobeStaticFallback />
                        )}
                    </div>

                    {/* Shu-iro vermilion glow behind real device mockup */}
                    <div
                        className="absolute w-[240px] h-[380px] rounded-full bg-crimson/25 blur-3xl pointer-events-none"
                        aria-hidden="true"
                    />

                    {/* Real Android HomeScreen Device Mockup */}
                    <div
                        data-hero-phone
                        className="relative z-10 w-[236px] sm:w-[272px] mockup-shadow will-change-transform"
                    >
                        <DeviceMockupPicture
                            name="screen-home"
                            alt="Shuriko VPN Android app showing Stealth Active Ensō dial connected to Switzerland ch-zrh-01"
                            priority
                        />
                    </div>

                    {/* Floating Status Chip 1 (Fast Parallax) */}
                    <div
                        data-chip-fast
                        className="hidden sm:flex items-center gap-2.5 px-3.5 py-2 rounded-card navbar-glass border border-border shadow-[var(--shadow-elevated)] absolute z-20 left-0 lg:-left-4 top-12 will-change-transform"
                    >
                        <img
                            src="/icons/flags/ch.svg"
                            alt=""
                            width="20"
                            height="20"
                            className="rounded-[4px] shrink-0"
                        />
                        <div>
                            <div className="font-display text-xs font-bold text-text-primary">
                                Zurich · ch-zrh-01
                            </div>
                            <div className="font-mono text-[10px] text-emerald">
                                ● 24 ms · RAM-Only
                            </div>
                        </div>
                    </div>

                    {/* Floating Status Chip 2 (Medium Parallax) */}
                    <div
                        data-chip-mid
                        className="hidden sm:flex items-center gap-2 px-3.5 py-2 rounded-card navbar-glass border border-border shadow-[var(--shadow-elevated)] absolute z-20 right-0 lg:-right-2 top-24 will-change-transform"
                    >
                        <KeyRound size={14} className="text-crimson shrink-0" />
                        <span className="font-mono text-[11px] font-medium text-text-primary">
                            RSAPBSSA-SHA384-PSS
                        </span>
                    </div>

                    {/* Floating Status Chip 3 (Reverse/Slow Parallax) */}
                    <div
                        data-chip-slow
                        className="hidden sm:flex items-center gap-2 px-3.5 py-2 rounded-card navbar-glass border border-border shadow-[var(--shadow-elevated)] absolute z-20 left-2 lg:-left-2 bottom-12 will-change-transform"
                    >
                        <ShieldCheck size={15} className="text-emerald shrink-0" />
                        <span className="font-mono text-[11px] text-text-primary">
                            2 GB/mo Free · 0 Ad SDKs
                        </span>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default HeroShowcase;
