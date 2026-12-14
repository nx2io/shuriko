// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import {
    ErrorCode,
    type Offering,
    type Package,
    PackageType,
    type PricingPhase,
    Purchases,
    PurchasesError,
} from '@revenuecat/purchases-js';
import {
    AlertCircle,
    ArrowLeft,
    CheckCircle2,
    Loader2,
    Lock,
    RefreshCw,
    ShieldCheck,
    Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PRO_PLAN_FEATURES } from '../../data/landingData.ts';
import FinalCtaFooter from '../FinalCtaFooter.tsx';
import Navbar from '../Navbar.tsx';

const THEME_STORAGE_KEY = 'shuriko_landing_theme';

export interface CheckoutInitialState {
    sessionToken: string | null;
    interval: 'monthly' | 'yearly';
    packageId: string | null;
}

interface BackendCheckoutSession {
    sessionId: string;
    billingAccountToken: string;
    interval: 'monthly' | 'yearly';
    packageId?: string;
    plan: 'free' | 'paid';
    accessExpiresAt: number | null;
    revenueCatWebApiKey: string;
    offeringId?: string;
    entitlementId: string;
    customerPortalUrl?: string | null;
    managementUrl?: string | null;
}

interface BackendCompleteResponse {
    plan: 'free' | 'paid';
    accessExpiresAt: number | null;
    managementUrl?: string | null;
    error?: string;
}

type CheckoutPhase =
    | 'missing_session'
    | 'loading_session'
    | 'session_error'
    | 'ready'
    | 'purchasing'
    | 'activating'
    | 'activated';

function formatIsoDurationLabel(duration: string | null | undefined): string | null {
    if (!duration) return null;
    const match = duration
        .trim()
        .toUpperCase()
        .match(/^P(\d+)([DWMY])$/);
    if (!match) return null;
    const count = Number(match[1]);
    const unitCode = match[2];
    const unitMap: Record<string, string> = {
        D: count === 1 ? 'day' : 'days',
        W: count === 1 ? 'week' : 'weeks',
        M: count === 1 ? 'month' : 'months',
        Y: count === 1 ? 'year' : 'years',
    };
    const unit = unitMap[unitCode];
    if (!unit) return null;
    return `${count} ${unit}`;
}

function isYearlyPackage(pkg: Package): boolean {
    const id = pkg.identifier.toLowerCase();
    const dur = pkg.product.normalPeriodDuration?.toUpperCase();
    return (
        pkg.packageType === PackageType.Annual ||
        id.includes('annual') ||
        id.includes('year') ||
        dur === 'P1Y' ||
        dur === 'P12M'
    );
}

function isMonthlyPackage(pkg: Package): boolean {
    const id = pkg.identifier.toLowerCase();
    const dur = pkg.product.normalPeriodDuration?.toUpperCase();
    return (
        pkg.packageType === PackageType.Monthly ||
        id.includes('month') ||
        dur === 'P1M' ||
        dur === 'P30D'
    );
}

function computeIntroDiscountPercent(
    baseAmountMicros: number,
    baseDuration: string | null | undefined,
    introPhase: PricingPhase | null | undefined,
): number | null {
    if (!introPhase?.price || baseAmountMicros <= 0) return null;
    const introMicros = introPhase.price.amountMicros;
    if (introMicros <= 0) return null;
    const baseDur = baseDuration?.trim().toUpperCase();
    const introDur = introPhase.periodDuration?.trim().toUpperCase();
    const comparableBase =
        (baseDur === 'P1Y' || baseDur === 'P12M') && (introDur === 'P1M' || introDur === 'P30D')
            ? baseAmountMicros / 12
            : baseAmountMicros;
    if (comparableBase <= introMicros) return null;
    const pct = Math.round(((comparableBase - introMicros) / comparableBase) * 100);
    return pct > 0 && pct < 100 ? pct : null;
}

