import ShurikoIcon from '../../components/ShurikoIcon.jsx'

export function ThreatModelTable({ rows = [] }) {
  return (
    <div className="threat-matrix-wrapper">
      <div className="threat-matrix-grid grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {rows.map((row) => (
          <div
            key={row.scenario}
            className="threat-matrix-card p-[18px] rounded-card bg-surface-low border border-border flex flex-col gap-3.5"
          >
            <div className="threat-matrix-header flex items-center justify-between gap-2.5 flex-wrap">
              <h3 className="threat-scenario-title text-[15px] font-bold text-text-primary m-0">
                {row.scenario}
              </h3>
              <span className="threat-status-badge inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xs bg-emerald-container border border-emerald/25 font-display text-[10px] font-bold tracking-wider text-emerald whitespace-nowrap">
                <ShurikoIcon name="shield-check" size={12} />
                <span>{row.status}</span>
              </span>
            </div>
            <div className="threat-comparison-cols grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="threat-col legacy p-3 rounded-inner bg-surface border border-border-subtle flex flex-col gap-1.5">
                <div className="threat-col-header legacy flex items-center gap-1.5 font-display text-[10px] font-bold tracking-wider uppercase text-crimson-bright">
                  <ShurikoIcon name="shield-alert" size={13} />
                  <span className="threat-col-label">TRADITIONAL VPN RISK</span>
                </div>
                <p className="m-0 text-xs leading-normal text-text-secondary">
                  {row.traditionalVpn}
                </p>
              </div>
              <div className="threat-col shuriko p-3 rounded-inner bg-surface border border-emerald/25 flex flex-col gap-1.5">
                <div className="threat-col-header shuriko flex items-center gap-1.5 font-display text-[10px] font-bold tracking-wider uppercase text-emerald">
                  <ShurikoIcon name="shield-check" size={13} />
                  <span className="threat-col-label">SHURIKO CRYPTOGRAPHIC DEFENSE</span>
                </div>
                <p className="m-0 text-xs leading-normal text-text-secondary">
                  {row.shurikoDefense}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default ThreatModelTable
