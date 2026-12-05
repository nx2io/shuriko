const SHURIKO_SYMBOL_PATH =
  'M9.33,8.33C10.79,6.69 11.50,4.49 12.00,1.50C12.50,4.49 13.21,6.69 14.73,8.33L14.74,8.34C14.44,8.42 14.12,8.63 13.86,8.94C13.36,9.53 13.26,10.27 13.64,10.58C14.01,10.89 14.71,10.67 15.21,10.08C15.44,9.81 15.58,9.51 15.63,9.23L15.66,9.25L15.63,9.28L15.67,9.33C17.31,10.79 19.51,11.50 22.50,12.00C19.51,12.50 17.31,13.21 15.67,14.73L15.66,14.74C15.58,14.44 15.37,14.12 15.06,13.86C14.47,13.36 13.73,13.26 13.42,13.64C13.11,14.01 13.33,14.71 13.92,15.21C14.19,15.44 14.49,15.58 14.77,15.63L14.75,15.66L14.72,15.63L14.67,15.67C13.21,17.31 12.50,19.51 12.00,22.50C11.50,19.51 10.79,17.31 9.27,15.67L9.26,15.66C9.56,15.58 9.88,15.37 10.14,15.06C10.64,14.47 10.74,13.73 10.36,13.42C9.99,13.11 9.29,13.33 8.79,13.92C8.56,14.19 8.42,14.49 8.37,14.77L8.34,14.75L8.37,14.72L8.33,14.67C6.69,13.21 4.49,12.50 1.50,12.00C4.49,11.50 6.69,10.79 8.33,9.27L8.34,9.26C8.42,9.56 8.63,9.88 8.94,10.14C9.53,10.64 10.27,10.74 10.58,10.36C10.89,9.99 10.67,9.29 10.08,8.79C9.81,8.56 9.51,8.42 9.23,8.37L9.25,8.34L9.28,8.37ZM13.47,12.00C13.47,11.19 12.81,10.53 12.00,10.53C11.19,10.53 10.53,11.19 10.53,12.00C10.53,12.81 11.19,13.47 12.00,13.47C12.81,13.47 13.47,12.81 13.47,12.00Z'

export function ShurikoIcon({ name = 'shuriko-symbol', size = 16, className = '', id }) {
  if (name === 'shuriko-symbol') {
    return (
      <svg
        id={id}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="currentColor"
        className={className}
        aria-hidden="true"
      >
        <path fillRule="evenodd" d={SHURIKO_SYMBOL_PATH} />
      </svg>
    )
  }

  return (
    <svg
      id={id}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {name === 'shield-check' ? (
        <>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="m9 12 2 2 4-4" />
        </>
      ) : null}
      {name === 'shield-alert' ? (
        <>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="M12 8v4" />
          <path d="M12 16h.01" />
        </>
      ) : null}
      {name === 'lock' ? (
        <>
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </>
      ) : null}
      {name === 'check' ? <path d="M20 6 9 17l-5-5" /> : null}
      {name === 'arrow-left' ? (
        <>
          <path d="M19 12H5" />
          <path d="m12 19-7-7 7-7" />
        </>
      ) : null}
      {name === 'arrow-right' ? (
        <>
          <path d="M5 12h14" />
          <path d="m12 5 7 7-7 7" />
        </>
      ) : null}
      {name === 'arrow-down' ? (
        <>
          <path d="M12 5v14" />
          <path d="m19 12-7 7-7-7" />
        </>
      ) : null}
      {name === 'chevron-down' ? <path d="m6 9 6 6 6-6" /> : null}
      {name === 'moon' ? <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" /> : null}
      {name === 'sun' ? (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </>
      ) : null}
      {name === 'key' ? (
        <>
          <circle cx="7.5" cy="15.5" r="5.5" />
          <path d="m21 2-9.6 9.6" />
          <path d="m15.5 7.5 3 3L22 7l-3-3" />
        </>
      ) : null}
      {name === 'cpu' ? (
        <>
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <rect x="9" y="9" width="6" height="6" />
          <path d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3" />
        </>
      ) : null}
      {name === 'dns' ? (
        <>
          <circle cx="12" cy="12" r="10" />
          <path d="M2 12h20" />
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </>
      ) : null}
      {name === 'terminal' ? (
        <>
          <polyline points="4 17 10 11 4 5" />
          <line x1="12" y1="19" x2="20" y2="19" />
        </>
      ) : null}
      {name === 'layers' ? (
        <>
          <polygon points="12 2 2 7 12 12 22 7 12 2" />
          <polyline points="2 17 12 22 22 17" />
          <polyline points="2 12 12 17 22 12" />
        </>
      ) : null}
      {name === 'radar' ? (
        <>
          <circle cx="12" cy="12" r="10" />
          <circle cx="12" cy="12" r="6" />
          <circle cx="12" cy="12" r="2" />
        </>
      ) : null}
      {name === 'help-circle' ? (
        <>
          <circle cx="12" cy="12" r="10" />
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <path d="M12 17h.01" />
        </>
      ) : null}
      {name === 'device-mobile' ? (
        <>
          <rect x="5" y="2" width="14" height="20" rx="2" ry="2" />
          <path d="M12 18h.01" />
        </>
      ) : null}
      {name === 'device-desktop' ? (
        <>
          <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </>
      ) : null}
      {name === 'server' ? (
        <>
          <rect x="2" y="2" width="20" height="8" rx="2" ry="2" />
          <rect x="2" y="14" width="20" height="8" rx="2" ry="2" />
          <line x1="6" y1="6" x2="6.01" y2="6" />
          <line x1="6" y1="18" x2="6.01" y2="18" />
        </>
      ) : null}
      {name === 'file-text' ? (
        <>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
          <line x1="10" y1="9" x2="8" y2="9" />
        </>
      ) : null}
      {name === 'trash' ? (
        <>
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          <line x1="10" y1="11" x2="10" y2="17" />
          <line x1="14" y1="11" x2="14" y2="17" />
        </>
      ) : null}
      {name === 'copy' ? (
        <>
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </>
      ) : null}
      {name === 'mail' ? (
        <>
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </>
      ) : null}
      {name === 'scale' ? (
        <>
          <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
          <path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
          <path d="M7 21h10" />
          <path d="M12 3v18" />
          <path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
        </>
      ) : null}
      {name === 'menu' ? (
        <>
          <line x1="4" y1="7" x2="20" y2="7" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <line x1="4" y1="17" x2="20" y2="17" />
        </>
      ) : null}
      {name === 'close' ? (
        <>
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </>
      ) : null}
    </svg>
  )
}

export default ShurikoIcon
