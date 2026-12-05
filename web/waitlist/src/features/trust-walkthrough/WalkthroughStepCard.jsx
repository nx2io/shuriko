import ShurikoIcon from '../../components/ShurikoIcon.jsx'

export function WalkthroughStepCard({ step, isActive = false }) {
  return (
    <article
      id={`walkthrough-panel-${step.id}`}
      className={`walkthrough-panel grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-5 p-6 rounded-card bg-surface-low border border-border${isActive ? ' active' : ''}`}
      data-walkthrough-panel={step.id}
      hidden={!isActive}
    >
      <div className="walkthrough-panel-main flex flex-col gap-3.5">
        <div className="walkthrough-panel-badge-row flex items-center gap-2 flex-wrap">
          <span className="walkthrough-step-pill px-2.5 py-1 rounded-xs bg-crimson text-white font-display text-[10px] font-bold tracking-wider">
            STEP {step.stepNumber}
          </span>
          <span className="walkthrough-plane-badge px-2.5 py-1 rounded-xs bg-surface-high border border-border font-display text-[10px] font-bold tracking-wider text-text-secondary">
            {step.badge}
          </span>
        </div>

        <h3 className="walkthrough-panel-title font-display text-xl font-bold text-text-primary m-0">
          {step.title}
        </h3>
        <p className="walkthrough-panel-summary text-[13.5px] leading-relaxed text-text-secondary m-0">
          {step.summary}
        </p>

        <div className="walkthrough-formula-box p-3.5 rounded-inner bg-surface border border-border flex flex-col gap-1.5">
          <div className="walkthrough-formula-header flex items-center gap-1.5 font-display text-[10px] font-bold tracking-widest text-crimson">
            <ShurikoIcon name="terminal" size={13} />
            <span className="walkthrough-formula-label">MATHEMATICAL OPERATION</span>
          </div>
          <code className="walkthrough-formula-code font-display text-xs text-text-primary leading-snug break-words">
            {step.formula}
          </code>
        </div>

        <div className="walkthrough-guarantee-banner flex items-start gap-2.5 p-3.5 rounded-inner bg-emerald-container border border-emerald/25 text-xs leading-normal text-text-primary">
          <span className="walkthrough-guarantee-icon text-emerald shrink-0 mt-0.5">
            <ShurikoIcon name="shield-check" size={15} />
          </span>
          <p className="m-0">{step.guarantee}</p>
        </div>
      </div>

      <div className="walkthrough-visibility-split flex flex-col gap-3">
        <div className="visibility-card device p-4 rounded-inner bg-surface border border-border flex flex-col gap-2.5">
          <div className="visibility-card-header flex items-center gap-2 font-display text-[11px] font-bold tracking-wider uppercase text-text-primary">
            <span className="visibility-icon emerald inline-flex items-center justify-center w-[22px] h-[22px] rounded-xs bg-emerald-container text-emerald">
              <ShurikoIcon name="device-mobile" size={13} />
            </span>
            <span>WHAT STAYS ON YOUR DEVICE (RAM)</span>
          </div>
          <ul className="visibility-list list-none p-0 m-0 flex flex-col gap-2">
            {step.deviceSees.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 text-xs leading-snug text-text-secondary"
              >
                <span className="visibility-item-icon emerald shrink-0 mt-0.5 text-emerald">
                  <ShurikoIcon name="check" size={13} />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="visibility-card server p-4 rounded-inner bg-surface border border-border flex flex-col gap-2.5">
          <div className="visibility-card-header flex items-center gap-2 font-display text-[11px] font-bold tracking-wider uppercase text-text-primary">
            <span className="visibility-icon crimson inline-flex items-center justify-center w-[22px] h-[22px] rounded-xs bg-crimson-container text-crimson-bright">
              <ShurikoIcon name="server" size={13} />
            </span>
            <span>WHAT SHURIKO SERVERS SEE</span>
          </div>
          <ul className="visibility-list list-none p-0 m-0 flex flex-col gap-2">
            {step.serverSees.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 text-xs leading-snug text-text-secondary"
              >
                <span className="visibility-item-icon muted shrink-0 mt-0.5 text-crimson-bright">
                  <ShurikoIcon name="shield-check" size={13} />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  )
}

export default WalkthroughStepCard
