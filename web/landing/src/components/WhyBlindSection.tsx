// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { INITIAL_BLIND_PASS } from '../blindPass.ts';
import ShurikoMark from './ShurikoMark.tsx';

const STEPS = [
    {
        title: 'Your device seals a pass',
        detail: 'The app makes a random pass and seals it before anything is sent. Only your device can remove the seal.',
        sealed: true,
        signed: false,
    },
    {
        title: 'The account server signs it unopened',
        detail: 'It checks that your Free or Pro plan is active, then signs the sealed pass. It never learns the pass inside or the location you pick.',
        sealed: true,
        signed: true,
    },
    {
        title: 'The exit server checks the signature',
        detail: 'Your device removes the seal and hands the pass over. The exit has no user database, keeps your session in memory, and wipes it when you disconnect.',
        sealed: false,
        signed: true,
    },
];

function PassState({ sealed, signed }: { sealed: boolean; signed: boolean }) {
    return (
        <div
            aria-hidden="true"
            className={`h-20 px-5 rounded-card border border-border-emphasis bg-surface text-text-primary flex items-center justify-between gap-3 ${
                sealed ? 'asanoha [--asanoha-strength:0.3]' : ''
            }`}
        >
            <span
                className={`font-display text-lg font-semibold tabular-nums tracking-tight ${
                    sealed ? 'invisible' : ''
                }`}
            >
                {INITIAL_BLIND_PASS.pass}
            </span>
            {signed ? <ShurikoMark size={34} className="text-crimson-text shrink-0" /> : null}
        </div>
    );
}

export function WhyBlindSection() {
    return (
        <section id="privacy" className="bg-band py-20 sm:py-28 overflow-x-clip">
            <div className="page-shell flex flex-col gap-12 sm:gap-16">
                <div className="flex flex-col gap-5">
                    <h2 className="display-2 max-w-[20ch]">
                        A RAM-only VPN with no ads and no account needed.
                    </h2>
                    <p className="lead">
                        Conventional VPNs ask you to believe they never record who connected.
                        Shuriko splits the job between two servers, so neither one holds both your
                        account and your connection.
                    </p>
                </div>

                <ol className="m-0 p-0 list-none grid grid-cols-1 md:grid-cols-3 gap-x-8 gap-y-10">
                    {STEPS.map((step, index) => (
                        <li key={step.title} className="flex flex-col gap-5">
                            <PassState sealed={step.sealed} signed={step.signed} />
                            <div className="flex flex-col gap-2">
                                <h3 className="m-0 font-display text-xl font-bold leading-snug tracking-tight text-text-primary text-balance">
                                    {index + 1}. {step.title}
                                </h3>
                                <p className="m-0 text-[15px] leading-relaxed text-text-secondary text-pretty">
                                    {step.detail}
                                </p>
                            </div>
                        </li>
                    ))}
                </ol>

                <p className="m-0 flex flex-wrap gap-x-7 gap-y-3 text-[15px]">
                    <a href="/blind-tokens" className="text-link">
                        Read the full explanation
                    </a>
                    <a href="#security" className="text-link">
                        See what this doesn’t protect
                    </a>
                </p>
            </div>
        </section>
    );
}

export default WhyBlindSection;
