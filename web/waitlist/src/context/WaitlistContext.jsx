import { createContext, useContext } from './createContext.js'

export function resolveLegalOperatorConfig(env = process.env, overrides = {}) {
  const safeEnv = env || {}
  return {
    operatorName: overrides.operatorName || safeEnv.OPERATOR_LEGAL_NAME || 'Shuriko VPN',
    contactEmail: overrides.contactEmail || safeEnv.OPERATOR_CONTACT_EMAIL || 'privacy@shuriko.dev',
    supportEmail: overrides.supportEmail || safeEnv.OPERATOR_SUPPORT_EMAIL || 'support@shuriko.dev',
    abuseEmail: overrides.abuseEmail || safeEnv.OPERATOR_ABUSE_EMAIL || 'abuse@shuriko.dev',
    jurisdiction: overrides.jurisdiction || safeEnv.OPERATOR_JURISDICTION || 'Switzerland',
    effectiveDate: overrides.effectiveDate || safeEnv.EFFECTIVE_DATE || '2026-11-28',
    appName: overrides.appName || safeEnv.APP_NAME || 'Shuriko VPN',
    packageName: overrides.packageName || safeEnv.ANDROID_PACKAGE_NAME || 'dev.shuriko.vpn',
  }
}

const DEFAULT_WAITLIST_CONTEXT = {
  theme: 'dark',
  currentPath: '/',
  defaultPlatform: 'Android',
  defaultServerId: 'ch-zrh-01',
  defaultServerLabel: 'Switzerland (ch-zrh-01)',
  platforms: ['Android', 'iOS', 'Linux', 'macOS', 'Windows'],
  protocolBadge: 'RSAPBSSA-SHA384-PSS · Unlinkable Blind Tokens',
  auditBadge: 'Zero Identity-to-IP Linkage · RAM-Only Exit Relays',
  ...resolveLegalOperatorConfig(typeof process !== 'undefined' ? process.env : {}),
}

const WaitlistStateContext = createContext(DEFAULT_WAITLIST_CONTEXT)

export function WaitlistContext({ value = {}, children }) {
  const operatorConfig = resolveLegalOperatorConfig(
    typeof process !== 'undefined' ? process.env : {},
    value,
  )
  const mergedValue = {
    ...DEFAULT_WAITLIST_CONTEXT,
    ...operatorConfig,
    ...value,
  }

  return (
    <WaitlistStateContext.Provider value={mergedValue}>{children}</WaitlistStateContext.Provider>
  )
}

export function useWaitlistContext() {
  return useContext(WaitlistStateContext)
}

export default WaitlistContext
