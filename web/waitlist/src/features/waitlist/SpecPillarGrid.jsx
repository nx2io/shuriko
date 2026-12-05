import ShurikoIcon from '../../components/ShurikoIcon.jsx'

function getPillarIcon(index) {
  if (index === 0) return 'key'
  if (index === 1) return 'cpu'
  return 'dns'
}

export function SpecPillarGrid({ pillars = [] }) {
  return (
    <div className="spec-grid grid grid-cols-1 sm:grid-cols-3 gap-3">
      {pillars.map((pillar, idx) => (
        <div
          key={pillar.title}
          className="spec-card p-4 rounded-card bg-surface border border-border flex flex-col gap-1.5 transition-colors hover:border-text-muted"
        >
          <div className="spec-card-header flex items-center gap-2">
            <span className="spec-card-icon inline-flex items-center justify-center text-crimson shrink-0">
              <ShurikoIcon name={getPillarIcon(idx)} size={14} />
            </span>
            <span className="spec-card-label font-display text-[10.5px] font-bold tracking-wider uppercase text-text-muted">
              {pillar.label}
            </span>
          </div>
          <h3 className="spec-card-title text-sm font-semibold text-text-primary m-0">
            {pillar.title}
          </h3>
          <p className="spec-card-desc text-xs leading-relaxed text-text-secondary m-0">
            {pillar.description}
          </p>
        </div>
      ))}
    </div>
  )
}

export default SpecPillarGrid
