import ShurikoIcon from '../../components/ShurikoIcon.jsx'

function getZeroLogIcon(idx) {
  if (idx === 0) return 'cpu'
  if (idx === 1) return 'key'
  if (idx === 2) return 'dns'
  return 'shield-check'
}

export function ZeroLogSpecGrid({ cards = [] }) {
  return (
    <div className="zero-log-grid grid grid-cols-1 md:grid-cols-2 gap-3.5">
      {cards.map((card, idx) => (
        <div
          key={card.title}
          className="zero-log-card p-5 rounded-card bg-surface-low border border-border flex flex-col gap-2.5 transition-colors hover:border-text-muted"
        >
          <div className="zero-log-card-top flex items-center justify-between gap-2.5">
            <span className="zero-log-tag-group inline-flex items-center gap-1.5 text-crimson">
              <ShurikoIcon name={getZeroLogIcon(idx)} size={13} />
              <span className="zero-log-tag font-display text-[11px] font-bold tracking-wider uppercase text-crimson">
                {card.tag}
              </span>
            </span>
            <span className="zero-log-metric px-2 py-0.5 rounded-xs bg-surface border border-border font-display text-[11px] font-medium text-emerald">
              {card.metric}
            </span>
          </div>
          <h3 className="zero-log-card-title text-base font-semibold text-text-primary m-0">
            {card.title}
          </h3>
          <p className="zero-log-card-body text-[13px] leading-relaxed text-text-secondary m-0">
            {card.body}
          </p>
        </div>
      ))}
    </div>
  )
}

export default ZeroLogSpecGrid
