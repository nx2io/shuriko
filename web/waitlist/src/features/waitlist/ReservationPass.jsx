import ShurikoIcon from '../../components/ShurikoIcon.jsx'

const PASS_FIELDS = [
  { label: 'Name', id: 'pass-name-val', defaultVal: '—' },
  { label: 'Email', id: 'pass-email-val', defaultVal: '—' },
  { label: 'Platform', id: 'pass-platform-val', defaultVal: 'Android' },
  { label: 'X Handle', id: 'pass-x-val', defaultVal: '@handle' },
]

export function ReservationPass() {
  return (
    <div
      id="reservation-pass"
      className="reservation-pass flex-col gap-3.5 p-[18px] rounded-inner bg-surface-low border border-emerald/35"
    >
      <div className="pass-top-row flex items-center justify-between gap-2">
        <span className="pass-badge inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xs bg-emerald-container text-emerald font-display text-[11px] font-bold tracking-wider">
          <ShurikoIcon name="shield-check" size={13} />
          <span id="pass-badge-label">STEALTH PASS RESERVED</span>
        </span>
        <span
          id="pass-id-mono"
          className="pass-id-mono font-display text-xs font-bold text-text-secondary"
        >
          ID · SHURIKO
        </span>
      </div>

      <div className="pass-details-grid grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {PASS_FIELDS.map((field) => (
          <div
            key={field.id}
            className="pass-detail-item p-2.5 rounded-inner bg-surface border border-border-subtle flex flex-col gap-0.5"
          >
            <span className="pass-detail-label text-[10px] font-semibold uppercase tracking-wider text-text-muted">
              {field.label}
            </span>
            <span
              id={field.id}
              className="pass-detail-val text-[13px] font-semibold text-text-primary break-all"
            >
              {field.defaultVal}
            </span>
          </div>
        ))}
      </div>

      <p id="pass-storage-note" className="pass-storage-note m-0 text-[11.5px] text-emerald"></p>

      <button
        type="button"
        id="reset-waitlist-btn"
        className="secondary-outline-btn inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-inner bg-surface-high border border-border text-text-primary text-xs font-semibold cursor-pointer hover:border-crimson transition-all"
      >
        <ShurikoIcon name="arrow-left" size={13} />
        <span>Register Another Device or Email</span>
      </button>
    </div>
  )
}

export default ReservationPass
