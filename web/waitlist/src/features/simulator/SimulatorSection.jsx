import EnsoDial from './EnsoDial.jsx'
import SimulatorOverlays from './SimulatorOverlays.jsx'
import TelemetryDeck from './TelemetryDeck.jsx'

const SETTINGS_OUTLINED_PATH =
  'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z'

const WARNING_AMBER_PATH =
  'M12 5.99L19.53 19H4.47L12 5.99M12 2L1 21h22L12 2zm1 14h-2v2h2v-2zm0-6h-2v4h2v-4z'

export function SimulatorSection() {
  return (
    <section
      className="simulator-column flex flex-col items-center gap-3.5"
      aria-label="Interactive Shuriko VPN Android App Preview"
    >
      <div className="simulator-caption flex items-center gap-2 text-xs text-text-muted font-medium">
        <span className="w-1.5 h-1.5 rounded-full bg-crimson"></span>
        <span>
          Interactive Android App Preview — Tap the shuriken dial, server card, or settings
        </span>
      </div>

      <div className="android-device-frame w-full max-w-[404px] h-[750px] min-h-[750px] bg-canvas border border-border rounded-[26px] flex flex-col relative overflow-hidden select-none">
        {/* Android System Status Bar */}
        <div className="android-status-bar flex items-center justify-between px-5 pt-3 pb-1 font-display text-[11px] font-semibold text-text-secondary shrink-0">
          <span>09:41</span>
          <div className="android-status-icons flex items-center gap-2 text-[11px]">
            <span>5G</span>
            <span
              id="sim-status-bar-vpn"
              className="hidden rounded-[4px] bg-surface-high px-1 py-px text-[9px] font-bold tracking-wider text-text-primary"
            >
              VPN
            </span>
            <span>100%</span>
          </div>
        </div>

        {/* HomeTopBar (WordmarkHeader.kt) */}
        <div
          className="app-top-bar flex items-center justify-between px-4 pt-2 pb-1 shrink-0"
          data-testid="home_top_bar"
        >
          <div
            className="shuriko-wordmark inline-flex items-center gap-1.5 select-none"
            data-testid="shuriko_wordmark"
          >
            <div className="inline-flex items-baseline">
              <span className="font-display text-[22px] leading-[26px] font-bold tracking-[0.5px] text-text-primary">
                SHURI
              </span>
              <span className="font-display text-[22px] leading-[26px] font-bold tracking-[0.5px] text-crimson">
                KO
              </span>
            </div>
            <span className="rounded-[6px] bg-surface-high px-[5px] py-[2px] font-sans text-[8px] leading-[10px] font-medium text-text-muted">
              VPN
            </span>
          </div>

          <button
            type="button"
            id="sim-settings-btn"
            data-testid="home_settings_button"
            className="w-10 h-10 rounded-[10px] bg-surface border-none text-text-secondary inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-surface-high active:bg-surface-highest"
            aria-label="Settings"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d={SETTINGS_OUTLINED_PATH} />
            </svg>
          </button>
        </div>

        {/* Optional Home Status Banner (home_status_banner) */}
        <div
          id="sim-home-status-banner"
          data-testid="home_status_banner"
          className="hidden mx-4 mt-1.5 rounded-[10px] bg-amber-container px-3 py-2.5 items-center gap-2 shrink-0"
        >
          <svg aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="currentColor"
            className="text-amber shrink-0"
          >
            <path d={WARNING_AMBER_PATH} />
          </svg>
          <span
            id="sim-home-status-banner-text"
            className="font-sans text-xs leading-4 font-medium text-amber flex-1"
          ></span>
        </div>

        {/* HomeScreen Main Column */}
        <div
          className="app-home-body flex-1 min-h-0 flex flex-col justify-between px-4 pt-1 pb-3.5"
          data-testid="home_screen"
        >
          <EnsoDial />
          <TelemetryDeck />
        </div>

        {/* All Native Overlays, Screens & Modals */}
        <SimulatorOverlays />
      </div>
    </section>
  )
}

export default SimulatorSection
