import Footer from '../../components/Footer.jsx'
import Header from '../../components/Header.jsx'
import ShurikoIcon from '../../components/ShurikoIcon.jsx'
import WaitlistContext, { useWaitlistContext } from '../../context/WaitlistContext.jsx'
import AccountDeletionContent, { DELETION_TOC_ITEMS } from './AccountDeletionContent.jsx'
import DataSafetyContent, { DATA_SAFETY_TOC_ITEMS } from './DataSafetyContent.jsx'
import PlayStoreKitContent, { PLAY_STORE_KIT_TOC_ITEMS } from './PlayStoreKitContent.jsx'
import PrivacyPolicyContent, { PRIVACY_TOC_ITEMS } from './PrivacyPolicyContent.jsx'
import TermsOfUseContent, { TERMS_TOC_ITEMS } from './TermsOfUseContent.jsx'

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap'

export const LEGAL_DOCUMENTS = {
  privacy: {
    docType: 'privacy',
    path: '/privacy',
    badge: 'GOOGLE PLAY STORE COMPLIANCE · PRIVACY POLICY',
    shortLabel: 'Privacy Policy',
    icon: 'shield-check',
    title: 'Privacy Policy — Zero Activity Logs & VpnService Disclosure',
    subtitle:
      'Complete disclosure of account storage, RFC 9474 blind-token unlinkability, Android VpnService usage, optional Firebase Crashlytics & Analytics diagnostics, and data deletion rights.',
    metaTitle: 'Privacy Policy — Shuriko VPN (No Activity Logs & VpnService Disclosure)',
    metaDescription:
      'Official Shuriko VPN Privacy Policy for Google Play and Android App Stores. Zero activity logs, RAM-only WireGuard nodes, RFC 9474 blind tokens, and opt-out Firebase diagnostics.',
    toc: PRIVACY_TOC_ITEMS,
  },
  terms: {
    docType: 'terms',
    path: '/terms',
    badge: 'GOOGLE PLAY STORE COMPLIANCE · TERMS OF USE',
    shortLabel: 'Terms of Use',
    icon: 'scale',
    title: 'Terms of Use & Acceptable Use Policy',
    subtitle:
      'Service terms governing Shuriko VPN Free Tier (ad-free 2 GB/month allowance), optional crash diagnostics, Google Play subscriptions, and network abuse rules.',
    metaTitle: 'Terms of Use — Shuriko VPN',
    metaDescription:
      'Official Shuriko VPN Terms of Use, Acceptable Use Policy, Free Tier bandwidth policy, and Google Play subscription terms.',
    toc: TERMS_TOC_ITEMS,
  },
  'delete-account': {
    docType: 'delete-account',
    path: '/delete-account',
    badge: 'GOOGLE PLAY USER DATA POLICY · ACCOUNT DELETION',
    shortLabel: 'Account & Data Deletion',
    icon: 'trash',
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
    badge: 'GOOGLE PLAY STORE COMPLIANCE · DATA SAFETY & PERMISSIONS',
    shortLabel: 'Play Data Safety',
    icon: 'lock',
    title: 'Google Play Data Safety & Android Permission Audit',
    subtitle:
      'Line-by-line verification of our Google Play Data Safety declarations, ephemeral Redis keys, and least-privilege AndroidManifest.xml permissions.',
    metaTitle: 'Data Safety & Android Permissions — Shuriko VPN',
    metaDescription:
      'Complete Google Play Data Safety matrix and Android permission audit (BIND_VPN_SERVICE, Split Tunneling, foreground service) for Shuriko VPN.',
    toc: DATA_SAFETY_TOC_ITEMS,
  },
  'play-store-assets': {
    docType: 'play-store-assets',
    path: '/play-store-assets',
    badge: 'GOOGLE PLAY CONSOLE · STORE LISTING & GRAPHICS KIT',
    shortLabel: 'Play Store Kit',
    icon: 'device-mobile',
    title: 'Google Play Store Listing & Asset Kit',
    subtitle:
      'Production-ready 1024×500 Feature Graphic, 6 framed 1080×1920 (9:16) Phone Screenshots, and Google Play Metadata Policy-compliant App Name, Short Description, and Full Description.',
    metaTitle: 'Google Play Store Assets & Listing Kit — Shuriko VPN',
    metaDescription:
      'Download the official Shuriko VPN Google Play Store 1024x500 Feature Graphic, 6 1080x1920 9:16 Phone Screenshots, and policy-compliant store descriptions.',
    toc: PLAY_STORE_KIT_TOC_ITEMS,
  },
}

