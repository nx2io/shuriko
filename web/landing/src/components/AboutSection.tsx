// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ServiceStatusLink } from './ServiceStatus.tsx';

const CONTACT_CHANNELS = [
    { label: 'Help with your account or connection', address: 'support@shuriko.cc' },
    { label: 'Something is broken', address: 'bugs@shuriko.cc' },
    { label: 'Ideas and requests', address: 'feedback@shuriko.cc' },
    { label: 'Your data and our policies', address: 'privacy@shuriko.cc' },
];

export function AboutSection() {
    return (
        <section id="about" className="bg-band py-20 sm:py-28 overflow-x-clip">
            <div className="page-shell grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-12 lg:gap-20 items-start">
                <div className="flex flex-col gap-6">
                    <h2 className="display-2">
                        Small team. Independent. Built to be honest and affordable.
                    </h2>
                    <p className="lead">
                        We’re a small, independent team. No big investors, no ads, and no selling
                        your data. We keep our prices low because we’re growing, and we’re honest
                        about where we are. We have 14 server locations today, and we’re adding
                        more. Try it for one dollar, and if it’s not for you, cancel anytime.
                    </p>
                </div>

                <div className="flex flex-col gap-5">
                    <h3 className="display-3">We read every email</h3>
                    <ul className="m-0 p-0 list-none border-t border-border">
                        {CONTACT_CHANNELS.map((channel) => (
                            <li
                                key={channel.address}
                                className="py-3.5 border-b border-border flex flex-col gap-0.5"
                            >
                                <span className="text-sm text-text-secondary">{channel.label}</span>
                                <a
                                    href={`mailto:${channel.address}`}
                                    className="self-start text-base font-semibold text-text-primary no-underline hover:underline underline-offset-4"
                                >
                                    {channel.address}
                                </a>
                            </li>
                        ))}
                    </ul>
                    <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-3 text-[15px] text-text-secondary">
                        Can’t connect? Check here first:
                        <ServiceStatusLink className="btn-md btn-secondary rounded-inner font-semibold" />
                    </p>
                </div>
            </div>
        </section>
    );
}

export default AboutSection;
