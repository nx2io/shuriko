import ShurikoIcon from '../../components/ShurikoIcon.jsx'

function getPlatformIconName(platform) {
  if (platform === 'Android' || platform === 'iOS') {
    return 'device-mobile'
  }
  return 'device-desktop'
}

export function WaitlistForm({
  platforms = [],
  defaultPlatform = 'Android',
  defaultServerLabel = 'Switzerland (ch-zrh-01)',
}) {
  return (
    <form id="waitlist-form" noValidate className="waitlist-form-body flex flex-col gap-3.5">
      {/* Honeypot anti-bot trap (hidden from real users) */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '-9999px',
          width: '1px',
          height: '1px',
          overflow: 'hidden',
        }}
      >
        <label htmlFor="waitlist-website">Website</label>
        <input id="waitlist-website" name="website" type="text" tabIndex="-1" autoComplete="off" />
      </div>

      <div className="form-grid-two grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="field-group flex flex-col gap-1.5">
          <div className="field-label-row flex items-center justify-between">
            <label
              htmlFor="waitlist-email"
              className="field-label text-xs font-semibold text-text-secondary tracking-wide"
            >
              Email Address
            </label>
            <span className="field-hint text-[11px] text-text-muted">
              Required · Invite dispatch
            </span>
          </div>
          <input
            id="waitlist-email"
            name="email"
            type="email"
            className="shuriko-input w-full px-3.5 py-2.5 rounded-inner bg-surface-low border border-border text-text-primary text-sm outline-none transition-all focus:border-crimson"
            placeholder="you@domain.com"
            autoComplete="email"
            required
          />
        </div>

        <div className="field-group flex flex-col gap-1.5">
          <div className="field-label-row flex items-center justify-between">
            <label
              htmlFor="waitlist-name"
              className="field-label text-xs font-semibold text-text-secondary tracking-wide"
            >
              Alias or Name
            </label>
            <span className="field-hint text-[11px] text-text-muted">Optional</span>
          </div>
          <input
            id="waitlist-name"
            name="name"
            type="text"
            className="shuriko-input w-full px-3.5 py-2.5 rounded-inner bg-surface-low border border-border text-text-primary text-sm outline-none transition-all focus:border-crimson"
            placeholder="Satoshi / Anonymous"
            autoComplete="name"
          />
        </div>
      </div>

      <div className="field-group flex flex-col gap-1.5">
        <div className="field-label-row flex items-center justify-between">
          <span className="field-label text-xs font-semibold text-text-secondary tracking-wide">
            Primary Device Platform
          </span>
          <span className="field-hint text-[11px] text-text-muted">Select your target OS</span>
        </div>
        <div
          className="platform-pills flex flex-wrap gap-2"
          role="radiogroup"
          aria-label="Device Platform"
        >
          {platforms.map((platform) => {
            const isActive = platform === defaultPlatform
            return (
              <button
                key={platform}
                type="button"
                className={`platform-pill inline-flex items-center gap-1.5 px-3 py-2 rounded-inner bg-surface-low border border-border text-text-secondary text-xs font-semibold cursor-pointer transition-all${isActive ? ' active' : ''}`}
                data-platform={platform}
              >
                <ShurikoIcon name={getPlatformIconName(platform)} size={13} />
                <span>{platform}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="field-group flex flex-col gap-1.5">
        <div className="field-label-row flex items-center justify-between">
          <label
            htmlFor="waitlist-x"
            className="field-label text-xs font-semibold text-text-secondary tracking-wide"
          >
            X (Twitter) Username
          </label>
          <span className="field-hint text-[11px] text-text-muted">
            Optional · Early-tester role &amp; DM
          </span>
        </div>
        <div className="shuriko-input-wrapper relative flex items-center">
          <span className="shuriko-input-prefix absolute left-3.5 font-display text-sm font-bold text-text-muted pointer-events-none">
            @
          </span>
          <input
            id="waitlist-x"
            name="xUsername"
            type="text"
            className="shuriko-input with-prefix w-full pl-8 pr-3.5 py-2.5 rounded-inner bg-surface-low border border-border text-text-primary text-sm outline-none transition-all focus:border-crimson"
            placeholder="yourhandle (optional)"
          />
        </div>
      </div>

      <div className="synced-node-bar flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-inner bg-surface-low border border-border-subtle text-xs text-text-secondary">
        <div className="synced-node-left flex items-center gap-2">
          <span className="synced-node-icon inline-flex items-center justify-center w-[22px] h-[22px] rounded-xs bg-surface-high text-crimson-bright">
            <ShurikoIcon name="server" size={13} />
          </span>
          <span>Preferred Exit Node (synced with simulator):</span>
        </div>
        <span
          id="synced-node-label"
          className="synced-node-value font-display font-semibold text-text-primary"
        >
          {defaultServerLabel}
        </span>
      </div>

      <div id="form-error-banner" className="form-error-banner" role="alert"></div>

      <button
        type="submit"
        id="submit-waitlist-btn"
        className="submit-waitlist-btn w-full h-12 rounded-inner border-none bg-crimson text-white font-display text-sm font-bold tracking-wider uppercase cursor-pointer inline-flex items-center justify-center gap-2.5 transition-all hover:bg-crimson-bright"
      >
        <ShurikoIcon name="shield-check" size={16} />
        <span id="submit-waitlist-btn-text">Join Stealth Waitlist</span>
      </button>

      <div className="waitlist-privacy-microcopy flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-text-muted leading-snug">
        <span className="microcopy-status inline-flex items-center gap-1.5">
          <ShurikoIcon name="lock" size={13} />
          <span>
            Verified via Cloud Firestore (`waitlist`). Duplicate emails restore your existing pass
            ID.
          </span>
        </span>
        <a
          href="#blind-walkthrough"
          className="microcopy-link inline-flex items-center gap-1 text-crimson-bright font-semibold no-underline hover:underline"
        >
          <span>Verify how blind tokens work</span>
          <ShurikoIcon name="arrow-down" size={13} />
        </a>
      </div>
    </form>
  )
}

export default WaitlistForm
