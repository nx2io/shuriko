// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Check, ChevronDown, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReleasePackageView } from '../releaseCatalog.ts';

interface CopyResult {
    id: string;
    ok: boolean;
}

export function ReleaseChecksums({ packages }: { packages: ReleasePackageView[] }) {
    const [result, setResult] = useState<CopyResult | null>(null);
    const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const published = packages.filter((pkg) => pkg.sha256);

    useEffect(() => {
        return () => {
            if (resetTimerRef.current !== null) clearTimeout(resetTimerRef.current);
        };
    }, []);

    if (published.length === 0) return null;

    const handleCopy = async (pkg: ReleasePackageView) => {
        let ok = true;
        try {
            await navigator.clipboard.writeText(pkg.sha256 ?? '');
        } catch {
            ok = false;
        }
        setResult({ id: pkg.id, ok });
        if (resetTimerRef.current !== null) clearTimeout(resetTimerRef.current);
        resetTimerRef.current = setTimeout(() => setResult(null), 2500);
    };

    return (
        <details className="faq-item w-full border-y border-border">
            <summary className="py-3.5 flex items-center justify-between gap-4 text-[15px] font-semibold text-text-primary cursor-pointer">
                Check your download (SHA-256)
                <ChevronDown
                    size={18}
                    className="faq-chevron shrink-0 text-text-muted"
                    aria-hidden="true"
                />
            </summary>
            <dl className="m-0 pb-4 flex flex-col gap-4">
                {published.map((pkg) => {
                    const copied = result?.id === pkg.id ? result : null;
                    return (
                        <div key={pkg.id} className="flex flex-col gap-1.5">
                            <dt className="flex items-center justify-between gap-3 text-sm font-medium text-text-secondary">
                                <span className="min-w-0 break-words">
                                    {pkg.fileName ?? pkg.label}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => handleCopy(pkg)}
                                    className="btn-sm shrink-0 rounded-xs bg-transparent border border-border-emphasis font-semibold text-text-primary cursor-pointer"
                                >
                                    {copied?.ok ? (
                                        <Check
                                            size={14}
                                            className="text-emerald"
                                            aria-hidden="true"
                                        />
                                    ) : (
                                        <Copy size={14} aria-hidden="true" />
                                    )}
                                    {copied?.ok ? 'Copied' : 'Copy'}
                                </button>
                            </dt>
                            <dd className="m-0 font-mono text-[13px] leading-normal text-text-primary break-all select-all">
                                {pkg.sha256}
                            </dd>
                        </div>
                    );
                })}
            </dl>
            <p role="status" className="m-0 text-sm text-amber empty:hidden pb-4">
                {result && !result.ok
                    ? 'Your browser blocked copying. Click the checksum to select it.'
                    : null}
            </p>
        </details>
    );
}
