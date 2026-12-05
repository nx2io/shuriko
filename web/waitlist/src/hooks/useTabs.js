export function useTabs() {
  const tabRoots = document.querySelectorAll('[data-tabs-root]')

  tabRoots.forEach((root) => {
    const triggers = Array.from(root.querySelectorAll('[data-tab-trigger]'))
    const panels = Array.from(root.querySelectorAll('[data-tab-panel]'))

    let currentTabIdx = Math.max(
      0,
      triggers.findIndex((b) => b.classList.contains('active')),
    )

    function activateTab(targetValue) {
      const nextIdx = triggers.findIndex((b) => b.getAttribute('data-tab-trigger') === targetValue)
      const slideDir = nextIdx >= currentTabIdx ? 'next' : 'prev'
      if (nextIdx !== -1) currentTabIdx = nextIdx

      triggers.forEach((btn) => {
        const isMatch = btn.getAttribute('data-tab-trigger') === targetValue
        btn.classList.toggle('active', isMatch)
        btn.setAttribute('aria-selected', isMatch ? 'true' : 'false')
        btn.setAttribute('tabindex', isMatch ? '0' : '-1')
      })

      panels.forEach((panel) => {
        const isMatch = panel.getAttribute('data-tab-panel') === targetValue
        panel.setAttribute('data-slide-dir', slideDir)
        panel.classList.toggle('active', isMatch)
        if (isMatch) {
          panel.removeAttribute('hidden')
          panel.hidden = false
        } else {
          panel.setAttribute('hidden', '')
          panel.hidden = true
        }
      })
    }

    triggers.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-tab-trigger')
        if (val) activateTab(val)
      })

      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault()
          const dir = e.key === 'ArrowRight' ? 1 : -1
          const nextIdx = (idx + dir + triggers.length) % triggers.length
          const nextBtn = triggers[nextIdx]
          if (nextBtn) {
            nextBtn.focus()
            const val = nextBtn.getAttribute('data-tab-trigger')
            if (val) activateTab(val)
          }
        }
      })
    })
  })

  // Wire expandable FAQ items inside the FAQ tab (all expanded by default, click to toggle)
  const faqTriggers = document.querySelectorAll('[data-faq-trigger]')
  faqTriggers.forEach((btn) => {
    btn.addEventListener('click', () => {
      const itemId = btn.getAttribute('data-faq-trigger')
      const card = document.querySelector(`[data-faq-item="${itemId}"]`)
      if (!card) return
      const panel = card.querySelector('.faq-answer-panel')
      const isOpen = card.classList.toggle('open')
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false')
      if (panel) {
        panel.removeAttribute('hidden')
        panel.setAttribute('aria-hidden', isOpen ? 'false' : 'true')
      }
    })
  })
}

export default useTabs
