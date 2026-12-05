import ShurikoIcon from '../../components/ShurikoIcon.jsx'
import { BLIND_WALKTHROUGH_STEPS } from '../../utils/waitlistData.js'
import WalkthroughStepCard from './WalkthroughStepCard.jsx'

export function BlindWalkthroughSection() {
  const firstStepId = BLIND_WALKTHROUGH_STEPS[0]?.id || 'step-mint'

  return (
    <section
      id="blind-walkthrough"
      className="trust-section bg-surface border border-border rounded-section p-6 sm:p-8 flex flex-col gap-6"
      aria-labelledby="blind-walkthrough-heading"
    >
      <div className="trust-section-header flex flex-col gap-2 max-w-[780px]">
        <div className="eyebrow-chip inline-flex items-center gap-2 self-start font-display text-[11px] font-semibold tracking-[0.1em] uppercase text-crimson">
          <ShurikoIcon name="key" size={13} className="eyebrow-chip-icon text-crimson shrink-0" />
          <span>INTERACTIVE CRYPTOGRAPHIC WALKTHROUGH</span>
        </div>
        <h2
          id="blind-walkthrough-heading"
          className="trust-section-title font-display text-2xl sm:text-[28px] font-bold tracking-tight m-0 text-text-primary"
        >
          How Unlinkable Blind Tokens Work in 3 Steps
        </h2>
        <p className="trust-section-subtitle text-sm leading-relaxed text-text-secondary m-0">
          Most VPNs ask you to trust their privacy policy. Shuriko enforces privacy mathematically
          using IETF RFC 9474 partially blind RSA signatures—so our authentication server and our
          WireGuard exit relays cannot correlate your identity with your tunnel traffic.
        </p>
      </div>

      <div
        className="walkthrough-stepper-bar grid grid-cols-1 md:grid-cols-3 gap-3"
        role="tablist"
        aria-label="Blind Token Steps"
      >
        {BLIND_WALKTHROUGH_STEPS.map((step, idx) => {
          const isActive = step.id === firstStepId
          return (
            <button
              key={step.id}
              type="button"
              role="tab"
              aria-selected={isActive ? 'true' : 'false'}
              aria-controls={`walkthrough-panel-${step.id}`}
              className={`walkthrough-step-trigger flex items-center gap-3 p-3.5 rounded-card bg-surface-low border border-border text-text-secondary text-left cursor-pointer transition-colors hover:border-text-muted${isActive ? ' active' : ''}`}
              data-walkthrough-trigger={step.id}
              data-walkthrough-index={idx}
            >
              <span className="walkthrough-step-num inline-flex items-center justify-center w-8 h-8 rounded-inner bg-surface border border-border font-display text-xs font-bold text-text-secondary shrink-0">
                {step.stepNumber}
              </span>
              <div className="walkthrough-step-trigger-text flex flex-col gap-0.5 min-w-0">
                <span className="walkthrough-step-trigger-title text-[13px] font-semibold text-text-primary truncate">
                  {step.title}
                </span>
                <span className="walkthrough-step-trigger-sub font-display text-[10px] font-medium tracking-wider text-text-muted uppercase truncate">
                  {step.badge}
                </span>
              </div>
            </button>
          )
        })}
      </div>

      <div className="walkthrough-panels-Viewport">
        {BLIND_WALKTHROUGH_STEPS.map((step) => (
          <WalkthroughStepCard key={step.id} step={step} isActive={step.id === firstStepId} />
        ))}
      </div>

      <div className="walkthrough-footer-controls flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          id="walkthrough-prev-btn"
          className="secondary-outline-btn inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-inner bg-surface-low border border-border text-text-primary text-xs font-medium cursor-pointer hover:border-text-muted transition-colors"
        >
          <ShurikoIcon name="arrow-left" size={14} />
          <span>Previous Phase</span>
        </button>
        <span
          id="walkthrough-step-status"
          className="walkthrough-step-status font-display text-xs font-medium text-text-secondary text-center"
        >
          Phase 1 of 3 · Control Plane Blind Minting
        </span>
        <button
          type="button"
          id="walkthrough-next-btn"
          className="secondary-outline-btn inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-inner bg-surface-low border border-border text-text-primary text-xs font-medium cursor-pointer hover:border-text-muted transition-colors"
        >
          <span>Next Phase</span>
          <ShurikoIcon name="arrow-right" size={14} />
        </button>
      </div>
    </section>
  )
}

export default BlindWalkthroughSection
