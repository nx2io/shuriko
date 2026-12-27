// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ShieldCheck } from 'lucide-react';
import type { LegalOperatorConfig } from '../../legal/legalConfig.ts';

interface DataSafetyContentProps {
    config: LegalOperatorConfig;
}

const EXCLUDED_FIELDS = [
    'Client Source IP Address',
    'DNS Queries or Domains',
    'Selected VPN Server or Protocol History',
    'Connection Timestamps',
    'Unblinded RFC 9474 Tokens',
    'WireGuard Keys, VLESS UUIDs & Hysteria 2 Secrets',
] as const;

export function DataSafetyContent({ config }: DataSafetyContentProps) {
    const { operatorName, contactEmail, appName, packageName, effectiveDate } = config;

    return (
        <div className="flex flex-col divide-y divide-border">
            <section id="play-data-safety-matrix" className="pb-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        01
                    </span>
                    <h2 className="display-3">Google Play Data Safety Form · Verifiable Mapping</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    This disclosure maps <strong className="text-text-primary">{appName}</strong> (
                    <code className="font-mono text-[13px] text-text-primary">{packageName}</code>)
                    directly to the categories in the Google Play Store{' '}
                    <strong className="text-text-primary">Data Safety</strong> section. Every row
                    reflects the actual runtime behavior of our open codebase.
                </p>
                <div className="overflow-x-auto rounded-card bg-surface border border-border">
                    <table className="w-full border-collapse text-left text-[15px] leading-normal">
                        <thead>
                            <tr className="border-b border-border-emphasis font-semibold text-text-primary">
                                <th className="py-3 px-4">Play Data Category</th>
                                <th className="py-3 px-4">Data Type</th>
                                <th className="py-3 px-4">Collected?</th>
                                <th className="py-3 px-4">Shared?</th>
                                <th className="py-3 px-4">Purpose &amp; Handling</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border text-text-secondary">
                            <tr>
                                <td className="py-3 px-4 font-semibold text-text-primary">
                                    Personal Info
                                </td>
                                <td className="py-3 px-4">
                                    Email address &amp; Google account ID (when using Sign in with
                                    Google)
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-amber-container text-amber text-[13px] font-semibold">
                                        Yes (Optional in Guest Mode)
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-emerald-container text-emerald text-[13px] font-semibold">
                                        No
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    Account authentication (email/password or Android Credential
                                    Manager Sign in with Google) and account recovery in Cloud
                                    Firestore. Never shared with VPN exit nodes or billing
                                    providers.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-semibold text-text-primary">
                                    Financial Info
                                </td>
                                <td className="py-3 px-4">Purchase history (Plan &amp; Expiry)</td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-amber-container text-amber text-[13px] font-semibold">
                                        Yes
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-band text-text-primary text-[13px] font-semibold">
                                        Verified via RevenueCat / Play
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    We store only{' '}
                                    <code className="font-mono text-[13px]">plan</code>,{' '}
                                    <code className="font-mono text-[13px]">accessExpiresAt</code>,
                                    and an opaque{' '}
                                    <code className="font-mono text-[13px]">
                                        billingAccountToken
                                    </code>{' '}
                                    UUID passed to RevenueCat (never your email). Raw Play purchase
                                    tokens are not stored in our database.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-semibold text-text-primary">
                                    Device or Other IDs
                                </td>
                                <td className="py-3 px-4">Advertising ID</td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-emerald-container text-emerald text-[13px] font-semibold">
                                        No · Zero Ad SDKs
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-emerald-container text-emerald text-[13px] font-semibold">
                                        No
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    {appName} does not bundle Google AdMob or any third-party
                                    advertising SDKs and does not collect or share Android
                                    Advertising IDs on either Free or Pro tiers.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-semibold text-text-primary">
                                    Web Browsing
                                </td>
                                <td className="py-3 px-4">
                                    Browsing history, DNS queries, traffic
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-emerald-container text-emerald text-[13px] font-semibold">
                                        No · Never Collected
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-emerald-container text-emerald text-[13px] font-semibold">
                                        No
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    Multi-protocol exit nodes (WireGuard®, Hysteria 2, and
                                    VLESS/REALITY) run in volatile RAM with local Unbound DNS (
                                    <code className="font-mono text-[13px]">
                                        logfile: &quot;&quot;
                                    </code>
                                    ), Xray/Hysteria access logs disabled, and RFC 9474 blind
                                    tokens.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-semibold text-text-primary">
                                    Location
                                </td>
                                <td className="py-3 px-4">Precise or approximate location</td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-emerald-container text-emerald text-[13px] font-semibold">
                                        No · Never Collected
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-emerald-container text-emerald text-[13px] font-semibold">
                                        No
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    The app never requests GPS/location permissions and does not log
                                    client IP addresses on VPN nodes.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-semibold text-text-primary">
                                    App Info &amp; Performance
                                </td>
                                <td className="py-3 px-4">
                                    Crash logs &amp; diagnostics (stack traces, OS/device model, app
                                    version)
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-emerald-container text-emerald text-[13px] font-semibold">
                                        Off by Default (Opt-In Only)
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-band text-text-primary text-[13px] font-semibold">
                                        Firebase Crashlytics (if opted in)
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    Disabled by default in{' '}
                                    <code className="font-mono text-[13px]">
                                        AndroidManifest.xml
                                    </code>{' '}
                                    and app preferences. Initialized only if you explicitly opt in
                                    under{' '}
                                    <code className="font-mono text-[13px]">
                                        Settings &rarr; Legal &amp; Privacy &rarr; Optional
                                        Analytics &amp; Crash Reports
                                    </code>
                                    . Never includes emails, account IDs, IP addresses, VPN servers,
                                    DNS queries, or browsing traffic.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-semibold text-text-primary">
                                    Website, Desktop &amp; iOS Errors
                                </td>
                                <td className="py-3 px-4">
                                    Error type, code location, app or site version, system version,
                                    iOS device model
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-amber-container text-amber text-[13px] font-semibold">
                                        Website: Yes · Apps: Opt-In Only
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-band text-text-primary text-[13px] font-semibold">
                                        Instatus
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    Used to find and fix errors. Emails, account IDs, IP addresses,
                                    and tokens are removed from the report. The report goes straight
                                    to Instatus, which can see the IP address it comes from. Kept
                                    for up to 30 days. Not used in the Android app.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-semibold text-text-primary">
                                    Website Visits &amp; Speed
                                </td>
                                <td className="py-3 px-4">
                                    Page address, linking website, load times, random visit ID,
                                    country, browser, and device type
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-amber-container text-amber text-[13px] font-semibold">
                                        Website: Yes · Apps: No
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-band text-text-primary text-[13px] font-semibold">
                                        Instatus
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    Used to find slow pages, not for ads. No cookies. Never on the
                                    checkout, account deletion, or legal pages. Your browser
                                    connects straight to Instatus, which can see your IP address.
                                    Kept for up to 30 days.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-semibold text-text-primary">
                                    App Activity
                                </td>
                                <td className="py-3 px-4">
                                    In-app onboarding &amp; paywall funnel interactions
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-emerald-container text-emerald text-[13px] font-semibold">
                                        Off by Default (Opt-In Only)
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-band text-text-primary text-[13px] font-semibold">
                                        Firebase Analytics (if opted in)
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    Disabled by default in{' '}
                                    <code className="font-mono text-[13px]">
                                        AndroidManifest.xml
                                    </code>{' '}
                                    and app preferences. Advertising ID (
                                    <code className="font-mono text-[13px]">AD_ID</code>), SSAID,
                                    and ad personalization are permanently disabled. Toggling it off
                                    immediately stops collection.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-semibold text-text-primary">
                                    App Info &amp; Security
                                </td>
                                <td className="py-3 px-4">
                                    Device attestation &amp; subscription telemetry
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-amber-container text-amber text-[13px] font-semibold">
                                        Yes (Fraud &amp; Billing)
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    <span className="badge-pill rounded-xs bg-band text-text-primary text-[13px] font-semibold">
                                        App Check &amp; RevenueCat
                                    </span>
                                </td>
                                <td className="py-3 px-4">
                                    Firebase App Check (Google Play Integrity) verifies genuine app
                                    installs to prevent API abuse, and RevenueCat processes opaque{' '}
                                    <code className="font-mono text-[13px]">
                                        billingAccountToken
                                    </code>{' '}
                                    subscription status for Google Play Billing.
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>

            <section id="never-collected" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        02
                    </span>
                    <h2 className="display-3">Fields Explicitly Excluded from Storage</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    Unlike conventional VPN providers that log connection metadata, the{' '}
                    <code className="font-mono text-[13px] text-text-primary">
                        accounts/&#123;randomId&#125;
                    </code>{' '}
                    document and VPN exit nodes{' '}
                    <strong className="text-text-primary">never store</strong>:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {EXCLUDED_FIELDS.map((field) => (
                        <div
                            key={field}
                            className="px-4 py-3 rounded-inner bg-surface border border-border flex items-center gap-2.5 text-[15px] font-medium text-text-primary"
                        >
                            <ShieldCheck
                                size={15}
                                className="text-emerald shrink-0"
                                aria-hidden="true"
                            />
                            <span>{field}</span>
                        </div>
                    ))}
                </div>
            </section>

            <section id="android-permissions" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        03
                    </span>
                    <h2 className="display-3">Android Manifest Permissions Audit</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    {appName} follows Google Play&apos;s least-privilege permission policy. Every
                    permission declared in{' '}
                    <code className="font-mono text-[13px]">AndroidManifest.xml</code> serves a
                    user-facing tunnel or reliability function:
                </p>
                <div className="overflow-x-auto rounded-card bg-surface border border-border">
                    <table className="w-full border-collapse text-left text-[15px] leading-normal">
                        <thead>
                            <tr className="border-b border-border-emphasis font-semibold text-text-primary">
                                <th className="py-3 px-4">Android Permission / Service</th>
                                <th className="py-3 px-4">Why It Is Required</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border text-text-secondary">
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    android.permission.BIND_VPN_SERVICE
                                </td>
                                <td className="py-3 px-4">
                                    Core system permission required to establish the encrypted
                                    multi-protocol TUN interface (WireGuard®, Hysteria 2,
                                    VLESS/REALITY) with zero-gap replacement and blackhole Kill
                                    Switch via Android&apos;s{' '}
                                    <code className="font-mono text-[13px]">VpnService</code>.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    android.permission.INTERNET &amp; ACCESS_NETWORK_STATE
                                </td>
                                <td className="py-3 px-4">
                                    Required to communicate with the control API, mint blind tokens,
                                    and transport encrypted WireGuard® (UDP), Hysteria 2 (QUIC/UDP),
                                    or VLESS/REALITY (TCP) packets.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    android.permission.FOREGROUND_SERVICE,
                                    FOREGROUND_SERVICE_SYSTEM_EXEMPTED &amp;
                                    FOREGROUND_SERVICE_SPECIAL_USE
                                </td>
                                <td className="py-3 px-4">
                                    Maintains the active VPN tunnel status monitor notification (
                                    <code className="font-mono text-[13px]">
                                        ShurikoVpnMonitorService
                                    </code>
                                    ) while the WireGuard® tunnel is running in the background.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    android.permission.POST_NOTIFICATIONS
                                </td>
                                <td className="py-3 px-4">
                                    Displays live tunnel status, remaining session time, and a quick
                                    Disconnect action in the system notification shade.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    android.permission.QUERY_ALL_PACKAGES
                                </td>
                                <td className="py-3 px-4">
                                    Used exclusively on-device to populate the{' '}
                                    <strong className="text-text-primary">Split Tunneling</strong>{' '}
                                    app picker in{' '}
                                    <code className="font-mono text-[13px]">Settings</code> so you
                                    can choose which installed apps route through or bypass the VPN.
                                    Your installed app list is{' '}
                                    <strong className="text-text-primary">never</strong> transmitted
                                    off your device.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    android.permission.VIBRATE
                                </td>
                                <td className="py-3 px-4">
                                    Provides subtle tactile feedback when connecting or
                                    disconnecting the tunnel (can be toggled off in{' '}
                                    <code className="font-mono text-[13px]">Settings</code>).
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>

            <section id="security-practices" className="pt-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        04
                    </span>
                    <h2 className="display-3">Google Play Security Declarations</h2>
                </div>
                <ul className="m-0 pl-5 max-w-[74ch] flex flex-col gap-3 text-base leading-relaxed text-text-secondary">
                    <li>
                        <strong className="text-text-primary">
                            Data Encrypted in Transit &amp; At Rest:
                        </strong>{' '}
                        All control-plane and exit-node API calls enforce HTTPS/TLS, VPN traffic is
                        encrypted with WireGuard® (ChaCha20-Poly1305 / Curve25519), Hysteria 2 (QUIC
                        / TLS 1.3), or VLESS/REALITY (TCP / TLS 1.3), and local session,
                        spare-token, and tunnel keys are encrypted using Android Keystore
                        (AES-256-GCM) with cloud backup disabled.
                    </li>
                    <li>
                        <strong className="text-text-primary">Account Deletion Available:</strong>{' '}
                        Users can delete their account and associated data both in-app (
                        <code className="font-mono text-[13px]">
                            Settings &rarr; Delete Account Permanently
                        </code>
                        ) and via our public web portal at{' '}
                        <a
                            href="/delete-account"
                            className="text-crimson-text underline hover:text-crimson-bright"
                        >
                            /delete-account
                        </a>
                        .
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Questions or Compliance Audits:
                        </strong>{' '}
                        Contact {operatorName} at{' '}
                        <a
                            href={`mailto:${contactEmail}`}
                            className="text-crimson-text underline hover:text-crimson-bright"
                        >
                            {contactEmail}
                        </a>{' '}
                        (Last verified: {effectiveDate}).
                    </li>
                </ul>
            </section>
        </div>
    );
}

export default DataSafetyContent;
