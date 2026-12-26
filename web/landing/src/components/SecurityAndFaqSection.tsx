// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Check, Minus } from 'lucide-react';
import {
    FAQ_ITEMS,
    THREAT_MODEL_LIMITS,
    THREAT_MODEL_PROTECTED,
    type ThreatModelEntry,
} from '../data/landingData.ts';
import { FaqList } from './FaqList.tsx';

interface ThreatListProps {
    title: string;
    entries: ThreatModelEntry[];
    covered: boolean;
}

function ThreatList({ title, entries, covered }: ThreatListProps) {
    const Icon = covered ? Check : Minus;
    return (
        <div className="flex flex-col gap-5">
            <h3 className="display-3">{title}</h3>
            <ul className="m-0 p-0 list-none border-t border-border">
                {entries.map((entry) => (
                    <li
                        key={entry.title}
                        className="py-5 border-b border-border grid grid-cols-[1.75rem_1fr]"
                    >
                        <Icon
                            size={18}
                            className={`mt-[3px] ${covered ? 'text-emerald' : 'text-amber'}`}
                            aria-hidden="true"
                        />
                        <div className="flex flex-col gap-1">
                            <h4 className="m-0 text-base font-semibold text-text-primary">
                                {entry.title}
                            </h4>
                            <p className="m-0 text-[15px] leading-relaxed text-text-secondary text-pretty">
                                {entry.detail}
                            </p>
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export function SecurityAndFaqSection() {
    return (
        <>
            <section id="security" className="pt-20 sm:pt-28 overflow-x-clip">
                <div className="page-shell flex flex-col gap-12">
                    <h2 className="display-2">What Shuriko protects, and what it can’t</h2>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-14 gap-y-12">
                        <ThreatList title="Protected" entries={THREAT_MODEL_PROTECTED} covered />
                        <ThreatList
                            title="Not protected"
                            entries={THREAT_MODEL_LIMITS}
                            covered={false}
                        />
                    </div>
                </div>
            </section>

            <section id="faq" className="py-20 sm:py-28 overflow-x-clip">
                <div className="page-shell grid grid-cols-1 lg:grid-cols-[0.8fr_1.2fr] gap-x-14 gap-y-10 items-start">
                    <h2 className="display-2">Frequently asked questions</h2>
                    <FaqList name="faq" items={FAQ_ITEMS} firstOpen />
                </div>
            </section>
        </>
    );
}

export default SecurityAndFaqSection;
