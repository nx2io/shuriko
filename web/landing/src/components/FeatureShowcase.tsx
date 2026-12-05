// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import gsap from 'gsap';
import { Ban, Check, Cpu, Lock, RotateCcw, ShieldAlert, Terminal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BOOT_GUARD_LINES } from '../data/landingData.ts';
import { ensureScrollTrigger } from '../hooks/useLenisGsap.ts';
import DeviceMockupPicture from './DeviceMockupPicture.tsx';

interface FeatureShowcaseProps {
    reducedMotion: boolean;
}

function BootGuardTerminal({ reducedMotion }: { reducedMotion: boolean }) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [visibleCount, setVisibleCount] = useState(reducedMotion ? BOOT_GUARD_LINES.length : 0);
    const [charCount, setCharCount] = useState(0);
    const [runKey, setRunKey] = useState(0);
    const hasStartedRef = useRef(false);

    useEffect(() => {
        if (reducedMotion) {
            setVisibleCount(BOOT_GUARD_LINES.length);
            setCharCount(999);
            return;
        }

        const el = containerRef.current;
        if (!el) return;

        if (runKey === 0) {
            const observer = new IntersectionObserver(
                (entries) => {
                    if (entries[0]?.isIntersecting && !hasStartedRef.current) {
                        hasStartedRef.current = true;
                        setRunKey(1);
                        observer.disconnect();
                    }
                },
                { threshold: 0.3 },
            );
            observer.observe(el);
            return () => observer.disconnect();
        }
    }, [reducedMotion, runKey]);

    useEffect(() => {
        if (reducedMotion || runKey === 0) return;

        let lineIdx = 0;
        let chIdx = 0;
        let timer: ReturnType<typeof setTimeout> | undefined;

        setVisibleCount(0);
        setCharCount(0);

        const step = () => {
            const line = BOOT_GUARD_LINES[lineIdx];
            if (!line) return;
            const fullLen = line.text.length;

            if (chIdx < fullLen) {
                chIdx += lineIdx === 0 ? 2 : 4;
                setVisibleCount(lineIdx + 1);
                setCharCount(Math.min(fullLen, chIdx));
                timer = setTimeout(step, 18);
            } else {
                lineIdx += 1;
                chIdx = 0;
                if (lineIdx < BOOT_GUARD_LINES.length) {
                    timer = setTimeout(step, 170);
                } else {
                    setVisibleCount(BOOT_GUARD_LINES.length);
                    setCharCount(999);
                }
            }
        };

        timer = setTimeout(step, 120);
        return () => {
            if (timer) clearTimeout(timer);
        };
    }, [runKey, reducedMotion]);

    const linesToRender =
        reducedMotion || runKey === 0 ? BOOT_GUARD_LINES : BOOT_GUARD_LINES.slice(0, visibleCount);

    return (
        <div
            ref={containerRef}
            className="rounded-section bg-canvas border border-border p-5 sm:p-6 shadow-[var(--shadow-elevated)] font-mono text-xs flex flex-col gap-3 min-h-[256px]"
        >
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle text-text-muted">
                <span className="inline-flex items-center gap-2">
                    <Terminal size={14} className="text-crimson" />
                    <span>backend/node-agent · boot guard</span>
                </span>
                <div className="flex items-center gap-2.5">
                    <span className="text-emerald text-[11px]">RAM-ONLY</span>
                    {!reducedMotion && (
                        <button
                            type="button"
                            onClick={() => {
                                hasStartedRef.current = true;
                                setRunKey((k) => k + 1);
                            }}
                            aria-label="Replay node-agent boot log"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-surface border border-border text-[10px] text-text-secondary hover:text-text-primary cursor-pointer"
                        >
                            <RotateCcw size={11} />
                            <span>Replay</span>
                        </button>
                    )}
                </div>
            </div>

            <div className="flex flex-col gap-2.5 leading-relaxed" aria-live="off">
                {linesToRender.map((line, idx) => {
                    const isTypingLine =
                        !reducedMotion && runKey > 0 && idx === visibleCount - 1 && charCount < 999;
                    const textSlice = isTypingLine ? line.text.slice(0, charCount) : line.text;
                    const toneClass =
                        line.tone === 'ok'
                            ? 'text-emerald'
                            : line.tone === 'cmd'
                              ? 'text-text-primary'
                              : line.tone === 'info'
                                ? 'text-text-secondary'
                                : 'text-text-muted';

                    return (
                        <div key={line.prefix + line.text} className={toneClass}>
                            <span className="text-crimson mr-2 select-none">{line.prefix}</span>
                            <span>{textSlice}</span>
                            {isTypingLine && (
                                <span className="inline-block w-1.5 h-3.5 bg-crimson ml-0.5 align-middle" />
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export function FeatureShowcase({ reducedMotion }: FeatureShowcaseProps) {
    const sectionRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        const root = sectionRef.current;
        if (!root || reducedMotion) return;

        ensureScrollTrigger();

        const ctx = gsap.context(() => {
            const leftTilts = gsap.utils.toArray<HTMLElement>('[data-mockup-tilt="left"]');
            for (const el of leftTilts) {
                gsap.fromTo(
                    el,
                    { yPercent: 8, rotateZ: -3 },
                    {
                        yPercent: -8,
                        rotateZ: 1.5,
                        ease: 'none',
                        scrollTrigger: {
                            trigger: el,
                            start: 'top bottom',
                            end: 'bottom top',
                            scrub: true,
                        },
                    },
                );
            }

            const rightTilts = gsap.utils.toArray<HTMLElement>('[data-mockup-tilt="right"]');
            for (const el of rightTilts) {
                gsap.fromTo(
                    el,
                    { yPercent: 8, rotateZ: 3 },
                    {
                        yPercent: -8,
                        rotateZ: -1.5,
                        ease: 'none',
                        scrollTrigger: {
                            trigger: el,
                            start: 'top bottom',
                            end: 'bottom top',
                            scrub: true,
                        },
                    },
                );
            }
        }, root);

        return () => ctx.revert();
    }, [reducedMotion]);

    return (
        <section
            id="features"
            ref={sectionRef}
            className="bg-band border-y border-border-subtle py-20 sm:py-28 overflow-x-clip"
        >
            <div className="max-w-[1280px] mx-auto px-5 sm:px-8 flex flex-col gap-24 sm:gap-32">
                {/* Story 1: Ad-Free Free Tier & Guest Mode */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">
                    <div className="flex flex-col gap-5">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                            01 · ZERO AD SDKs BY DEFAULT
                        </span>
                        <h2 className="font-display text-3xl sm:text-5xl font-bold leading-[1.06] tracking-tight text-text-primary m-0">
                            2 GB/month free. Guest mode in one tap.
                        </h2>
                        <p className="text-base leading-relaxed text-text-secondary m-0">
                            Free VPNs usually monetize with banner networks or telemetry SDKs.
                            Shuriko ships with{' '}
                            <code className="font-mono text-sm text-text-primary">
                                ADS_ENABLED=false
                            </code>
                            , keeps Crashlytics and Analytics off unless explicitly opted in, and
                            lets you connect as a Guest with zero email required.
                        </p>

                        <ul className="m-0 p-0 list-none flex flex-col gap-3 pt-2">
                            {[
                                '2 GB/month encrypted allowance resetting every UTC 1st',
                                'Guest quota bound via salted HMAC-SHA256—no email stored',
                                'Identical ChaCha20-Poly1305 WireGuard® tunnel as Pro',
                            ].map((item) => (
                                <li
                                    key={item}
                                    className="flex items-start gap-2.5 text-sm text-text-primary"
                                >
                                    <Check size={16} className="text-emerald shrink-0 mt-0.5" />
                                    <span>{item}</span>
                                </li>
                            ))}
                        </ul>
                    </div>

                    <div className="relative flex justify-center">
                        <div
                            className="absolute inset-8 rounded-full bg-crimson/15 blur-3xl pointer-events-none"
                            aria-hidden="true"
                        />
                        <div
                            data-mockup-tilt="left"
                            className="w-[236px] sm:w-[268px] relative mockup-shadow will-change-transform"
                        >
                            <DeviceMockupPicture
                                name="screen-auth"
                                alt="Shuriko VPN Guest Mode and blind-signature authentication screen"
                            />
                            <div className="hidden sm:flex items-center gap-2.5 px-3.5 py-2.5 rounded-card navbar-glass border border-border shadow-[var(--shadow-elevated)] absolute -left-12 bottom-16">
                                <Ban size={15} className="text-emerald shrink-0" />
                                <div className="text-left">
                                    <div className="font-display text-xs font-bold text-text-primary">
                                        Zero Ad SDKs
                                    </div>
                                    <div className="font-mono text-[10px] text-text-muted">
                                        ADS_ENABLED=false
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Story 2: Split Tunneling, Kill Switch & Local Unbound DNS */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">
                    <div className="order-2 lg:order-1 relative flex justify-center">
                        <div
                            className="absolute inset-8 rounded-full bg-emerald/12 blur-3xl pointer-events-none"
                            aria-hidden="true"
                        />
                        <div
                            data-mockup-tilt="right"
                            className="w-[236px] sm:w-[268px] relative mockup-shadow will-change-transform"
                        >
                            <DeviceMockupPicture
                                name="screen-settings"
                                alt="Shuriko VPN Kill Switch, local LAN access, DNS, and per-app split tunneling screen"
                            />
                            <div className="hidden sm:flex items-center gap-2.5 px-3.5 py-2.5 rounded-card navbar-glass border border-border shadow-[var(--shadow-elevated)] absolute -right-10 top-20">
                                <Lock size={15} className="text-crimson shrink-0" />
                                <div className="text-left">
                                    <div className="font-display text-xs font-bold text-text-primary">
                                        Unbound DNS
                                    </div>
                                    <div className="font-mono text-[10px] text-text-muted">
                                        logfile: &quot;&quot; · no syslog
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="order-1 lg:order-2 flex flex-col gap-5">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                            02 · TUNNEL &amp; DNS HYGIENE
                        </span>
                        <h2 className="font-display text-3xl sm:text-5xl font-bold leading-[1.06] tracking-tight text-text-primary m-0">
                            Per-app split routing &amp; local Unbound DNS.
                        </h2>
                        <p className="text-base leading-relaxed text-text-secondary m-0">
                            Every exit relay runs its own recursive Unbound resolver inside the
                            tunnel with logging disabled. On device, choose Include or Exclude
                            split-tunneling per app, keep LAN printers reachable or isolated, and
                            arm the TUN Kill Switch.
                        </p>

                        <div className="grid grid-cols-2 gap-3 pt-2">
                            <div className="p-4 rounded-card bg-surface border border-border-subtle">
                                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-muted">
                                    Cipher Suite
                                </div>
                                <div className="font-display text-base font-bold text-text-primary mt-1">
                                    ChaCha20-Poly1305
                                </div>
                            </div>
                            <div className="p-4 rounded-card bg-surface border border-border-subtle">
                                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-text-muted">
                                    Peer Garbage Sweep
                                </div>
                                <div className="font-display text-base font-bold text-text-primary mt-1">
                                    Every 30 Seconds
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Story 3: Node-Agent Boot Guard (Self-Typing Terminal) */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14 items-center">
                    <div className="flex flex-col gap-5">
                        <span className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-crimson">
                            03 · HARDENED EXIT ISOLATION
                        </span>
                        <h2 className="font-display text-3xl sm:text-5xl font-bold leading-[1.06] tracking-tight text-text-primary m-0">
                            Exit relays refuse to boot with account secrets.
                        </h2>
                        <p className="text-base leading-relaxed text-text-secondary m-0">
                            <code className="font-mono text-sm text-text-primary">
                                backend/node-agent
                            </code>{' '}
                            enforces credential isolation at process startup. It has no Firestore or
                            Redis client, holds only{' '}
                            <code className="font-mono text-sm text-text-primary">
                                TOKEN_PUBLIC_KEY_PEM
                            </code>
                            , and aborts immediately if any control-plane credential appears in its
                            environment.
                        </p>

                        <div className="flex flex-wrap gap-2.5 pt-1 font-mono text-xs text-text-secondary">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner bg-surface border border-border-subtle">
                                <Cpu size={14} className="text-crimson" />
                                <span>Peers &amp; tombstones in RAM</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner bg-surface border border-border-subtle">
                                <ShieldAlert size={14} className="text-emerald" />
                                <span>stdout suppressed on /v1/session</span>
                            </span>
                        </div>
                    </div>

                    <BootGuardTerminal reducedMotion={reducedMotion} />
                </div>
            </div>
        </section>
    );
}

export default FeatureShowcase;
