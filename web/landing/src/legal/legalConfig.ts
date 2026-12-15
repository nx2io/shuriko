// SPDX-License-Identifier: AGPL-3.0-only

export type LegalDocType = 'privacy' | 'terms' | 'delete-account' | 'data-safety';

export interface LegalOperatorConfig {
    operatorName: string;
    contactEmail: string;
    supportEmail: string;
    abuseEmail: string;
    jurisdiction: string;
    effectiveDate: string;
    appName: string;
    packageName: string;
}

export interface LegalTocItem {
    id: string;
    number: string;
    label: string;
}

export interface LegalDocumentMeta {
    docType: LegalDocType;
    path: string;
    badge: string;
    shortLabel: string;
    title: string;
    subtitle: string;
    metaTitle: string;
    metaDescription: string;
    toc: LegalTocItem[];
}

export const LEGAL_ROUTE_MAP: Record<string, LegalDocType> = {
    '/privacy': 'privacy',
    '/privacy.html': 'privacy',
    '/privacy-policy': 'privacy',
    '/terms': 'terms',
    '/terms.html': 'terms',
    '/terms-of-use': 'terms',
    '/delete-account': 'delete-account',
    '/delete-account.html': 'delete-account',
    '/account-deletion': 'delete-account',
    '/data-safety': 'data-safety',
    '/data-safety.html': 'data-safety',
};

export function resolveLegalOperatorConfig(
    env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {},
    overrides: Partial<LegalOperatorConfig> = {},
): LegalOperatorConfig {
    const safeEnv = env || {};
    return {
        operatorName: overrides.operatorName || safeEnv.OPERATOR_LEGAL_NAME || 'Shuriko VPN',
        contactEmail:
            overrides.contactEmail || safeEnv.OPERATOR_CONTACT_EMAIL || 'privacy@shuriko.cc',
        supportEmail:
            overrides.supportEmail || safeEnv.OPERATOR_SUPPORT_EMAIL || 'support@shuriko.cc',
        abuseEmail: overrides.abuseEmail || safeEnv.OPERATOR_ABUSE_EMAIL || 'abuse@shuriko.cc',
        jurisdiction: overrides.jurisdiction || safeEnv.OPERATOR_JURISDICTION || 'Switzerland',
        effectiveDate: overrides.effectiveDate || safeEnv.EFFECTIVE_DATE || '2026-12-15',
        appName: overrides.appName || safeEnv.APP_NAME || 'Shuriko VPN',
        packageName: overrides.packageName || safeEnv.ANDROID_PACKAGE_NAME || 'dev.shuriko.vpn',
    };
}

export const PRIVACY_TOC_ITEMS: LegalTocItem[] = [
    { id: 'who-we-are', number: '01', label: 'Who We Are & Scope' },
    { id: 'vpn-service-disclosure', number: '02', label: 'Android VpnService Disclosure' },
    { id: 'what-we-store', number: '03', label: 'What We Store on Your Account' },
    { id: 'no-activity-logs', number: '04', label: 'No Activity Logs & RAM-Only Nodes' },
    { id: 'ephemeral-operational-data', number: '05', label: 'Short-Lived Operational Keys' },
    { id: 'free-tier-and-ads', number: '06', label: 'Free Tier & 2 GB Monthly Allowance' },
    { id: 'paid-tier-and-billing', number: '07', label: 'Paid Tier & Store Billing' },
    { id: 'what-we-do-not-claim', number: '08', label: 'What We Do Not Claim' },
    { id: 'third-party-sharing', number: '09', label: 'Third-Party Sharing & Subprocessors' },
    { id: 'retention-and-deletion', number: '10', label: 'Retention, Deletion & Privacy Rights' },
    { id: 'contact-operator', number: '11', label: 'Contact & Data Controller' },
];

export const TERMS_TOC_ITEMS: LegalTocItem[] = [
    { id: 'acceptance', number: '01', label: 'Acceptance of Terms' },
    { id: 'service-architecture', number: '02', label: 'Service Description & Blind Tokens' },
    { id: 'accounts-and-guests', number: '03', label: 'Accounts, Guest Sessions & Security' },
    { id: 'free-tier-terms', number: '04', label: 'Free Tier & 2 GB Monthly Allowance' },
    { id: 'subscriptions-billing', number: '05', label: 'Pro Subscriptions, Renewals & Refunds' },
    { id: 'acceptable-use', number: '06', label: 'Acceptable Use Policy (AUP)' },
    { id: 'intellectual-property', number: '07', label: 'Intellectual Property & Trademarks' },
    { id: 'disclaimers-liability', number: '08', label: 'Warranties & Limitation of Liability' },
    { id: 'termination-governing-law', number: '09', label: 'Termination & Governing Law' },
];

