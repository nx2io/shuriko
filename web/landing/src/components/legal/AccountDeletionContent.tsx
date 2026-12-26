// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Check, ShieldCheck, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import type { LegalOperatorConfig } from '../../legal/legalConfig.ts';

interface AccountDeletionContentProps {
    config: LegalOperatorConfig;
}

type DeletionScopeOption = 'account' | 'both';

interface DeletionReceipt {
    ticketId: string;
    email: string;
    scopeLabel: string;
    statusLabel: string;
    note: string;
}

const SCOPE_OPTIONS: { id: DeletionScopeOption; label: string }[] = [
    { id: 'account', label: 'VPN Account Only' },
    { id: 'both', label: 'Full VPN Account & Portal Records' },
];

export function AccountDeletionContent({ config }: AccountDeletionContentProps) {
    const { operatorName, contactEmail, appName, packageName } = config;
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [scope, setScope] = useState<DeletionScopeOption>('account');
    const [reason, setReason] = useState('');
    const [website, setWebsite] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [receipt, setReceipt] = useState<DeletionReceipt | null>(null);

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError('');

        const cleanEmail = email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            setError('Please enter the valid email address associated with your account.');
            return;
        }
        if (password && password.length < 10) {
            setError(
                'Password must be at least 10 characters for immediate erasure, or leave blank for a 72h deletion ticket.',
            );
            return;
        }

        setSubmitting(true);
        try {
            const payload: Record<string, string> = {
                email: cleanEmail,
                scope,
                reason: reason.trim(),
                website: website.trim(),
            };
            if (password) {
                payload.password = password;
            }

            const response = await fetch('/api/account-deletion', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const body = (await response.json()) as {
                ok?: boolean;
                error?: string;
                ticketId?: string;
                status?: string;
                storage?: string;
            };

            if (!response.ok || !body.ok) {
                throw new Error(body.error || 'Could not submit deletion request.');
            }

            const ticketId = body.ticketId || 'DEL-VERIFIED';
            const immediate = body.status === 'deleted_immediately';
            const scopeLabel =
                SCOPE_OPTIONS.find((opt) => opt.id === scope)?.label ?? 'VPN Account Only';

            setReceipt({
                ticketId,
                email: cleanEmail,
                scopeLabel,
                statusLabel: immediate ? 'Erased Immediately' : 'Queued (Max 72h)',
                note: immediate
                    ? `Account data for ${cleanEmail} erased immediately (Reference ${ticketId}).`
                    : `Deletion request ${ticketId} recorded (${body.storage || 'firestore'}). Save this reference ID.`,
            });
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not submit deletion request.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleReset = () => {
        setReceipt(null);
        setEmail('');
        setPassword('');
        setReason('');
        setWebsite('');
        setError('');
    };

    return (
        <div className="flex flex-col divide-y divide-border">
            <div className="pb-10 flex flex-col gap-6">
                <div className="p-4 sm:p-5 rounded-card bg-emerald-container/40 border border-emerald/35 flex flex-col gap-2">
                    <div className="inline-flex items-center gap-2 text-base font-semibold text-emerald">
                        <ShieldCheck size={14} aria-hidden="true" />
                        <span>
                            Google Play User Data Policy · Official Account Deletion Resource
                        </span>
                    </div>
                    <p className="max-w-[74ch] text-[15px] leading-relaxed text-text-primary m-0">
                        This page provides the official web-based account and data deletion
                        mechanism for <strong>{appName}</strong> (Android package{' '}
                        <code className="font-mono text-[13px]">{packageName}</code>, operated by{' '}
                        <strong>{operatorName}</strong>). You can erase your account immediately
                        from inside the Android app or submit a web deletion request below without
                        reinstalling the application.
                    </p>
                </div>

                <section id="in-app-deletion" className="flex flex-col gap-4">
                    <div className="flex items-baseline gap-3">
                        <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                            01
                        </span>
                        <h2 className="display-3">
                            Method 1: Instant Self-Service Deletion in the Android App
                        </h2>
                    </div>
                    <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                        If you still have the {appName} app installed on your Android device, you
                        can permanently erase your account and all active sessions in seconds:
                    </p>
                    <ol className="m-0 p-0 list-none max-w-[74ch] flex flex-col gap-3 text-base leading-relaxed text-text-secondary">
                        <li className="flex items-start gap-3">
                            <span className="font-semibold text-text-primary shrink-0">1.</span>
                            <span>
                                <strong className="text-text-primary">Open Settings:</strong> Launch{' '}
                                <strong className="text-text-primary">{appName}</strong> and tap the
                                gear icon in the top-right header to open{' '}
                                <code className="font-mono text-[13px]">Settings</code>.
                            </span>
                        </li>
                        <li className="flex items-start gap-3">
                            <span className="font-semibold text-text-primary shrink-0">2.</span>
                            <span>
                                <strong className="text-text-primary">
                                    Locate Account &amp; Access:
                                </strong>{' '}
                                Scroll to the{' '}
                                <code className="font-mono text-[13px]">ACCOUNT &amp; ACCESS</code>{' '}
                                section at the bottom of the Settings screen.
                            </span>
                        </li>
                        <li className="flex items-start gap-3">
                            <span className="font-semibold text-text-primary shrink-0">3.</span>
                            <span>
                                <strong className="text-text-primary">
                                    Confirm Permanent Deletion:
                                </strong>{' '}
                                Tap{' '}
                                <code className="font-mono text-[13px]">
                                    Delete Account Permanently
                                </code>{' '}
                                (or{' '}
                                <code className="font-mono text-[13px]">
                                    Delete Guest Data Permanently
                                </code>{' '}
                                for Guest sessions), confirm the warning prompt, and enter your
                                account password. Your Firestore{' '}
                                <code className="font-mono text-[13px]">
                                    accounts/&#123;id&#125;
                                </code>{' '}
                                record and active Redis{' '}
                                <code className="font-mono text-[13px]">
                                    session:&#123;id&#125;
                                </code>{' '}
                                keys are erased immediately via{' '}
                                <code className="font-mono text-[13px]">DELETE /v1/account</code>.
                            </span>
                        </li>
                    </ol>
                </section>
            </div>

            <section id="web-deletion-request" className="py-10 flex flex-col gap-5">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        02
                    </span>
                    <h2 className="display-3">Method 2: Web Account &amp; Data Deletion Request</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    If you have already uninstalled the {appName} app, submit the form below.
                    Providing your account password erases your VPN account immediately when the
                    Control API is connected; passwordless requests are durably recorded in Cloud
                    Firestore with a verifiable reference ticket and processed within{' '}
                    <strong className="text-text-primary">72 hours</strong>.
                </p>

                {receipt ? (
                    <div
                        id="deletion-receipt-card"
                        aria-live="polite"
                        className="enter-disclosure rounded-section bg-surface border border-emerald/45 p-6 flex flex-col gap-5"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-border-subtle">
                            <span className="inline-flex items-center gap-1.5 text-base font-semibold text-emerald">
                                <Check size={14} aria-hidden="true" />
                                <span>Deletion Request Logged</span>
                            </span>
                            <span className="font-mono text-[13px] font-bold text-text-primary">
                                TICKET · {receipt.ticketId}
                            </span>
                        </div>

                        <dl className="m-0 grid grid-cols-1 sm:grid-cols-3 gap-4 text-[15px]">
                            <div className="flex flex-col gap-1">
                                <dt className="label">Target Email</dt>
                                <dd className="m-0 font-semibold text-text-primary break-all">
                                    {receipt.email}
                                </dd>
                            </div>
                            <div className="flex flex-col gap-1">
                                <dt className="label">Erasure Scope</dt>
                                <dd className="m-0 font-semibold text-text-primary">
                                    {receipt.scopeLabel}
                                </dd>
                            </div>
                            <div className="flex flex-col gap-1">
                                <dt className="label">Status &amp; SLA</dt>
                                <dd className="m-0 font-semibold text-emerald">
                                    {receipt.statusLabel}
                                </dd>
                            </div>
                        </dl>

                        <div className="pt-4 border-t border-border-subtle flex flex-wrap items-center justify-between gap-4">
                            <span className="text-sm text-text-secondary">{receipt.note}</span>
                            <button
                                type="button"
                                onClick={handleReset}
                                className="btn-md rounded-inner bg-band hover:bg-surface-high border border-border text-text-primary font-semibold cursor-pointer"
                            >
                                Submit Another Request
                            </button>
                        </div>
                    </div>
                ) : (
                    <form
                        id="account-deletion-form"
                        onSubmit={handleSubmit}
                        noValidate
                        className="rounded-section bg-surface border border-border p-6 flex flex-col gap-5"
                    >
                        <div className="flex flex-col gap-2">
                            <label
                                htmlFor="deletion-email"
                                className="flex items-center justify-between gap-2 text-[15px] font-semibold text-text-primary"
                            >
                                <span>Account Email Address</span>
                                <span className="text-sm font-medium text-text-secondary">
                                    Required
                                </span>
                            </label>
                            <input
                                type="email"
                                id="deletion-email"
                                name="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="you@domain.com"
                                autoComplete="email"
                                required
                                className="w-full px-3.5 py-2.5 rounded-inner bg-canvas border border-border text-sm text-text-primary placeholder:text-text-muted"
                            />
                        </div>

                        <div className="flex flex-col gap-2">
                            <label
                                htmlFor="deletion-password"
                                className="flex flex-wrap items-center justify-between gap-2 text-[15px] font-semibold text-text-primary"
                            >
                                <span>Account Password (For Instant Erasure)</span>
                                <span className="text-sm font-medium text-text-muted">
                                    Optional · Leave blank for 72h ticket
                                </span>
                            </label>
                            <input
                                type="password"
                                id="deletion-password"
                                name="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Enter password to erase immediately, or leave blank"
                                autoComplete="current-password"
                                minLength={10}
                                maxLength={200}
                                className="w-full px-3.5 py-2.5 rounded-inner bg-canvas border border-border text-sm text-text-primary placeholder:text-text-muted"
                            />
                        </div>

                        <fieldset className="border-0 m-0 p-0 flex flex-col gap-2">
                            <legend className="text-[15px] font-semibold text-text-primary mb-1">
                                Data Scope to Erase
                            </legend>
                            <div className="segmented-track flex-wrap self-start rounded-inner bg-band border border-border">
                                {SCOPE_OPTIONS.map((opt) => {
                                    const active = scope === opt.id;
                                    return (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() => setScope(opt.id)}
                                            className={`btn-tab rounded-xs font-semibold border-0 cursor-pointer ${
                                                active
                                                    ? 'bg-ink-pill-bg text-ink-pill-fg'
                                                    : 'bg-transparent text-text-secondary hover:text-text-primary'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </fieldset>

                        <div className="flex flex-col gap-2">
                            <label
                                htmlFor="deletion-reason"
                                className="flex items-center justify-between gap-2 text-[15px] font-semibold text-text-primary"
                            >
                                <span>Additional Notes</span>
                                <span className="text-sm font-medium text-text-muted">
                                    Optional
                                </span>
                            </label>
                            <input
                                type="text"
                                id="deletion-reason"
                                name="reason"
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                placeholder="Optional note (e.g., uninstalled Android app)"
                                maxLength={500}
                                className="w-full px-3.5 py-2.5 rounded-inner bg-canvas border border-border text-sm text-text-primary placeholder:text-text-muted"
                            />
                        </div>

                        {/* Honeypot field for automated spam bots */}
                        <div className="sr-only" aria-hidden="true">
                            <label htmlFor="deletion-website">Website</label>
                            <input
                                type="text"
                                id="deletion-website"
                                name="website"
                                value={website}
                                onChange={(e) => setWebsite(e.target.value)}
                                tabIndex={-1}
                                autoComplete="off"
                            />
                        </div>

                        {error && (
                            <div
                                role="alert"
                                className="p-3 rounded-inner bg-crimson-container/50 border border-crimson/40 text-sm font-medium text-on-crimson-container"
                            >
                                {error}
                            </div>
                        )}

                        <button
                            type="submit"
                            id="submit-deletion-btn"
                            disabled={submitting}
                            className="btn-lg self-start rounded-inner btn-primary text-sm font-semibold border-0 cursor-pointer disabled:opacity-50"
                        >
                            <Trash2 size={15} aria-hidden="true" />
                            <span>
                                {submitting
                                    ? 'Submitting Deletion Request...'
                                    : 'Request Permanent Data Deletion'}
                            </span>
                        </button>
                    </form>
                )}
            </section>

            <section id="data-erasure-schedule" className="py-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        03
                    </span>
                    <h2 className="display-3">Data Erasure &amp; Retention Schedule</h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    In compliance with Google Play&apos;s Data Safety and Account Deletion
                    requirements, the table below details what happens to each category of data when
                    your account is deleted:
                </p>
                <div className="overflow-x-auto rounded-card bg-surface border border-border">
                    <table className="w-full border-collapse text-left text-[15px] leading-normal">
                        <thead>
                            <tr className="border-b border-border-emphasis font-semibold text-text-primary">
                                <th className="py-3 px-4">Data Category</th>
                                <th className="py-3 px-4">Action Upon Account Deletion</th>
                                <th className="py-3 px-4">Retention Period After Request</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border text-text-secondary">
                            <tr>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">Account Record</strong> (
                                    <code className="font-mono text-[13px]">
                                        accounts/&#123;id&#125;
                                    </code>
                                    : email, Argon2id/Firebase Auth credential, plan,{' '}
                                    <code className="font-mono text-[13px]">
                                        billingAccountToken
                                    </code>
                                    )
                                </td>
                                <td className="py-3 px-4">
                                    Permanently deleted from Cloud Firestore &amp; Firebase Auth
                                </td>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">Immediate</strong>{' '}
                                    (in-app) or within{' '}
                                    <strong className="text-text-primary">72 hours</strong> (web
                                    request)
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">
                                        Guest Device Usage Record
                                    </strong>{' '}
                                    (<code className="font-mono text-[13px]">device_quotas</code>:
                                    salted device hash, month, total free data used)
                                </td>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">Not deleted</strong> with
                                    a Guest account. It keeps the 2 GB monthly allowance from
                                    restarting and has no email address.
                                </td>
                                <td className="py-3 px-4">
                                    Used until the UTC month ends, then removed in a periodic
                                    cleanup
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">
                                        Unused Free Guest Accounts
                                    </strong>
                                </td>
                                <td className="py-3 px-4">
                                    Deleted without a request. Accounts with an email address,
                                    Google Sign-In, or a past or current paid plan are not included.
                                </td>
                                <td className="py-3 px-4">
                                    After 3 months without use, in a periodic cleanup
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">
                                        Active Login Sessions
                                    </strong>{' '}
                                    (
                                    <code className="font-mono text-[13px]">
                                        session:&#123;id&#125;
                                    </code>
                                    )
                                </td>
                                <td className="py-3 px-4">
                                    Immediately revoked and purged from memory-backed Redis
                                </td>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">Immediate</strong>
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">
                                        Ephemeral Token Nullifiers &amp; Rate Counters
                                    </strong>{' '}
                                    (<code className="font-mono text-[13px]">spent:*</code>,{' '}
                                    <code className="font-mono text-[13px]">tokbudget:*</code>,{' '}
                                    <code className="font-mono text-[13px]">rate:*</code>)
                                </td>
                                <td className="py-3 px-4">
                                    Hold no browsing activity; automatically evicted by Redis TTL
                                    (6-hour slot for{' '}
                                    <code className="font-mono text-[13px]">spent:*</code>)
                                </td>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">
                                        Automatic TTL expiry
                                    </strong>{' '}
                                    (1 minute to 6 hours; monthly for quota buckets)
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">
                                        Optional Crash Logs &amp; App Diagnostics
                                    </strong>{' '}
                                    (Firebase Crashlytics &amp; Analytics — Off by Default)
                                </td>
                                <td className="py-3 px-4">
                                    Disabled by default unless you explicitly opted in. Toggling{' '}
                                    <code className="font-mono text-[13px]">
                                        Optional Analytics &amp; Crash Reports
                                    </code>{' '}
                                    off in Settings halts collection immediately and purges unsent
                                    local reports.
                                </td>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">
                                        0 seconds if not opted in
                                    </strong>{' '}
                                    (90-day Firebase expiry if opted in; Advertising ID disabled)
                                </td>
                            </tr>
                            <tr>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">
                                        VPN Tunnel &amp; Browsing History
                                    </strong>
                                </td>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">Never collected.</strong>{' '}
                                    Multi-protocol exit nodes (WireGuard®, Hysteria 2,
                                    VLESS/REALITY) operate in volatile RAM only with zero activity
                                    logs.
                                </td>
                                <td className="py-3 px-4">
                                    <strong className="text-text-primary">0 seconds</strong> (never
                                    stored)
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>

            <section id="subscription-warning" className="pt-10 flex flex-col gap-4">
                <div className="flex items-baseline gap-3">
                    <span className="font-display text-xl font-bold text-text-muted tabular-nums">
                        04
                    </span>
                    <h2 className="display-3">
                        Important Note Regarding Active Google Play Subscriptions
                    </h2>
                </div>
                <p className="max-w-[74ch] text-base leading-relaxed text-text-secondary m-0">
                    Deleting your {appName} account erases your account record on our servers, but
                    because Google Play Billing is managed directly by Google, you should also
                    verify that auto-renewal is cancelled in the Google Play Store app (
                    <code className="font-mono text-[13px]">
                        Payments &amp; subscriptions &rarr; Subscriptions
                    </code>
                    ) to ensure Google Play does not bill you on future renewal dates. Need manual
                    assistance? Email{' '}
                    <a
                        href={`mailto:${contactEmail}`}
                        className="text-crimson-text underline hover:text-crimson-bright"
                    >
                        {contactEmail}
                    </a>
                    .
                </p>
            </section>
        </div>
    );
}

export default AccountDeletionContent;
