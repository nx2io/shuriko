// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ShieldCheck } from 'lucide-react';
import type { LegalOperatorConfig } from '../../legal/legalConfig.ts';

interface PrivacyPolicyContentProps {
    config: LegalOperatorConfig;
}

export function PrivacyPolicyContent({ config }: PrivacyPolicyContentProps) {
    const {
        operatorName,
        contactEmail,
        supportEmail,
        jurisdiction,
        effectiveDate,
        appName,
        packageName,
    } = config;

    return (
        <div className="flex flex-col divide-y divide-border">
            <section id="who-we-are" className="pb-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        01
                    </span>
                    <h2 className="display-3">Who We Are &amp; Scope</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    <strong className="text-text-primary">{operatorName}</strong> operates this
                    service. We are a small, independent team with no big investors, no ads, and no
                    selling of user data. We provide the{' '}
                    <strong className="text-text-primary">{appName}</strong> virtual private network
                    application across Android (package identifier:{' '}
                    <code className="font-mono text-[13px] text-text-primary">{packageName}</code>),
                    iOS, desktop, and this web portal. This Privacy Policy describes exactly what
                    data our control plane, ephemeral caches, and multi-protocol exit nodes
                    (WireGuard®, Hysteria 2, and VLESS/REALITY) process, why we process it, and how
                    you can permanently delete your account and associated data.
                </p>
                <div className="p-4 sm:p-5 rounded-card bg-emerald-container/40 border border-emerald/35 flex flex-col gap-2">
                    <div className="inline-flex items-center gap-2 text-base font-semibold text-emerald">
                        <ShieldCheck size={14} aria-hidden="true" />
                        <span>Core Architectural Guarantee: No Activity Logs</span>
                    </div>
                    <p className="max-w-[74ch] text-[15px] leading-relaxed text-text-primary m-0">
                        We keep <strong>no activity logs</strong>. Because tunnel credentials are
                        authorized using IETF RFC 9474 (
                        <code className="font-mono text-[13px]">
                            RSAPBSSA-SHA384-PSS-Randomized
                        </code>
                        ) partially blind RSA signatures (
                        <code className="font-mono text-[13px]">v: 2</code>
                        ), token metadata deliberately omits your chosen server, protocol, and
                        account ID. Our control plane cannot see the unblinded token you redeem on a
                        VPN node, and our VPN exit nodes never receive your email address, account
                        ID, or billing record.
                    </p>
                </div>
            </section>

            <section id="vpn-service-disclosure" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        02
                    </span>
                    <h2 className="display-3">Android VpnService Prominent Disclosure</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    On Android devices, {appName} uses the system{' '}
                    <code className="font-mono text-[13px] text-text-primary">
                        android.net.VpnService
                    </code>{' '}
                    API (declared via{' '}
                    <code className="font-mono text-[13px] text-text-primary">
                        android.permission.BIND_VPN_SERVICE
                    </code>
                    ) as its core and sole functionality to establish an encrypted device-level
                    network tunnel to our remote multi-protocol VPN servers (WireGuard®, Hysteria 2,
                    and VLESS/REALITY).
                </p>
                <ul className="m-0 pl-5 max-w-[74ch] flex flex-col gap-3 text-base leading-relaxed text-text-secondary">
                    <li>
                        <strong className="text-text-primary">Why VpnService Is Used:</strong> The
                        Android <code className="font-mono text-[13px]">VpnService</code> interface
                        creates a virtual local network adapter (TUN) on your device so network
                        packets from your device (or the specific apps you configure via Split
                        Tunneling) are encrypted via WireGuard® (ChaCha20-Poly1305), Hysteria 2
                        (QUIC / TLS 1.3), or VLESS/REALITY (TCP / TLS 1.3) before leaving your
                        device. When switching servers or reconnecting, {appName} replaces the TUN
                        interface atomically (zero-gap replacement) and sinks traffic into a local
                        blackhole when the Kill Switch is active.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            No Traffic Manipulation or Ad Injection:
                        </strong>{' '}
                        We never use <code className="font-mono text-[13px]">VpnService</code> to
                        inspect, log, modify, redirect, or monetize your network traffic, nor do we
                        bypass ad-blocking controls or collect browsing histories from the tunnel.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Local-Only Ephemeral Credentials:
                        </strong>{' '}
                        Your per-session WireGuard® private key, ephemeral VLESS UUID, or Hysteria 2
                        session secret is generated locally on your device and never transmitted to
                        the control plane. Only the ephemeral session credential is sent directly to
                        the chosen exit node alongside an unblinded RFC 9474 bearer token.
                    </li>
                </ul>
            </section>

            <section id="what-we-store" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        03
                    </span>
                    <h2 className="display-3">What We Store on Your Account</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    We store an account record in Cloud Firestore (
                    <code className="font-mono text-[13px] text-text-primary">
                        accounts/&#123;randomId&#125;
                    </code>
                    ) so you can sign in across sessions and so our control plane can verify whether
                    you hold an active Pro subscription or a Free Tier access window:
                </p>
                <div className="overflow-x-auto rounded-card bg-surface border border-border">
                    <table className="w-full border-collapse text-left text-[15px] leading-normal">
                        <thead>
                            <tr className="border-b border-border-emphasis font-semibold text-text-primary">
                                <th className="py-3 px-4">Account Field</th>
                                <th className="py-3 px-4">Purpose &amp; Handling</th>
                                <th className="py-3 px-4">Retention</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border text-text-secondary">
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    email
                                </td>
                                <td className="py-3 px-4">
                                    Trimmed and lowercased email address used for account login,
                                    Sign in with Google linking, and account recovery (absent for
                                    temporary Guest accounts).
                                </td>
                                <td className="py-3 px-4">Until you delete your account</td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    passwordHash
                                </td>
                                <td className="py-3 px-4">
                                    Hashed with Argon2id (or absent for Google-only and temporary
                                    Guest accounts). Plaintext passwords are never stored or logged.
                                </td>
                                <td className="py-3 px-4">Until you delete your account</td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    googleSub
                                </td>
                                <td className="py-3 px-4">
                                    Immutable Google OIDC subject identifier stored only when you
                                    sign in or link your account with Google. Never shared with VPN
                                    exit nodes or billing providers.
                                </td>
                                <td className="py-3 px-4">Until you delete your account</td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    plan
                                </td>
                                <td className="py-3 px-4">
                                    <code className="font-mono text-[13px]">free</code> or{' '}
                                    <code className="font-mono text-[13px]">paid</code>, derived
                                    from whether any store entitlement expiry is still in the
                                    future.
                                </td>
                                <td className="py-3 px-4">Until you delete your account</td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    accessExpiresAt
                                </td>
                                <td className="py-3 px-4">
                                    Timestamp of your current subscription end or active blind-token
                                    session validity window.
                                </td>
                                <td className="py-3 px-4">Until you delete your account</td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    freeQuotaMonth &amp; freeQuotaUsedBytes
                                </td>
                                <td className="py-3 px-4">
                                    Current UTC calendar month (
                                    <code className="font-mono text-[13px]">YYYY-MM</code>) and
                                    aggregate byte count used toward the 5 GB monthly Free Tier
                                    allowance (no destinations, timestamps, or server IDs are
                                    stored).
                                </td>
                                <td className="py-3 px-4">Resets monthly (deleted with account)</td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    guestDeviceKey &amp; device_quotas
                                </td>
                                <td className="py-3 px-4">
                                    Server-salted HMAC-SHA256 digest of a client-hashed app-scoped
                                    device identifier (present on Guest accounts only; cleared on
                                    upgrade). Raw Android ID never leaves the device. Used solely to
                                    enforce the 5 GB monthly Free Tier allowance across Guest
                                    reinstalls without logging any traffic.
                                </td>
                                <td className="py-3 px-4">
                                    Rolls over monthly (UTC). The device record stays after a Guest
                                    account is deleted; see section 10.
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    billingAccountToken
                                </td>
                                <td className="py-3 px-4">
                                    Opaque random UUID passed to RevenueCat, Google Play, and Apple
                                    App Store as an anonymous billing identifier so subscription
                                    renewals match your account without sharing your email or
                                    storing a payment receipt.
                                </td>
                                <td className="py-3 px-4">Until you delete your account</td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    providerExpiresAt
                                </td>
                                <td className="py-3 px-4">
                                    Per-store expiry timestamps reported by RevenueCat, Google Play,
                                    Apple App Store, or Stripe.
                                </td>
                                <td className="py-3 px-4">Until you delete your account</td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    createdAt
                                </td>
                                <td className="py-3 px-4">
                                    Timestamp when the account record was created.
                                </td>
                                <td className="py-3 px-4">Until you delete your account</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>

            <section id="no-activity-logs" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        04
                    </span>
                    <h2 className="display-3">No Activity Logs &amp; RAM-Only Nodes</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    We do <strong className="text-text-primary">not</strong> store a history of when
                    you connected, which VPN server you selected, your source IP address, your
                    assigned tunnel IP address, your DNS queries, the websites or IP addresses you
                    visit, or the unblinded connection tokens that authorize a tunnel.
                </p>
                <ul className="m-0 pl-5 max-w-[74ch] flex flex-col gap-3 text-base leading-relaxed text-text-secondary">
                    <li>
                        <strong className="text-text-primary">Volatile RAM-Only Exit Nodes:</strong>{' '}
                        VPN nodes hold active WireGuard® peers, VLESS UUIDs, and Hysteria 2 session
                        credentials in volatile process and kernel memory only, with Xray access
                        logging disabled (
                        <code className="font-mono text-[13px]">access: &quot;none&quot;</code>) and
                        Hysteria access logging disabled. They hold no database, Redis, or cloud
                        credentials and write no connection records to disk. To avoid burning tokens
                        on brief mobile sleep or Wi-Fi handoffs, an idle session credential may
                        remain resumable in RAM for up to 30 minutes (capped at 6 hours free / 24
                        hours paid); tapping Disconnect or restarting a node wipes it immediately.
                    </li>
                    <li>
                        <strong className="text-text-primary">Local Unbound DNS Resolver:</strong>{' '}
                        Each VPN exit node operates an on-box Unbound recursive resolver configured
                        with <code className="font-mono text-[13px]">logfile: &quot;&quot;</code>,{' '}
                        <code className="font-mono text-[13px]">use-syslog: no</code>, and QNAME
                        minimization (RFC 9156). DNS queries are never logged or forwarded to
                        third-party DNS providers.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Batch Spare Pre-Minting &amp; Redacted Telemetry:
                        </strong>{' '}
                        Clients pre-mint spare blind tokens in encrypted batches and replenish them
                        through the active VPN tunnel so signing time is decoupled from connection
                        time. Per-request stdout logs are suppressed on{' '}
                        <code className="font-mono text-[13px]">/v1/tokens/sign</code>,{' '}
                        <code className="font-mono text-[13px]">/v1/internal/tokens/redeem</code>,
                        and <code className="font-mono text-[13px]">/v1/session</code>; standard
                        HTTP logs record only <code className="font-mono text-[13px]">msg</code>,{' '}
                        <code className="font-mono text-[13px]">route</code>,{' '}
                        <code className="font-mono text-[13px]">status</code>,{' '}
                        <code className="font-mono text-[13px]">durationMs</code>, and error codes,
                        never your email address, IP address, or bearer token.
                    </li>
                </ul>
            </section>

            <section id="ephemeral-operational-data" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        05
                    </span>
                    <h2 className="display-3">Short-Lived Operational Keys</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    Short-lived operational state lives in Redis with strict automatic Time-To-Live
                    (TTL) expiration. Redis runs in memory only, with no snapshots or append-only
                    file. To enforce cross-node, cross-protocol single-use replay protection for{' '}
                    <code className="font-mono text-[13px]">v: 2</code> blind tokens, spent token
                    hashes (<code className="font-mono text-[13px]">spent:*</code>) store only the
                    unlinked SHA-256 token hash until the quantized 6-hour{' '}
                    <code className="font-mono text-[13px]">exp</code> slot expires (never an
                    account ID, email, or client IP):
                </p>
                <div className="overflow-x-auto rounded-card bg-surface border border-border">
                    <table className="w-full border-collapse text-left text-[15px] leading-normal">
                        <thead>
                            <tr className="border-b border-border-emphasis font-semibold text-text-primary">
                                <th className="py-3 px-4">Ephemeral Key</th>
                                <th className="py-3 px-4">Stored Value</th>
                                <th className="py-3 px-4">Automatic Expiry (TTL)</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border text-text-secondary">
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    session:&#123;id&#125;
                                </td>
                                <td className="py-3 px-4">
                                    Authenticated account ID for active app session
                                </td>
                                <td className="py-3 px-4">
                                    30 days (or revoked immediately on logout/deletion)
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    grant:&#123;id&#125;
                                </td>
                                <td className="py-3 px-4">
                                    Temporary blind-signing grant metadata
                                </td>
                                <td className="py-3 px-4">
                                    120 seconds (deleted immediately once signed)
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    nonce:&#123;value&#125; / admob-tx:&#123;id&#125;
                                </td>
                                <td className="py-3 px-4">
                                    Dormant server-side hook keys (unused while{' '}
                                    <code className="font-mono text-[13px]">ADS_ENABLED=false</code>
                                    )
                                </td>
                                <td className="py-3 px-4">
                                    Inactive by default (15m / 48h if enabled)
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    rate:&#123;bucket&#125;
                                </td>
                                <td className="py-3 px-4">
                                    Abuse-prevention counter keyed by one-way SHA-256 hash (not raw
                                    IP)
                                </td>
                                <td className="py-3 px-4">1 minute to 24 hours</td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    spent:&#123;tokenHash&#125;
                                </td>
                                <td className="py-3 px-4">
                                    Single-use blind-token nullifier (SHA-256 hash + short
                                    idempotency ID) preventing cross-node or cross-protocol token
                                    replay; contains no account ID, email, or client IP
                                </td>
                                <td className="py-3 px-4">
                                    Auto-expires at the 6-hour quantized token slot
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    tokbudget:&#123;month&#125;:*
                                </td>
                                <td className="py-3 px-4">
                                    Monthly Free Tier blind-token issuance counter enforcing the 5
                                    GB cap without session logs
                                </td>
                                <td className="py-3 px-4">Auto-expires after the UTC month</td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4 font-mono text-[13px] text-text-primary">
                                    node:&#123;id&#125;
                                </td>
                                <td className="py-3 px-4">
                                    Server heartbeat (region, endpoint, WireGuard®/Hysteria 2/VLESS
                                    capabilities, load)
                                </td>
                                <td className="py-3 px-4">90 seconds</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>

            <section id="free-tier-and-ads" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        06
                    </span>
                    <h2 className="display-3">Free Tier &amp; 5 GB Monthly Allowance (Zero Ads)</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    The Free Tier is completely{' '}
                    <strong className="text-text-primary">ad-free</strong> and ships with{' '}
                    <strong className="text-text-primary">zero third-party advertising SDKs</strong>
                    :
                </p>
                <ul className="m-0 pl-5 max-w-[74ch] flex flex-col gap-3 text-base leading-relaxed text-text-secondary">
                    <li>
                        <strong className="text-text-primary">5 GB Monthly Allowance:</strong> Free
                        accounts receive <strong>5 GB (5,368,709,120 bytes)</strong> of full-speed
                        encrypted VPN data per UTC calendar month on designated Free Tier exit
                        nodes. No speed throttling is applied while allowance remains.
                    </li>
                    <li>
                        <strong className="text-text-primary">Hard Cap &amp; Monthly Reset:</strong>{' '}
                        When the 5 GB monthly allowance is reached, the tunnel disconnects
                        immediately and offers an in-app option to upgrade to {appName} Pro for
                        unlimited data, or you may wait until the allowance automatically resets on
                        the 1st of the next UTC month.
                    </li>
                    <li>
                        <strong className="text-text-primary">Zero Ad SDK Footprint:</strong> The
                        Android application does not bundle Google Mobile Ads (AdMob), does not read
                        Advertising IDs, and does not require UMP ad-tracking consent dialogs.
                    </li>
                    <li>
                        <strong className="text-text-primary">Aggregate Counter Only:</strong> To
                        enforce the monthly allowance without activity logs, the app reports only
                        aggregate byte deltas to the control plane, never destination IPs, domains,
                        server IDs, or session history.
                    </li>
                </ul>
            </section>

            <section id="paid-tier-and-billing" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        07
                    </span>
                    <h2 className="display-3">Paid Tier &amp; Store Billing</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    <strong className="text-text-primary">{appName} Pro</strong> is offered as a
                    flexible <strong className="text-text-primary">Monthly</strong> plan or a
                    discounted <strong className="text-text-primary">Yearly</strong> plan. Android
                    in-app subscriptions are processed exclusively through{' '}
                    <strong className="text-text-primary">Google Play Billing</strong> and managed
                    via <strong className="text-text-primary">RevenueCat</strong> (using only your
                    opaque <code className="font-mono text-[13px]">billingAccountToken</code> UUID,
                    never your email address), iOS subscriptions through the{' '}
                    <strong className="text-text-primary">Apple App Store</strong>, and desktop/web
                    subscriptions through <strong className="text-text-primary">Stripe</strong>.
                    Live localized pricing is always fetched directly from your store or payment
                    provider before purchase.
                </p>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    The payment store necessarily knows that you purchased a subscription. When a
                    purchase or renewal occurs, RevenueCat or the store notifies our Control API
                    using your opaque{' '}
                    <code className="font-mono text-[13px]">billingAccountToken</code>, we update
                    your <code className="font-mono text-[13px]">plan</code> and{' '}
                    <code className="font-mono text-[13px]">accessExpiresAt</code>, and we never
                    store raw payment tokens or signed receipts. Paid connection tokens last at most
                    24 hours and are automatically rotated using blind signatures while your
                    subscription remains active.
                </p>
            </section>

            <section id="what-we-do-not-claim" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        08
                    </span>
                    <h2 className="display-3">What We Do Not Claim</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    We believe in verifiable engineering claims rather than marketing hyperbole:
                </p>
                <ul className="m-0 pl-5 max-w-[74ch] flex flex-col gap-3 text-base leading-relaxed text-text-secondary">
                    <li>
                        Registered accounts have an email address (or{' '}
                        <code className="font-mono text-[13px]">googleSub</code>) stored in our
                        account database, Guest accounts bind monthly quotas to a salted HMAC-SHA256{' '}
                        <code className="font-mono text-[13px]">guestDeviceKey</code>, and Google
                        Play, Apple, or Stripe know when a subscription purchase occurs.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Optional Android Diagnostics (Off by Default):
                        </strong>{' '}
                        The Android app bundles Firebase Crashlytics and Firebase Analytics, but
                        both are{' '}
                        <strong className="text-text-primary">
                            disabled by default in the app manifest and settings
                        </strong>{' '}
                        and are never initialized unless you explicitly opt in via{' '}
                        <code className="font-mono text-[13px]">
                            Settings &rarr; Legal &amp; Privacy &rarr; Optional Analytics &amp;
                            Crash Reports
                        </code>
                        . If you opt in, onboarding/paywall events and release crash stack traces
                        (with emails, IPs, tokens, and Advertising ID excluded) are sent to Google
                        Firebase.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Timing, Cohort &amp; Session-Resume Limits:
                        </strong>{' '}
                        A global network observer watching traffic entering and exiting a VPN node
                        may attempt timing or volume correlation, small{' '}
                        <code className="font-mono text-[13px]">(tier, kid, slot)</code> cohorts
                        reduce hiding-set size during quiet hours, and the 30-minute idle resume
                        window means an exit node can observe the same ephemeral session credential
                        if your device roams between Wi-Fi and cellular before disconnecting.
                    </li>
                    <li>
                        <strong className="text-text-primary">Verification Status:</strong>{' '}
                        Publishing open-source code does not prove what a remote hosted server
                        executes, and no independent third-party security review has been performed
                        yet. Those facts are why this Privacy Policy states{' '}
                        <strong className="text-text-primary">
                            &ldquo;no activity logs&rdquo;
                        </strong>{' '}
                        and{' '}
                        <strong className="text-text-primary">
                            &ldquo;our account server never sees the pass you use&rdquo;
                        </strong>
                        . Records of when a pass was signed and when it was used could still be
                        matched by time, so we do not claim that an account can never be linked to
                        VPN use, and we never claim that any internet service makes you &ldquo;100%
                        anonymous&rdquo; or &ldquo;untraceable.&rdquo;
                    </li>
                </ul>
            </section>

            <section id="third-party-sharing" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        09
                    </span>
                    <h2 className="display-3">Third-Party Sharing &amp; Subprocessors</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    We <strong className="text-text-primary">do not sell</strong> your personal
                    information, and we do <strong className="text-text-primary">not</strong> embed
                    any third-party advertising SDKs or collect Android Advertising IDs. Data is
                    processed only by the infrastructure, billing, and optional stability
                    diagnostics providers listed below:
                </p>
                <ul className="m-0 pl-5 max-w-[74ch] flex flex-col gap-3 text-base leading-relaxed text-text-secondary">
                    <li>
                        <strong className="text-text-primary">
                            RevenueCat &amp; Google Play Billing:
                        </strong>{' '}
                        To present in-app subscription paywalls, self-service Customer Center
                        management, optional onboarding goal preferences, and verify Android{' '}
                        <code className="font-mono text-[13px]">shuriko_pro</code> entitlements
                        using only an anonymous RevenueCat ID or your opaque{' '}
                        <code className="font-mono text-[13px]">billingAccountToken</code> UUID
                        (never your email address).
                    </li>
                    <li>
                        <strong className="text-text-primary">Apple App Store:</strong> To verify
                        iOS subscription entitlements.
                    </li>
                    <li>
                        <strong className="text-text-primary">Stripe:</strong> To verify desktop and
                        web subscription entitlements (never used for Android Play purchases, and
                        never sent your account email by our API).
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Google Sign-In &amp; Firebase Core (Google Cloud):
                        </strong>{' '}
                        Used for optional Sign in with Google (Android Credential Manager OIDC ID
                        token verification), Cloud Firestore (account records and deletion tickets),
                        and Firebase App Check (Play Integrity device attestation against automated
                        API abuse).
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Firebase Crashlytics (Opt-In Only, Disabled by Default):
                        </strong>{' '}
                        Disabled in{' '}
                        <code className="font-mono text-[13px]">AndroidManifest.xml</code> (
                        <code className="font-mono text-[13px]">
                            firebase_crashlytics_collection_enabled=false
                        </code>
                        ) and app preferences. Initialized only if you explicitly enable{' '}
                        <code className="font-mono text-[13px]">
                            Optional Analytics &amp; Crash Reports
                        </code>{' '}
                        in Settings, sending release-build stack traces, device model, OS version,
                        and app version (never emails, account IDs, IP addresses, VPN servers, DNS
                        queries, or tunnel traffic). Retained by Firebase for 90 days.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Firebase Analytics (Opt-In Only, Disabled by Default):
                        </strong>{' '}
                        Disabled in{' '}
                        <code className="font-mono text-[13px]">AndroidManifest.xml</code> (
                        <code className="font-mono text-[13px]">
                            firebase_analytics_collection_enabled=false
                        </code>
                        ) and app preferences. Initialized only if you explicitly opt in, logging
                        pseudonymous onboarding and paywall funnel events with Android Advertising
                        ID (<code className="font-mono text-[13px]">AD_ID</code>), SSAID, and ad
                        personalization explicitly disabled. VPN browsing or connection activity is
                        never sent.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Instatus (Error &amp; Health Reports):
                        </strong>{' '}
                        Where reporting is turned on, Instatus, Inc. (United States) receives
                        website script errors, errors and health figures from our API server, and
                        errors from our VPN server software. The desktop and iOS apps send crash
                        reports only after you turn them on in Settings; they are off by default.
                        The Android app does not use Instatus. Reports hold the error type, the code
                        location, and the version, plus a filtered message from the website and API
                        and the system version and device model from the apps. Before sending, we
                        remove IP addresses, emails, account and device IDs, tokens, and web
                        addresses. Reports never include DNS queries, VPN traffic, or a log of your
                        requests. Instatus keeps them for up to 30 days.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Instatus (Website Visits &amp; Page Speed):
                        </strong>{' '}
                        Where this is turned on, our home, download, guide, and location pages load
                        a script from Instatus that counts visits and measures how fast pages load,
                        so we can find and fix slow pages. Instatus receives the page address
                        without anything after a &ldquo;?&rdquo; or &ldquo;#&rdquo;, the name of the
                        website that linked to us, load times and which page element or file caused
                        them, your connection speed class, and your browser and device type. It
                        works out your country from the connection. The script sets no cookies. It
                        keeps a random visit ID in your browser&apos;s session storage, which is
                        replaced after 30 minutes without activity or 4 hours at most, and removed
                        when you close the tab. We do not link it to a {appName} account. The script
                        is never loaded on the checkout, account deletion, or legal pages. It is not
                        used for ads. Instatus keeps this data for up to 30 days.
                    </li>
                    <li>
                        <strong className="text-text-primary">Your IP Address and Instatus:</strong>{' '}
                        Your browser and our apps connect straight to Instatus, so Instatus can see
                        the IP address each report or page visit comes from. We do not add it to the
                        data. While the VPN is connected, this is normally the VPN server&apos;s
                        address.
                    </li>
                </ul>
            </section>

            <section id="retention-and-deletion" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        10
                    </span>
                    <h2 className="display-3">Retention, Deletion &amp; Your Privacy Rights</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    You have the right to access, export, or permanently delete your account data at
                    any time:
                </p>
                <ul className="m-0 pl-5 max-w-[74ch] flex flex-col gap-3 text-base leading-relaxed text-text-secondary">
                    <li>
                        <strong className="text-text-primary">Instant In-App Deletion:</strong> Open
                        the {appName} Android app and navigate to{' '}
                        <code className="font-mono text-[13px]">
                            Settings &rarr; Account &amp; Access &rarr; Delete Account Permanently
                        </code>
                        . Confirming with your password (or re-confirming via Google Sign-In for
                        Google-only accounts) immediately erases your Firestore{' '}
                        <code className="font-mono text-[13px]">accounts/&#123;id&#125;</code>{' '}
                        document and revokes all active Redis session keys.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Device Record Kept After Guest Deletion:
                        </strong>{' '}
                        If you used Guest Mode, deleting your account does not delete the device
                        usage record (<code className="font-mono text-[13px]">device_quotas</code>).
                        It holds a salted hash of your device identifier, the month, and the total
                        free data used in that month, and it keeps the 5 GB monthly allowance from
                        restarting after a deletion. It has no email address. It is no longer used
                        when the UTC month ends, and we remove past months in periodic cleanups.
                    </li>
                    <li>
                        <strong className="text-text-primary">Unused Guest Accounts:</strong> We
                        delete free Guest accounts that have not been used for 3 months in periodic
                        cleanups. Accounts with an email address or Google Sign-In, and accounts
                        that have ever had a paid plan, are not part of this cleanup.
                    </li>
                    <li>
                        <strong className="text-text-primary">Web-Based Account Deletion:</strong>{' '}
                        If you have uninstalled the app or wish to delete your data from a browser,
                        use our dedicated{' '}
                        <a
                            href="/delete-account"
                            className="text-crimson-text underline hover:text-crimson-bright"
                        >
                            Account &amp; Data Deletion Portal
                        </a>{' '}
                        at <code className="font-mono text-[13px]">/delete-account</code>. Requests
                        with your password execute immediately; passwordless tickets are durably
                        stored in Cloud Firestore (
                        <code className="font-mono text-[13px]">deletion_requests</code>) until
                        fulfilled within 72 hours.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Optional Diagnostics Control (Off by Default):
                        </strong>{' '}
                        If you previously opted in, open{' '}
                        <code className="font-mono text-[13px]">
                            Settings &rarr; Legal &amp; Privacy &rarr; Optional Analytics &amp;
                            Crash Reports
                        </code>{' '}
                        in the Android app and toggle it off to halt both Crashlytics and Analytics
                        immediately and purge unsent local crash reports.
                    </li>
                    <li>
                        <strong className="text-text-primary">Zero Node Data to Delete:</strong>{' '}
                        Because multi-protocol exit nodes (WireGuard®, Hysteria 2, and
                        VLESS/REALITY) never receive your account ID or email and store no
                        connection logs on disk, they hold no tunnel history for us to delete.
                    </li>
                </ul>
            </section>

            <section id="contact-operator" className="pt-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        11
                    </span>
                    <h2 className="display-3">Contact &amp; Data Controller</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    For privacy inquiries, data protection requests (GDPR / UK GDPR / CCPA), or
                    questions regarding this Privacy Policy, contact the service operator:
                </p>
                <dl className="m-0 py-4 border-y border-border-subtle grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    <div className="flex flex-col gap-1">
                        <dt className="label">Operator / Controller</dt>
                        <dd className="m-0 text-sm font-semibold text-text-primary">
                            {operatorName}
                        </dd>
                    </div>
                    <div className="flex flex-col gap-1">
                        <dt className="label">Privacy Contact</dt>
                        <dd className="m-0 text-sm font-semibold">
                            <a
                                href={`mailto:${contactEmail}`}
                                className="text-crimson-text no-underline hover:underline"
                            >
                                {contactEmail}
                            </a>
                        </dd>
                    </div>
                    <div className="flex flex-col gap-1">
                        <dt className="label">Support Contact</dt>
                        <dd className="m-0 text-sm font-semibold">
                            <a
                                href={`mailto:${supportEmail}`}
                                className="text-crimson-text no-underline hover:underline"
                            >
                                {supportEmail}
                            </a>
                        </dd>
                    </div>
                    <div className="flex flex-col gap-1">
                        <dt className="label">Jurisdiction &amp; Effective Date</dt>
                        <dd className="m-0 text-sm font-semibold text-text-primary">
                            {jurisdiction} · Effective {effectiveDate}
                        </dd>
                    </div>
                </dl>
            </section>
        </div>
    );
}

export default PrivacyPolicyContent;