function computeAnnualSavingsPercent(packages: Package[]): number | null {
    const monthly = packages.find(isMonthlyPackage);
    const yearly = packages.find(isYearlyPackage);
    if (!monthly || !yearly) return null;
    if (monthly.product.price.currency !== yearly.product.price.currency) return null;
    const annualized = monthly.product.price.amountMicros * 12;
    const yearlyMicros = yearly.product.price.amountMicros;
    if (annualized <= 0 || yearlyMicros <= 0 || annualized <= yearlyMicros) return null;
    const pct = Math.round(((annualized - yearlyMicros) / annualized) * 100);
    return pct > 0 ? pct : null;
}

function selectInitialPackage(
    packages: Package[],
    preferredPackageId: string | null | undefined,
    preferredInterval: 'monthly' | 'yearly',
): Package | null {
    if (packages.length === 0) return null;
    if (preferredPackageId) {
        const byId = packages.find((pkg) => pkg.identifier === preferredPackageId);
        if (byId) return byId;
    }
    if (preferredInterval === 'yearly') {
        const yearly = packages.find(isYearlyPackage);
        if (yearly) return yearly;
    } else {
        const monthly = packages.find(isMonthlyPackage);
        if (monthly) return monthly;
    }
    return packages[0] ?? null;
}

function formatExpiryDate(ms: number | null): string | null {
    if (!ms || !Number.isFinite(ms)) return null;
    try {
        return new Intl.DateTimeFormat(undefined, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
        }).format(new Date(ms));
    } catch {
        return null;
    }
}

