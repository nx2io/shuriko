import {
  DNS_SERVER_OPTIONS,
  INSTALLED_APPS,
  LOCAL_NETWORK_OPTIONS,
  SERVER_NODES,
  SPLIT_TUNNEL_MODES,
  SQUARE_FLAGS,
  VPN_PROTOCOLS,
} from '../../utils/waitlistData.js'

const SPEED_HISTORY_SECONDS = 60
const CONNECT_CYCLE_MS = 900
const DISCONNECT_SPIN_MS = 750
const CONNECTING_DEG_PER_SEC = 360
const CONNECTED_DEG_PER_SEC = 30
const FREE_WINDOW_SECONDS = 6 * 3600
const PRO_WINDOW_SECONDS = 24 * 3600

export function drawMonotoneSeries(
  ctx,
  samples,
  maxScale,
  width,
  topY,
  plotHeight,
  strokeColor,
  fillTopColor,
  active,
) {
  const n = samples.length
  if (n < 2) return

  const baselineY = topY + plotHeight
  const stepX = width / (n - 1)

  const xs = new Float32Array(n)
  const ys = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    xs[i] = i * stepX
    const norm = Math.min(Math.max(Math.max(samples[i], 0) / maxScale, 0), 1)
    ys[i] = baselineY - norm * plotHeight
  }

  const dx = new Float32Array(n - 1)
  const dy = new Float32Array(n - 1)
  const m = new Float32Array(n - 1)
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(xs[i + 1] - xs[i], 1e-4)
    dy[i] = ys[i + 1] - ys[i]
    m[i] = dy[i] / dx[i]
  }

  const tangents = new Float32Array(n)
  tangents[0] = m[0]
  tangents[n - 1] = m[n - 2]
  for (let i = 1; i < n - 1; i++) {
    const m0 = m[i - 1]
    const m1 = m[i]
    tangents[i] = m0 * m1 <= 0 ? 0 : (m0 + m1) * 0.5
  }
  for (let i = 0; i < n - 1; i++) {
    const slope = m[i]
    if (Math.abs(slope) < 1e-5) {
      tangents[i] = 0
      tangents[i + 1] = 0
    } else {
      const a = tangents[i] / slope
      const b = tangents[i + 1] / slope
      const hypot = Math.hypot(a, b)
      if (hypot > 3) {
        const tau = 3 / hypot
        tangents[i] = tau * a * slope
        tangents[i + 1] = tau * b * slope
      }
    }
  }

  ctx.beginPath()
  ctx.moveTo(xs[0], ys[0])
  for (let i = 0; i < n - 1; i++) {
    const segDx = dx[i] / 3
    ctx.bezierCurveTo(
      xs[i] + segDx,
      ys[i] + tangents[i] * segDx,
      xs[i + 1] - segDx,
      ys[i + 1] - tangents[i + 1] * segDx,
      xs[i + 1],
      ys[i + 1],
    )
  }
  ctx.lineTo(xs[n - 1], baselineY)
  ctx.lineTo(xs[0], baselineY)
  ctx.closePath()

  const grad = ctx.createLinearGradient(0, topY, 0, baselineY)
  grad.addColorStop(0, fillTopColor)
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = grad
  ctx.fill()

  ctx.beginPath()
  ctx.moveTo(xs[0], ys[0])
  for (let i = 0; i < n - 1; i++) {
    const segDx = dx[i] / 3
    ctx.bezierCurveTo(
      xs[i] + segDx,
      ys[i] + tangents[i] * segDx,
      xs[i + 1] - segDx,
      ys[i + 1] - tangents[i + 1] * segDx,
      xs[i + 1],
      ys[i + 1],
    )
  }
  ctx.strokeStyle = strokeColor
  ctx.lineWidth = 1.75
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke()

  if (active) {
    const lx = xs[n - 1]
    const ly = ys[n - 1]
    ctx.fillStyle = fillTopColor
    ctx.beginPath()
    ctx.arc(lx, ly, 4.2, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = strokeColor
    ctx.beginPath()
    ctx.arc(lx, ly, 2.2, 0, Math.PI * 2)
    ctx.fill()
  }
}

