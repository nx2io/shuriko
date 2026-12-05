import useLegalCompliance from './features/legal/useLegalCompliance.js'
import useSimulator from './features/simulator/useSimulator.js'
import useBlindWalkthrough from './features/trust-walkthrough/useBlindWalkthrough.js'
import useWaitlistForm from './features/waitlist/useWaitlistForm.js'
import useSmoothScrollNavigation from './hooks/useSmoothScrollNavigation.js'
import useTabs from './hooks/useTabs.js'
import useTheme from './hooks/useTheme.js'

export function bootWaitlistClient() {
  let simApi = null
  const themeApi = useTheme({
    onThemeChange: () => {
      if (simApi) {
        simApi.updateShurikenColor()
        simApi.drawSpeedHistoryChart()
      }
    },
  })
  simApi = useSimulator({ getTheme: themeApi.getTheme })
  useWaitlistForm({
    getSelectedServer: simApi.getSelectedServer,
    getPlan: simApi.getPlan,
  })
  useBlindWalkthrough()
  useTabs()
  const legalApi = useLegalCompliance()
  useSmoothScrollNavigation({
    closeMobileNav: () => {
      if (legalApi && typeof legalApi.setMobileNavOpen === 'function') {
        legalApi.setMobileNavOpen(false)
      }
    },
  })
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  bootWaitlistClient()
}
