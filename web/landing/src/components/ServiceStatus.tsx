// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ArrowUpRight } from 'lucide-react';
import { createContext, type ReactNode, useContext } from 'react';
import {
    LOCATION_HEALTH_LABELS,
    OVERALL_HEALTH_LABELS,
    type OverallHealth,
    type ServiceHealth,
    type ServiceStatusView,
    UNKNOWN_SERVICE_STATUS,
} from '../serviceStatus.ts';

const ServiceStatusContext = createContext<ServiceStatusView>(UNKNOWN_SERVICE_STATUS);

interface ServiceStatusProviderProps {
    status?: ServiceStatusView;
    children: ReactNode;
}

export function ServiceStatusProvider({ status, children }: ServiceStatusProviderProps) {
    return (
        <ServiceStatusContext value={status ?? UNKNOWN_SERVICE_STATUS}>
            {children}
        </ServiceStatusContext>
    );
}

export function useServiceStatus(): ServiceStatusView {
    return useContext(ServiceStatusContext);
}

interface StatusDotProps {
    health: ServiceHealth;
    className?: string;
}

export function StatusDot({ health, className = '' }: StatusDotProps) {
    return <span className={`status-dot ${className}`} data-health={health} aria-hidden="true" />;
}

export function LocationStatus({ country }: { country: string }) {
    const health = useServiceStatus().locations[country] ?? 'unknown';
    return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <StatusDot health={health} />
            <span>{LOCATION_HEALTH_LABELS[health]}</span>
        </span>
    );
}

const COMPACT_LABELS: Record<OverallHealth, string> = {
    operational: 'Status',
    maintenance: 'Maintenance',
    issues: 'Service issues',
    unknown: 'Status',
};

interface ServiceStatusLinkProps {
    className?: string;
    compact?: boolean;
}

export function ServiceStatusLink({ className = '', compact = false }: ServiceStatusLinkProps) {
    const { overall, pageUrl } = useServiceStatus();
    const label = OVERALL_HEALTH_LABELS[overall];
    return (
        <a
            href={pageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`no-underline ${className}`}
        >
            <StatusDot health={overall} />
            {compact ? (
                <span>
                    {COMPACT_LABELS[overall]}
                    {overall === 'unknown' ? null : <span className="sr-only">: {label}</span>}
                </span>
            ) : (
                <>
                    <span>{label}</span>
                    <ArrowUpRight size={14} className="shrink-0 opacity-70" aria-hidden="true" />
                </>
            )}
        </a>
    );
}