function LegalComplianceBody({ docConfig }) {
  const { operatorName, contactEmail, jurisdiction, effectiveDate, packageName } =
    useWaitlistContext()

  return (
    <main className="legal-page-container relative z-10 w-full max-w-[1280px] mx-auto px-5 sm:px-7 pt-10 md:pt-14 lg:pt-20 pb-16 flex flex-col gap-6 flex-1">
      {/* Sub-Navigation Bar across all Store Compliance Pages */}
      <nav
        className="legal-subnav-bar flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-card bg-surface border border-border"
        aria-label="Store compliance documents"
      >
        <div className="legal-subnav-tabs flex flex-wrap items-center gap-1.5">
          {Object.values(LEGAL_DOCUMENTS).map((item) => {
            const isActive = item.docType === docConfig.docType
            return (
              <a
                key={item.docType}
                href={item.path}
                className={`legal-subnav-tab inline-flex items-center gap-1.5 px-3.5 py-2 rounded-inner text-text-secondary no-underline text-[12.5px] font-medium border border-transparent transition-colors ${isActive ? 'active' : ''}`}
                aria-current={isActive ? 'page' : undefined}
              >
                <ShurikoIcon name={item.icon} size={14} />
                <span>{item.shortLabel}</span>
              </a>
            )
          })}
        </div>

        <div className="legal-subnav-actions flex flex-wrap items-center gap-2">
          <a
            href="/"
            className="legal-back-home-link inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner bg-surface-low border border-border text-text-secondary text-xs font-medium no-underline hover:border-text-muted hover:text-text-primary transition-colors"
          >
            <ShurikoIcon name="arrow-left" size={13} />
            <span>Waitlist &amp; Simulator</span>
          </a>
          <button
            type="button"
            id="copy-store-url-btn"
            className="legal-copy-url-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner bg-surface-low border border-border text-text-secondary text-xs font-medium cursor-pointer hover:border-text-muted hover:text-text-primary transition-colors"
            data-store-path={docConfig.path}
          >
            <ShurikoIcon name="copy" size={13} />
            <span id="copy-store-url-label">Copy Store URL ({docConfig.path})</span>
          </button>
        </div>
      </nav>

      {/* Document Hero Header */}
      <section className="legal-hero-card p-6 sm:p-8 rounded-section bg-surface border border-border flex flex-col gap-3.5">
        <div className="legal-hero-top-row flex flex-wrap items-center justify-between gap-2.5">
          <span className="eyebrow-badge inline-flex items-center gap-2 font-display text-[11px] font-semibold tracking-[0.1em] uppercase text-crimson">
            <span
              className="eyebrow-dot w-1.5 h-1.5 rounded-full bg-crimson shrink-0"
              aria-hidden="true"
            ></span>
            <span>{docConfig.badge}</span>
          </span>
          <span className="legal-package-pill inline-flex items-center gap-1.5 px-2.5 py-1 rounded-inner bg-surface-low border border-border font-display text-[11px] font-medium text-text-secondary">
            <ShurikoIcon name="device-mobile" size={13} />
            <span>Android Package: {packageName}</span>
          </span>
        </div>

        <h1 className="legal-hero-title font-display text-3xl sm:text-[34px] font-bold leading-tight tracking-tight m-0 text-text-primary">
          {docConfig.title}
        </h1>
        <p className="legal-hero-subtitle m-0 text-[15px] leading-relaxed text-text-secondary max-w-[78ch]">
          {docConfig.subtitle}
        </p>

        <div className="legal-hero-meta-strip grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2">
          <div className="legal-hero-meta-item px-3.5 py-2.5 rounded-inner bg-surface-low border border-border-subtle flex flex-col gap-1">
            <span className="meta-kicker font-display text-[10px] font-bold tracking-[0.08em] text-text-muted uppercase">
              OPERATOR
            </span>
            <span className="meta-val text-xs font-semibold text-text-primary break-words">
              {operatorName}
            </span>
          </div>
          <div className="legal-hero-meta-item px-3.5 py-2.5 rounded-inner bg-surface-low border border-border-subtle flex flex-col gap-1">
            <span className="meta-kicker font-display text-[10px] font-bold tracking-[0.08em] text-text-muted uppercase">
              PRIVACY CONTACT
            </span>
            <a
              href={`mailto:${contactEmail}`}
              className="meta-val link text-xs font-semibold text-crimson-bright no-underline hover:underline break-words"
            >
              {contactEmail}
            </a>
          </div>
          <div className="legal-hero-meta-item px-3.5 py-2.5 rounded-inner bg-surface-low border border-border-subtle flex flex-col gap-1">
            <span className="meta-kicker font-display text-[10px] font-bold tracking-[0.08em] text-text-muted uppercase">
              JURISDICTION
            </span>
            <span className="meta-val text-xs font-semibold text-text-primary break-words">
              {jurisdiction}
            </span>
          </div>
          <div className="legal-hero-meta-item px-3.5 py-2.5 rounded-inner bg-surface-low border border-border-subtle flex flex-col gap-1">
            <span className="meta-kicker font-display text-[10px] font-bold tracking-[0.08em] text-text-muted uppercase">
              EFFECTIVE DATE
            </span>
            <span className="meta-val text-xs font-semibold text-text-primary break-words">
              {effectiveDate}
            </span>
          </div>
        </div>
      </section>

      {/* Two-Column Document Grid: Sticky TOC Sidebar + Clauses */}
      <div className="legal-content-grid grid grid-cols-1 lg:grid-cols-[276px_minmax(0,1fr)] gap-6 items-start">
        <aside className="legal-toc-sidebar sticky top-20" aria-label="Document table of contents">
          <div className="legal-toc-card p-[18px] rounded-card bg-surface border border-border flex flex-col gap-3">
            <div className="legal-toc-heading font-display text-[10px] font-bold tracking-[0.09em] text-text-muted uppercase">
              ON THIS PAGE
            </div>
            <nav className="legal-toc-list flex flex-col gap-1">
              {docConfig.toc.map((sec) => (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  className="legal-toc-link flex items-center gap-2 px-2.5 py-1.5 rounded-inner text-text-secondary no-underline text-xs font-medium transition-colors hover:bg-surface-high hover:text-text-primary"
                >
                  <span className="legal-toc-num font-display text-[10px] font-bold text-crimson shrink-0">
                    {sec.number}
                  </span>
                  <span>{sec.label}</span>
                </a>
              ))}
            </nav>

            <div className="legal-toc-divider h-px bg-border-subtle my-1"></div>

            <div className="legal-toc-heading font-display text-[10px] font-bold tracking-[0.09em] text-text-muted uppercase">
              PLAY CONSOLE LINKS
            </div>
            <div className="legal-store-quicklinks flex flex-col gap-1.5">
              <a
                href="/privacy"
                className="legal-store-quicklink flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary no-underline text-[11.5px] font-medium hover:border-text-muted hover:text-text-primary transition-colors"
              >
                <span>Privacy Policy URL</span>
                <code>/privacy</code>
              </a>
              <a
                href="/terms"
                className="legal-store-quicklink flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary no-underline text-[11.5px] font-medium hover:border-text-muted hover:text-text-primary transition-colors"
              >
                <span>Terms of Use URL</span>
                <code>/terms</code>
              </a>
              <a
                href="/delete-account"
                className="legal-store-quicklink flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary no-underline text-[11.5px] font-medium hover:border-text-muted hover:text-text-primary transition-colors"
              >
                <span>Account Deletion URL</span>
                <code>/delete-account</code>
              </a>
              <a
                href="/data-safety"
                className="legal-store-quicklink flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary no-underline text-[11.5px] font-medium hover:border-text-muted hover:text-text-primary transition-colors"
              >
                <span>Data Safety Matrix</span>
                <code>/data-safety</code>
              </a>
              <a
                href="/play-store-assets"
                className="legal-store-quicklink flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary no-underline text-[11.5px] font-medium hover:border-text-muted hover:text-text-primary transition-colors"
              >
                <span>Play Store Asset Kit</span>
                <code>/play-store-assets</code>
              </a>
            </div>
          </div>
        </aside>

        <div className="legal-document-main min-w-0">
          {docConfig.docType === 'privacy' ? <PrivacyPolicyContent /> : null}
          {docConfig.docType === 'terms' ? <TermsOfUseContent /> : null}
          {docConfig.docType === 'delete-account' ? <AccountDeletionContent /> : null}
          {docConfig.docType === 'data-safety' ? <DataSafetyContent /> : null}
          {docConfig.docType === 'play-store-assets' ? <PlayStoreKitContent /> : null}
        </div>
      </div>
    </main>
  )
}

