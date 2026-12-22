// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { ShieldAlert } from 'lucide-react';
import type { LegalOperatorConfig } from '../../legal/legalConfig.ts';

interface TermsOfUseContentProps {
    config: LegalOperatorConfig;
}

export function TermsOfUseContent({ config }: TermsOfUseContentProps) {
    const {
        operatorName,
        supportEmail,
        abuseEmail,
        jurisdiction,
        effectiveDate,
        appName,
        packageName,
    } = config;

    return (
        <div className="flex flex-col divide-y divide-border-subtle">
            <section id="acceptance" className="pb-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-bold text-crimson-text">01</span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                        Acceptance of Terms
                    </h2>
                </div>
                <p className="text-sm sm:text-[15px] leading-relaxed text-text-secondary m-0">
                    These Terms of Use (&ldquo;Terms&rdquo;) constitute a binding agreement between
                    you and <strong className="text-text-primary">{operatorName}</strong> governing
                    your access to and use of the{' '}
                    <strong className="text-text-primary">{appName}</strong> Android application (
                    <code className="font-mono text-xs text-text-primary">{packageName}</code>), iOS
                    and desktop clients, APIs, multi-protocol VPN exit nodes (WireGuard®, Hysteria
                    2, and VLESS/REALITY), and web portal (collectively, the &ldquo;Service&rdquo;).
                    By downloading, installing, creating an account, or connecting to the Service,
                    you agree to abide by these Terms and our{' '}
                    <a
                        href="/privacy"
                        className="text-crimson-text underline hover:text-crimson-bright"
                    >
                        Privacy Policy
                    </a>
                    .
                </p>
            </section>

            <section id="service-architecture" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-bold text-crimson-text">02</span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                        Service Description &amp; Unlinkable Blind Tokens
                    </h2>
                </div>
                <p className="text-sm sm:text-[15px] leading-relaxed text-text-secondary m-0">
                    {appName} provides encrypted network routing across{' '}
                    <strong className="text-text-primary">
                        WireGuard®, Hysteria 2, and VLESS/REALITY
                    </strong>{' '}
                    with automatic protocol fallback, zero-gap tunnel replacement, and a blackhole
                    Kill Switch. Tunnel sessions are authorized using IETF RFC 9474 (
                    <code className="font-mono text-xs">RSAPBSSA-SHA384-PSS-Randomized</code>)
                    partially blind RSA signatures whose metadata omits your server and protocol
                    selection. While our architecture prevents linking your account identity to your
                    VPN exit traffic, you acknowledge that no network security tool can guarantee
                    immunity from endpoint compromise, user-side malware, or global traffic-timing
                    correlation.
                </p>
                <p className="text-sm sm:text-[15px] leading-relaxed text-text-secondary m-0">
                    The Android client bundles optional{' '}
                    <strong className="text-text-primary">Firebase Crashlytics</strong> and{' '}
                    <strong className="text-text-primary">Firebase Analytics</strong> (with Android
                    Advertising ID disabled), both{' '}
                    <strong className="text-text-primary">disabled by default (opt-in only)</strong>
                    . Neither SDK is initialized unless you explicitly enable{' '}
                    <code className="font-mono text-xs">
                        Settings &rarr; Legal &amp; Privacy &rarr; Optional Analytics &amp; Crash
                        Reports
                    </code>
                    , as detailed in our{' '}
                    <a
                        href="/privacy"
                        className="text-crimson-text underline hover:text-crimson-bright"
                    >
                        Privacy Policy
                    </a>
                    .
                </p>
            </section>

            <section id="accounts-and-guests" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-bold text-crimson-text">03</span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                        Accounts, Guest Sessions &amp; Credential Security
                    </h2>
                </div>
                <ul className="m-0 pl-5 flex flex-col gap-2.5 text-sm leading-relaxed text-text-secondary">
                    <li>
                        <strong className="text-text-primary">Registered Accounts:</strong> You may
                        register using a valid email address and password. You are responsible for
                        maintaining the confidentiality of your credentials.
                    </li>
                    <li>
                        <strong className="text-text-primary">Guest Mode:</strong> The app allows
                        temporary Guest sessions for Free Tier access. Guest sessions are bound to
                        your local device session token; if you clear app storage or uninstall the
                        app before upgrading your Guest session to an email account in{' '}
                        <code className="font-mono text-xs">Settings</code>, your temporary session
                        state cannot be recovered.
                    </li>
                    <li>
                        <strong className="text-text-primary">Age Requirement:</strong> You must be
                        at least 18 years of age (or the age of legal majority in your jurisdiction)
                        to purchase a subscription or enter into these Terms.
                    </li>
                </ul>
            </section>

            <section id="free-tier-terms" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-bold text-crimson-text">04</span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                        Free Tier &amp; 2 GB Monthly Allowance
                    </h2>
                </div>
                <p className="text-sm sm:text-[15px] leading-relaxed text-text-secondary m-0">
                    To keep our Free Tier sustainable, fast, and completely ad-free without selling
                    user data, Free Tier usage is governed by a transparent monthly data cap:
                </p>
                <ul className="m-0 pl-5 flex flex-col gap-2.5 text-sm leading-relaxed text-text-secondary">
                    <li>
                        <strong className="text-text-primary">
                            2 GB Monthly Allowance (Zero Ads):
                        </strong>{' '}
                        Free accounts receive <strong>2 GB (2,147,483,648 bytes)</strong> of
                        full-speed encrypted VPN transfer per UTC calendar month on designated Free
                        Tier servers with no advertising SDKs and no speed throttling while
                        allowance remains.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Hard Cap &amp; Instant Upgrade:
                        </strong>{' '}
                        Upon reaching the 2 GB monthly limit, your active Free Tier tunnel
                        disconnects immediately and you are prompted to upgrade to {appName} Pro for
                        unlimited data. Unused free data does not roll over; the 2 GB allowance
                        resets automatically on the 1st of each UTC month.
                    </li>
                    <li>
                        <strong className="text-text-primary">
                            Network Integrity &amp; Fair Capacity:
                        </strong>{' '}
                        Automated network-level traffic management and rate limiting protect shared
                        relay capacity against automated abuse without inspecting or logging
                        browsing activity.
                    </li>
                </ul>
            </section>

            <section id="subscriptions-billing" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-bold text-crimson-text">05</span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                        Pro Subscriptions, Auto-Renewal, Cancellation &amp; Refunds
                    </h2>
                </div>
                <p className="text-sm sm:text-[15px] leading-relaxed text-text-secondary m-0">
                    Upgrading to <strong className="text-text-primary">{appName} Pro</strong>{' '}
                    (available on a flexible <strong className="text-text-primary">Monthly</strong>{' '}
                    plan or a discounted <strong className="text-text-primary">Yearly</strong> plan)
                    removes the 2 GB monthly data cap on the same exit nodes, covers up to 5 devices, and issues
                    24-hour auto-rotating blind tokens:
                </p>
                <ul className="m-0 pl-5 flex flex-col gap-2.5 text-sm leading-relaxed text-text-secondary">
                    <li>
                        <strong className="text-text-primary">
                            Google Play, Apple App Store &amp; Stripe Billing:
                        </strong>{' '}
                        Android subscriptions are billed through Google Play (managed via
                        RevenueCat), iOS subscriptions through the Apple App Store, and desktop/web
                        subscriptions through Stripe. Where an introductory welcome offer (such as a
                        discounted first month) is shown before checkout, the subscription
                        automatically renews at the disclosed standard rate unless cancelled at
                        least 24 hours before the renewal date.
                    </li>
                    <li>
                        <strong className="text-text-primary">Cancel Anytime:</strong> You can
                        manage or cancel your subscription anytime in Google Play (
                        <code className="font-mono text-xs">
                            Profile &rarr; Payments &amp; subscriptions &rarr; Subscriptions
                        </code>
                        ), Apple App Store account settings, or your Stripe billing portal. Deleting
                        your {appName} account inside the app does <em>not</em> automatically cancel
                        an active store subscription; cancel in your store or billing portal to stop
                        future recurring charges.
                    </li>
                    <li>
                        <strong className="text-text-primary">Refunds:</strong> Google Play
                        subscription refunds are governed by Google Play&apos;s refund policies. If
                        a store notifies our API of a refund or revocation, your account entitlement
                        reverts to <code className="font-mono text-xs">free</code> and any
                        previously minted paid blind token expires within at most 24 hours.
                    </li>
                </ul>
            </section>

            <section id="acceptable-use" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-bold text-crimson-text">06</span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                        Acceptable Use Policy (AUP)
                    </h2>
                </div>
                <p className="text-sm sm:text-[15px] leading-relaxed text-text-secondary m-0">
                    You agree not to misuse the Service or our multi-protocol VPN exit
                    infrastructure. You are strictly prohibited from using {appName} to:
                </p>
                <ul className="m-0 pl-5 flex flex-col gap-2.5 text-sm leading-relaxed text-text-secondary">
                    <li>
                        Transmit child sexual abuse material (CSAM) or content that exploits minors.
                    </li>
                    <li>
                        Launch distributed denial-of-service (DDoS) attacks, port scans, brute-force
                        intrusion attempts, botnet command-and-control traffic, or malware
                        distribution.
                    </li>
                    <li>
                        Send unsolicited bulk messages (spam), phishing campaigns, or conduct
                        cryptographic/financial fraud.
                    </li>
                    <li>
                        Scrape, attack, or reverse-engineer our control plane APIs, blind-signing
                        endpoints, or Firebase App Check attestation mechanisms.
                    </li>
                </ul>
                <div className="p-4 sm:p-5 rounded-card bg-crimson-container/40 border border-crimson/35 flex flex-col gap-2">
                    <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-crimson-text">
                        <ShieldAlert size={14} aria-hidden="true" />
                        <span>Zero-Log Network Protection</span>
                    </div>
                    <p className="text-xs sm:text-sm leading-relaxed text-text-primary m-0">
                        Because exit nodes maintain zero user activity logs, we protect
                        infrastructure integrity using automated stateless firewall rules (
                        <code className="font-mono text-xs">nftables</code>), egress abuse filters,
                        and per-peer bandwidth shaping rather than inspecting individual user
                        traffic. Network abuse reports may be directed to{' '}
                        <a
                            href={`mailto:${abuseEmail}`}
                            className="text-crimson-text underline hover:text-crimson-bright"
                        >
                            {abuseEmail}
                        </a>
                        .
                    </p>
                </div>
            </section>

            <section id="intellectual-property" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-bold text-crimson-text">07</span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                        Intellectual Property &amp; Trademarks
                    </h2>
                </div>
                <p className="text-sm sm:text-[15px] leading-relaxed text-text-secondary m-0">
                    The {appName} name, emblem, Sumi-e &amp; Washi interface design, and original
                    software components are owned by {operatorName} and its contributors.
                    &ldquo;WireGuard&rdquo; and the &ldquo;WireGuard&rdquo; logo are registered
                    trademarks of Jason A. Donenfeld. Android and Google Play are trademarks of
                    Google LLC.
                </p>
            </section>

            <section id="disclaimers-liability" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-bold text-crimson-text">08</span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                        Disclaimer of Warranties &amp; Limitation of Liability
                    </h2>
                </div>
                <p className="text-sm sm:text-[15px] leading-relaxed text-text-secondary m-0">
                    THE SERVICE IS PROVIDED ON AN &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo;
                    BASIS WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED, INCLUDING BUT
                    NOT LIMITED TO IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
                    PURPOSE, OR UNINTERRUPTED NETWORK THROUGHPUT. TO THE MAXIMUM EXTENT PERMITTED BY
                    APPLICABLE LAW, {operatorName.toUpperCase()} SHALL NOT BE LIABLE FOR ANY
                    INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR ANY LOSS
                    OF DATA OR PROFITS, EXCEEDING THE TOTAL AMOUNT PAID BY YOU TO{' '}
                    {operatorName.toUpperCase()} IN THE TWELVE (12) MONTHS PRECEDING THE CLAIM.
                </p>
            </section>

            <section id="termination-governing-law" className="pt-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs font-bold text-crimson-text">09</span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                        Account Termination &amp; Governing Law
                    </h2>
                </div>
                <p className="text-sm sm:text-[15px] leading-relaxed text-text-secondary m-0">
                    You may terminate these Terms at any time by permanently deleting your account
                    via the Android application or via{' '}
                    <a
                        href="/delete-account"
                        className="text-crimson-text underline hover:text-crimson-bright"
                    >
                        /delete-account
                    </a>
                    . These Terms shall be governed by and construed in accordance with the laws of{' '}
                    <strong className="text-text-primary">{jurisdiction}</strong>, without regard to
                    conflict-of-law principles.
                </p>
                <dl className="m-0 py-4 border-y border-border-subtle grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    <div className="flex flex-col gap-1">
                        <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                            Legal Entity / Operator
                        </dt>
                        <dd className="m-0 text-sm font-semibold text-text-primary">
                            {operatorName}
                        </dd>
                    </div>
                    <div className="flex flex-col gap-1">
                        <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                            Governing Law
                        </dt>
                        <dd className="m-0 text-sm font-semibold text-text-primary">
                            {jurisdiction}
                        </dd>
                    </div>
                    <div className="flex flex-col gap-1">
                        <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                            Legal &amp; Support
                        </dt>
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
                        <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-text-muted">
                            Last Updated
                        </dt>
                        <dd className="m-0 text-sm font-semibold text-text-primary">
                            {effectiveDate}
                        </dd>
                    </div>
                </dl>
            </section>
        </div>
    );
}

export default TermsOfUseContent;