export function useSimulator(options = {}) {
  const getTheme = options.getTheme || (() => 'dark')

  const state = {
    plan: 'free',
    isGuest: true,
    accountEmail: '',
    phase: 'IDLE',
    vpnConsentAccepted: false,
    transientMessage: '',
    bannerWarning: '',
    themePreference: 'DARK',
    hapticFeedback: true,
    killSwitch: true,
    batteryUnrestricted: true,
    vpnProtocol: 'AUTOMATIC',
    localNetwork: 'REACHABLE',
    dnsServer: 'CLOUDFLARE',
    splitTunnelMode: 'DISABLED',
    splitTunnelShowSystem: false,
    splitTunnelApps: new Set(['org.thoughtcrime.securesms', 'com.android.chrome']),
    autoSelectServer: false,
    selectedServerId: 'ch-zrh-01',
    searchQuery: '',
    serverFilter: 'ALL',
    remainingSeconds: 0,
    downMbps: 0,
    upMbps: 0,
    rxTotalBytes: 0,
    txTotalBytes: 0,
    downHistory: new Array(SPEED_HISTORY_SECONDS).fill(0),
    upHistory: new Array(SPEED_HISTORY_SECONDS).fill(0),
    arcProgress: 0,
    arcStartValue: 0,
    arcTargetValue: 0,
    arcAnimStartMs: 0,
    arcAnimDurationMs: CONNECT_CYCLE_MS,
    shurikenRotationDeg: 0,
    currentAngularSpeed: 0,
    reverseSpinActive: false,
    reverseStartDeg: 0,
    reverseDeltaDeg: 360,
    reverseStartMs: 0,
    connectedGlowAlpha: 0,
  }

  const els = {
    syncedNodeLabel: document.getElementById('synced-node-label'),
    statusBarVpn: document.getElementById('sim-status-bar-vpn'),
    openSettingsBtn: document.getElementById('sim-settings-btn'),
    homeStatusBanner: document.getElementById('sim-home-status-banner'),
    homeStatusBannerText: document.getElementById('sim-home-status-banner-text'),
    statusChip: document.getElementById('sim-status-chip'),
    statusChipDot: document.getElementById('sim-status-chip-dot'),
    statusChipText: document.getElementById('sim-status-chip-text'),
    sessionTimer: document.getElementById('sim-session-timer'),
    transientStatus: document.getElementById('sim-transient-status'),
    ensoDialBtn: document.getElementById('sim-enso-dial-btn'),
    ensoDialCanvas: document.getElementById('sim-enso-dial-canvas'),
    ensoShurikenSvg: document.getElementById('sim-shuriken-svg'),
    ensoShurikenPath: document.getElementById('sim-shuriken-path'),
    connectStateLabel: document.getElementById('sim-connect-state-label'),
    connectStateHint: document.getElementById('sim-connect-state-hint'),
    currentServerCard: document.getElementById('sim-current-server-card'),
    currentServerFlag: document.getElementById('sim-current-server-flag'),
    currentServerTitle: document.getElementById('sim-current-server-title'),
    currentServerSub: document.getElementById('sim-current-server-sub'),
    currentServerBars: document.getElementById('sim-current-server-bars'),
    currentServerPing: document.getElementById('sim-current-server-ping'),
    downMbpsText: document.getElementById('sim-down-mbps'),
    upMbpsText: document.getElementById('sim-up-mbps'),
    downTotalText: document.getElementById('sim-down-total'),
    upTotalText: document.getElementById('sim-up-total'),
    downArrowSvg: document.getElementById('sim-down-arrow'),
    upArrowSvg: document.getElementById('sim-up-arrow'),
    speedChartCanvas: document.getElementById('sim-speed-chart-canvas'),
    homeQuotaPill: document.getElementById('sim-home-quota-pill'),
    homeQuotaUpgradeBtn: document.getElementById('sim-home-quota-upgrade-btn'),
    // Server Picker Screen
    serverPickerScreen: document.getElementById('sim-server-picker-screen'),
    closePickerBtn: document.getElementById('sim-close-picker-btn'),
    refreshServersBtn: document.getElementById('sim-refresh-servers-btn'),
    refreshServersIcon: document.getElementById('sim-refresh-servers-icon'),
    serverSearchInput: document.getElementById('sim-server-search-input'),
    serverSearchClearBtn: document.getElementById('sim-server-search-clear-btn'),
    filterChips: document.querySelectorAll('.filter-chip-btn'),
    optimalServerSection: document.getElementById('sim-optimal-server-section'),
    optimalServerCard: document.getElementById('sim-optimal-server-card'),
    optimalServerFlag: document.getElementById('sim-optimal-server-flag'),
    optimalServerSub: document.getElementById('sim-optimal-server-sub'),
    optimalServerRadio: document.getElementById('sim-optimal-server-radio'),
    serverListSectionLabel: document.getElementById('sim-server-list-section-label'),
    serverListCount: document.getElementById('sim-server-list-count'),
    serverListContainer: document.getElementById('sim-server-list-container'),
    // Settings Screen
    settingsScreen: document.getElementById('sim-settings-screen'),
    closeSettingsBtn: document.getElementById('sim-close-settings-btn'),
    resetSettingsBtn: document.getElementById('sim-reset-settings-btn'),
    themeModeBtns: document.querySelectorAll('.sim-theme-mode-btn'),
    hapticRow: document.getElementById('sim-haptic-row'),
    hapticSwitch: document.getElementById('sim-haptic-switch'),
    hapticThumb: document.getElementById('sim-haptic-thumb'),
    killSwitchCard: document.getElementById('sim-killswitch-card'),
    killSwitchToggle: document.getElementById('sim-killswitch-toggle'),
    killSwitchThumb: document.getElementById('sim-killswitch-thumb'),
    batteryOptRow: document.getElementById('sim-battery-opt-row'),
    batteryOptSub: document.getElementById('sim-battery-opt-sub'),
    batteryOptBadge: document.getElementById('sim-battery-opt-badge'),
    settingProtocolRow: document.getElementById('sim-setting-protocol-row'),
    settingProtocolDesc: document.getElementById('sim-setting-protocol-desc'),
    settingProtocolVal: document.getElementById('sim-setting-protocol-val'),
    settingLanRow: document.getElementById('sim-setting-lan-row'),
    settingLanDesc: document.getElementById('sim-setting-lan-desc'),
    settingLanVal: document.getElementById('sim-setting-lan-val'),
    settingDnsRow: document.getElementById('sim-setting-dns-row'),
    settingDnsDesc: document.getElementById('sim-setting-dns-desc'),
    settingDnsVal: document.getElementById('sim-setting-dns-val'),
    settingSplitRow: document.getElementById('sim-setting-split-row'),
    settingSplitDesc: document.getElementById('sim-setting-split-desc'),
    settingSplitVal: document.getElementById('sim-setting-split-val'),
    splitAppsCard: document.getElementById('sim-split-apps-card'),
    splitAppsTitle: document.getElementById('sim-split-apps-title'),
    splitAppsSub: document.getElementById('sim-split-apps-sub'),
    splitAppsCount: document.getElementById('sim-split-apps-count'),
    splitToggleSystemBtn: document.getElementById('sim-split-toggle-system-btn'),
    splitClearAppsBtn: document.getElementById('sim-split-clear-apps-btn'),
    splitAppsList: document.getElementById('sim-split-apps-list'),
    accountStatusTitle: document.getElementById('sim-account-status-title'),
    accountStatusSub: document.getElementById('sim-account-status-sub'),
    accountTierPill: document.getElementById('sim-account-tier-pill'),
    settingsOpenProBtn: document.getElementById('sim-settings-open-pro-btn'),
    settingsProBtnLabel: document.getElementById('sim-settings-pro-btn-label'),
    settingsCreateAccountBtn: document.getElementById('sim-settings-create-account-btn'),
    settingsSignoutBtn: document.getElementById('sim-settings-signout-btn'),
    settingsSignoutLabel: document.getElementById('sim-settings-signout-label'),
    settingsDeleteAccountBtn: document.getElementById('sim-settings-delete-account-btn'),
    // Pro Screen
    proScreen: document.getElementById('sim-pro-screen'),
    closeProBtn: document.getElementById('sim-close-pro-btn'),
    proHeroCard: document.getElementById('sim-pro-hero-card'),
    proIconBadge: document.getElementById('sim-pro-icon-badge'),
    proEyebrowText: document.getElementById('sim-pro-eyebrow'),
    proHeadlineText: document.getElementById('sim-pro-headline'),
    proSubscribeBtn: document.getElementById('sim-pro-subscribe-btn'),
    proRefreshBtn: document.getElementById('sim-pro-refresh-btn'),
    proStatusNote: document.getElementById('sim-pro-status-note'),
    // Auth Screen
    authScreen: document.getElementById('sim-auth-screen'),
    closeAuthBtn: document.getElementById('sim-close-auth-btn'),
    authEmailInput: document.getElementById('sim-auth-email-input'),
    authPasswordInput: document.getElementById('sim-auth-password-input'),
    authTogglePwBtn: document.getElementById('sim-auth-toggle-pw-btn'),
    authErrorText: document.getElementById('sim-auth-error-text'),
    authSubmitBtn: document.getElementById('sim-auth-submit-btn'),
    authGuestBtn: document.getElementById('sim-auth-guest-btn'),
    // Modals
    disconnectModal: document.getElementById('sim-disconnect-modal'),
    disconnectYesBtn: document.getElementById('sim-disconnect-yes-btn'),
    disconnectNoBtn: document.getElementById('sim-disconnect-no-btn'),
    vpnDisclosureModal: document.getElementById('sim-vpn-disclosure-modal'),
    disclosureCancelBtn: document.getElementById('sim-disclosure-cancel-btn'),
    disclosureAgreeBtn: document.getElementById('sim-disclosure-agree-btn'),
    genericModal: document.getElementById('sim-generic-modal'),
    genericModalCard: document.getElementById('sim-generic-modal-card'),
  }

  function getOptimalServer() {
    return [...SERVER_NODES].sort((a, b) => a.load - b.load)[0] || SERVER_NODES[0]
  }

  function getSelectedServer() {
    if (state.autoSelectServer) {
      return getOptimalServer()
    }
    return SERVER_NODES.find((s) => s.id === state.selectedServerId) || SERVER_NODES[0]
  }

  function openSheetVertical(el) {
    if (!el) return
    el.classList.remove('invisible', 'pointer-events-none', 'translate-y-full')
    el.classList.add('visible', 'pointer-events-auto', 'translate-y-0')
  }

  function closeSheetVertical(el) {
    if (!el) return
    el.classList.remove('visible', 'pointer-events-auto', 'translate-y-0')
    el.classList.add('invisible', 'pointer-events-none', 'translate-y-full')
  }

  function openScreenHorizontal(el) {
    if (!el) return
    el.classList.remove('invisible', 'pointer-events-none', 'translate-x-full')
    el.classList.add('visible', 'pointer-events-auto', 'translate-x-0')
  }

  function closeScreenHorizontal(el) {
    if (!el) return
    el.classList.remove('visible', 'pointer-events-auto', 'translate-x-0')
    el.classList.add('invisible', 'pointer-events-none', 'translate-x-full')
  }

  function showModal(el) {
    if (!el) return
    el.classList.remove('hidden')
    el.classList.add('flex')
  }

  function hideModal(el) {
    if (!el) return
    el.classList.remove('flex')
    el.classList.add('hidden')
  }

  let connectTimers = []
  function clearConnectTimers() {
    connectTimers.forEach((id) => {
      clearTimeout(id)
    })
    connectTimers = []
  }

  function startArcTransition(target, durationMs) {
    state.arcStartValue = state.arcProgress
    state.arcTargetValue = target
    state.arcAnimStartMs = performance.now()
    state.arcAnimDurationMs = durationMs
  }

  function updateShurikenColor() {
    if (!els.ensoShurikenPath || !els.ensoShurikenSvg) return
    const isCrimson =
      state.phase === 'ACTIVE' ||
      state.phase === 'PREPARING' ||
      state.phase === 'STARTING' ||
      state.phase === 'STOPPING' ||
      state.reverseSpinActive

    if (isCrimson) {
      els.ensoShurikenPath.setAttribute('fill', '#d93829')
      els.ensoShurikenSvg.style.opacity = '1'
    } else {
      els.ensoShurikenPath.setAttribute('fill', getTheme() === 'dark' ? '#ffffff' : '#10151a')
      els.ensoShurikenSvg.style.opacity = '0.45'
    }
  }

  function formatTimer(totalSec) {
    const clamped = Math.max(0, Math.floor(totalSec))
    const hrs = Math.floor(clamped / 3600)
    const mins = Math.floor((clamped % 3600) / 60)
    const secs = clamped % 60
    return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':')
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`
    const kb = bytes / 1024
    if (kb < 1024) return `${kb.toFixed(1)} KB`
    const mb = kb / 1024
    if (mb < 1024) return `${mb.toFixed(1)} MB`
    const gb = mb / 1024
    return `${gb.toFixed(2)} GB`
  }

  function syncSwitchElement(switchEl, thumbEl, checked) {
    if (!switchEl || !thumbEl) return
    if (checked) {
      switchEl.className =
        'w-[42px] h-6 rounded-full bg-crimson border border-crimson relative shrink-0 transition-colors'
      thumbEl.className =
        'w-[18px] h-[18px] rounded-full bg-white absolute top-[2px] left-[2px] translate-x-[18px] transition-transform'
    } else {
      switchEl.className =
        'w-[42px] h-6 rounded-full bg-surface-high border border-border relative shrink-0 transition-colors'
      thumbEl.className =
        'w-[18px] h-[18px] rounded-full bg-text-secondary absolute top-[2px] left-[2px] translate-x-0 transition-transform'
    }
  }

  function renderSplitTunnelApps() {
    if (!els.splitAppsCard || !els.splitAppsList) return
    const enabled = state.splitTunnelMode !== 'DISABLED'
    if (!enabled) {
      els.splitAppsCard.classList.add('hidden')
      els.splitAppsCard.classList.remove('flex')
      return
    }
    els.splitAppsCard.classList.remove('hidden')
    els.splitAppsCard.classList.add('flex')

    if (els.splitAppsTitle) {
      els.splitAppsTitle.textContent =
        state.splitTunnelMode === 'INCLUDE' ? 'Apps Routed via VPN' : 'Apps Bypassing VPN'
    }
    if (els.splitAppsSub) {
      els.splitAppsSub.textContent =
        state.splitTunnelMode === 'INCLUDE'
          ? 'Only checked apps will use the encrypted VPN tunnel'
          : 'Checked apps will bypass the VPN and use direct connection'
    }
    if (els.splitAppsCount) {
      els.splitAppsCount.textContent = `${state.splitTunnelApps.size} selected`
    }
    if (els.splitToggleSystemBtn) {
      els.splitToggleSystemBtn.className = state.splitTunnelShowSystem
        ? 'w-7 h-7 rounded-[8px] bg-crimson-container border border-crimson/55 text-crimson inline-flex items-center justify-center cursor-pointer transition-colors'
        : 'w-7 h-7 rounded-[8px] bg-surface-low border border-border text-text-secondary inline-flex items-center justify-center cursor-pointer transition-colors hover:text-text-primary'
    }

    const visibleApps = INSTALLED_APPS.filter(
      (app) => state.splitTunnelShowSystem || !app.isSystemApp,
    )

    els.splitAppsList.innerHTML = visibleApps
      .map((app) => {
        const checked = state.splitTunnelApps.has(app.packageName)
        return `
                <button
                    type="button"
                    data-package="${app.packageName}"
                    class="sim-split-app-row w-full rounded-[10px] ${
                      checked ? 'bg-selected-row-tint' : 'bg-surface-low hover:bg-surface-high'
                    } px-2.5 py-2 border-none flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                >
                    <span
                        class="w-7 h-7 rounded-[8px] text-white font-display text-xs font-bold inline-flex items-center justify-center shrink-0"
                        style="background-color:${app.accent}"
                    >${app.label.slice(0, 1)}</span>
                    <span class="flex-1 min-w-0">
                        <span class="block font-sans text-xs font-semibold text-text-primary truncate">${app.label}${
                          app.isSystemApp
                            ? ` <span class="font-display text-[9px] text-text-muted uppercase">· SYS</span>`
                            : ''
                        }</span>
                        <span class="block font-display text-[10px] text-text-muted truncate">${app.packageName}</span>
                    </span>
                    <span class="w-[18px] h-[18px] rounded-[5px] ${
                      checked
                        ? 'bg-crimson border border-crimson text-white'
                        : 'bg-surface border border-border text-transparent'
                    } inline-flex items-center justify-center shrink-0">
                        ${
                          checked
                            ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`
                            : ''
                        }
                    </span>
                </button>
            `
      })
      .join('')

    els.splitAppsList.querySelectorAll('.sim-split-app-row').forEach((row) => {
      row.addEventListener('click', () => {
        const pkg = row.getAttribute('data-package')
        if (!pkg) return
        if (state.splitTunnelApps.has(pkg)) {
          state.splitTunnelApps.delete(pkg)
        } else {
          state.splitTunnelApps.add(pkg)
        }
        renderSplitTunnelApps()
        syncSimulatorDOM()
      })
    })
  }

  function syncSimulatorDOM() {
    if (!els.statusChip) return
    const active = state.phase === 'ACTIVE'
    const connecting = state.phase === 'PREPARING' || state.phase === 'STARTING'
    const stopping = state.phase === 'STOPPING'
    const busy = connecting || stopping
    const isPaid = state.plan === 'paid'

    if (els.statusBarVpn) {
      els.statusBarVpn.classList.toggle('hidden', !active)
    }

    // Optional Home Status Banner
    if (els.homeStatusBanner && els.homeStatusBannerText) {
      if (state.bannerWarning) {
        els.homeStatusBannerText.textContent = state.bannerWarning
        els.homeStatusBanner.classList.remove('hidden')
        els.homeStatusBanner.classList.add('flex')
      } else {
        els.homeStatusBanner.classList.add('hidden')
        els.homeStatusBanner.classList.remove('flex')
      }
    }

    // ConnectionStatusChip (StatusChip.kt)
    if (active) {
      els.statusChip.className =
        'inline-flex items-center gap-1.5 rounded-full bg-emerald-container px-3 py-[5px] transition-colors'
      els.statusChipDot.className = 'w-1.5 h-1.5 rounded-full bg-emerald transition-colors'
      els.statusChipText.className =
        'font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] uppercase text-emerald transition-colors'
    } else if (busy) {
      els.statusChip.className =
        'inline-flex items-center gap-1.5 rounded-full bg-amber-container px-3 py-[5px] transition-colors'
      els.statusChipDot.className =
        'w-1.5 h-1.5 rounded-full bg-amber animate-pulse transition-colors'
      els.statusChipText.className =
        'font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] uppercase text-amber transition-colors'
    } else {
      els.statusChip.className =
        'inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-[5px] transition-colors'
      els.statusChipDot.className = 'w-1.5 h-1.5 rounded-full bg-text-muted transition-colors'
      els.statusChipText.className =
        'font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] uppercase text-text-secondary transition-colors'
    }

    const phaseMap = {
      IDLE: 'DISCONNECTED',
      PREPARING: 'PREPARING TUNNEL',
      STARTING: 'ESTABLISHING LINK',
      ACTIVE: 'PROTECTED',
      STOPPING: 'DISCONNECTING',
    }
    els.statusChipText.textContent = phaseMap[state.phase] || 'DISCONNECTED'

    // Session Countdown Timer (40sp Space Grotesk Bold)
    const hasRemainingWindow = state.remainingSeconds > 0
    els.sessionTimer.textContent = formatTimer(state.remainingSeconds)
    els.sessionTimer.className =
      active || hasRemainingWindow
        ? 'mt-2.5 font-display text-[40px] leading-[44px] font-bold tracking-[-0.5px] tabular-nums text-text-primary transition-colors'
        : 'mt-2.5 font-display text-[40px] leading-[44px] font-bold tracking-[-0.5px] tabular-nums text-text-faint transition-colors'

    els.transientStatus.textContent = state.transientMessage

    // EnsoConnectButton labels (ConnectButton.kt)
    els.ensoDialBtn.disabled = stopping
    if (active) {
      els.connectStateLabel.textContent = 'STEALTH ACTIVE'
      els.connectStateLabel.className =
        'mt-3 font-sans text-xs leading-4 font-semibold tracking-[0.45px] text-crimson-bright uppercase transition-colors'
      els.connectStateHint.textContent = 'tap to disconnect'
      els.connectStateHint.className =
        'font-sans text-xs leading-4 font-medium text-text-muted transition-opacity opacity-100'
    } else if (stopping) {
      els.connectStateLabel.textContent = 'DISCONNECTING…'
      els.connectStateLabel.className =
        'mt-3 font-sans text-xs leading-4 font-semibold tracking-[0.45px] text-text-primary uppercase transition-colors'
      els.connectStateHint.textContent = ''
      els.connectStateHint.className =
        'font-sans text-xs leading-4 font-medium text-text-muted transition-opacity opacity-0'
    } else if (connecting) {
      els.connectStateLabel.textContent = 'VANISHING…'
      els.connectStateLabel.className =
        'mt-3 font-sans text-xs leading-4 font-semibold tracking-[0.45px] text-text-primary uppercase transition-colors'
      els.connectStateHint.textContent = 'tap to cancel'
      els.connectStateHint.className =
        'font-sans text-xs leading-4 font-medium text-text-muted transition-opacity opacity-100'
    } else {
      els.connectStateLabel.textContent = 'TAP TO VANISH'
      els.connectStateLabel.className =
        'mt-3 font-sans text-xs leading-4 font-semibold tracking-[0.45px] text-text-muted uppercase transition-colors'
      els.connectStateHint.textContent = hasRemainingWindow
        ? 'Tap to reconnect · session time active'
        : isPaid
          ? 'Pro active · Unlimited monthly data'
          : '2 GB / month free · zero ads'
      els.connectStateHint.className =
        'font-sans text-xs leading-4 font-medium text-text-muted transition-opacity opacity-100'
    }

    updateShurikenColor()

    // CurrentServerCard (ServerRow.kt)
    const srv = getSelectedServer()
    els.currentServerFlag.innerHTML = SQUARE_FLAGS[srv.country] || SQUARE_FLAGS.ch
    els.currentServerTitle.textContent = srv.countryName
    els.currentServerSub.textContent = state.autoSelectServer
      ? `Optimal · Node ${srv.id} · ${srv.load}% load`
      : `Node ${srv.id} · ${srv.load}% load`
    els.currentServerPing.textContent = `${srv.pingMs} ms`

    if (els.currentServerBars) {
      const barColor =
        srv.pingMs < 60 ? 'bg-emerald' : srv.pingMs < 120 ? 'bg-amber' : 'bg-crimson-bright'
      els.currentServerBars.innerHTML = `
                <span class="w-[2.5px] h-[4px] rounded-[1px] ${barColor}"></span>
                <span class="w-[2.5px] h-[7px] rounded-[1px] ${barColor}"></span>
                <span class="w-[2.5px] h-[10px] rounded-[1px] ${barColor}"></span>
            `
    }

    if (els.syncedNodeLabel) {
      els.syncedNodeLabel.textContent = `${srv.countryName} (${srv.id})`
    }

    // TelemetryStrip (HomeScreen.kt)
    els.downMbpsText.textContent = state.downMbps.toFixed(1)
    els.upMbpsText.textContent = state.upMbps.toFixed(1)
    els.downMbpsText.className = active
      ? 'font-display text-[15px] leading-5 font-semibold text-text-primary tabular-nums transition-colors'
      : 'font-display text-[15px] leading-5 font-semibold text-text-muted tabular-nums transition-colors'
    els.upMbpsText.className = active
      ? 'font-display text-[15px] leading-5 font-semibold text-text-primary tabular-nums transition-colors'
      : 'font-display text-[15px] leading-5 font-semibold text-text-muted tabular-nums transition-colors'
    els.downTotalText.textContent = active
      ? `${formatBytes(state.rxTotalBytes)} session`
      : '0 B session'
    els.upTotalText.textContent = active
      ? `${formatBytes(state.txTotalBytes)} session`
      : '0 B session'

    if (els.downArrowSvg) {
      els.downArrowSvg.className = active
        ? 'text-emerald transition-colors'
        : 'text-text-faint transition-colors'
    }
    if (els.upArrowSvg) {
      els.upArrowSvg.className = active
        ? 'text-crimson-bright transition-colors'
        : 'text-text-faint transition-colors'
    }

    // Free-Tier Monthly Quota Pill visibility
    if (els.homeQuotaPill) {
      els.homeQuotaPill.classList.toggle('hidden', isPaid)
      els.homeQuotaPill.classList.toggle('flex', !isPaid)
    }

    // Settings Screen Controls
    els.themeModeBtns.forEach((btn) => {
      const mode = btn.getAttribute('data-theme-mode')
      const selected = mode === state.themePreference
      btn.className = selected
        ? 'sim-theme-mode-btn py-1.5 rounded-[6px] border-none font-sans text-xs leading-4 font-semibold cursor-pointer transition-colors bg-surface-high text-text-primary'
        : 'sim-theme-mode-btn py-1.5 rounded-[6px] border-none font-sans text-xs leading-4 font-semibold cursor-pointer transition-colors bg-transparent text-text-secondary hover:text-text-primary'
    })

    syncSwitchElement(els.hapticSwitch, els.hapticThumb, state.hapticFeedback)
    syncSwitchElement(els.killSwitchToggle, els.killSwitchThumb, state.killSwitch)

    if (els.batteryOptSub && els.batteryOptBadge) {
      if (state.batteryUnrestricted) {
        els.batteryOptSub.textContent = 'Unrestricted background tunnel keepalive active'
        els.batteryOptBadge.textContent = 'Excluded'
        els.batteryOptBadge.className =
          'rounded-[6px] bg-emerald-container px-2 py-1 font-display text-[11px] leading-[14px] font-semibold text-emerald shrink-0'
      } else {
        els.batteryOptSub.textContent = 'OS may throttle background WireGuard handshakes'
        els.batteryOptBadge.textContent = 'Restricted · Fix'
        els.batteryOptBadge.className =
          'rounded-[6px] bg-amber-container px-2 py-1 font-display text-[11px] leading-[14px] font-semibold text-amber shrink-0'
      }
    }

    const protoObj = VPN_PROTOCOLS.find((p) => p.id === state.vpnProtocol) || VPN_PROTOCOLS[0]
    if (els.settingProtocolVal) els.settingProtocolVal.textContent = protoObj.label
    if (els.settingProtocolDesc) els.settingProtocolDesc.textContent = protoObj.description

    const lanObj =
      LOCAL_NETWORK_OPTIONS.find((l) => l.id === state.localNetwork) || LOCAL_NETWORK_OPTIONS[0]
    if (els.settingLanVal) els.settingLanVal.textContent = lanObj.label
    if (els.settingLanDesc) els.settingLanDesc.textContent = lanObj.description

    const dnsObj = DNS_SERVER_OPTIONS.find((d) => d.id === state.dnsServer) || DNS_SERVER_OPTIONS[0]
    if (els.settingDnsVal) els.settingDnsVal.textContent = dnsObj.label
    if (els.settingDnsDesc) els.settingDnsDesc.textContent = dnsObj.description

    const splitObj =
      SPLIT_TUNNEL_MODES.find((m) => m.id === state.splitTunnelMode) || SPLIT_TUNNEL_MODES[0]
    if (els.settingSplitVal) els.settingSplitVal.textContent = splitObj.label
    if (els.settingSplitDesc) {
      els.settingSplitDesc.textContent =
        state.splitTunnelMode === 'DISABLED'
          ? splitObj.description
          : `${splitObj.description} (${state.splitTunnelApps.size} apps selected)`
    }

    // Account & Access Section
    if (els.accountStatusTitle && els.accountStatusSub && els.accountTierPill) {
      els.accountStatusTitle.textContent = state.isGuest
        ? 'Guest Session (Device-Only)'
        : state.accountEmail || 'Authenticated Account'
      els.accountStatusSub.textContent = isPaid
        ? 'Shuriko Pro · Unlimited Data & All Locations'
        : 'Free Tier · 2 GB / month · Zero Ads'
      els.accountTierPill.textContent = isPaid ? 'PRO' : 'FREE'
      els.accountTierPill.className = isPaid
        ? 'rounded-[6px] bg-emerald-container px-2 py-1 font-display text-[10px] font-bold tracking-[0.4px] text-emerald uppercase shrink-0'
        : 'rounded-[6px] bg-surface-high px-2 py-1 font-display text-[10px] font-bold tracking-[0.4px] text-text-secondary uppercase shrink-0'
    }

    if (els.settingsProBtnLabel) {
      els.settingsProBtnLabel.textContent = isPaid
        ? 'Manage Shuriko Pro Entitlement'
        : 'Upgrade to Shuriko Pro (Unlimited)'
    }
    if (els.settingsCreateAccountBtn) {
      els.settingsCreateAccountBtn.classList.toggle('hidden', !state.isGuest)
    }
    if (els.settingsSignoutLabel) {
      els.settingsSignoutLabel.textContent = state.isGuest
        ? 'End Guest Session'
        : 'Sign Out of Device'
    }

    // Pro Screen State
    if (els.proHeroCard) {
      els.proHeroCard.className = isPaid
        ? 'rounded-[18px] bg-surface border border-emerald/55 p-4 flex flex-col gap-3'
        : 'rounded-[18px] bg-surface border border-crimson/55 p-4 flex flex-col gap-3'
      if (els.proIconBadge) {
        els.proIconBadge.className = isPaid
          ? 'w-[34px] h-[34px] rounded-full bg-emerald-container text-emerald inline-flex items-center justify-center shrink-0'
          : 'w-[34px] h-[34px] rounded-full bg-crimson-container text-crimson inline-flex items-center justify-center shrink-0'
      }
      els.proEyebrowText.textContent = isPaid ? 'PRO ENTITLEMENT ACTIVE' : 'SHURIKO PRO'
      els.proEyebrowText.className = isPaid
        ? 'font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-emerald uppercase'
        : 'font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] text-crimson uppercase'
      els.proHeadlineText.textContent = isPaid
        ? 'Unlimited data & all nodes unlocked'
        : 'Unlimited data, Monthly or Yearly'
      els.proSubscribeBtn.textContent = isPaid
        ? 'Shuriko Pro Active (Tap to Switch Free)'
        : state.isGuest
          ? 'Create Account & Upgrade to Pro'
          : 'Continue to Pro Plans'
      els.proSubscribeBtn.className = isPaid
        ? 'w-full h-[38px] rounded-[10px] border-none bg-emerald text-[#062112] font-sans text-xs font-bold cursor-pointer inline-flex items-center justify-center transition-colors'
        : 'w-full h-[38px] rounded-[10px] border-none bg-crimson text-white font-sans text-xs font-semibold cursor-pointer inline-flex items-center justify-center transition-colors hover:bg-crimson-bright'
    }
  }

  function triggerConnect() {
    if (state.phase !== 'IDLE') return
    clearConnectTimers()

    state.phase = 'PREPARING'
    state.bannerWarning = ''
    const isPaid = state.plan === 'paid'
    const hasWindow = state.remainingSeconds > 0
    state.transientMessage = hasWindow
      ? 'Unblinding cached RSAPBSSA-SHA384-PSS token…'
      : isPaid
        ? 'Minting 24h RSAPBSSA-SHA384-PSS Pro blind token…'
        : 'Minting ad-free RSAPBSSA-SHA384-PSS blind token…'
    state.reverseSpinActive = false
    startArcTransition(1, CONNECT_CYCLE_MS)
    syncSimulatorDOM()

    connectTimers.push(
      setTimeout(() => {
        state.phase = 'STARTING'
        const srv = getSelectedServer()
        state.transientMessage = `Handshaking WireGuard peer on ${srv.id}…`
        syncSimulatorDOM()
      }, 480),
    )

    connectTimers.push(
      setTimeout(() => {
        state.phase = 'ACTIVE'
        state.transientMessage = ''
        if (state.remainingSeconds <= 0) {
          state.remainingSeconds = state.plan === 'paid' ? PRO_WINDOW_SECONDS : FREE_WINDOW_SECONDS
        }
        const srv = getSelectedServer()
        state.downMbps = srv.baseDown
        state.upMbps = srv.baseUp
        pushTelemetrySample(srv.baseDown * 0.72, srv.baseUp * 0.68)
        pushTelemetrySample(srv.baseDown, srv.baseUp)
        syncSimulatorDOM()
      }, 960),
    )
  }

  function cancelConnecting() {
    clearConnectTimers()
    state.phase = 'IDLE'
    state.transientMessage = 'Connection canceled'
    state.reverseSpinActive = true
    state.reverseStartDeg = state.shurikenRotationDeg
    const normalized = ((state.shurikenRotationDeg % 360) + 360) % 360
    state.reverseDeltaDeg = normalized < 260 ? normalized + 360 : normalized
    state.reverseStartMs = performance.now()
    startArcTransition(0, DISCONNECT_SPIN_MS)
    syncSimulatorDOM()

    connectTimers.push(
      setTimeout(() => {
        state.reverseSpinActive = false
        state.shurikenRotationDeg = 0
        state.transientMessage = ''
        syncSimulatorDOM()
      }, DISCONNECT_SPIN_MS),
    )
  }

  function triggerDisconnect() {
    clearConnectTimers()
    state.phase = 'STOPPING'
    state.transientMessage = 'Zeroing ephemeral WireGuard keys…'
    state.reverseSpinActive = true
    state.reverseStartDeg = state.shurikenRotationDeg
    const normalized = ((state.shurikenRotationDeg % 360) + 360) % 360
    state.reverseDeltaDeg = normalized < 260 ? normalized + 360 : normalized
    state.reverseStartMs = performance.now()
    startArcTransition(0, DISCONNECT_SPIN_MS)
    syncSimulatorDOM()

    connectTimers.push(
      setTimeout(() => {
        state.phase = 'IDLE'
        state.transientMessage = ''
        state.reverseSpinActive = false
        state.shurikenRotationDeg = 0
        state.downMbps = 0
        state.upMbps = 0
        syncSimulatorDOM()
      }, DISCONNECT_SPIN_MS),
    )
  }

  function computeScaleMax(peak) {
    if (peak <= 1) return 1
    if (peak <= 5) return 5
    if (peak <= 10) return 10
    if (peak <= 25) return 25
    if (peak <= 50) return 50
    if (peak <= 100) return 100
    return (Math.floor(peak / 50) + 1) * 50
  }

  function drawSpeedHistoryChart() {
    const canvas = els.speedChartCanvas
    if (!canvas) return
    const width = 320
    const height = 54
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, width, height)

    const rawPeak = Math.max(...state.downHistory, ...state.upHistory, 0)
    const scaleMax = computeScaleMax(rawPeak)
    const active = state.phase === 'ACTIVE'

    drawMonotoneSeries(
      ctx,
      state.upHistory,
      scaleMax,
      width,
      4,
      height - 7,
      '#ff4d3d',
      'rgba(255, 77, 61, 0.22)',
      active,
    )
    drawMonotoneSeries(
      ctx,
      state.downHistory,
      scaleMax,
      width,
      4,
      height - 7,
      '#00e676',
      'rgba(0, 230, 118, 0.26)',
      active,
    )
  }

  function pushTelemetrySample(downVal, upVal) {
    state.downHistory.push(downVal)
    if (state.downHistory.length > SPEED_HISTORY_SECONDS) {
      state.downHistory.shift()
    }
    state.upHistory.push(upVal)
    if (state.upHistory.length > SPEED_HISTORY_SECONDS) {
      state.upHistory.shift()
    }
    drawSpeedHistoryChart()
  }

  function fastOutSlowIn(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
  }

  // 7-Layer EnsoConnectButton Canvas matching ConnectButton.kt
  function drawEnsoCanvas() {
    const canvas = els.ensoDialCanvas
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    const cssSize = 224
    if (canvas.width !== cssSize * dpr) {
      canvas.width = cssSize * dpr
      canvas.height = cssSize * dpr
    }
    const ctx = canvas.getContext('2d')
    ctx.save()
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, cssSize, cssSize)

    const cx = cssSize / 2
    const cy = cssSize / 2
    const maxRadius = cssSize / 2
    const outerHairlineRadius = maxRadius - 8
    const ringRadius = maxRadius - 20
    const discRadius = maxRadius * 0.74
    const isDark = getTheme() === 'dark'
    const isConnected = state.phase === 'ACTIVE'
    const isConnecting = state.phase === 'PREPARING' || state.phase === 'STARTING'

    // 1. Connected Vermilion Radial Glow
    if (state.connectedGlowAlpha > 0.005) {
      const glowGrad = ctx.createRadialGradient(cx, cy, discRadius * 0.55, cx, cy, maxRadius)
      const a = state.connectedGlowAlpha
      glowGrad.addColorStop(0, 'rgba(217, 56, 41, 0)')
      glowGrad.addColorStop(0.55, `rgba(217, 56, 41, ${(0.22 * a).toFixed(3)})`)
      glowGrad.addColorStop(0.85, `rgba(255, 77, 61, ${(0.12 * a).toFixed(3)})`)
      glowGrad.addColorStop(1, 'rgba(217, 56, 41, 0)')
      ctx.fillStyle = glowGrad
      ctx.beginPath()
      ctx.arc(cx, cy, maxRadius, 0, Math.PI * 2)
      ctx.fill()
    }

    // 2. Soft Elevation Drop Shadow under core disc (offsetY = 6px)
    const shadowGrad = ctx.createRadialGradient(
      cx,
      cy + 6,
      discRadius * 0.15,
      cx,
      cy + 6,
      discRadius + 14,
    )
    shadowGrad.addColorStop(0, isDark ? 'rgba(0,0,0,0.46)' : 'rgba(0,0,0,0.16)')
    shadowGrad.addColorStop(0.72, isDark ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.08)')
    shadowGrad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = shadowGrad
    ctx.beginPath()
    ctx.arc(cx, cy + 6, discRadius + 14, 0, Math.PI * 2)
    ctx.fill()

    // 3. Outer Subtle Ring (inset: 8.dp, 1.dp stroke)
    ctx.strokeStyle = isDark ? 'rgba(240, 244, 248, 0.08)' : 'rgba(16, 21, 26, 0.10)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(cx, cy, outerHairlineRadius, 0, Math.PI * 2)
    ctx.stroke()

    // 4. Disconnected Gray Enso Ink Circle (2.dp stroke)
    ctx.strokeStyle = isDark ? 'rgba(82, 97, 110, 0.35)' : 'rgba(100, 116, 130, 0.32)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2)
    ctx.stroke()

    // 5. Connecting / Connected Vermilion Enso Brushstroke Arc (4.5dp / 6.5dp)
    if (state.arcProgress > 0.005) {
      const startRad = -Math.PI / 2
      const endRad = startRad + Math.PI * 2 * state.arcProgress
      ctx.strokeStyle = isConnected ? '#ff4d3d' : '#d93829'
      ctx.lineWidth = isConnected ? 6.5 : isConnecting ? 4.5 : 4.5
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(cx, cy, ringRadius, startRad, endRad)
      ctx.stroke()
    }

    // 6. Core Button Disc (flat solid surface #13181D dark / #FFFFFF light)
    ctx.fillStyle = isDark ? '#13181d' : '#ffffff'
    ctx.beginPath()
    ctx.arc(cx, cy, discRadius, 0, Math.PI * 2)
    ctx.fill()

    // 7. Inner Shadow & Rim Hairline around core disc
    const innerRimGrad = ctx.createRadialGradient(cx, cy, discRadius * 0.76, cx, cy, discRadius)
    innerRimGrad.addColorStop(0, 'rgba(0,0,0,0)')
    innerRimGrad.addColorStop(0.78, 'rgba(0,0,0,0)')
    innerRimGrad.addColorStop(1, isDark ? 'rgba(0,0,0,0.38)' : 'rgba(0,0,0,0.08)')
    ctx.fillStyle = innerRimGrad
    ctx.beginPath()
    ctx.arc(cx, cy, discRadius, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = isConnected
      ? 'rgba(217, 56, 41, 0.28)'
      : isDark
        ? 'rgba(240, 244, 248, 0.08)'
        : 'rgba(16, 21, 26, 0.10)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(cx, cy, discRadius - 0.5, 0, Math.PI * 2)
    ctx.stroke()

    ctx.restore()
  }

  let lastFrameMs = performance.now()
  function renderLoop(nowMs) {
    const dtSec = Math.min(Math.max((nowMs - lastFrameMs) / 1000, 0), 0.064)
    lastFrameMs = nowMs

    if (state.arcProgress !== state.arcTargetValue) {
      const elapsed = nowMs - state.arcAnimStartMs
      const rawT = Math.min(Math.max(elapsed / Math.max(state.arcAnimDurationMs, 1), 0), 1)
      const eased = fastOutSlowIn(rawT)
      state.arcProgress = state.arcStartValue + (state.arcTargetValue - state.arcStartValue) * eased
      if (rawT >= 1) {
        state.arcProgress = state.arcTargetValue
      }
    }

    const targetGlow = state.phase === 'ACTIVE' ? 1 : 0
    state.connectedGlowAlpha += (targetGlow - state.connectedGlowAlpha) * Math.min(dtSec * 8, 1)

    const activeOrConnecting =
      state.phase === 'ACTIVE' || state.phase === 'PREPARING' || state.phase === 'STARTING'

    if (activeOrConnecting) {
      const targetSpeed = state.phase === 'ACTIVE' ? CONNECTED_DEG_PER_SEC : CONNECTING_DEG_PER_SEC
      state.currentAngularSpeed +=
        (targetSpeed - state.currentAngularSpeed) * Math.min(dtSec * 5.5, 1)
      state.shurikenRotationDeg =
        (state.shurikenRotationDeg + state.currentAngularSpeed * dtSec) % 360
    } else if (state.reverseSpinActive) {
      const elapsed = nowMs - state.reverseStartMs
      const rawT = Math.min(Math.max(elapsed / DISCONNECT_SPIN_MS, 0), 1)
      const eased = fastOutSlowIn(rawT)
      const deg = state.reverseStartDeg - state.reverseDeltaDeg * eased
      state.shurikenRotationDeg = ((deg % 360) + 360) % 360
    }

    if (els.ensoShurikenSvg) {
      els.ensoShurikenSvg.style.transform = `rotate(${state.shurikenRotationDeg.toFixed(2)}deg)`
    }

    drawEnsoCanvas()
    requestAnimationFrame(renderLoop)
  }

  function renderServerList() {
    if (!els.serverListContainer) return
    const q = state.searchQuery.trim().toLowerCase()
    const isSearching = q.length > 0
    const isPaid = state.plan === 'paid'

    if (els.serverSearchClearBtn) {
      els.serverSearchClearBtn.classList.toggle('hidden', !isSearching)
      els.serverSearchClearBtn.classList.toggle('inline-flex', isSearching)
    }

    // Optimal Server Card & Native Ad visibility
    const opt = getOptimalServer()
    if (els.optimalServerSection) {
      els.optimalServerSection.classList.toggle('hidden', isSearching)
      els.optimalServerSection.classList.toggle('flex', !isSearching)
    }
    if (els.optimalServerFlag) {
      els.optimalServerFlag.innerHTML = SQUARE_FLAGS[opt.country] || SQUARE_FLAGS.is
    }
    if (els.optimalServerSub) {
      els.optimalServerSub.textContent = `Auto · ${opt.countryName} · ${opt.load}% load`
    }
    if (els.optimalServerCard && els.optimalServerRadio) {
      if (state.autoSelectServer) {
        els.optimalServerCard.className =
          'w-full min-h-[58px] rounded-[18px] bg-selected-row-tint border-[1.5px] border-crimson/65 px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer transition-colors'
        els.optimalServerRadio.className =
          'w-[18px] h-[18px] rounded-full bg-crimson border border-crimson inline-flex items-center justify-center text-white shrink-0'
        els.optimalServerRadio.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
      } else {
        els.optimalServerCard.className =
          'w-full min-h-[58px] rounded-[18px] bg-surface border border-border px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer transition-colors hover:bg-surface-high'
        els.optimalServerRadio.className =
          'w-[18px] h-[18px] rounded-full bg-surface-low border border-border inline-flex items-center justify-center text-transparent shrink-0'
        els.optimalServerRadio.innerHTML = ''
      }
    }

    if (els.serverListSectionLabel) {
      els.serverListSectionLabel.textContent = isSearching ? 'SEARCH RESULTS' : 'ALL LOCATIONS'
    }

    const filtered = SERVER_NODES.filter((node) => {
      if (state.serverFilter === 'LOW_LOAD' && node.load >= 50) return false
      if (!q) return true
      return (
        node.countryName.toLowerCase().includes(q) ||
        node.regionLabel.toLowerCase().includes(q) ||
        node.id.toLowerCase().includes(q)
      )
    }).sort((a, b) => a.load - b.load)

    if (els.serverListCount) {
      els.serverListCount.textContent = String(filtered.length)
    }

    if (filtered.length === 0) {
      els.serverListContainer.innerHTML = `
                <div class="py-8 px-4 text-center font-sans text-xs text-text-muted">
                    No exit locations matched your search.
                </div>
            `
      return
    }

    els.serverListContainer.innerHTML = filtered
      .map((node) => {
        const selected = !state.autoSelectServer && node.id === state.selectedServerId
        const loadBarClass =
          node.load < 50 ? 'bg-emerald' : node.load < 80 ? 'bg-amber' : 'bg-crimson-bright'
        const flagSvg = SQUARE_FLAGS[node.country] || SQUARE_FLAGS.ch

        return `
                <button
                    type="button"
                    data-server-id="${node.id}"
                    class="server-list-row w-full min-h-[58px] rounded-[14px] border-none px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer transition-colors ${
                      selected ? 'bg-selected-row-tint' : 'bg-surface hover:bg-surface-high'
                    }"
                >
                    <div class="w-[34px] h-[34px] rounded-[10px] overflow-hidden shrink-0 bg-surface-high flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:block">${flagSvg}</div>
                    <div class="flex-1 min-w-0 flex flex-col gap-0.5">
                        <div class="font-sans text-[14px] leading-[18px] font-semibold text-text-primary truncate">${node.countryName}</div>
                        <div class="font-sans text-xs leading-4 font-medium text-text-muted truncate">${node.regionLabel} · ${node.id}</div>
                    </div>
                    <div class="flex flex-col items-end gap-[3px] shrink-0">
                        <div class="inline-flex items-center gap-1">
                            <div class="w-[30px] h-1 rounded-full bg-surface-highest overflow-hidden">
                                <div class="h-full rounded-full ${loadBarClass}" style="width:${node.load}%;"></div>
                            </div>
                            <span class="font-display text-[11px] leading-[14px] font-semibold tracking-[0.2px] text-text-secondary tabular-nums">${node.load}%</span>
                        </div>
                        <span class="font-display text-[11px] leading-[14px] font-semibold tracking-[0.2px] text-text-muted tabular-nums">${node.pingMs} ms</span>
                    </div>
                    <div class="w-[18px] h-[18px] rounded-full inline-flex items-center justify-center shrink-0 ${
                      selected
                        ? 'bg-crimson border border-crimson text-white'
                        : 'bg-surface-low border border-border text-transparent'
                    }">
                        ${
                          selected
                            ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
                            : ''
                        }
                    </div>
                </button>
            `
      })
      .join('')

    els.serverListContainer.querySelectorAll('.server-list-row').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-server-id')
        const chosen = SERVER_NODES.find((s) => s.id === id)
        if (!chosen) return

        state.autoSelectServer = false
        state.selectedServerId = chosen.id
        if (state.phase === 'ACTIVE') {
          state.downMbps = chosen.baseDown
          state.upMbps = chosen.baseUp
          pushTelemetrySample(chosen.baseDown, chosen.baseUp)
        }
        renderServerList()
        syncSimulatorDOM()
        closeSheetVertical(els.serverPickerScreen)
      })
    })
  }

  // Dynamic Settings Option Picker Modal (SettingsSelectionDialog in SettingsScreen.kt)
  function openSettingsSelectionDialog(title, optionsList, currentId, onSelect) {
    if (!els.genericModal || !els.genericModalCard) return
    els.genericModalCard.innerHTML = `
            <div class="font-sans text-base leading-[22px] font-semibold text-text-primary">${title}</div>
            <div class="mt-1 flex flex-col gap-1.5">
                ${optionsList
                  .map((opt) => {
                    const isSelected = opt.id === currentId
                    return `
                        <button
                            type="button"
                            data-option-id="${opt.id}"
                            class="sim-modal-option-btn w-full rounded-[10px] ${
                              isSelected
                                ? 'bg-selected-row-tint border border-crimson/65'
                                : 'bg-surface-low border border-border hover:bg-surface'
                            } p-2.5 flex items-start gap-2.5 text-left cursor-pointer transition-colors"
                        >
                            <span class="mt-0.5 w-4 h-4 rounded-full ${
                              isSelected
                                ? 'bg-crimson border border-crimson text-white'
                                : 'bg-surface border border-border text-transparent'
                            } inline-flex items-center justify-center shrink-0">
                                ${
                                  isSelected
                                    ? `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`
                                    : ''
                                }
                            </span>
                            <span class="flex-1 min-w-0">
                                <span class="block font-sans text-xs font-semibold text-text-primary">${opt.label}</span>
                                <span class="block font-sans text-[11px] leading-3.5 text-text-muted mt-0.5">${opt.description}</span>
                            </span>
                        </button>
                    `
                  })
                  .join('')}
            </div>
            <div class="mt-1.5 flex justify-end">
                <button
                    type="button"
                    id="sim-modal-done-btn"
                    class="rounded-[10px] border-none bg-crimson px-4 py-1.5 font-sans text-xs font-semibold text-white cursor-pointer hover:bg-crimson-bright"
                >
                    Done
                </button>
            </div>
        `

    showModal(els.genericModal)

    els.genericModalCard.querySelectorAll('.sim-modal-option-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chosenId = btn.getAttribute('data-option-id')
        if (chosenId) {
          onSelect(chosenId)
          hideModal(els.genericModal)
        }
      })
    })

    const doneBtn = els.genericModalCard.querySelector('#sim-modal-done-btn')
    if (doneBtn) {
      doneBtn.addEventListener('click', () => hideModal(els.genericModal))
    }
  }

  // Dynamic Confirmation Modal (ShurikoConfirmModal in ShurikoModal.kt)
  function openConfirmModal({ title, message, confirmLabel, dismissLabel = 'Cancel', onConfirm }) {
    if (!els.genericModal || !els.genericModalCard) return
    els.genericModalCard.innerHTML = `
            <div class="font-sans text-base leading-[22px] font-semibold text-text-primary">${title}</div>
            <p class="m-0 font-sans text-xs leading-[17px] font-medium text-text-secondary">${message}</p>
            <div class="mt-1.5 flex items-center justify-end gap-2">
                <button
                    type="button"
                    id="sim-confirm-dismiss-btn"
                    class="rounded-[10px] border border-border bg-transparent px-3.5 py-2 font-sans text-xs font-semibold text-text-secondary cursor-pointer hover:text-text-primary"
                >
                    ${dismissLabel}
                </button>
                <button
                    type="button"
                    id="sim-confirm-accept-btn"
                    class="rounded-[10px] border-none bg-crimson px-4 py-2 font-sans text-xs font-semibold text-white cursor-pointer hover:bg-crimson-bright"
                >
                    ${confirmLabel}
                </button>
            </div>
        `

    showModal(els.genericModal)

    const dismissBtn = els.genericModalCard.querySelector('#sim-confirm-dismiss-btn')
    const acceptBtn = els.genericModalCard.querySelector('#sim-confirm-accept-btn')
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => hideModal(els.genericModal))
    }
    if (acceptBtn) {
      acceptBtn.addEventListener('click', () => {
        hideModal(els.genericModal)
        if (onConfirm) onConfirm()
      })
    }
  }

  // Step 2 Delete Account Password Modal
  function openDeleteAccountPasswordModal() {
    if (!els.genericModal || !els.genericModalCard) return
    els.genericModalCard.innerHTML = `
            <div class="font-sans text-base leading-[22px] font-semibold text-text-primary">Confirm Account Deletion</div>
            <p class="m-0 font-sans text-xs leading-[17px] font-medium text-text-secondary">
                Enter your account password to permanently purge your account and entitlement record.
            </p>
            <div class="h-9 rounded-[10px] bg-surface-low border border-border px-3 flex items-center focus-within:border-crimson">
                <input
                    id="sim-delete-pw-input"
                    type="password"
                    placeholder="Password (min. 8 chars)"
                    class="w-full border-none bg-transparent font-sans text-xs text-text-primary placeholder:text-text-faint outline-none"
                />
            </div>
            <div id="sim-delete-pw-error" class="hidden font-sans text-[11px] text-crimson-bright"></div>
            <div class="mt-1 flex items-center justify-end gap-2">
                <button
                    type="button"
                    id="sim-delete-pw-cancel"
                    class="rounded-[10px] border border-border bg-transparent px-3.5 py-2 font-sans text-xs font-semibold text-text-secondary cursor-pointer"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    id="sim-delete-pw-confirm"
                    class="rounded-[10px] border-none bg-crimson px-4 py-2 font-sans text-xs font-semibold text-white cursor-pointer"
                >
                    Delete Permanently
                </button>
            </div>
        `
    showModal(els.genericModal)

    const cancelBtn = els.genericModalCard.querySelector('#sim-delete-pw-cancel')
    const confirmBtn = els.genericModalCard.querySelector('#sim-delete-pw-confirm')
    const pwInput = els.genericModalCard.querySelector('#sim-delete-pw-input')
    const errEl = els.genericModalCard.querySelector('#sim-delete-pw-error')

    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => hideModal(els.genericModal))
    }
    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => {
        const val = pwInput ? pwInput.value.trim() : ''
        if (!state.isGuest && val.length < 4) {
          if (errEl) {
            errEl.textContent = 'Please enter your password to confirm deletion.'
            errEl.classList.remove('hidden')
          }
          return
        }
        hideModal(els.genericModal)
        state.isGuest = true
        state.accountEmail = ''
        state.plan = 'free'
        state.remainingSeconds = 0
        if (state.phase === 'ACTIVE') {
          triggerDisconnect()
        }
        closeScreenHorizontal(els.settingsScreen)
        openScreenHorizontal(els.authScreen)
        syncSimulatorDOM()
      })
    }
  }

  // Event Listeners: Home & Dial
  if (els.ensoDialBtn) {
    els.ensoDialBtn.addEventListener('click', () => {
      if (state.phase === 'IDLE') {
        if (!state.vpnConsentAccepted) {
          showModal(els.vpnDisclosureModal)
        } else {
          triggerConnect()
        }
      } else if (state.phase === 'PREPARING' || state.phase === 'STARTING') {
        cancelConnecting()
      } else if (state.phase === 'ACTIVE') {
        showModal(els.disconnectModal)
      }
    })
  }

  if (els.disclosureCancelBtn) {
    els.disclosureCancelBtn.addEventListener('click', () => {
      hideModal(els.vpnDisclosureModal)
    })
  }

  if (els.disclosureAgreeBtn) {
    els.disclosureAgreeBtn.addEventListener('click', () => {
      state.vpnConsentAccepted = true
      hideModal(els.vpnDisclosureModal)
      triggerConnect()
    })
  }

  if (els.disconnectYesBtn) {
    els.disconnectYesBtn.addEventListener('click', () => {
      hideModal(els.disconnectModal)
      triggerDisconnect()
    })
  }

  if (els.disconnectNoBtn) {
    els.disconnectNoBtn.addEventListener('click', () => {
      hideModal(els.disconnectModal)
    })
  }

  // Event Listeners: Server Picker
  if (els.currentServerCard) {
    els.currentServerCard.addEventListener('click', () => {
      renderServerList()
      openSheetVertical(els.serverPickerScreen)
    })
  }

  if (els.closePickerBtn) {
    els.closePickerBtn.addEventListener('click', () => {
      closeSheetVertical(els.serverPickerScreen)
    })
  }

  if (els.optimalServerCard) {
    els.optimalServerCard.addEventListener('click', () => {
      state.autoSelectServer = true
      const opt = getOptimalServer()
      state.selectedServerId = opt.id
      if (state.phase === 'ACTIVE') {
        state.downMbps = opt.baseDown
        state.upMbps = opt.baseUp
        pushTelemetrySample(opt.baseDown, opt.baseUp)
      }
      renderServerList()
      syncSimulatorDOM()
      closeSheetVertical(els.serverPickerScreen)
    })
  }

  if (els.serverSearchInput) {
    els.serverSearchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value || ''
      renderServerList()
    })
  }

  if (els.serverSearchClearBtn) {
    els.serverSearchClearBtn.addEventListener('click', () => {
      state.searchQuery = ''
      if (els.serverSearchInput) els.serverSearchInput.value = ''
      renderServerList()
    })
  }

  els.filterChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      state.serverFilter = chip.getAttribute('data-filter') || 'ALL'
      els.filterChips.forEach((c) => {
        const selected = c === chip
        c.className = selected
          ? 'filter-chip-btn min-h-[32px] rounded-full border border-crimson bg-crimson px-3 py-1.5 font-sans text-xs leading-4 font-semibold tracking-[0.25px] text-white cursor-pointer transition-colors'
          : 'filter-chip-btn min-h-[32px] rounded-full border border-border bg-surface px-3 py-1.5 font-sans text-xs leading-4 font-semibold tracking-[0.25px] text-text-secondary cursor-pointer transition-colors hover:bg-surface-high'
      })
      renderServerList()
    })
  })

  if (els.refreshServersBtn) {
    els.refreshServersBtn.addEventListener('click', () => {
      if (els.refreshServersIcon) {
        els.refreshServersIcon.style.transform = 'rotate(360deg)'
        setTimeout(() => {
          if (els.refreshServersIcon) {
            els.refreshServersIcon.style.transform = 'rotate(0deg)'
          }
        }, 520)
      }
      SERVER_NODES.forEach((node) => {
        node.pingMs = Math.max(12, node.pingMs + Math.round((Math.random() - 0.5) * 6))
        node.load = Math.min(85, Math.max(9, node.load + Math.round((Math.random() - 0.5) * 5)))
      })
      renderServerList()
      syncSimulatorDOM()
    })
  }

  // Free quota pill CTA opens ProScreen
  if (els.homeQuotaUpgradeBtn) {
    els.homeQuotaUpgradeBtn.addEventListener('click', () => {
      openScreenHorizontal(els.proScreen)
    })
  }

  // Event Listeners: Settings Screen
  if (els.openSettingsBtn) {
    els.openSettingsBtn.addEventListener('click', () => {
      renderSplitTunnelApps()
      syncSimulatorDOM()
      openScreenHorizontal(els.settingsScreen)
    })
  }

  if (els.closeSettingsBtn) {
    els.closeSettingsBtn.addEventListener('click', () => {
      closeScreenHorizontal(els.settingsScreen)
    })
  }

  if (els.resetSettingsBtn) {
    els.resetSettingsBtn.addEventListener('click', () => {
      openConfirmModal({
        title: 'Reset Settings?',
        message:
          'Restore all appearance, protocol, DNS, Kill Switch, and split tunneling preferences back to factory defaults?',
        confirmLabel: 'Reset',
        onConfirm: () => {
          state.hapticFeedback = true
          state.killSwitch = true
          state.batteryUnrestricted = true
          state.vpnProtocol = 'AUTOMATIC'
          state.localNetwork = 'REACHABLE'
          state.dnsServer = 'CLOUDFLARE'
          state.splitTunnelMode = 'DISABLED'
          state.splitTunnelApps = new Set(['org.thoughtcrime.securesms', 'com.android.chrome'])
          renderSplitTunnelApps()
          syncSimulatorDOM()
        },
      })
    })
  }

  els.themeModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-theme-mode') || 'DARK'
      state.themePreference = mode
      const resolved =
        mode === 'LIGHT'
          ? 'light'
          : mode === 'DARK'
            ? 'dark'
            : window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
              ? 'light'
              : 'dark'
      document.documentElement.setAttribute('data-theme', resolved)
      updateShurikenColor()
      drawEnsoCanvas()
      syncSimulatorDOM()
    })
  })

  if (els.hapticRow) {
    els.hapticRow.addEventListener('click', () => {
      state.hapticFeedback = !state.hapticFeedback
      syncSimulatorDOM()
    })
  }

  if (els.killSwitchCard) {
    els.killSwitchCard.addEventListener('click', () => {
      state.killSwitch = !state.killSwitch
      els.killSwitchCard.setAttribute('aria-checked', String(state.killSwitch))
      syncSimulatorDOM()
    })
  }

  if (els.batteryOptRow) {
    els.batteryOptRow.addEventListener('click', () => {
      state.batteryUnrestricted = !state.batteryUnrestricted
      syncSimulatorDOM()
    })
  }

  if (els.settingProtocolRow) {
    els.settingProtocolRow.addEventListener('click', () => {
      openSettingsSelectionDialog('VPN Protocol', VPN_PROTOCOLS, state.vpnProtocol, (chosen) => {
        state.vpnProtocol = chosen
        syncSimulatorDOM()
      })
    })
  }

  if (els.settingLanRow) {
    els.settingLanRow.addEventListener('click', () => {
      openSettingsSelectionDialog(
        'Local Network',
        LOCAL_NETWORK_OPTIONS,
        state.localNetwork,
        (chosen) => {
          state.localNetwork = chosen
          syncSimulatorDOM()
        },
      )
    })
  }

  if (els.settingDnsRow) {
    els.settingDnsRow.addEventListener('click', () => {
      openSettingsSelectionDialog('DNS Servers', DNS_SERVER_OPTIONS, state.dnsServer, (chosen) => {
        state.dnsServer = chosen
        syncSimulatorDOM()
      })
    })
  }

  if (els.settingSplitRow) {
    els.settingSplitRow.addEventListener('click', () => {
      openSettingsSelectionDialog(
        'Split Tunneling',
        SPLIT_TUNNEL_MODES,
        state.splitTunnelMode,
        (chosen) => {
          state.splitTunnelMode = chosen
          renderSplitTunnelApps()
          syncSimulatorDOM()
        },
      )
    })
  }

  if (els.splitToggleSystemBtn) {
    els.splitToggleSystemBtn.addEventListener('click', () => {
      state.splitTunnelShowSystem = !state.splitTunnelShowSystem
      renderSplitTunnelApps()
    })
  }

  if (els.splitClearAppsBtn) {
    els.splitClearAppsBtn.addEventListener('click', () => {
      state.splitTunnelApps.clear()
      renderSplitTunnelApps()
      syncSimulatorDOM()
    })
  }

  if (els.settingsOpenProBtn) {
    els.settingsOpenProBtn.addEventListener('click', () => {
      openScreenHorizontal(els.proScreen)
    })
  }

  if (els.settingsCreateAccountBtn) {
    els.settingsCreateAccountBtn.addEventListener('click', () => {
      openConfirmModal({
        title: 'Create Account to Save Access',
        message:
          'Link an email and password to your guest session so your blind-token entitlement can be restored across devices.',
        confirmLabel: 'Continue with Email',
        onConfirm: () => {
          openScreenHorizontal(els.authScreen)
        },
      })
    })
  }

  if (els.settingsSignoutBtn) {
    els.settingsSignoutBtn.addEventListener('click', () => {
      openConfirmModal({
        title: state.isGuest ? 'End Guest Session?' : 'Sign Out of Device?',
        message: state.isGuest
          ? 'Ending your guest session will discard any active local blind tokens on this device.'
          : 'Signing out will clear your local blind tokens and disconnect any active WireGuard tunnel.',
        confirmLabel: state.isGuest ? 'End Session' : 'Sign Out',
        onConfirm: () => {
          if (state.phase === 'ACTIVE') {
            triggerDisconnect()
          }
          state.remainingSeconds = 0
          closeScreenHorizontal(els.settingsScreen)
          openScreenHorizontal(els.authScreen)
          syncSimulatorDOM()
        },
      })
    })
  }

  if (els.settingsDeleteAccountBtn) {
    els.settingsDeleteAccountBtn.addEventListener('click', () => {
      openConfirmModal({
        title: 'Delete Account Permanently?',
        message:
          'This action irreversibly deletes your account record and active entitlement. Because Shuriko is zero-log, no traffic history exists.',
        confirmLabel: 'Continue',
        onConfirm: () => {
          openDeleteAccountPasswordModal()
        },
      })
    })
  }

  // Event Listeners: Pro Screen
  if (els.closeProBtn) {
    els.closeProBtn.addEventListener('click', () => {
      closeScreenHorizontal(els.proScreen)
    })
  }

  if (els.proSubscribeBtn) {
    els.proSubscribeBtn.addEventListener('click', () => {
      state.plan = state.plan === 'paid' ? 'free' : 'paid'
      state.remainingSeconds = state.plan === 'paid' ? PRO_WINDOW_SECONDS : FREE_WINDOW_SECONDS
      if (els.proStatusNote) {
        els.proStatusNote.textContent =
          state.plan === 'paid'
            ? 'Unlimited Pro blind token entitlement active — all global nodes unlocked.'
            : 'Switched to Free Tier (2 GB / month ad-free allowance).'
        els.proStatusNote.classList.remove('hidden')
      }
      syncSimulatorDOM()
      renderServerList()
    })
  }

  if (els.proRefreshBtn) {
    els.proRefreshBtn.addEventListener('click', () => {
      if (els.proStatusNote) {
        els.proStatusNote.textContent =
          state.plan === 'paid'
            ? 'Entitlement verified · Unlimited Shuriko Pro active.'
            : 'Free Tier verified · 2 GB/month ad-free allowance active.'
        els.proStatusNote.classList.remove('hidden')
      }
    })
  }

  // Event Listeners: Auth Screen
  if (els.closeAuthBtn) {
    els.closeAuthBtn.addEventListener('click', () => {
      closeScreenHorizontal(els.authScreen)
    })
  }

  if (els.authTogglePwBtn && els.authPasswordInput) {
    els.authTogglePwBtn.addEventListener('click', () => {
      const isPw = els.authPasswordInput.type === 'password'
      els.authPasswordInput.type = isPw ? 'text' : 'password'
      els.authTogglePwBtn.textContent = isPw ? 'Hide' : 'Show'
    })
  }

  if (els.authSubmitBtn) {
    els.authSubmitBtn.addEventListener('click', () => {
      const email = els.authEmailInput ? els.authEmailInput.value.trim() : ''
      const pw = els.authPasswordInput ? els.authPasswordInput.value.trim() : ''
      if (!email || !email.includes('@')) {
        if (els.authErrorText) {
          els.authErrorText.textContent = 'Please enter a valid email address.'
          els.authErrorText.classList.remove('hidden')
        }
        return
      }
      if (pw.length < 8) {
        if (els.authErrorText) {
          els.authErrorText.textContent = 'Password must be at least 8 characters.'
          els.authErrorText.classList.remove('hidden')
        }
        return
      }
      if (els.authErrorText) els.authErrorText.classList.add('hidden')
      state.isGuest = false
      state.accountEmail = email
      closeScreenHorizontal(els.authScreen)
      syncSimulatorDOM()
    })
  }

  if (els.authGuestBtn) {
    els.authGuestBtn.addEventListener('click', () => {
      state.isGuest = true
      state.accountEmail = ''
      if (els.authErrorText) els.authErrorText.classList.add('hidden')
      closeScreenHorizontal(els.authScreen)
      syncSimulatorDOM()
    })
  }

  // 1-second telemetry & countdown loop
  setInterval(() => {
    if (state.phase === 'ACTIVE') {
      if (state.remainingSeconds > 0) {
        state.remainingSeconds -= 1
      }
      const srv = getSelectedServer()
      const wave = Math.sin(Date.now() * 0.0045) * 6.4
      const jitterDown = (Math.random() - 0.48) * 7.5
      const jitterUp = (Math.random() - 0.48) * 3.2

      state.downMbps = Math.max(2.4, srv.baseDown + wave + jitterDown)
      state.upMbps = Math.max(1.1, srv.baseUp + wave * 0.35 + jitterUp)

      state.rxTotalBytes += Math.round((state.downMbps * 1024 * 1024) / 8)
      state.txTotalBytes += Math.round((state.upMbps * 1024 * 1024) / 8)

      pushTelemetrySample(state.downMbps, state.upMbps)
      syncSimulatorDOM()
    } else {
      pushTelemetrySample(0, 0)
    }
  }, 1000)

  renderServerList()
  renderSplitTunnelApps()
  syncSimulatorDOM()
  drawSpeedHistoryChart()
  requestAnimationFrame(renderLoop)

  return {
    getSelectedServer,
    getPlan: () => state.plan,
    updateShurikenColor,
    drawSpeedHistoryChart,
  }
}

export default useSimulator