export function CheckoutApp({ initialState }: { initialState: CheckoutInitialState }) {
    const [theme, setTheme] = useState<'dark' | 'light'>('dark');
    const [phase, setPhase] = useState<CheckoutPhase>(
        initialState.sessionToken ? 'loading_session' : 'missing_session',
    );
    const [session, setSession] = useState<BackendCheckoutSession | null>(null);
    const [offering, setOffering] = useState<Offering | null>(null);
    const [selectedPackageId, setSelectedPackageId] = useState<string | null>(
        initialState.packageId,
    );
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [activatedExpiryMs, setActivatedExpiryMs] = useState<number | null>(null);
    const [managementUrl, setManagementUrl] = useState<string | null>(null);
    const [checkoutMountVisible, setCheckoutMountVisible] = useState(false);

    const purchasesRef = useRef<Purchases | null>(null);
    const checkoutMountRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const resolveTheme = (): 'dark' | 'light' => {
            try {
                const stored = localStorage.getItem(THEME_STORAGE_KEY);
                if (stored === 'light' || stored === 'dark') return stored;
            } catch {
                // Ignore storage errors.
            }
            if (window.matchMedia?.('(prefers-color-scheme: light)').matches) {
                return 'light';
            }
            return 'dark';
        };
        const initial = resolveTheme();
        setTheme(initial);
        document.documentElement.dataset.theme = initial;
    }, []);

    const handleToggleTheme = () => {
        const nextTheme = theme === 'dark' ? 'light' : 'dark';
        setTheme(nextTheme);
        document.documentElement.dataset.theme = nextTheme;
        try {
            localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        } catch {
            // Ignore storage errors.
        }
    };

    const loadSessionAndOfferings = useCallback(async () => {
        const token = initialState.sessionToken;
        if (!token) {
            setPhase('missing_session');
            return;
        }
        setPhase('loading_session');
        setErrorMessage(null);

        try {
            const sessionRes = await fetch(
                `/api/checkout/session?token=${encodeURIComponent(token)}`,
                { cache: 'no-store' },
            );
            const sessionBody = (await sessionRes.json()) as BackendCheckoutSession & {
                error?: string;
            };
            if (!sessionRes.ok || !sessionBody.billingAccountToken) {
                setPhase('session_error');
                setErrorMessage(
                    sessionRes.status === 404
                        ? 'This checkout link has expired. Return to the Shuriko VPN desktop app and click Subscribe again.'
                        : sessionBody.error ||
                              'Could not load your checkout session from the Shuriko API.',
                );
                return;
            }

            setSession(sessionBody);
            setManagementUrl(sessionBody.managementUrl ?? sessionBody.customerPortalUrl ?? null);

            if (sessionBody.plan === 'paid') {
                setActivatedExpiryMs(sessionBody.accessExpiresAt);
                setPhase('activated');
                return;
            }

            if (!sessionBody.revenueCatWebApiKey) {
                setPhase('session_error');
                setErrorMessage(
                    'Web billing is not configured on the API server yet. Please try again later.',
                );
                return;
            }

            const purchases = Purchases.isConfigured()
                ? Purchases.getSharedInstance()
                : Purchases.configure({
                      apiKey: sessionBody.revenueCatWebApiKey,
                      appUserId: sessionBody.billingAccountToken,
                  });
            purchasesRef.current = purchases;

            const offerings = await purchases.getOfferings();
            const targetOffering =
                (sessionBody.offeringId ? offerings.all[sessionBody.offeringId] : null) ??
                offerings.current;

            if (!targetOffering || targetOffering.availablePackages.length === 0) {
                setPhase('session_error');
                setErrorMessage(
                    'No active subscription plans are currently available for your region.',
                );
                return;
            }

            setOffering(targetOffering);
            const initialPkg = selectInitialPackage(
                targetOffering.availablePackages,
                sessionBody.packageId ?? initialState.packageId,
                sessionBody.interval ?? initialState.interval,
            );
            setSelectedPackageId(initialPkg?.identifier ?? null);
            setPhase('ready');
        } catch (err) {
            setPhase('session_error');
            setErrorMessage(
                err instanceof Error
                    ? err.message
                    : 'Unable to initialize Shuriko Pro checkout. Please retry.',
            );
        }
    }, [initialState.interval, initialState.packageId, initialState.sessionToken]);

    useEffect(() => {
        if (initialState.sessionToken) {
            void loadSessionAndOfferings();
        }
    }, [initialState.sessionToken, loadSessionAndOfferings]);

    const packages = useMemo(() => {
        const list = offering?.availablePackages ?? [];
        return [...list].sort((a, b) => {
            const aYear = isYearlyPackage(a) ? 0 : 1;
            const bYear = isYearlyPackage(b) ? 0 : 1;
            return aYear - bYear;
        });
    }, [offering]);

    const annualSavingsPercent = useMemo(() => computeAnnualSavingsPercent(packages), [packages]);

    const selectedPackage = useMemo(
        () => packages.find((pkg) => pkg.identifier === selectedPackageId) ?? packages[0] ?? null,
        [packages, selectedPackageId],
    );

    const reconcileWithBackend = useCallback(async (token: string) => {
        for (let attempt = 0; attempt < 4; attempt++) {
            try {
                const res = await fetch('/api/checkout/complete', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ token }),
                });
                if (res.ok) {
                    const body = (await res.json()) as BackendCompleteResponse;
                    if (body.plan === 'paid') {
                        setActivatedExpiryMs(body.accessExpiresAt);
                        if (body.managementUrl) {
                            setManagementUrl(body.managementUrl);
                        }
                        return true;
                    }
                }
            } catch {
                // Retry briefly while payment processor / entitlement propagates.
            }
            if (attempt < 3) {
                await new Promise((resolve) => setTimeout(resolve, 1000));
            }
        }
        return false;
    }, []);

    const handleStartPayment = async () => {
        const purchases = purchasesRef.current;
        const token = initialState.sessionToken;
        if (!purchases || !selectedPackage || !token) return;

        setErrorMessage(null);
        setPhase('purchasing');
        setCheckoutMountVisible(true);

        // Allow React to mount the target container before invoking purchase().
        await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

        try {
            const isDark = theme === 'dark';
            await purchases.purchase({
                rcPackage: selectedPackage,
                purchaseOption: selectedPackage.product.defaultSubscriptionOption ?? undefined,
                htmlTarget: checkoutMountRef.current ?? undefined,
                skipSuccessPage: true,
                termsAndConditionsUrl: `${window.location.origin}/terms`,
                brandingAppearanceOverride: {
                    color_buttons_primary: '#c8372d',
                    color_buttons_primary_text: '#fcfbf7',
                    color_accent: '#f06354',
                    color_error: '#f06354',
                    color_page_bg: isDark ? '#141210' : '#ffffff',
                    color_form_bg: isDark ? '#1c1917' : '#f7f5f0',
                    color_product_info_bg: isDark ? '#1c1917' : '#f7f5f0',
                    font: 'Plus Jakarta Sans',
                    shapes: 'rounded',
                    show_product_description: true,
                },
            });

            setCheckoutMountVisible(false);
            setPhase('activating');

            const activated = await reconcileWithBackend(token);
            setPhase('activated');
            if (!activated) {
                setErrorMessage(
                    'Payment completed. Your desktop app will unlock automatically within a few seconds — click Check Subscription Status in the app if needed.',
                );
            }
        } catch (err) {
            setCheckoutMountVisible(false);
            if (err instanceof PurchasesError && err.errorCode === ErrorCode.UserCancelledError) {
                setPhase('ready');
                return;
            }
            setPhase('ready');
            setErrorMessage(
                err instanceof Error
                    ? err.message
                    : 'Payment could not be completed. Please try again.',
            );
        }
    };

    const selectedIntro = selectedPackage?.product.introPricePhase;
    const selectedTrial = selectedPackage?.product.freeTrialPhase;
    const selectedCtaPrice =
        selectedIntro?.price?.formattedPrice ?? selectedPackage?.product.price.formattedPrice;

    return (
        <div className="min-h-screen flex flex-col bg-canvas text-text-primary font-sans antialiased overflow-x-clip">
            <a
                href="#main-content"
                className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] btn-md rounded-inner bg-crimson text-[#fcfbf7] font-semibold no-underline"
            >
                Skip to main content
            </a>

            <Navbar theme={theme} onToggleTheme={handleToggleTheme} isSubPage />

            <main
                id="main-content"
                tabIndex={-1}
                className="flex-1 pt-24 pb-16 sm:pt-30 sm:pb-24 focus:outline-none"
            >
                <div className="max-w-[1040px] mx-auto px-4 sm:px-8 flex flex-col gap-8">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <a
                            href="/"
                            className="inline-flex items-center gap-2 text-xs font-semibold text-text-secondary hover:text-text-primary no-underline"
                        >
                            <ArrowLeft size={14} aria-hidden="true" />
                            <span>Back to Shuriko VPN</span>
                        </a>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xs bg-surface border border-border-subtle font-mono text-[11px] font-semibold text-text-secondary">
                            <Lock size={12} className="text-emerald" aria-hidden="true" />
                            <span>Unlinkable Desktop Session Checkout</span>
                        </span>
                    </div>

                    {phase === 'missing_session' && (
                        <section className="rounded-section bg-surface border border-border p-6 sm:p-10 flex flex-col gap-5 max-w-2xl">
                            <span className="badge-pill self-start rounded-xs bg-crimson-container text-on-crimson-container font-mono text-xs font-bold">
                                DESKTOP CHECKOUT
                            </span>
                            <h1 className="font-display text-2xl sm:text-3xl font-bold text-text-primary m-0">
                                Start Checkout from Shuriko VPN Desktop
                            </h1>
                            <p className="text-sm text-text-secondary leading-relaxed m-0">
                                To keep your subscription completely unlinkable from your web
                                browsing and avoid requiring a separate web login, launch checkout
                                directly from the Shuriko Pro screen inside the desktop app.
                            </p>
                            <div className="flex flex-wrap gap-3 pt-2">
                                <a
                                    href="/#download"
                                    className="btn-md rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] text-sm font-semibold no-underline"
                                >
                                    Download Shuriko VPN
                                </a>
                                <a
                                    href="/#pricing"
                                    className="btn-md rounded-inner bg-surface-high hover:bg-surface-highest border border-border text-sm font-semibold text-text-primary no-underline"
                                >
                                    View Plans
                                </a>
                            </div>
                        </section>
                    )}

                    {(phase === 'loading_session' || phase === 'activating') && (
                        <section className="rounded-section bg-surface border border-border p-8 sm:p-12 flex flex-col items-center text-center gap-4">
                            <Loader2
                                size={28}
                                className="animate-spin text-crimson-text"
                                aria-hidden="true"
                            />
                            <h1 className="font-display text-xl sm:text-2xl font-bold text-text-primary m-0">
                                {phase === 'activating'
                                    ? 'Activating Shuriko Pro on your account…'
                                    : 'Loading your Shuriko Pro paywall…'}
                            </h1>
                            <p className="text-sm text-text-secondary max-w-md m-0">
                                {phase === 'activating'
                                    ? 'Verifying your subscription directly with the billing backend.'
                                    : 'Fetching live localized pricing and introductory offers.'}
                            </p>
                        </section>
                    )}

                    {phase === 'session_error' && (
                        <section className="rounded-section bg-surface border border-crimson p-6 sm:p-10 flex flex-col gap-5 max-w-2xl">
                            <div className="flex items-center gap-3 text-crimson-text">
                                <AlertCircle size={20} aria-hidden="true" />
                                <h1 className="font-display text-xl font-bold text-text-primary m-0">
                                    Checkout Unavailable
                                </h1>
                            </div>
                            <p className="text-sm text-text-secondary leading-relaxed m-0">
                                {errorMessage ||
                                    'Could not load this checkout session. Please launch checkout again from the Shuriko VPN desktop app.'}
                            </p>
                            <div className="flex flex-wrap gap-3">
                                <button
                                    type="button"
                                    onClick={() => void loadSessionAndOfferings()}
                                    className="btn-md gap-2 rounded-inner bg-surface-high hover:bg-surface-highest border border-border text-sm font-semibold text-text-primary cursor-pointer"
                                >
                                    <RefreshCw size={14} aria-hidden="true" />
                                    <span>Retry</span>
                                </button>
                                <a
                                    href="/"
                                    className="btn-md rounded-inner bg-crimson hover:bg-crimson-bright text-[#fcfbf7] text-sm font-semibold no-underline"
                                >
                                    Return Home
                                </a>
                            </div>
                        </section>
                    )}

                    {phase === 'activated' && (
                        <section className="rounded-section bg-surface border border-emerald p-6 sm:p-10 flex flex-col gap-5 max-w-2xl">
                            <div className="flex items-center gap-3">
                                <CheckCircle2
                                    size={26}
                                    className="text-emerald shrink-0"
                                    aria-hidden="true"
                                />
                                <div>
                                    <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-emerald">
                                        SHURIKO PRO ACTIVE
                                    </span>
                                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-text-primary m-0">
                                        You are upgraded to Shuriko Pro
                                    </h1>
                                </div>
                            </div>
                            <p className="text-sm text-text-secondary leading-relaxed m-0">
                                {errorMessage ??
                                    'Unlimited encrypted data and all 10 global 10 Gbps exit locations are now unlocked. Return to the Shuriko VPN desktop app — it will refresh automatically.'}
                            </p>
                            {formatExpiryDate(activatedExpiryMs) && (
                                <div className="rounded-inner bg-surface-low border border-border-subtle px-4 py-3 text-xs text-text-secondary font-mono">
                                    Current period active through{' '}
                                    <strong className="text-text-primary">
                                        {formatExpiryDate(activatedExpiryMs)}
                                    </strong>
                                </div>
                            )}
                            <div className="flex flex-wrap gap-3 pt-1">
                                {managementUrl && (
                                    <a
                                        href={managementUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="btn-md rounded-inner bg-surface-high hover:bg-surface-highest border border-border text-sm font-semibold text-text-primary no-underline"
                                    >
                                        Manage Subscription
                                    </a>
                                )}
                                <a
                                    href="/"
                                    className="btn-md rounded-inner bg-emerald text-[#0e0d0c] text-sm font-semibold no-underline"
                                >
                                    Done
                                </a>
                            </div>
                        </section>
                    )}

                    {(phase === 'ready' || phase === 'purchasing') && (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                            {/* Left: Branded Shuriko Pro Paywall Hero */}
                            <section className="lg:col-span-5 rounded-section bg-surface border border-border p-6 sm:p-8 flex flex-col gap-6">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-bold uppercase tracking-[0.08em] text-crimson-text">
                                        Shuriko Pro
                                    </span>
                                    <span className="badge-pill rounded-xs bg-emerald-container text-emerald font-mono text-[11px] font-bold">
                                        NO WEB LOGIN NEEDED
                                    </span>
                                </div>

                                <div className="flex flex-col gap-2">
                                    <h1 className="font-display text-3xl font-bold leading-[1.1] tracking-[-0.02em] text-text-primary m-0">
                                        Unlimited VPN, zero data caps
                                    </h1>
                                    <p className="text-sm text-text-secondary leading-relaxed m-0">
                                        Connected to your desktop app via an unlinkable session
                                        token. Your payment never connects to what you browse.
                                    </p>
                                </div>

                                <ul className="m-0 p-0 list-none flex flex-col gap-3 pt-4 border-t border-border-subtle">
                                    {PRO_PLAN_FEATURES.map((item) => (
                                        <li
                                            key={item}
                                            className="flex items-start gap-2.5 text-sm text-text-primary"
                                        >
                                            <ShieldCheck
                                                size={16}
                                                className="text-emerald shrink-0 mt-0.5"
                                                aria-hidden="true"
                                            />
                                            <span>{item}</span>
                                        </li>
                                    ))}
                                </ul>

                                <div className="rounded-inner bg-surface-low border border-border-subtle p-3.5 text-xs text-text-muted leading-relaxed">
                                    30-day money-back guarantee · Cancel anytime · Instant sync to
                                    your desktop client.
                                </div>
                            </section>

                            {/* Right: Live RevenueCat Plans + Embedded Checkout */}
                            <section className="lg:col-span-7 rounded-section bg-surface border border-crimson p-6 sm:p-8 flex flex-col gap-5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2 className="font-display text-xl font-bold text-text-primary m-0">
                                        Choose your plan
                                    </h2>
                                    <span className="font-mono text-xs text-text-muted">
                                        Live localized pricing
                                    </span>
                                </div>

                                {errorMessage && (
                                    <div
                                        role="alert"
                                        className="rounded-inner bg-crimson-container/40 border border-crimson px-4 py-3 text-xs text-text-primary flex items-start gap-2.5"
                                    >
                                        <AlertCircle
                                            size={15}
                                            className="text-crimson-text shrink-0 mt-0.5"
                                            aria-hidden="true"
                                        />
                                        <span>{errorMessage}</span>
                                    </div>
                                )}

                                <div className="flex flex-col gap-3">
                                    {packages.map((pkg) => {
                                        const isSelected =
                                            selectedPackage?.identifier === pkg.identifier;
                                        const yearly = isYearlyPackage(pkg);
                                        const product = pkg.product;
                                        const intro = product.introPricePhase;
                                        const trial = product.freeTrialPhase;
                                        const introPct = computeIntroDiscountPercent(
                                            product.price.amountMicros,
                                            product.normalPeriodDuration,
                                            intro,
                                        );

                                        const badge = introPct
                                            ? `${introPct}% OFF INTRO`
                                            : trial
                                              ? `${(formatIsoDurationLabel(trial.periodDuration) ?? 'FREE').toUpperCase()} TRIAL`
                                              : yearly && annualSavingsPercent
                                                ? `SAVE ${annualSavingsPercent}%`
                                                : null;

                                        const primaryPrice =
                                            intro?.price?.formattedPrice ??
                                            product.price.formattedPrice;
                                        const periodWord = yearly ? 'year' : 'month';
                                        const equivMonthly =
                                            intro?.pricePerMonth?.formattedPrice ??
                                            product.defaultSubscriptionOption?.base.pricePerMonth
                                                ?.formattedPrice ??
                                            null;

                                        const subtitle = intro?.price
                                            ? `Intro offer ${intro.price.formattedPrice}${
                                                  formatIsoDurationLabel(intro.periodDuration)
                                                      ? ` for ${formatIsoDurationLabel(intro.periodDuration)}`
                                                      : ''
                                              }, then ${product.price.formattedPrice} / ${periodWord}`
                                            : trial
                                              ? `Free for ${formatIsoDurationLabel(trial.periodDuration) ?? 'trial'}, then ${product.price.formattedPrice} / ${periodWord}`
                                              : yearly && equivMonthly
                                                ? `${equivMonthly} / month billed annually`
                                                : `Billed ${product.price.formattedPrice} every ${periodWord}`;

                                        return (
                                            <button
                                                key={pkg.identifier}
                                                type="button"
                                                disabled={phase === 'purchasing'}
                                                onClick={() => setSelectedPackageId(pkg.identifier)}
                                                aria-pressed={isSelected}
                                                className={`w-full text-left rounded-card p-4 sm:p-5 border transition-colors cursor-pointer flex items-center justify-between gap-4 ${
                                                    isSelected
                                                        ? 'bg-crimson-container/25 border-crimson'
                                                        : 'bg-surface-low hover:bg-surface-high border-border'
                                                }`}
                                            >
                                                <div className="flex flex-col gap-1 min-w-0">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-display text-base font-bold text-text-primary">
                                                            {yearly ? 'Yearly Pro' : 'Monthly Pro'}
                                                        </span>
                                                        {badge && (
                                                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-xs bg-crimson text-[#fcfbf7] font-mono text-[11px] font-bold">
                                                                <Sparkles
                                                                    size={10}
                                                                    aria-hidden="true"
                                                                />
                                                                {badge}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span className="text-xs text-text-secondary">
                                                        {subtitle}
                                                    </span>
                                                </div>

                                                <div className="text-right shrink-0">
                                                    <div className="font-display text-xl font-bold text-text-primary tabular-nums">
                                                        {primaryPrice}
                                                    </div>
                                                    <div className="font-mono text-[11px] text-text-muted">
                                                        {intro?.price
                                                            ? 'introductory'
                                                            : `/ ${periodWord}`}
                                                    </div>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>

                                {!checkoutMountVisible && (
                                    <button
                                        type="button"
                                        disabled={!selectedPackage || phase === 'purchasing'}
                                        onClick={() => void handleStartPayment()}
                                        className="btn-lg w-full rounded-inner bg-crimson hover:bg-crimson-bright disabled:opacity-60 text-[#fcfbf7] text-sm font-semibold border-0 cursor-pointer"
                                    >
                                        {selectedTrial
                                            ? 'Start Free Trial & Subscribe'
                                            : selectedCtaPrice
                                              ? `Subscribe to Shuriko Pro · ${selectedCtaPrice}`
                                              : 'Subscribe to Shuriko Pro'}
                                    </button>
                                )}

                                {/* Definite height (not just min-h-*) is required because @revenuecat/purchases-js
                                    mounts #layout-query-container with `height: 100%; container-type: size`,
                                    which collapses to 0px if its parent has `height: auto`. */}
                                <div
                                    id="shuriko-rc-checkout-mount"
                                    ref={checkoutMountRef}
                                    className={
                                        checkoutMountVisible
                                            ? 'relative w-full h-[680px] sm:h-[760px] rounded-card border border-border overflow-hidden bg-surface-low'
                                            : 'hidden'
                                    }
                                />

                                <p className="text-[11px] text-text-muted leading-relaxed m-0">
                                    By subscribing, you agree to the{' '}
                                    <a href="/terms" className="text-text-secondary underline">
                                        Terms of Use
                                    </a>{' '}
                                    and{' '}
                                    <a href="/privacy" className="text-text-secondary underline">
                                        Privacy Policy
                                    </a>
                                    .
                                </p>
                            </section>
                        </div>
                    )}
                </div>
            </main>

            <FinalCtaFooter />
        </div>
    );
}

export default CheckoutApp;
