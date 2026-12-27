// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type BlindPass, INITIAL_BLIND_PASS, randomBlindPass } from '../blindPass.ts';
import { CLIENT_PLATFORMS, detectClientPlatform } from '../data/landingData.ts';
import ShurikoMark from './ShurikoMark.tsx';

type PassMode = 'typical' | 'shuriko';

interface PassStub {
    server: string;
    number: string;
    knows: string;
    hidden: string;
}

const PASS_MODES: { id: PassMode; label: string }[] = [
    { id: 'typical', label: 'Typical VPN' },
    { id: 'shuriko', label: 'Shuriko' },
];

const PASS_CAPTIONS: Record<PassMode, string> = {
    typical:
        'A typical VPN shows both servers the same account ID, so your account can be matched to your connection.',
    shuriko:
        'An ordinary ticket has the same number on both halves. Yours doesn’t, so the half we sign can’t be matched to the half you use.',
};

function stubsFor(mode: PassMode, pass: BlindPass): [PassStub, PassStub] {
    if (mode === 'typical') {
        return [
            {
                server: 'The account server sees',
                number: pass.pass,
                knows: 'Your account and what you paid.',
                hidden: 'It hands the same ID to the VPN server.',
            },
            {
                server: 'The VPN server sees',
                number: pass.pass,
                knows: 'The same account ID, next to your traffic.',
                hidden: 'You are asked to trust that it isn’t written down.',
            },
        ];
    }
    return [
        {
            server: 'Our account server signs',
            number: pass.sealed,
            knows: 'Knows your plan is active.',
            hidden: 'Can’t see the pass, or where you connect.',
        },
        {
            server: 'The exit server checks',
            number: pass.pass,
            knows: 'Knows the pass is genuine.',
            hidden: 'Can’t see whose it is.',
        },
    ];
}

function PassNumber({ value }: { value: string }) {
    const groups = value.split(' ').map((digits, groupIndex) => ({
        id: `group-${groupIndex}`,
        digits: [...digits].map((digit, digitIndex) => {
            const position = groupIndex * 3 + digitIndex;
            return { id: `${position}-${digit}`, digit, delayMs: position * 16 };
        }),
    }));
    return (
        <p className="m-0">
            <span className="sr-only">{value}</span>
            <span className="pass-number" aria-hidden="true">
                {groups.map((group) => (
                    <span key={group.id}>
                        {group.digits.map(({ id, digit, delayMs }) => (
                            <span
                                key={id}
                                className="pass-digit"
                                style={{ transitionDelay: `${delayMs}ms` }}
                            >
                                {digit}
                            </span>
                        ))}
                    </span>
                ))}
            </span>
        </p>
    );
}

const JOIN_MS = 200;

export function HeroShowcase() {
    const [platformName, setPlatformName] = useState<string | null>(null);
    const [mode, setMode] = useState<PassMode>('shuriko');
    const [pass, setPass] = useState<BlindPass>(INITIAL_BLIND_PASS);
    const [joined, setJoined] = useState(false);
    const joinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        const detectedId = detectClientPlatform();
        setPlatformName(CLIENT_PLATFORMS.find((p) => p.id === detectedId)?.name ?? null);
        return () => {
            if (joinTimerRef.current !== null) clearTimeout(joinTimerRef.current);
        };
    }, []);

    const showPass = (nextMode: PassMode, nextPass: BlindPass) => {
        if (joinTimerRef.current !== null) clearTimeout(joinTimerRef.current);
        setMode(nextMode);
        setJoined(true);
        joinTimerRef.current = setTimeout(() => {
            joinTimerRef.current = null;
            setPass(nextPass);
            setJoined(false);
        }, JOIN_MS);
    };

    const stubs = stubsFor(mode, pass);

    return (
        <section id="top" className="pt-28 sm:pt-36 pb-16 sm:pb-24">
            <div className="page-shell flex flex-col gap-10 sm:gap-14">
                <div className="flex flex-col gap-7">
                    <h1 className="display-1">Privacy that doesn’t ask for trust.</h1>
                    <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-7">
                        <p className="lead">
                            Shuriko is a free VPN with no ads that checks your plan without ever
                            learning which server you use. It’s a VPN without an account: start as a
                            guest with 5&nbsp;GB a month on all 14{' '}
                            <span className="whitespace-nowrap">RAM-only</span> locations.
                        </p>
                        <div className="flex flex-wrap items-center gap-3 shrink-0">
                            <a
                                href="#download"
                                className="btn-lg btn-primary rounded-inner font-semibold no-underline"
                            >
                                {platformName
                                    ? `Download Free for ${platformName}`
                                    : 'Download Shuriko Free'}
                            </a>
                            <a
                                href="#privacy"
                                className="btn-lg btn-secondary rounded-inner font-semibold no-underline"
                            >
                                How Blind Privacy Works
                            </a>
                        </div>
                    </div>
                </div>

                <figure className="m-0 flex flex-col gap-5">
                    <div className="pass" data-joined={joined}>
                        {stubs.map((stub, index) => (
                            <div key={index === 0 ? 'account' : 'exit'} className="pass-stub">
                                <div
                                    className={`h-full p-5 sm:p-8 flex flex-col gap-6 sm:gap-9 ${
                                        mode === 'shuriko' && index === 0 ? 'asanoha' : ''
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-4">
                                        <p className="m-0 text-base font-semibold">{stub.server}</p>
                                        <ShurikoMark
                                            size={36}
                                            className={`text-pass-seal shrink-0 -my-1 ${
                                                mode === 'shuriko' ? '' : 'invisible'
                                            }`}
                                        />
                                    </div>
                                    <PassNumber value={stub.number} />
                                    <p className="m-0 text-[15px] leading-normal text-on-pass-muted">
                                        <span className="block font-semibold text-on-pass">
                                            {stub.knows}
                                        </span>
                                        {stub.hidden}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-5">
                        <figcaption className="max-w-[62ch] flex flex-col gap-1.5">
                            <span
                                aria-live="polite"
                                className="text-base font-semibold text-text-primary text-pretty"
                            >
                                {PASS_CAPTIONS[mode]}
                            </span>
                            <span
                                className={`text-sm text-text-muted text-pretty ${
                                    mode === 'shuriko' ? '' : 'invisible'
                                }`}
                            >
                                This is real blind-signature math, run in your browser with small
                                numbers. The apps use RFC 9474 with{' '}
                                <span className="whitespace-nowrap">2048-bit</span> keys.
                            </span>
                        </figcaption>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <fieldset className="segmented-track rounded-inner bg-band border border-border m-0">
                                <legend className="sr-only">Compare who sees which number</legend>
                                {PASS_MODES.map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        aria-pressed={mode === item.id}
                                        onClick={() => showPass(item.id, pass)}
                                        className={`btn-tab rounded-xs font-semibold border-0 cursor-pointer ${
                                            mode === item.id
                                                ? 'bg-ink-pill-bg text-ink-pill-fg'
                                                : 'bg-transparent text-text-secondary hover:text-text-primary'
                                        }`}
                                    >
                                        {item.label}
                                    </button>
                                ))}
                            </fieldset>
                            <button
                                type="button"
                                onClick={() => showPass('shuriko', randomBlindPass())}
                                className="btn-md btn-secondary rounded-inner font-semibold cursor-pointer"
                            >
                                <RefreshCw size={14} aria-hidden="true" />
                                Make a New Pass
                            </button>
                        </div>
                    </div>
                </figure>
            </div>
        </section>
    );
}

export default HeroShowcase;
