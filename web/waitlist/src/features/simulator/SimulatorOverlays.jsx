import { INSTALLED_APPS, SERVER_NODES, SQUARE_FLAGS } from '../../utils/waitlistData.js'

const PRO_BENEFITS = [
  'Unlimited monthly VPN data — no 2 GB monthly cap',
  'All global WireGuard exit locations unlocked',
  'Rolling 24-hour blind tokens — seamless automatic renewal',
  'Flexible Monthly or discounted Yearly billing via Google Play or Stripe',
]

const TRUST_PILLS = [
  {
    title: 'RSAPBSSA Blind Tokens',
    subtitle: 'Signer cannot link account to session',
  },
  {
    title: 'Unlinkable Nodes',
    subtitle: 'Exit relays never learn your user ID',
  },
  {
    title: 'WireGuard® Kernel',
    subtitle: 'ChaCha20-Poly1305 high-speed tunnel',
  },
]

const INITIAL_SORTED_NODES = [...SERVER_NODES].sort((a, b) => a.load - b.load)

export function SimulatorOverlays() {
  const optimalNode = INITIAL_SORTED_NODES[0]

  return (
    <>
      {/* 1. SERVER PICKER SCREEN (ServerPickerScreen.kt — vertical slide-up sheet) */}
      <div
        id="sim-server-picker-screen"
        data-testid="server_picker_screen"
        className="absolute inset-0 z-25 bg-canvas flex flex-col overflow-hidden invisible pointer-events-none translate-y-full transition-[transform,visibility] duration-280 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        {/* ScreenTopBar (WordmarkHeader.kt) */}
        <div className="flex items-center justify-between px-4 pt-3 pb-1 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              id="sim-close-picker-btn"
              data-testid="screen_back_button"
              className="w-10 h-10 rounded-[10px] bg-surface border-none text-text-secondary inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-surface-high shrink-0"
              aria-label="Back"
            >
              <svg aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <polyline points="19 12 12 19 5 12" />
              </svg>
            </button>
            <div className="font-sans text-xl leading-[26px] font-semibold tracking-[-0.2px] text-text-primary truncate">
              Exit Locations
            </div>
          </div>

          <button
            type="button"
            id="sim-refresh-servers-btn"
            data-testid="refresh_servers_button"
            className="w-10 h-10 rounded-[10px] bg-surface border-none text-text-secondary inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-surface-high shrink-0"
            aria-label="Refresh servers"
          >
            <svg aria-hidden="true"
              id="sim-refresh-servers-icon"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="transition-transform duration-500"
            >
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
          </button>
        </div>

        {/* Compact Search Bar + Filter Chips (ServerPickerScreen.kt) */}
        <div className="px-4 pt-3 pb-2.5 flex flex-col gap-2.5 shrink-0">
          <div
            id="sim-server-search-wrapper"
            className="w-full h-[42px] rounded-[14px] bg-surface border border-border px-3 flex items-center gap-2 transition-colors focus-within:border-crimson"
          >
            <svg aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-text-muted shrink-0"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              id="sim-server-search-input"
              data-testid="server_search_input"
              type="text"
              className="flex-1 min-w-0 border-none bg-transparent font-sans text-sm leading-5 text-text-primary placeholder:text-text-faint outline-none"
              placeholder="Search locations"
            />
            <button
              type="button"
              id="sim-server-search-clear-btn"
              className="hidden w-6 h-6 rounded-full bg-transparent border-none text-text-secondary items-center justify-center cursor-pointer hover:text-text-primary"
              aria-label="Clear search"
            >
              <svg aria-hidden="true"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-filter="ALL"
              data-testid="filter_chip_all"
              className="filter-chip-btn min-h-[32px] rounded-full border border-crimson bg-crimson px-3 py-1.5 font-sans text-xs leading-4 font-semibold tracking-[0.25px] text-white cursor-pointer transition-colors"
            >
              All Locations
            </button>
            <button
              type="button"
              data-filter="LOW_LOAD"
              data-testid="filter_chip_optimal"
              className="filter-chip-btn min-h-[32px] rounded-full border border-border bg-surface px-3 py-1.5 font-sans text-xs leading-4 font-semibold tracking-[0.25px] text-text-secondary cursor-pointer transition-colors hover:bg-surface-high"
            >
              Optimal
            </button>
          </div>
        </div>

        {/* Scrollable Server List + Optimal Card + Native Ad Card */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-3 flex flex-col gap-2">
          {/* OPTIMAL SERVER Section (shown when search is empty) */}
          <div id="sim-optimal-server-section" className="flex flex-col gap-1.5">
            <div className="pt-1 pb-0.5 font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-text-muted uppercase">
              OPTIMAL SERVER
            </div>

            <button
              type="button"
              id="sim-optimal-server-card"
              data-testid="optimal_server_card"
              className="w-full min-h-[58px] rounded-[18px] bg-selected-row-tint border-[1.5px] border-crimson/65 px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer transition-colors"
            >
              <div
                id="sim-optimal-server-flag"
                className="w-[34px] h-[34px] rounded-[10px] overflow-hidden shrink-0 bg-surface-high flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:block"
                dangerouslySetInnerHTML={{
                  __html: SQUARE_FLAGS[optimalNode.country] || SQUARE_FLAGS.is,
                }}
              ></div>
              <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary truncate">
                  Optimal Location
                </div>
                <div
                  id="sim-optimal-server-sub"
                  className="font-sans text-xs leading-4 font-medium text-text-muted truncate"
                >
                  Auto · {optimalNode.countryName} · {optimalNode.load}% load
                </div>
              </div>
              <div
                id="sim-optimal-server-radio"
                className="w-[18px] h-[18px] rounded-full bg-crimson border border-crimson inline-flex items-center justify-center text-white shrink-0"
              >
                <svg aria-hidden="true"
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
            </button>
          </div>

          {/* ALL LOCATIONS Section Header */}
          <div className="pt-2 pb-0.5 flex items-center justify-between">
            <span
              id="sim-server-list-section-label"
              className="font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-text-muted uppercase"
            >
              ALL LOCATIONS
            </span>
            <span
              id="sim-server-list-count"
              className="font-sans text-xs leading-4 font-medium text-text-muted tabular-nums"
            >
              {INITIAL_SORTED_NODES.length}
            </span>
          </div>

          {/* ServerListRow Items Container */}
          <div id="sim-server-list-container" className="flex flex-col gap-2">
            {INITIAL_SORTED_NODES.map((node) => {
              const selected = node.id === 'ch-zrh-01'
              const loadBarClass =
                node.load < 50 ? 'bg-emerald' : node.load < 80 ? 'bg-amber' : 'bg-crimson-bright'
              const flagSvg = SQUARE_FLAGS[node.country] || SQUARE_FLAGS.ch

              return (
                <button
                  key={node.id}
                  type="button"
                  data-server-id={node.id}
                  data-testid={`server_row_${node.id}`}
                  className={`server-list-row w-full min-h-[58px] rounded-[14px] border-none px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer transition-colors ${
                    selected ? 'bg-selected-row-tint' : 'bg-surface hover:bg-surface-high'
                  }`}
                >
                  <div
                    className="w-[34px] h-[34px] rounded-[10px] overflow-hidden shrink-0 bg-surface-high flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:block"
                    dangerouslySetInnerHTML={{ __html: flagSvg }}
                  ></div>
                  <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary truncate">
                      {node.countryName}
                    </div>
                    <div className="font-sans text-xs leading-4 font-medium text-text-muted truncate">
                      {node.regionLabel} · {node.id}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-[3px] shrink-0">
                    <div className="inline-flex items-center gap-1">
                      <div className="w-[30px] h-1 rounded-full bg-surface-highest overflow-hidden">
                        <div
                          className={`h-full rounded-full ${loadBarClass}`}
                          style={{ width: `${node.load}%` }}
                        ></div>
                      </div>
                      <span className="font-display text-[11px] leading-[14px] font-semibold tracking-[0.2px] text-text-secondary tabular-nums">
                        {node.load}%
                      </span>
                    </div>
                    <span className="font-display text-[11px] leading-[14px] font-semibold tracking-[0.2px] text-text-muted tabular-nums">
                      {node.pingMs} ms
                    </span>
                  </div>
                  <div
                    className={`w-[18px] h-[18px] rounded-full inline-flex items-center justify-center shrink-0 ${
                      selected
                        ? 'bg-crimson border border-crimson text-white'
                        : 'bg-surface-low border border-border text-transparent'
                    }`}
                  >
                    {selected ? (
                      <svg aria-hidden="true"
                        width="11"
                        height="11"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : null}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* 2. SETTINGS SCREEN (SettingsScreen.kt — horizontal slide-in from right) */}
      <div
        id="sim-settings-screen"
        data-testid="settings_screen"
        className="absolute inset-0 z-25 bg-canvas flex flex-col overflow-hidden invisible pointer-events-none translate-x-full transition-[transform,visibility] duration-280 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        {/* ScreenTopBar */}
        <div className="flex items-center justify-between px-4 pt-3 pb-1 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              id="sim-close-settings-btn"
              data-testid="settings_back_button"
              className="w-10 h-10 rounded-[10px] bg-surface border-none text-text-secondary inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-surface-high shrink-0"
              aria-label="Back"
            >
              <svg aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
            </button>
            <div className="min-w-0">
              <div className="font-sans text-xl leading-[26px] font-semibold tracking-[-0.2px] text-text-primary truncate">
                Settings
              </div>
              <div className="font-sans text-xs leading-4 font-medium text-text-muted truncate">
                Tunnel security, appearance &amp; account
              </div>
            </div>
          </div>

          <button
            type="button"
            id="sim-reset-settings-btn"
            data-testid="reset_settings_button"
            className="w-10 h-10 rounded-[10px] bg-surface border-none text-text-secondary inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-surface-high shrink-0"
            aria-label="Reset settings"
          >
            <svg aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
        </div>

        {/* Settings Scroll Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-6 flex flex-col gap-3.5">
          {/* SECTION 1: APPEARANCE */}
          <div className="flex flex-col gap-1.5">
            <div className="font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-text-muted uppercase">
              APPEARANCE
            </div>
            <div className="rounded-[18px] bg-surface p-3.5 flex flex-col gap-2.5">
              <div>
                <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                  App Theme
                </div>
                <div className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5">
                  Choose light, dark, or follow system appearance
                </div>
              </div>

              {/* Segmented Theme Selector (SYSTEM / DARK / LIGHT) */}
              <div
                className="rounded-[10px] bg-surface-low p-[3px] grid grid-cols-3 gap-1"
                role="tablist"
                aria-label="App Theme"
              >
                {['SYSTEM', 'DARK', 'LIGHT'].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    data-theme-mode={mode}
                    data-testid={`theme_option_${mode.toLowerCase()}`}
                    className={`sim-theme-mode-btn py-1.5 rounded-[6px] border-none font-sans text-xs leading-4 font-semibold cursor-pointer transition-colors ${
                      mode === 'DARK'
                        ? 'bg-surface-high text-text-primary'
                        : 'bg-transparent text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {mode === 'SYSTEM' ? 'System' : mode === 'DARK' ? 'Dark' : 'Light'}
                  </button>
                ))}
              </div>

              <div className="h-px bg-border-subtle my-0.5"></div>

              {/* Haptic Feedback Switch Row */}
              <button
                type="button"
                id="sim-haptic-row"
                data-testid="haptic_feedback_switch"
                className="w-full bg-transparent border-none p-0 py-1 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex-1 min-w-0">
                  <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                    Haptic Feedback
                  </div>
                  <div className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5">
                    Tactile confirmation on tunnel state changes
                  </div>
                </div>
                <div
                  id="sim-haptic-switch"
                  className="w-[42px] h-6 rounded-full bg-crimson border border-crimson relative shrink-0 transition-colors"
                >
                  <span
                    id="sim-haptic-thumb"
                    className="w-[18px] h-[18px] rounded-full bg-white absolute top-[2px] left-[2px] translate-x-[18px] transition-transform"
                  ></span>
                </div>
              </button>
            </div>
          </div>

          {/* SECTION 2: TUNNEL & CRYPTOGRAPHY */}
          <div className="flex flex-col gap-1.5">
            <div className="font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-text-muted uppercase">
              TUNNEL &amp; CRYPTOGRAPHY
            </div>
            <div className="rounded-[18px] bg-surface p-3.5 flex flex-col gap-2.5">
              {/* Kill Switch Row */}
              <button
                type="button"
                id="sim-killswitch-card"
                data-testid="kill_switch_toggle"
                role="switch"
                aria-checked="true"
                className="w-full bg-transparent border-none p-0 py-1 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex-1 min-w-0">
                  <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                    Kill Switch
                  </div>
                  <div className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5">
                    Block traffic outside the encrypted tunnel
                  </div>
                </div>
                <div
                  id="sim-killswitch-toggle"
                  className="w-[42px] h-6 rounded-full bg-crimson border border-crimson relative shrink-0 transition-colors"
                >
                  <span
                    id="sim-killswitch-thumb"
                    className="w-[18px] h-[18px] rounded-full bg-white absolute top-[2px] left-[2px] translate-x-[18px] transition-transform"
                  ></span>
                </div>
              </button>

              <div className="h-px bg-border-subtle"></div>

              {/* Battery Optimization Row */}
              <button
                type="button"
                id="sim-battery-opt-row"
                data-testid="battery_optimization_row"
                className="w-full bg-transparent border-none p-0 py-1 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex-1 min-w-0">
                  <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                    Battery Optimization
                  </div>
                  <div
                    id="sim-battery-opt-sub"
                    className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5"
                  >
                    Unrestricted background tunnel keepalive active
                  </div>
                </div>
                <span
                  id="sim-battery-opt-badge"
                  className="rounded-[6px] bg-emerald-container px-2 py-1 font-display text-[11px] leading-[14px] font-semibold text-emerald shrink-0"
                >
                  Excluded
                </span>
              </button>

              <div className="h-px bg-border-subtle"></div>

              {/* VPN Protocol Row */}
              <button
                type="button"
                id="sim-setting-protocol-row"
                data-testid="vpn_protocol_row"
                className="w-full bg-transparent border-none p-0 py-1 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex-1 min-w-0">
                  <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                    VPN Protocol
                  </div>
                  <div
                    id="sim-setting-protocol-desc"
                    className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5 truncate"
                  >
                    Automatically selects optimal WireGuard UDP/TCP encapsulation.
                  </div>
                </div>
                <div className="inline-flex items-center gap-1 shrink-0">
                  <span
                    id="sim-setting-protocol-val"
                    className="font-display text-[11px] leading-[14px] font-semibold text-crimson"
                  >
                    Automatic
                  </span>
                  <svg aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="text-text-muted"
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </button>

              <div className="h-px bg-border-subtle"></div>

              {/* Local Network Row */}
              <button
                type="button"
                id="sim-setting-lan-row"
                data-testid="local_network_row"
                className="w-full bg-transparent border-none p-0 py-1 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex-1 min-w-0">
                  <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                    Local Network
                  </div>
                  <div
                    id="sim-setting-lan-desc"
                    className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5 truncate"
                  >
                    Allow LAN devices (printers, Cast, local NAS) while connected.
                  </div>
                </div>
                <div className="inline-flex items-center gap-1 shrink-0">
                  <span
                    id="sim-setting-lan-val"
                    className="font-display text-[11px] leading-[14px] font-semibold text-crimson"
                  >
                    Reachable
                  </span>
                  <svg aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="text-text-muted"
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </button>

              <div className="h-px bg-border-subtle"></div>

              {/* DNS Servers Row */}
              <button
                type="button"
                id="sim-setting-dns-row"
                data-testid="dns_servers_row"
                className="w-full bg-transparent border-none p-0 py-1 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex-1 min-w-0">
                  <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                    DNS Servers
                  </div>
                  <div
                    id="sim-setting-dns-desc"
                    className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5 truncate"
                  >
                    1.1.1.1 / 1.0.0.1 privacy-first anycast resolver inside tunnel.
                  </div>
                </div>
                <div className="inline-flex items-center gap-1 shrink-0">
                  <span
                    id="sim-setting-dns-val"
                    className="font-display text-[11px] leading-[14px] font-semibold text-crimson"
                  >
                    Cloudflare
                  </span>
                  <svg aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="text-text-muted"
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </button>

              <div className="h-px bg-border-subtle"></div>

              {/* Split Tunneling Row */}
              <button
                type="button"
                id="sim-setting-split-row"
                data-testid="split_tunneling_row"
                className="w-full bg-transparent border-none p-0 py-1 flex items-center justify-between gap-3 text-left cursor-pointer"
              >
                <div className="flex-1 min-w-0">
                  <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                    Split Tunneling
                  </div>
                  <div
                    id="sim-setting-split-desc"
                    className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5 truncate"
                  >
                    All device traffic is protected by the encrypted WireGuard tunnel.
                  </div>
                </div>
                <div className="inline-flex items-center gap-1 shrink-0">
                  <span
                    id="sim-setting-split-val"
                    className="font-display text-[11px] leading-[14px] font-semibold text-crimson"
                  >
                    Disabled
                  </span>
                  <svg aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="text-text-muted"
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </button>
            </div>

            {/* Expandable SplitTunnelAppsCard (SettingsScreen.kt — visible when INCLUDE or EXCLUDE) */}
            <div
              id="sim-split-apps-card"
              data-testid="split_tunnel_apps_card"
              className="hidden mt-1 rounded-[18px] bg-surface p-3.5 flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div
                    id="sim-split-apps-title"
                    className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary"
                  >
                    Apps Routed via VPN
                  </div>
                  <div
                    id="sim-split-apps-sub"
                    className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5"
                  >
                    Only checked apps will use the encrypted VPN tunnel
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 shrink-0">
                  <span
                    id="sim-split-apps-count"
                    className="rounded-full bg-crimson-container px-2 py-0.5 font-display text-[11px] font-semibold text-crimson"
                  >
                    2 selected
                  </span>
                  <button
                    type="button"
                    id="sim-split-toggle-system-btn"
                    data-testid="split_tunnel_system_apps_toggle"
                    className="w-7 h-7 rounded-[8px] bg-surface-low border border-border text-text-secondary inline-flex items-center justify-center cursor-pointer transition-colors hover:text-text-primary"
                    title="Toggle System Apps"
                    aria-label="Toggle System Apps"
                  >
                    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85-.29-.15-.65-.06-.83.22l-1.88 3.24a11.463 11.463 0 0 0-8.94 0L5.65 5.67c-.19-.29-.58-.38-.87-.2-.28.18-.37.54-.22.83L6.4 9.48A10.78 10.78 0 0 0 1 18h22a10.78 10.78 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    id="sim-split-clear-apps-btn"
                    data-testid="split_tunnel_clear_apps_button"
                    className="w-7 h-7 rounded-[8px] bg-surface-low border border-border text-text-secondary inline-flex items-center justify-center cursor-pointer transition-colors hover:text-crimson-bright"
                    title="Clear Selected Apps"
                    aria-label="Clear Selected Apps"
                  >
                    <svg aria-hidden="true"
                      width="13"
                      height="13"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                    >
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
              </div>

              <div
                id="sim-split-apps-list"
                className="max-h-[196px] overflow-y-auto flex flex-col gap-1.5 pr-0.5"
              >
                {INSTALLED_APPS.map((app) => (
                  <button
                    key={app.packageName}
                    type="button"
                    data-package={app.packageName}
                    className="w-full rounded-[10px] bg-surface-low px-2.5 py-2 border-none flex items-center gap-2.5 text-left cursor-pointer hover:bg-surface-high"
                  >
                    <span
                      className="w-7 h-7 rounded-[8px] text-white font-display text-xs font-bold inline-flex items-center justify-center shrink-0"
                      style={{ backgroundColor: app.accent }}
                    >
                      {app.label.slice(0, 1)}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-sans text-xs font-semibold text-text-primary truncate">
                        {app.label}
                      </span>
                      <span className="block font-display text-[10px] text-text-muted truncate">
                        {app.packageName}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* SECTION 3: ACCOUNT & ACCESS */}
          <div className="flex flex-col gap-1.5">
            <div className="font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-text-muted uppercase">
              ACCOUNT &amp; ACCESS
            </div>
            <div className="rounded-[18px] bg-surface p-3.5 flex flex-col gap-2.5">
              {/* Account Status Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div
                    id="sim-account-status-title"
                    className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary truncate"
                  >
                    Guest Session (Device-Only)
                  </div>
                  <div
                    id="sim-account-status-sub"
                    className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5 truncate"
                  >
                    Free Tier · 2 GB / month · Zero Ads
                  </div>
                </div>
                <span
                  id="sim-account-tier-pill"
                  className="rounded-[6px] bg-surface-high px-2 py-1 font-display text-[10px] font-bold tracking-[0.4px] text-text-secondary uppercase shrink-0"
                >
                  FREE
                </span>
              </div>

              {/* Manage Shuriko Pro Row */}
              <button
                type="button"
                id="sim-settings-open-pro-btn"
                data-testid="settings_pro_button"
                className="w-full h-[38px] rounded-[10px] bg-crimson border-none font-sans text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors hover:bg-crimson-bright"
              >
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" />
                </svg>
                <span id="sim-settings-pro-btn-label">Upgrade to Shuriko Pro (Unlimited)</span>
              </button>

              {/* Guest Upgrade / Create Account Button */}
              <button
                type="button"
                id="sim-settings-create-account-btn"
                data-testid="settings_create_account_button"
                className="w-full h-[36px] rounded-[10px] bg-surface-low border border-border font-sans text-xs font-semibold text-text-primary inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-surface-high"
              >
                Create Account to Save Access
              </button>

              {/* Sign Out / End Guest Session Button */}
              <button
                type="button"
                id="sim-settings-signout-btn"
                data-testid="sign_out_button"
                className="w-full h-[36px] rounded-[10px] bg-transparent border border-border font-sans text-xs font-semibold text-text-secondary inline-flex items-center justify-center cursor-pointer transition-colors hover:text-text-primary hover:bg-surface-low"
              >
                <span id="sim-settings-signout-label">End Guest Session</span>
              </button>

              {/* Delete Account Permanently Button */}
              <button
                type="button"
                id="sim-settings-delete-account-btn"
                data-testid="delete_account_button"
                className="w-full h-[36px] rounded-[10px] bg-transparent border border-crimson/55 font-sans text-xs font-semibold text-crimson-bright inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-crimson-container/35"
              >
                Delete Account Permanently
              </button>
            </div>
          </div>

          {/* SECTION 4: LEGAL & PRIVACY */}
          <div className="flex flex-col gap-1.5">
            <div className="font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-text-muted uppercase">
              LEGAL &amp; PRIVACY
            </div>
            <div className="rounded-[18px] bg-surface p-3.5 flex flex-col gap-2">
              <a
                href="/privacy"
                data-testid="settings_privacy_policy_row"
                className="w-full py-1 flex items-center justify-between gap-2 no-underline text-left"
              >
                <div>
                  <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                    Privacy Policy
                  </div>
                  <div className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5">
                    Strict zero-log &amp; blind-signature disclosure
                  </div>
                </div>
                <span className="font-display text-[11px] font-semibold text-crimson shrink-0">
                  Open
                </span>
              </a>

              <div className="h-px bg-border-subtle"></div>

              <a
                href="/terms"
                data-testid="settings_terms_row"
                className="w-full py-1 flex items-center justify-between gap-2 no-underline text-left"
              >
                <div>
                  <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                    Terms of Use
                  </div>
                  <div className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5">
                    Acceptable use &amp; subscription entitlement terms
                  </div>
                </div>
                <span className="font-display text-[11px] font-semibold text-crimson shrink-0">
                  Open
                </span>
              </a>

              <div className="h-px bg-border-subtle"></div>

              <a
                href="/data-safety"
                data-testid="settings_data_safety_row"
                className="w-full py-1 flex items-center justify-between gap-2 no-underline text-left"
              >
                <div>
                  <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                    Data Safety &amp; Permissions
                  </div>
                  <div className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5">
                    Google Play VpnService &amp; storage audit
                  </div>
                </div>
                <span className="font-display text-[11px] font-semibold text-crimson shrink-0">
                  Open
                </span>
              </a>

              <div className="h-px bg-border-subtle"></div>

              <a
                href="/account-deletion"
                data-testid="settings_web_deletion_row"
                className="w-full py-1 flex items-center justify-between gap-2 no-underline text-left"
              >
                <div>
                  <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                    Web Account Deletion Portal
                  </div>
                  <div className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5">
                    Purge account without opening the mobile app
                  </div>
                </div>
                <span className="font-display text-[11px] font-semibold text-crimson shrink-0">
                  Open
                </span>
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* 3. SHURIKO PRO SCREEN (ProScreen.kt — horizontal slide-in from right) */}
      <div
        id="sim-pro-screen"
        data-testid="pro_screen"
        className="absolute inset-0 z-25 bg-canvas flex flex-col overflow-hidden invisible pointer-events-none translate-x-full transition-[transform,visibility] duration-280 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        {/* ScreenTopBar */}
        <div className="flex items-center gap-3 px-4 pt-3 pb-1 shrink-0">
          <button
            type="button"
            id="sim-close-pro-btn"
            data-testid="pro_back_button"
            className="w-10 h-10 rounded-[10px] bg-surface border-none text-text-secondary inline-flex items-center justify-center cursor-pointer transition-colors hover:bg-surface-high shrink-0"
            aria-label="Back"
          >
            <svg aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </button>
          <div className="min-w-0 flex-1">
            <div className="font-sans text-xl leading-[26px] font-semibold tracking-[-0.2px] text-text-primary truncate">
              Shuriko Pro
            </div>
            <div className="font-sans text-xs leading-4 font-medium text-text-muted truncate">
              Unlinkable high-speed global access
            </div>
          </div>
        </div>

        {/* ProScreen Scroll Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-6 flex flex-col gap-3">
          {/* Hero Pro Card (ProScreen.kt) */}
          <div
            id="sim-pro-hero-card"
            className="rounded-[18px] bg-surface border border-crimson/55 p-4 flex flex-col gap-3"
          >
            <div className="flex items-center gap-2.5">
              <div
                id="sim-pro-icon-badge"
                className="w-[34px] h-[34px] rounded-full bg-crimson-container text-crimson inline-flex items-center justify-center shrink-0"
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" />
                </svg>
              </div>
              <div className="min-w-0">
                <div
                  id="sim-pro-eyebrow"
                  className="font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-crimson uppercase"
                >
                  SHURIKO PRO
                </div>
                <div
                  id="sim-pro-headline"
                  className="font-sans text-base leading-[22px] font-semibold text-text-primary"
                >
                  Full network, zero ads
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {PRO_BENEFITS.map((benefit) => (
                <div key={benefit} className="flex items-start gap-2.5">
                  <span className="w-[18px] h-[18px] rounded-full bg-emerald-container text-emerald inline-flex items-center justify-center shrink-0 mt-px">
                    <svg aria-hidden="true"
                      width="11"
                      height="11"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </span>
                  <span className="font-sans text-xs leading-4 font-medium text-text-secondary">
                    {benefit}
                  </span>
                </div>
              ))}
            </div>

            <div
              id="sim-pro-status-note"
              className="hidden font-sans text-xs leading-4 font-medium text-emerald"
            ></div>

            <button
              type="button"
              id="sim-pro-subscribe-btn"
              data-testid="pro_subscribe_button"
              className="w-full h-[38px] rounded-[10px] border-none bg-crimson text-white font-sans text-xs font-semibold cursor-pointer inline-flex items-center justify-center transition-colors hover:bg-crimson-bright"
            >
              Subscribe Monthly via Stripe
            </button>

            <button
              type="button"
              id="sim-pro-refresh-btn"
              data-testid="pro_refresh_status_button"
              className="w-full h-[36px] rounded-[10px] border border-border bg-transparent text-text-secondary font-sans text-xs font-semibold cursor-pointer inline-flex items-center justify-center transition-colors hover:text-text-primary hover:bg-surface-low"
            >
              Check Subscription Status
            </button>
          </div>

          {/* Free Tier Comparison Card (ProScreen.kt) */}
          <div className="rounded-[18px] bg-surface p-3.5 flex flex-col gap-1">
            <div className="font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-text-muted uppercase">
              FREE TIER INCLUDED
            </div>
            <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
              2 GB / Month · Zero Ads
            </div>
            <p className="m-0 font-sans text-xs leading-4 font-medium text-text-muted">
              Free accounts enjoy the exact same RSAPBSSA-SHA384-PSS blind signature cryptography
              and WireGuard kernel encryption with 2 GB of full-speed data each UTC calendar
              month—completely ad-free.
            </p>
          </div>

          {/* Privacy Guarantee Footnote (ProScreen.kt) */}
          <div className="rounded-[14px] bg-surface-low p-3.5 flex items-start gap-2.5">
            <svg aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="currentColor"
              className="text-emerald shrink-0 mt-0.5"
            >
              <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z" />
            </svg>
            <p className="m-0 font-sans text-xs leading-4 font-medium text-text-muted">
              Payment receipts only flip a boolean entitlement flag on your account. Exit nodes
              verify blind signatures without knowing which account minted the token.
            </p>
          </div>

          {/* Legal Footer Row */}
          <div className="pt-1 flex items-center justify-center gap-3 font-sans text-xs text-text-muted">
            <a href="/terms" className="text-crimson font-semibold no-underline">
              Terms of Use
            </a>
            <span>·</span>
            <a href="/privacy" className="text-crimson font-semibold no-underline">
              Privacy Policy
            </a>
          </div>
        </div>
      </div>

      {/* 4. AUTH SCREEN (AuthScreen.kt — full screen slide-in) */}
      <div
        id="sim-auth-screen"
        data-testid="auth_screen"
        className="absolute inset-0 z-30 bg-canvas flex flex-col overflow-hidden invisible pointer-events-none translate-x-full transition-[transform,visibility] duration-280 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-4 pb-5 flex flex-col justify-between gap-3">
          {/* Top Brand & Value Proposition */}
          <div className="flex flex-col">
            <div className="flex items-center justify-between">
              {/* Large ShurikoWordmark (27sp) */}
              <div className="inline-flex items-center gap-1.5 select-none">
                <div className="inline-flex items-baseline">
                  <span className="font-display text-[27px] leading-[32px] font-bold tracking-[0.5px] text-text-primary">
                    SHURI
                  </span>
                  <span className="font-display text-[27px] leading-[32px] font-bold tracking-[0.5px] text-crimson">
                    KO
                  </span>
                </div>
                <span className="rounded-[6px] bg-surface-high px-[5px] py-[2px] font-sans text-[9px] leading-[11px] font-medium text-text-muted">
                  VPN
                </span>
              </div>

              <button
                type="button"
                id="sim-close-auth-btn"
                className="w-9 h-9 rounded-[10px] bg-surface border-none text-text-secondary inline-flex items-center justify-center cursor-pointer hover:bg-surface-high"
                aria-label="Return to Home"
              >
                <svg aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <h3 className="m-0 mt-3 font-sans text-xl leading-[26px] font-bold tracking-[-0.2px] text-text-primary">
              Zero-link privacy, engineered with blind signatures.
            </h3>
            <p className="m-0 mt-1.5 font-sans text-xs leading-4 font-medium text-text-secondary">
              Authenticate to mint anonymous RSAPBSSA-SHA384-PSS session tokens, or enter
              immediately as an ephemeral guest.
            </p>

            {/* 3 TrustFeaturePills (AuthScreen.kt) */}
            <div className="mt-3 flex flex-col gap-1.5">
              {TRUST_PILLS.map((pill, idx) => (
                <div
                  key={pill.title}
                  className="rounded-[14px] bg-surface px-3 py-2 flex items-center gap-2.5"
                >
                  <div className="w-7 h-7 rounded-[10px] bg-crimson-container text-crimson inline-flex items-center justify-center shrink-0">
                    {idx === 0 ? (
                      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z" />
                      </svg>
                    ) : idx === 1 ? (
                      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2z" />
                      </svg>
                    ) : (
                      <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M7 2v11h3v9l7-12h-4l4-8z" />
                      </svg>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-sans text-[13px] leading-4 font-semibold text-text-primary truncate">
                      {pill.title}
                    </div>
                    <div className="font-sans text-[11px] leading-3.5 font-medium text-text-muted truncate">
                      {pill.subtitle}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Continue with Email Card (AuthScreen.kt) */}
          <div className="rounded-[18px] bg-surface p-3.5 flex flex-col gap-2">
            <div>
              <div className="font-sans text-[14px] leading-[18px] font-semibold text-text-primary">
                Continue with Email
              </div>
              <div className="font-sans text-xs leading-4 font-medium text-text-muted mt-0.5">
                Existing accounts sign in; new emails register automatically.
              </div>
            </div>

            {/* Email Compact TextField */}
            <div className="h-10 rounded-[10px] bg-surface-low border border-border px-3 flex items-center focus-within:border-crimson transition-colors">
              <input
                id="sim-auth-email-input"
                data-testid="auth_email_input"
                type="email"
                placeholder="Email address"
                className="w-full border-none bg-transparent font-sans text-[13px] text-text-primary placeholder:text-text-faint outline-none"
              />
            </div>

            {/* Password Compact TextField */}
            <div className="h-10 rounded-[10px] bg-surface-low border border-border px-3 flex items-center gap-2 focus-within:border-crimson transition-colors">
              <input
                id="sim-auth-password-input"
                data-testid="auth_password_input"
                type="password"
                placeholder="Password (min. 8 characters)"
                className="flex-1 min-w-0 border-none bg-transparent font-sans text-[13px] text-text-primary placeholder:text-text-faint outline-none"
              />
              <button
                type="button"
                id="sim-auth-toggle-pw-btn"
                className="bg-transparent border-none p-0 font-sans text-[11px] font-semibold text-text-secondary cursor-pointer hover:text-text-primary"
              >
                Show
              </button>
            </div>

            <div
              id="sim-auth-error-text"
              className="hidden font-sans text-xs text-crimson-bright"
            ></div>

            <button
              type="button"
              id="sim-auth-submit-btn"
              data-testid="auth_submit_button"
              className="w-full h-[38px] rounded-[10px] bg-crimson border-none font-sans text-xs font-semibold text-white cursor-pointer inline-flex items-center justify-center transition-colors hover:bg-crimson-bright"
            >
              Continue to Tunnel
            </button>

            <div className="py-0.5 flex items-center gap-2.5">
              <div className="flex-1 h-px bg-border-subtle"></div>
              <span className="font-sans text-[10px] font-semibold tracking-wider text-text-muted uppercase">
                OR
              </span>
              <div className="flex-1 h-px bg-border-subtle"></div>
            </div>

            <button
              type="button"
              id="sim-auth-guest-btn"
              data-testid="auth_guest_button"
              className="w-full h-[38px] rounded-[10px] bg-transparent border border-border font-sans text-xs font-semibold text-text-primary cursor-pointer inline-flex items-center justify-center transition-colors hover:bg-surface-low"
            >
              Continue as Guest
            </button>
          </div>
        </div>
      </div>

      {/* 5. DISCONNECT CONFIRMATION MODAL (ShurikoModal.kt — actionsOnLeftInOppositeOrder) */}
      <div
        id="sim-disconnect-modal"
        data-testid="disconnect_confirm_modal"
        className="absolute inset-0 z-35 bg-modal-scrim backdrop-blur-[4px] hidden items-center justify-center p-5"
      >
        <div className="w-full rounded-[18px] bg-surface-high border border-border p-[18px] shadow-2xl flex flex-col gap-2.5">
          <div className="font-sans text-base leading-[22px] font-semibold text-text-primary">
            Disconnect VPN?
          </div>
          <p className="m-0 font-sans text-xs leading-[17px] font-medium text-text-secondary">
            Stealth protection is currently active. Do you want to disconnect from the VPN tunnel?
          </p>
          <div className="mt-1 flex items-center justify-start gap-2.5">
            <button
              type="button"
              id="sim-disconnect-yes-btn"
              data-testid="modal_confirm_button"
              className="rounded-[10px] border-none bg-crimson px-4 py-2 font-sans text-xs font-semibold text-white cursor-pointer transition-colors hover:bg-crimson-bright"
            >
              Yes
            </button>
            <button
              type="button"
              id="sim-disconnect-no-btn"
              data-testid="modal_dismiss_button"
              className="rounded-[10px] border border-border bg-transparent px-3.5 py-2 font-sans text-xs font-semibold text-text-secondary cursor-pointer transition-colors hover:text-text-primary"
            >
              No
            </button>
          </div>
        </div>
      </div>

      {/* 6. FIRST-CONNECT VPN DISCLOSURE MODAL (ShurikoVpnDisclosureModal in ShurikoModal.kt) */}
      <div
        id="sim-vpn-disclosure-modal"
        data-testid="vpn_disclosure_modal"
        className="absolute inset-0 z-35 bg-modal-scrim backdrop-blur-[4px] hidden items-center justify-center p-5"
      >
        <div className="w-full rounded-[18px] bg-surface-high border border-border p-[18px] shadow-2xl flex flex-col gap-2.5">
          <div className="font-sans text-base leading-[22px] font-semibold text-text-primary">
            VPN Service &amp; Zero-Log Disclosure
          </div>
          <p className="m-0 font-sans text-xs leading-[17px] font-medium text-text-secondary">
            Shuriko VPN uses Android&apos;s{' '}
            <strong className="text-text-primary">VpnService</strong> to create an encrypted
            device-level WireGuard® tunnel to our exit relays.
          </p>
          <ul className="m-0 pl-4 flex flex-col gap-1 font-sans text-[11.5px] leading-4 text-text-secondary">
            <li>
              Session authorization uses{' '}
              <strong className="text-text-primary">RSAPBSSA-SHA384-PSS blind signatures</strong> so
              exit nodes cannot link your tunnel to your account.
            </li>
            <li>
              We never log browsing history, DNS queries, destination IPs, or traffic contents.
            </li>
          </ul>
          <div className="flex items-center gap-3 font-sans text-[11px]">
            <a href="/terms" className="text-crimson font-semibold no-underline">
              Terms of Use
            </a>
            <span className="text-text-faint">·</span>
            <a href="/privacy" className="text-crimson font-semibold no-underline">
              Privacy Policy
            </a>
          </div>
          <div className="mt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              id="sim-disclosure-cancel-btn"
              data-testid="vpn_disclosure_cancel_button"
              className="rounded-[10px] border border-border bg-transparent px-3.5 py-2 font-sans text-xs font-semibold text-text-secondary cursor-pointer hover:text-text-primary"
            >
              Cancel
            </button>
            <button
              type="button"
              id="sim-disclosure-agree-btn"
              data-testid="vpn_disclosure_accept_button"
              className="rounded-[10px] border-none bg-crimson px-4 py-2 font-sans text-xs font-semibold text-white cursor-pointer hover:bg-crimson-bright"
            >
              Agree &amp; Continue
            </button>
          </div>
        </div>
      </div>

      {/* 7. DYNAMIC SETTINGS OPTION PICKER & CONFIRMATION MODAL (SettingsSelectionDialog / ShurikoConfirmModal) */}
      <div
        id="sim-generic-modal"
        data-testid="settings_generic_modal"
        className="absolute inset-0 z-35 bg-modal-scrim backdrop-blur-[4px] hidden items-center justify-center p-5"
      >
        <div
          id="sim-generic-modal-card"
          className="w-full rounded-[18px] bg-surface-high border border-border p-[18px] shadow-2xl flex flex-col gap-2.5"
        ></div>
      </div>
    </>
  )
}

export default SimulatorOverlays
