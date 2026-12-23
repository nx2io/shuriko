// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ArrowRight, Mail } from 'lucide-react';

const ABOUT_FACTS = [
    {
        label: 'Ownership',
        value: 'Small, independent team with zero investor control',
    },
    {
        label: 'Business Model',
        value: 'Funded by Pro subscriptions only. No ads, no data brokers.',
    },
    {
        label: 'Network Today',
        value: '14 RAM-only locations online now, with new regions added as we grow',
    },
    {
        label: 'Try Risk-Free',
        value: 'Start with a one-dollar intro offer, and cancel anytime if it is not for you',
    },
] as const;

const CONTACT_CHANNELS = [
    {
        label: 'Privacy questions',
        address: 'privacy@shuriko.cc',
        note: 'Data handling, deletion, and policy',
    },
    {
        label: 'Bug reports',
        address: 'bugs@shuriko.cc',
        note: 'Something broken? Tell us directly',
    },
    {
        label: 'Feedback & ideas',
        address: 'feedback@shuriko.cc',
        note: 'Feature requests, suggestions, anything',
    },
    {
        label: 'Support',
        address: 'support@shuriko.cc',
        note: 'Account, billing, or connection help',
    },
] as const;

export function AboutSection() {
    return (
        <section
            id="about"
            className="bg-canvas border-b border-border-subtle py-16 sm:py-24 overflow-x-clip"
        >
            <div className="max-w-[1120px] mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-10 lg:gap-16 items-start">
                <div className="flex flex-col items-start gap-5">
                    <p className="text-xs font-semibold tracking-[0.08em] uppercase text-crimson-text m-0">
                        About Us
                    </p>
                    <h2 className="font-display text-3xl sm:text-4xl font-bold leading-[1.08] tracking-[-0.02em] text-text-primary m-0">
                        Small team. Independent. Built to be honest and affordable.
                    </h2>
                    <p className="text-base sm:text-[17px] leading-[1.65] text-text-secondary max-w-[54ch] m-0">
                        We&apos;re a small, independent team. No big investors, no ads, and no
                        selling your data. We keep our prices low because we&apos;re growing, and
                        we&apos;re honest about where we are. We have 14 server locations today, and
                        we&apos;re adding more. Try it for one dollar, and if it&apos;s not for you,
                        cancel anytime.
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                        <a
                            href="#pricing"
                            className="btn-md rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] font-semibold no-underline"
                        >
                            <span>See Transparent Pricing</span>
                            <ArrowRight size={14} aria-hidden="true" />
                        </a>
                        <a
                            href="#security"
                            className="btn-md rounded-inner bg-band hover:bg-surface-high border border-border text-text-primary font-semibold no-underline"
                        >
                            <span>Read Our Honest Limits</span>
                        </a>
                    </div>

                    {/* Direct contact channels */}
                    <div className="w-full mt-2 rounded-card border border-border bg-surface p-4 flex flex-col gap-3">
                        <div className="flex items-center gap-2">
                            <Mail size={13} className="text-crimson-text shrink-0" aria-hidden="true" />
                            <span className="text-xs font-semibold uppercase tracking-[0.06em] text-text-primary">
                                Reach Us Directly
                            </span>
                        </div>
                        <p className="text-xs text-text-secondary m-0 leading-relaxed">
                            We read every email. No ticket queues, no bots — just reply to whatever
                            fits your question.
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {CONTACT_CHANNELS.map((ch) => (
                                <a
                                    key={ch.address}
                                    href={`mailto:${ch.address}`}
                                    className="group flex flex-col gap-0.5 rounded-inner bg-band hover:bg-surface-high border border-border-subtle hover:border-border px-3 py-2.5 no-underline transition-colors"
                                >
                                    <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted group-hover:text-text-secondary">
                                        {ch.label}
                                    </span>
                                    <span className="text-xs font-medium text-crimson-text">
                                        {ch.address}
                                    </span>
                                    <span className="text-[11px] text-text-muted leading-snug">
                                        {ch.note}
                                    </span>
                                </a>
                            ))}
                        </div>
                    </div>
                </div>

                <dl className="m-0 border-t border-border divide-y divide-border-subtle">
                    {ABOUT_FACTS.map((fact) => (
                        <div
                            key={fact.label}
                            className="py-4 grid grid-cols-1 sm:grid-cols-[132px_1fr] gap-1 sm:gap-4 items-baseline"
                        >
                            <dt className="text-xs font-semibold uppercase tracking-[0.06em] text-text-muted">
                                {fact.label}
                            </dt>
                            <dd className="m-0 text-sm font-medium text-text-primary leading-relaxed">
                                {fact.value}
                            </dd>
                        </div>
                    ))}
                </dl>
            </div>
        </section>
    );
}

export default AboutSection;
