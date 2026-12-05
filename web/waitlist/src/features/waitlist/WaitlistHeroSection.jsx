import ShurikoIcon from '../../components/ShurikoIcon.jsx'
import { useWaitlistContext } from '../../context/WaitlistContext.jsx'
import { SPEC_PILLARS } from '../../utils/waitlistData.js'
import ReservationPass from './ReservationPass.jsx'
import SpecPillarGrid from './SpecPillarGrid.jsx'
import WaitlistForm from './WaitlistForm.jsx'

export function WaitlistHeroSection() {
  const { protocolBadge, platforms, defaultPlatform, defaultServerLabel } = useWaitlistContext()

  return (
    <section className="hero-column flex flex-col gap-6">
      <div className="eyebrow-chip inline-flex items-center gap-2 self-start font-display text-[11px] font-semibold tracking-[0.1em] uppercase text-crimson">
        <ShurikoIcon
          name="shuriko-symbol"
          size={13}
          className="eyebrow-chip-icon text-crimson shrink-0"
        />
        <span>{protocolBadge}</span>
      </div>

      <h1 className="hero-title font-display text-4xl sm:text-[44px] font-bold leading-[1.08] tracking-tight m-0 text-text-primary">
        Vanish without a trace.{' '}
        <span className="accent-crimson text-crimson">Zero-link WireGuard® privacy.</span>
      </h1>

      <p className="hero-subtitle text-[15.5px] leading-relaxed text-text-secondary m-0 max-w-[60ch]">
        Shuriko VPN mathematically separates your account identity from your tunnel sessions using
        IETF RFC 9474 partially blind RSA signatures. Test-drive the live Android interface on the
        right, inspect our 3-step cryptographic proof below, and reserve your early-access pass.
      </p>

      <section
        className="trust-Ribbon-row flex flex-wrap gap-x-6 gap-y-2 pt-1 pb-1 border-y border-border-subtle"
        aria-label="Cryptographic Trust Guarantees"
      >
        <div className="trust-ribbon-item inline-flex items-center gap-2 py-1.5 text-xs font-medium text-text-secondary">
          <span className="trust-ribbon-icon text-crimson">
            <ShurikoIcon name="key" size={14} />
          </span>
          <span>Blind RSA-4096 Token Auth</span>
        </div>
        <div className="trust-ribbon-item inline-flex items-center gap-2 py-1.5 text-xs font-medium text-text-secondary">
          <span className="trust-ribbon-icon text-crimson">
            <ShurikoIcon name="cpu" size={14} />
          </span>
          <span>Diskless RAM-Only Relays</span>
        </div>
        <div className="trust-ribbon-item inline-flex items-center gap-2 py-1.5 text-xs font-medium text-text-secondary">
          <span className="trust-ribbon-icon text-crimson">
            <ShurikoIcon name="dns" size={14} />
          </span>
          <span>Local Unbound DNS</span>
        </div>
      </section>

      <div className="waitlist-card bg-surface border border-border rounded-card p-6 flex flex-col gap-5 relative overflow-hidden">
        <div className="waitlist-card-header flex items-center justify-between gap-3">
          <div>
            <h2 className="waitlist-card-title font-display text-lg font-bold tracking-tight m-0 text-text-primary">
              Reserve Early Access
            </h2>
            <p className="waitlist-card-subtitle text-[13px] text-text-secondary mt-1 mb-0">
              Priority batch access for Android, iOS, Linux, macOS &amp; Windows.
            </p>
          </div>
          <span
            id="waitlist-count-badge"
            className="waitlist-batch-badge px-2.5 py-1 rounded-xs bg-emerald-container font-display text-[11px] font-semibold tracking-wider text-emerald whitespace-nowrap"
          >
            BATCH 01 · OPEN
          </span>
        </div>

        <WaitlistForm
          platforms={platforms}
          defaultPlatform={defaultPlatform}
          defaultServerLabel={defaultServerLabel}
        />

        <ReservationPass />
      </div>

      <SpecPillarGrid pillars={SPEC_PILLARS} />
    </section>
  )
}

export default WaitlistHeroSection
