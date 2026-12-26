// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Check } from 'lucide-react';
import { COMPARISON_ROWS } from '../data/landingData.ts';

const OTHER_COLUMNS = [
    { key: 'freeAdVpn', label: 'Ad-supported free VPNs' },
    { key: 'legacyPaidVpn', label: 'Traditional paid VPNs' },
] as const;

export function ComparisonSection() {
    return (
        <section id="compare" className="py-20 sm:py-28 overflow-x-clip">
            <div className="page-shell flex flex-col gap-12">
                <div className="flex flex-col gap-5">
                    <h2 className="display-2 max-w-[24ch]">
                        Free VPN with no ads vs.{' '}
                        <span className="whitespace-nowrap">ad-supported</span> and paid VPNs
                    </h2>
                    <p className="lead">
                        How a free VPN without an account and with RAM-only servers compares to free
                        VPNs that run on ads, and to paid ones that rely on a privacy policy.
                    </p>
                </div>

                {/* Stacks into labelled blocks below lg, where four columns no longer fit */}
                <table className="w-full border-collapse text-left text-[15px] leading-normal max-lg:block">
                    <caption className="sr-only">
                        Shuriko compared with ad-supported free VPNs and traditional paid VPNs
                    </caption>
                    <thead className="max-lg:hidden">
                        <tr className="border-b border-border-emphasis text-base text-text-primary">
                            <td className="w-[21%] pb-4" />
                            <th scope="col" className="w-[29%] pb-4 px-5 font-bold">
                                Shuriko
                            </th>
                            {OTHER_COLUMNS.map((column) => (
                                <th
                                    key={column.key}
                                    scope="col"
                                    className="w-[25%] pb-4 pl-5 font-semibold text-text-secondary"
                                >
                                    {column.label}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="max-lg:block">
                        {COMPARISON_ROWS.map((row) => (
                            <tr
                                key={row.feature}
                                className="border-b border-border align-top max-lg:flex max-lg:flex-col max-lg:gap-3 max-lg:py-6"
                            >
                                <th
                                    scope="row"
                                    className="lg:py-5 lg:pr-5 text-base font-semibold text-text-primary text-balance"
                                >
                                    {row.feature}
                                </th>
                                <td className="lg:py-5 lg:px-5 lg:bg-surface font-medium text-text-primary">
                                    <span className="flex items-start gap-2.5">
                                        <Check
                                            size={18}
                                            className="shrink-0 mt-0.5 text-emerald"
                                            aria-hidden="true"
                                        />
                                        <span className="text-pretty">{row.shuriko}</span>
                                    </span>
                                </td>
                                {OTHER_COLUMNS.map((column) => (
                                    <td
                                        key={column.key}
                                        className="lg:py-5 lg:pl-5 max-lg:pl-7 text-text-secondary text-pretty"
                                    >
                                        <span className="lg:hidden block text-sm font-semibold text-text-muted">
                                            {column.label}
                                        </span>
                                        {row[column.key]}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

export default ComparisonSection;
