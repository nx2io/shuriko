const SHURIKEN_SVG_PATH =
  'M777.0 700.0C880.0 585.0 930.0 430.0 965.0 220.0C1000.0 430.0 1050.0 585.0 1157.0 700.0L1157.6 700.6C1136.6 706.4 1114.0 721.1 1095.5 743.1C1060.7 784.6 1053.8 836.1 1080.0 858.1C1106.2 880.1 1155.7 864.3 1190.5 822.9C1206.5 803.8 1216.6 782.7 1220.3 763.3L1222.0 765.0L1219.8 766.7L1223.0 770.0C1338.0 873.0 1493.0 923.0 1703.0 958.0C1493.0 993.0 1338.0 1043.0 1223.0 1150.0L1222.4 1150.6C1216.6 1129.6 1201.9 1107.0 1179.9 1088.5C1138.4 1053.7 1086.9 1046.8 1064.9 1073.0C1042.9 1099.2 1058.7 1148.7 1100.1 1183.5C1119.2 1199.5 1140.3 1209.6 1159.7 1213.3L1158.0 1215.0L1156.3 1212.8L1153.0 1216.0C1050.0 1331.0 1000.0 1486.0 965.0 1696.0C930.0 1486.0 880.0 1331.0 773.0 1216.0L772.4 1215.4C793.4 1209.6 816.0 1194.9 834.5 1172.9C869.3 1131.4 876.2 1079.9 850.0 1057.9C823.8 1035.9 774.3 1051.7 739.5 1093.1C723.5 1112.2 713.4 1133.3 709.7 1152.7L708.0 1151.0L710.2 1149.3L707.0 1146.0C592.0 1043.0 437.0 993.0 227.0 958.0C437.0 923.0 592.0 873.0 707.0 766.0L707.6 765.4C713.4 786.4 728.1 809.0 750.1 827.5C791.6 862.3 843.1 869.2 865.1 843.0C887.1 816.8 871.3 767.3 829.9 732.5C810.8 716.5 789.7 706.4 770.3 702.7L772.0 701.0L773.7 703.2ZM1068.0 958.0C1068.0 901.1 1021.9 855.0 965.0 855.0C908.1 855.0 862.0 901.1 862.0 958.0C862.0 1014.9 908.1 1061.0 965.0 1061.0C1021.9 1061.0 1068.0 1014.9 1068.0 958.0Z'

export function EnsoDial() {
  return (
    <div className="app-hero-center flex-1 flex flex-col items-center justify-center text-center">
      {/* ConnectionStatusChip (StatusChip.kt) */}
      <div
        id="sim-status-chip"
        data-testid="connection_status_chip"
        className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-[5px] transition-colors"
      >
        <span
          id="sim-status-chip-dot"
          className="w-1.5 h-1.5 rounded-full bg-text-muted transition-colors"
        ></span>
        <span
          id="sim-status-chip-text"
          className="font-sans text-[11px] leading-[14px] font-semibold tracking-[0.3px] uppercase text-text-secondary transition-colors"
        >
          DISCONNECTED
        </span>
      </div>

      {/* Session Countdown Timer (session_timer_text) */}
      <div
        id="sim-session-timer"
        data-testid="session_timer_text"
        className="mt-2.5 font-display text-[40px] leading-[44px] font-bold tracking-[-0.5px] tabular-nums text-text-faint transition-colors"
      >
        00:00:00
      </div>

      {/* Transient Hero Status Message (hero_status_message_text) */}
      <div
        id="sim-transient-status"
        data-testid="hero_status_message_text"
        className="mt-1 min-h-[24px] px-4 flex items-center justify-center font-sans text-xs leading-4 font-medium text-text-muted text-center"
      ></div>

      {/* EnsoConnectButton (ConnectButton.kt) */}
      <div className="mt-3 flex flex-col items-center">
        <button
          type="button"
          id="sim-enso-dial-btn"
          data-testid="enso_connect_button"
          className="relative w-[224px] h-[224px] rounded-full border-none bg-transparent p-0 cursor-pointer flex items-center justify-center select-none focus:outline-none"
          aria-label="Connect VPN"
        >
          <canvas
            id="sim-enso-dial-canvas"
            className="absolute inset-0 w-full h-full pointer-events-none"
          ></canvas>
          <svg aria-hidden="true"
            id="sim-shuriken-svg"
            className="relative z-10 w-[76px] h-[76px] pointer-events-none transition-opacity"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="227.0 220.0 1476.0 1476.0"
          >
            <path id="sim-shuriken-path" fill="#ffffff" fillRule="evenodd" d={SHURIKEN_SVG_PATH} />
          </svg>
        </button>

        <span
          id="sim-connect-state-label"
          data-testid="enso_connect_state_label"
          className="mt-3 font-sans text-xs leading-4 font-semibold tracking-[0.45px] text-text-muted uppercase transition-colors"
        >
          TAP TO VANISH
        </span>

        <div className="mt-0.5 min-h-[24px] flex items-center justify-center">
          <span
            id="sim-connect-state-hint"
            data-testid="enso_connect_secondary_hint"
            className="font-sans text-xs leading-4 font-medium text-text-muted transition-opacity"
          >
            2 GB / month free · zero ads
          </span>
        </div>
      </div>
    </div>
  )
}

export default EnsoDial
