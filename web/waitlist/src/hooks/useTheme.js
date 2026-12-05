export function useTheme(options = {}) {
  const onThemeChange = options.onThemeChange
  const themeToggleBtn = document.getElementById('theme-toggle-btn')
  const themeToggleLabel = document.getElementById('theme-toggle-label')
  const mediaQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: light)')
      : null

  function resolveSystemTheme() {
    return mediaQuery && mediaQuery.matches ? 'light' : 'dark'
  }

  const storedTheme = localStorage.getItem('shuriko_web_theme')
  let hasManualOverride = storedTheme === 'light' || storedTheme === 'dark'
  let currentTheme = hasManualOverride ? storedTheme : resolveSystemTheme()

  function applyTheme(theme, persist = false) {
    currentTheme = theme === 'light' ? 'light' : 'dark'
    document.documentElement.setAttribute('data-theme', currentTheme)
    if (persist) {
      hasManualOverride = true
      localStorage.setItem('shuriko_web_theme', currentTheme)
    }
    if (themeToggleLabel) {
      themeToggleLabel.textContent = currentTheme === 'dark' ? 'Obsidian Dark' : 'Alabaster Light'
    }
    if (typeof onThemeChange === 'function') {
      onThemeChange(currentTheme)
    }
  }

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      applyTheme(currentTheme === 'dark' ? 'light' : 'dark', true)
    })
  }

  if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', (event) => {
      if (!hasManualOverride) {
        applyTheme(event.matches ? 'light' : 'dark', false)
      }
    })
  }

  applyTheme(currentTheme, false)

  return {
    getTheme: () => currentTheme,
    applyTheme: (theme) => applyTheme(theme, true),
  }
}

export default useTheme