export const DELETION_TOC_ITEMS: LegalTocItem[] = [
    { id: 'in-app-deletion', number: '01', label: 'Method 1: Instant In-App Deletion' },
    { id: 'web-deletion-request', number: '02', label: 'Method 2: Web Deletion Request Form' },
    { id: 'data-erasure-schedule', number: '03', label: 'What Is Deleted vs. Retained' },
    { id: 'subscription-warning', number: '04', label: 'Active Google Play Subscriptions' },
];

export const DATA_SAFETY_TOC_ITEMS: LegalTocItem[] = [
    { id: 'play-data-safety-matrix', number: '01', label: 'Google Play Data Safety Matrix' },
    { id: 'never-collected', number: '02', label: 'Data Never Collected or Logged' },
    { id: 'android-permissions', number: '03', label: 'Android Permissions Audit' },
    { id: 'security-practices', number: '04', label: 'Encryption & Security Declarations' },
];

export const LEGAL_DOCUMENTS: Record<LegalDocType, LegalDocumentMeta> = {
    privacy: {
        docType: 'privacy',
        path: '/privacy',
        badge: 'Google Play Store Compliance · Privacy Policy',
        shortLabel: 'Privacy Policy',
        title: 'Privacy Policy — Zero Activity Logs & VpnService Disclosure',
        subtitle:
            'Complete disclosure of account storage, RFC 9474 v2 blind-token unlinkability, multi-protocol RAM-only exit nodes (WireGuard®, Hysteria 2, VLESS/REALITY), Android VpnService usage, opt-in diagnostics (off by default), and data deletion rights.',
        metaTitle: 'Privacy Policy — Shuriko VPN (No Activity Logs & VpnService Disclosure)',
        metaDescription:
            'Official Shuriko VPN Privacy Policy for Google Play and App Stores. Zero activity logs, multi-protocol RAM-only nodes (WireGuard, Hysteria 2, VLESS), RFC 9474 blind tokens, and opt-in diagnostics disabled by default.',
        toc: PRIVACY_TOC_ITEMS,
    },
    terms: {
        docType: 'terms',
        path: '/terms',
        badge: 'Google Play Store Compliance · Terms of Use',
        shortLabel: 'Terms of Use',
        title: 'Terms of Use & Acceptable Use Policy',
        subtitle:
            'Service terms governing Shuriko VPN multi-protocol tunnels, Free Tier (ad-free 2 GB/month allowance), opt-in diagnostics, Pro subscriptions across Google Play, App Store, and Stripe, and network abuse rules.',
        metaTitle: 'Terms of Use — Shuriko VPN',
        metaDescription:
            'Official Shuriko VPN Terms of Use, Acceptable Use Policy, Free Tier bandwidth policy, and Pro subscription terms.',
        toc: TERMS_TOC_ITEMS,
    },
    'delete-account': {
        docType: 'delete-account',
        path: '/delete-account',
        badge: 'Google Play User Data Policy · Account Deletion',
        shortLabel: 'Account & Data Deletion',
        title: 'Account & Data Deletion Portal',
        subtitle:
            'Delete your Shuriko VPN account immediately inside the Android app or submit a verifiable web deletion request without reinstalling the application.',
        metaTitle: 'Delete Account & Data — Shuriko VPN Compliance Portal',
        metaDescription:
            'Official Shuriko VPN Account and Data Deletion page required by Google Play. Step-by-step in-app deletion guide and interactive web deletion request form.',
        toc: DELETION_TOC_ITEMS,
    },
    'data-safety': {
        docType: 'data-safety',
        path: '/data-safety',
        badge: 'Google Play Store Compliance · Data Safety & Permissions',
        shortLabel: 'Play Data Safety',
        title: 'Google Play Data Safety & Android Permission Audit',
        subtitle:
            'Line-by-line verification of our Google Play Data Safety declarations, ephemeral Redis keys, and least-privilege AndroidManifest.xml permissions.',
        metaTitle: 'Data Safety & Android Permissions — Shuriko VPN',
        metaDescription:
            'Complete Google Play Data Safety matrix and Android permission audit (BIND_VPN_SERVICE, Split Tunneling, foreground service) for Shuriko VPN.',
        toc: DATA_SAFETY_TOC_ITEMS,
    },
};
