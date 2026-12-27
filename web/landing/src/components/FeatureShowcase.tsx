// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Globe, Landmark, type LucideIcon, MessageSquare, Printer } from 'lucide-react';
import { useState } from 'react';
import { SPLIT_TUNNEL_APPS } from '../data/landingData.ts';

const LANES = [
    { name: 'WireGuard®', port: 'UDP 51820' },
    { name: 'Hysteria 2', port: 'QUIC, UDP 443' },
    { name: 'VLESS/REALITY', port: 'TCP 443' },
];

const NETWORKS = [
    {
        id: 'home',
        label: 'Home',
        connectsOn: 0,
        detail: 'Nothing is blocked, so WireGuard® connects on the first try.',
    },
    {
        id: 'airport',
        label: 'Airport',
        connectsOn: 1,
        detail: 'The WireGuard® port is blocked. After 3 seconds, Auto moves on to Hysteria 2.',
    },
    {
        id: 'office',
        label: 'Office',
        connectsOn: 2,
        detail: 'All UDP is blocked. Auto lands on VLESS/REALITY, on the same port HTTPS uses.',
    },
];

function laneState(index: number, connectsOn: number) {
    if (index < connectsOn) {
        return {
            label: 'No answer in 3 seconds',
            text: 'text-amber',
            line: 'w-2/5 bg-amber',
        };
    }
    if (index === connectsOn) {
        return { label: 'Connected', text: 'text-emerald', line: 'w-full bg-emerald' };
    }
    return { label: 'Not needed', text: 'text-text-muted', line: 'w-0 bg-emerald' };
}

const APP_ICONS: Record<string, LucideIcon> = {
    signal: MessageSquare,
    browser: Globe,
    banking: Landmark,
    printer: Printer,
};

const LOCAL_APP_ID = 'printer';

function appRoute(options: {
    local: boolean;
    routed: boolean;
    tunnelUp: boolean;
    killSwitchOn: boolean;
}) {
    if (options.local) return { label: 'Local network', text: 'text-text-muted' };
    // The lockdown tunnel captures every app, including the ones kept off the VPN
    if (!options.tunnelUp && options.killSwitchOn) {
        return { label: 'Blocked until the tunnel is back', text: 'text-text-primary' };
    }
    if (!options.routed) return { label: 'Direct', text: 'text-text-muted' };
    return options.tunnelUp
        ? { label: 'Through the VPN', text: 'text-emerald' }
        : { label: 'Direct, not protected', text: 'text-amber' };
}

interface SwitchProps {
    label: string;
    checked: boolean;
    onToggle: () => void;
}

function Switch({ label, checked, onToggle }: SwitchProps) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            onClick={onToggle}
            className="switch"
        />
    );
}

