import { SQUARE_FLAGS } from '../../utils/waitlistData.js'

export function TelemetryDeck() {
  return (
    <div className="app-bottom-deck flex flex-col gap-2.5 shrink-0">
      {/* CurrentServerCard (ServerRow.kt) — tonal surface, rounded-[14px], no border */}
      <button
        type="button"
        id="sim-current-server-card"
        data-testid="current_server_card"
        className="w-full min-h-[56px] rounded-[14px] bg-surface px-3.5 py-3 border-none flex items-center gap-3 text-left cursor-pointer transition-colors hover:bg-surface-high active:bg-surface-highest"
      >
        <div
          id="sim-current-server-flag"
          className="w-8 h-8 rounded-[10px] overflow-hidden shrink-0 bg-surface-high flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:block"
          dangerouslySetInnerHTML={{ __html: SQUARE_FLAGS.ch }}
        ></div>

        <div className="flex-1 min-w-0 flex flex-col gap-0.5">
          <div
            id="sim-current-server-title"
            className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary truncate"
          >
            Switzerland
          </div>
          <div className="flex items-center gap-[5px] min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald shrink-0"></span>
            <span
              id="sim-current-server-sub"
              className="font-sans text-xs leading-4 font-medium text-text-muted truncate"
            >
              Node ch-zrh-01 · 18% load
            </span>
          </div>
        </div>

        {/* LatencyBadge (ServerRow.kt) */}
        <div className="rounded-[6px] bg-surface-high px-[7px] py-1 inline-flex items-center gap-1 shrink-0">
          <span
            id="sim-current-server-bars"
            className="inline-flex items-end gap-[1.5px] w-3 h-2.5"
            aria-hidden="true"
          >
            <span className="w-[2.5px] h-[4px] rounded-[1px] bg-emerald"></span>
            <span className="w-[2.5px] h-[7px] rounded-[1px] bg-emerald"></span>
            <span className="w-[2.5px] h-[10px] rounded-[1px] bg-emerald"></span>
          </span>
          <span
            id="sim-current-server-ping"
            className="font-display text-[11px] leading-[14px] font-semibold tracking-[0.2px] text-text-secondary tabular-nums"
          >
            24 ms
          </span>
        </div>

        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-text-muted shrink-0"
          aria-hidden="true"
        >
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>

      {/* TelemetryStrip (HomeScreen.kt) — tonal surface, rounded-[14px], 2 equal columns */}
      <div
        data-testid="telemetry_strip"
        className="w-full rounded-[14px] bg-surface px-3.5 py-3 flex items-center"
      >
        <div className="flex-1 flex flex-col items-center text-center">
          <span className="font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-text-muted uppercase">
            DOWNSTREAM
          </span>
          <div className="mt-[3px] inline-flex items-center gap-1">
            <svg aria-hidden="true"
              id="sim-down-arrow"
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-text-faint transition-colors"
            >
              <line x1="12" y1="3" x2="12" y2="20" />
              <polyline points="5 13 12 20 19 13" />
            </svg>
            <span
              id="sim-down-mbps"
              className="font-display text-[15px] leading-5 font-semibold text-text-muted tabular-nums transition-colors"
            >
              0.0
            </span>
            <span className="font-sans text-xs leading-4 font-medium text-text-muted">Mbps</span>
          </div>
          <span
            id="sim-down-total"
            className="mt-0.5 font-sans text-xs leading-4 font-medium text-text-faint tabular-nums"
          >
            0 B session
          </span>
        </div>

        <div className="w-px h-7 bg-border-subtle shrink-0"></div>

        <div className="flex-1 flex flex-col items-center text-center">
          <span className="font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-text-muted uppercase">
            UPSTREAM
          </span>
          <div className="mt-[3px] inline-flex items-center gap-1">
            <svg aria-hidden="true"
              id="sim-up-arrow"
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-text-faint transition-colors"
            >
              <line x1="12" y1="21" x2="12" y2="4" />
              <polyline points="5 11 12 4 19 11" />
            </svg>
            <span
              id="sim-up-mbps"
              className="font-display text-[15px] leading-5 font-semibold text-text-muted tabular-nums transition-colors"
            >
              0.0
            </span>
            <span className="font-sans text-xs leading-4 font-medium text-text-muted">Mbps</span>
          </div>
          <span
            id="sim-up-total"
            className="mt-0.5 font-sans text-xs leading-4 font-medium text-text-faint tabular-nums"
          >
            0 B session
          </span>
        </div>

        {/* Retained hidden canvas for waitlist.test.mjs compatibility */}
        <canvas id="sim-speed-chart-canvas" className="hidden" width="320" height="54"></canvas>
      </div>

      {/* MonthlyQuotaPill — shown on Free tier, hidden on Pro */}
      <div
        id="sim-home-quota-pill"
        data-testid="home_monthly_quota_pill"
        className="w-full min-h-[46px] rounded-[10px] bg-surface-low border border-border-subtle px-3 py-2 flex items-center justify-between gap-2.5"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="rounded-[4px] bg-surface-high px-1.5 py-0.5 font-display text-[9px] leading-3 font-bold tracking-[0.4px] text-text-secondary uppercase shrink-0">
            FREE
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-sans text-[11.5px] leading-4 font-semibold text-text-primary truncate">
              2 GB / month free · Zero ads
            </div>
            <div className="font-sans text-[10.5px] leading-3.5 text-text-muted truncate">
              Upgrade to Pro (Monthly or Yearly) for unlimited data
            </div>
          </div>
        </div>
        <button
          type="button"
          id="sim-home-quota-upgrade-btn"
          className="rounded-[6px] bg-crimson px-2.5 py-1 border-none font-sans text-[11px] leading-4 font-semibold text-white cursor-pointer shrink-0 transition-colors hover:bg-crimson-bright"
        >
          Go Pro
        </button>
      </div>
    </div>
  )
}

export default TelemetryDeck