export function LegalCompliancePage(props = {}) {
  const docType = props.docType && LEGAL_DOCUMENTS[props.docType] ? props.docType : 'privacy'
  const docConfig = LEGAL_DOCUMENTS[docType]
  const contextProps = {
    ...props,
    currentPath: docConfig.path,
  }

  return (
    <WaitlistContext value={contextProps}>
      <html
        lang="en"
        data-theme={props.theme === 'light' ? 'light' : 'dark'}
        className="scroll-smooth"
      >
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{docConfig.metaTitle}</title>
          <meta name="description" content={docConfig.metaDescription} />
          <link rel="icon" type="image/svg+xml" href="./icons/ic_symbol_red.svg" />
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
          <link href={GOOGLE_FONTS_HREF} rel="stylesheet" />
          <link rel="stylesheet" href="./styles.css" />
          <script defer src="./app.js"></script>
        </head>
        <body className="min-h-screen flex flex-col bg-canvas text-text-primary font-sans antialiased overflow-x-hidden">
          <div
            className="ambient-backdrop fixed inset-0 pointer-events-none z-0 overflow-hidden"
            aria-hidden="true"
          ></div>
          <Header />
          <LegalComplianceBody docConfig={docConfig} />
          <Footer />
        </body>
      </html>
    </WaitlistContext>
  )
}

export default LegalCompliancePage