export function FeatureShowcase() {
    const [networkIdx, setNetworkIdx] = useState(1);
    const [tunnelUp, setTunnelUp] = useState(true);
    const [killSwitchOn, setKillSwitchOn] = useState(true);
    const [routedApps, setRoutedApps] = useState<Record<string, boolean>>(() =>
        Object.fromEntries(SPLIT_TUNNEL_APPS.map((app) => [app.id, app.defaultRouted])),
    );
    const network = NETWORKS[networkIdx] ?? NETWORKS[0];

    return (
        <section id="features" className="py-20 sm:py-28 overflow-x-clip">
            <div className="page-shell flex flex-col gap-12 sm:gap-16">
                <div className="flex flex-col gap-5">
                    <h2 className="display-2 max-w-[22ch]">
                        Free VPN without an account: fast, private, no ads.
                    </h2>
                    <p className="lead">
                        It gets through networks that block VPNs, and it holds your traffic back if
                        the connection drops. Try both here.
                    </p>
                </div>

                <div className="rounded-section bg-surface border border-border p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-[0.8fr_1.2fr] gap-8 lg:gap-14">
                    <div className="flex flex-col gap-5">
                        <h3 className="display-3">Gets through networks that block VPNs</h3>
                        <fieldset className="segmented-track flex-wrap self-start rounded-inner bg-canvas border border-border m-0">
                            <legend className="sr-only">Pick a network to connect from</legend>
                            {NETWORKS.map((item, index) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    aria-pressed={index === networkIdx}
                                    onClick={() => setNetworkIdx(index)}
                                    className={`btn-tab rounded-xs font-semibold border-0 cursor-pointer ${
                                        index === networkIdx
                                            ? 'bg-ink-pill-bg text-ink-pill-fg'
                                            : 'bg-transparent text-text-secondary hover:text-text-primary'
                                    }`}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </fieldset>
                        <p
                            aria-live="polite"
                            className="m-0 text-[15px] leading-relaxed text-text-secondary text-pretty lg:min-h-[4.9em]"
                        >
                            {network.detail}
                        </p>
                        <p className="m-0 text-sm leading-relaxed text-text-muted text-pretty">
                            Automatic switching works on Android and iOS. The desktop apps use
                            WireGuard® only for now.
                        </p>
                    </div>

                    <ol className="m-0 p-0 list-none divide-y divide-border">
                        {LANES.map((lane, index) => {
                            const state = laneState(index, network.connectsOn);
                            return (
                                <li
                                    key={lane.name}
                                    className="py-5 first:pt-0 last:pb-0 grid grid-cols-[1fr_auto] sm:grid-cols-[9.5rem_1fr_11.5rem] items-center gap-x-6 gap-y-3"
                                >
                                    <div>
                                        <p className="m-0 text-base font-semibold text-text-primary">
                                            {lane.name}
                                        </p>
                                        <p className="m-0 text-sm text-text-muted">{lane.port}</p>
                                    </div>
                                    <div className="order-last sm:order-none col-span-2 sm:col-span-1 rounded-full bg-border">
                                        <div
                                            className={`lane-line ${state.line}`}
                                            style={{ transitionDelay: `${index * 140}ms` }}
                                        />
                                    </div>
                                    <p
                                        className={`m-0 text-sm font-semibold text-right ${state.text}`}
                                    >
                                        {state.label}
                                    </p>
                                </li>
                            );
                        })}
                    </ol>
                </div>

                <div className="rounded-section bg-surface border border-border p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-[0.8fr_1.2fr] gap-8 lg:gap-14">
                    <div className="flex flex-col gap-5">
                        <h3 className="display-3">Nothing leaks if the tunnel drops</h3>
                        <p className="m-0 text-[15px] leading-relaxed text-text-secondary text-pretty">
                            The Kill Switch blocks internet traffic and DNS until you are protected
                            again. Turn the tunnel off to see it.
                        </p>
                        <div className="divide-y divide-border border-y border-border">
                            <div className="py-3.5 flex items-center justify-between gap-4 text-base font-semibold text-text-primary">
                                <span>{tunnelUp ? 'Tunnel connected' : 'Tunnel dropped'}</span>
                                <Switch
                                    label="Tunnel connected"
                                    checked={tunnelUp}
                                    onToggle={() => setTunnelUp((prev) => !prev)}
                                />
                            </div>
                            <div className="py-3.5 flex items-center justify-between gap-4 text-base font-semibold text-text-primary">
                                <span>Kill Switch</span>
                                <Switch
                                    label="Kill Switch"
                                    checked={killSwitchOn}
                                    onToggle={() => setKillSwitchOn((prev) => !prev)}
                                />
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-col">
                        <ul className="m-0 p-0 list-none divide-y divide-border">
                            {SPLIT_TUNNEL_APPS.map((app) => {
                                const AppIcon = APP_ICONS[app.id] ?? Globe;
                                const local = app.id === LOCAL_APP_ID;
                                const routed = Boolean(routedApps[app.id]);
                                const route = appRoute({ local, routed, tunnelUp, killSwitchOn });
                                return (
                                    <li
                                        key={app.id}
                                        className="min-h-[68px] py-3 first:pt-0 flex items-center gap-4"
                                    >
                                        <AppIcon
                                            size={20}
                                            className="shrink-0 text-text-secondary"
                                            aria-hidden="true"
                                        />
                                        <div className="flex-1 min-w-0">
                                            <p className="m-0 text-base font-semibold text-text-primary">
                                                {app.name}
                                            </p>
                                            <p className={`m-0 text-sm font-medium ${route.text}`}>
                                                {route.label}
                                            </p>
                                        </div>
                                        {local ? null : (
                                            <Switch
                                                label={`Use the VPN for ${app.name}`}
                                                checked={routed}
                                                onToggle={() =>
                                                    setRoutedApps((prev) => ({
                                                        ...prev,
                                                        [app.id]: !prev[app.id],
                                                    }))
                                                }
                                            />
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                        <p className="m-0 pt-4 border-t border-border text-sm text-text-muted">
                            Choosing apps one by one is available on Android.
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-14 gap-y-10">
                    <div className="flex flex-col gap-3">
                        <h3 className="display-3">Nothing written to disk. Nothing tied to you.</h3>
                        <p className="m-0 max-w-[56ch] text-[15px] leading-relaxed text-text-secondary text-pretty">
                            Shuriko is a RAM-only VPN. Exit servers keep your session in memory,
                            answer DNS inside the tunnel without logging it, and hold no names,
                            emails, or billing records. Tap Disconnect and the session is wiped.
                        </p>
                    </div>
                    <div className="flex flex-col gap-3">
                        <h3 className="display-3">
                            Free VPN with no ads, connect without an account.
                        </h3>
                        <p className="m-0 max-w-[56ch] text-[15px] leading-relaxed text-text-secondary text-pretty">
                            Most free VPNs pay for themselves with ads or ad trackers. Shuriko has
                            no ad SDKs and keeps optional app diagnostics off by default. Guest Mode
                            needs no email, and it uses the same encryption and blind passes as Pro.
                        </p>
                    </div>
                </div>
            </div>
        </section>
    );
}

export default FeatureShowcase;
