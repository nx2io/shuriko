import { useWaitlistContext } from '../context/WaitlistContext.jsx'
import ShurikoIcon from './ShurikoIcon.jsx'

export function Header() {
  const { theme, currentPath = '/' } = useWaitlistContext()
  const isHome = currentPath === '/' || currentPath === '/index.html'
  const homePrefix = isHome ? '' : '/'

  return (
    <header className="site-header sticky top-3 sm:top-4 z-40 px-4 sm:px-7 pointer-events-none">
      <div className="site-header-floating max-w-[1280px] mx-auto rounded-[16px] border border-border backdrop-blur-xl shadow-[var(--shadow-elevated)] overflow-hidden pointer-events-auto transition-colors">
        <div className="site-header-inner px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <a
            href={isHome ? '#' : '/'}
            className="shuriko-wordmark inline-flex items-center gap-2.5 select-none no-underline"
            aria-label="Shuriko VPN"
          >
            <img src="./icons/ic_symbol_red.svg" alt="" width="24" height="24" />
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
          </a>

          <nav
            className="header-nav hidden lg:flex items-center gap-1 p-1 rounded-[10px] bg-surface-low/80 border border-border-subtle"
            aria-label="Page sections"
          >
            <a
              href={`${homePrefix}#waitlist-form`}
              className="header-nav-link inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-surface transition-colors"
            >
              <span>Early Access</span>
            </a>
            <a
              href={`${homePrefix}#blind-walkthrough`}
              className="header-nav-link inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-surface transition-colors"
            >
              <span>Blind Tokens</span>
            </a>
            <a
              href={`${homePrefix}#architecture-explorer`}
              className="header-nav-link inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-surface transition-colors"
            >
              <span>Zero-Log &amp; FAQ</span>
            </a>
            <a
              href="/privacy"
              className={`header-nav-link inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-surface transition-colors ${!isHome && currentPath !== '/play-store-assets' ? 'active' : ''}`}
            >
              <span>Privacy &amp; Legal</span>
            </a>
            <a
              href="/play-store-assets"
              className={`header-nav-link inline-flex items-center gap-1.5 px-3 py-1.5 rounded-inner text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-surface transition-colors ${currentPath === '/play-store-assets' ? 'active' : ''}`}
            >
              <span>Play Store Kit</span>
            </a>
          </nav>

          <div className="header-actions flex items-center gap-2.5">
            <span className="header-trust-pill hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-inner bg-surface-low/70 border border-border-subtle font-display text-[11px] font-medium text-text-secondary tracking-wide">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald"></span>
              <span>RFC 9474 Verified</span>
            </span>
            <button
              type="button"
              id="theme-toggle-btn"
              className="theme-toggle-btn inline-flex items-center gap-2 p-1.5 rounded-inner bg-surface border border-border text-text-secondary text-xs font-medium cursor-pointer hover:border-text-muted hover:text-text-primary transition-colors"
              aria-label="Toggle Obsidian Dark and Alabaster Light theme"
            >
              <ShurikoIcon name="moon" size={14} />
            </button>
            <button
              type="button"
              id="mobile-nav-toggle-btn"
              className="mobile-nav-toggle-btn lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-inner bg-surface border border-border text-text-primary cursor-pointer hover:border-text-muted transition-colors"
              aria-label="Toggle navigation menu"
              aria-expanded="false"
              aria-controls="mobile-nav-drawer"
            >
              <span className="mobile-nav-icon-open">
                <ShurikoIcon name="menu" size={17} />
              </span>
              <span className="mobile-nav-icon-close">
                <ShurikoIcon name="close" size={17} />
              </span>
            </button>
          </div>
        </div>

        <div id="mobile-nav-drawer" className="mobile-nav-drawer" aria-hidden="true">
          <div className="mobile-nav-drawer-inner px-4 sm:px-6 py-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="mobile-nav-group flex flex-col gap-2">
              <span className="mobile-nav-group-label font-display text-[10px] font-bold tracking-[0.09em] text-text-muted uppercase">
                WAITLIST &amp; ARCHITECTURE
              </span>
              <div className="mobile-nav-links-grid flex flex-col gap-1.5">
                <a
                  href={`${homePrefix}#waitlist-form`}
                  className="mobile-nav-link inline-flex items-center gap-2 px-3 py-2.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary text-xs font-medium no-underline hover:text-text-primary hover:border-border transition-colors"
                >
                  <ShurikoIcon name="shield-check" size={14} />
                  <span>Early Access &amp; Simulator</span>
                </a>
                <a
                  href={`${homePrefix}#blind-walkthrough`}
                  className="mobile-nav-link inline-flex items-center gap-2 px-3 py-2.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary text-xs font-medium no-underline hover:text-text-primary hover:border-border transition-colors"
                >
                  <ShurikoIcon name="key" size={14} />
                  <span>Blind Tokens (RFC 9474)</span>
                </a>
                <a
                  href={`${homePrefix}#architecture-explorer`}
                  className="mobile-nav-link inline-flex items-center gap-2 px-3 py-2.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary text-xs font-medium no-underline hover:text-text-primary hover:border-border transition-colors"
                >
                  <ShurikoIcon name="layers" size={14} />
                  <span>Zero-Log Specs &amp; FAQ</span>
                </a>
              </div>
            </div>

            <div className="mobile-nav-group flex flex-col gap-2">
              <span className="mobile-nav-group-label font-display text-[10px] font-bold tracking-[0.09em] text-text-muted uppercase">
                GOOGLE PLAY &amp; LEGAL COMPLIANCE
              </span>
              <div className="mobile-nav-links-grid two-col grid grid-cols-2 gap-1.5">
                <a
                  href="/privacy"
                  className={`mobile-nav-link inline-flex items-center gap-2 px-3 py-2.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary text-xs font-medium no-underline hover:text-text-primary hover:border-border transition-colors ${currentPath === '/privacy' ? 'active' : ''}`}
                >
                  <ShurikoIcon name="shield-check" size={14} />
                  <span>Privacy Policy</span>
                </a>
                <a
                  href="/terms"
                  className={`mobile-nav-link inline-flex items-center gap-2 px-3 py-2.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary text-xs font-medium no-underline hover:text-text-primary hover:border-border transition-colors ${currentPath === '/terms' ? 'active' : ''}`}
                >
                  <ShurikoIcon name="scale" size={14} />
                  <span>Terms of Use</span>
                </a>
                <a
                  href="/delete-account"
                  className={`mobile-nav-link inline-flex items-center gap-2 px-3 py-2.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary text-xs font-medium no-underline hover:text-text-primary hover:border-border transition-colors ${currentPath === '/delete-account' ? 'active' : ''}`}
                >
                  <ShurikoIcon name="trash" size={14} />
                  <span>Delete Account</span>
                </a>
                <a
                  href="/data-safety"
                  className={`mobile-nav-link inline-flex items-center gap-2 px-3 py-2.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary text-xs font-medium no-underline hover:text-text-primary hover:border-border transition-colors ${currentPath === '/data-safety' ? 'active' : ''}`}
                >
                  <ShurikoIcon name="lock" size={14} />
                  <span>Play Data Safety</span>
                </a>
                <a
                  href="/play-store-assets"
                  className={`mobile-nav-link col-span-2 inline-flex items-center gap-2 px-3 py-2.5 rounded-inner bg-surface-low border border-border-subtle text-text-secondary text-xs font-medium no-underline hover:text-text-primary hover:border-border transition-colors ${currentPath === '/play-store-assets' ? 'active' : ''}`}
                >
                  <ShurikoIcon name="device-mobile" size={14} />
                  <span>Google Play Store Asset Kit (1024×500 + 6 Screenshots)</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  )
}

export default Header
