import { useWaitlistContext } from '../context/WaitlistContext.jsx'
import ShurikoIcon from './ShurikoIcon.jsx'

const PRODUCT_LINKS = [
  { label: 'Early Access Form', hash: '#waitlist-form' },
  { label: 'Blind Signature Walkthrough', hash: '#blind-walkthrough' },
  { label: 'Zero-Log Architecture', hash: '#architecture-explorer' },
  { label: 'Threat Model', hash: '#architecture-explorer' },
]

const COMPLIANCE_LINKS = [
  { label: 'Privacy Policy', href: '/privacy' },
  { label: 'Terms of Use', href: '/terms' },
  { label: 'Account & Data Deletion', href: '/delete-account' },
  { label: 'Play Data Safety & VpnService', href: '/data-safety' },
  { label: 'Google Play Store Asset Kit', href: '/play-store-assets' },
]

export function Footer() {
  const { currentPath = '/', operatorName, contactEmail } = useWaitlistContext()
  const isHome = currentPath === '/' || currentPath === '/index.html'
  const homePrefix = isHome ? '' : '/'

  return (
    <footer className="site-footer relative z-10 border-t border-border-subtle bg-surface-low px-5 sm:px-7 pt-10 pb-8 text-xs text-text-muted">
      <div className="site-footer-inner max-w-[1280px] mx-auto flex flex-col gap-7">
        <div className="footer-top-row flex flex-wrap items-start justify-between gap-8">
          <div className="footer-brand-col max-w-[440px] flex flex-col gap-3">
            <div className="shuriko-wordmark inline-flex items-center gap-2.5 select-none">
              <img src="./icons/ic_symbol_red.svg" alt="" width="20" height="20" />
              <span className="inline-flex items-baseline">
                <span className="shuriko-wordmark-text font-display text-[19px] font-bold tracking-[0.14em] text-text-primary">
                  SHURI
                </span>
                <span className="shuriko-wordmark-ko font-display text-[19px] font-bold tracking-[0.14em] text-crimson">
                  KO
                </span>
                <span className="shuriko-wordmark-badge ml-2 font-display text-[11px] font-semibold tracking-[0.14em] text-text-muted">
                  VPN
                </span>
              </span>
            </div>
            <p className="footer-tagline text-[13px] leading-relaxed text-text-secondary m-0">
              Mathematical unlinkability between account identity and WireGuard® exit traffic via
              IETF RFC 9474 RSAPBSSA-SHA384-PSS partially blind signatures.
            </p>
          </div>

          <div className="footer-nav-groups flex flex-wrap gap-12">
            <div className="footer-nav-group flex flex-col gap-2.5">
              <span className="footer-nav-heading font-display text-[11px] font-bold tracking-[0.09em] text-text-primary uppercase">
                ARCHITECTURE
              </span>
              <div className="footer-links-col flex flex-col gap-1.5">
                {PRODUCT_LINKS.map((item) => (
                  <a
                    key={item.label}
                    href={`${homePrefix}${item.hash}`}
                    className="footer-link text-text-secondary no-underline text-[12.5px] font-medium hover:text-text-primary transition-colors"
                  >
                    <span>{item.label}</span>
                  </a>
                ))}
              </div>
            </div>

            <div className="footer-nav-group flex flex-col gap-2.5">
              <span className="footer-nav-heading font-display text-[11px] font-bold tracking-[0.09em] text-text-primary uppercase">
                STORE COMPLIANCE &amp; LEGAL
              </span>
              <div className="footer-links-col flex flex-col gap-1.5">
                {COMPLIANCE_LINKS.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    className={`footer-link text-text-secondary no-underline text-[12.5px] font-medium hover:text-text-primary transition-colors ${currentPath === item.href ? 'active text-crimson font-semibold' : ''}`}
                  >
                    <span>{item.label}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="footer-meta-row pt-5 border-t border-border-subtle flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-text-muted">
          <span className="footer-meta-item inline-flex items-center gap-1.5">
            <ShurikoIcon name="lock" size={13} />
            <span>
              Reservations persisted in Cloud Firestore (`waitlist`) and cached locally
              (`shuriko_waitlist_entries_v1`). Operator: {operatorName} ({contactEmail}).
            </span>
          </span>
          <span>WireGuard® is a registered trademark of Jason A. Donenfeld.</span>
        </div>
      </div>
    </footer>
  )
}

export default Footer
