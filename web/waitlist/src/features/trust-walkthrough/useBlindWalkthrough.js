const STEP_LABELS = [
  'Phase 1 of 3 · Control Plane Blind Minting',
  'Phase 2 of 3 · Local On-Device Unblinding',
  'Phase 3 of 3 · Zero-Identity WireGuard Exit Redemption',
]

export function useBlindWalkthrough() {
  const triggers = Array.from(document.querySelectorAll('[data-walkthrough-trigger]'))
  const panels = Array.from(document.querySelectorAll('[data-walkthrough-panel]'))
  const prevBtn = document.getElementById('walkthrough-prev-btn')
  const nextBtn = document.getElementById('walkthrough-next-btn')
  const statusLabel = document.getElementById('walkthrough-step-status')

  if (triggers.length === 0 || panels.length === 0) {
    return { setStepIndex: () => {} }
  }

  let currentIndex = 0

  function setStepIndex(nextIdx) {
    const count = triggers.length
    const normalizedNext = ((nextIdx % count) + count) % count
    const slideDir = normalizedNext >= currentIndex ? 'next' : 'prev'
    currentIndex = normalizedNext
    const activeId = triggers[currentIndex].getAttribute('data-walkthrough-trigger')

    triggers.forEach((btn, idx) => {
      const isSelected = idx === currentIndex
      btn.classList.toggle('active', isSelected)
      btn.setAttribute('aria-selected', isSelected ? 'true' : 'false')
    })

    panels.forEach((panel) => {
      const matches = panel.getAttribute('data-walkthrough-panel') === activeId
      panel.setAttribute('data-slide-dir', slideDir)
      panel.classList.toggle('active', matches)
      panel.hidden = !matches
    })

    if (statusLabel) {
      statusLabel.classList.add('status-switching')
      statusLabel.textContent = STEP_LABELS[currentIndex] || `Phase ${currentIndex + 1}`
      setTimeout(() => statusLabel.classList.remove('status-switching'), 240)
    }
  }

  triggers.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      setStepIndex(idx)
    })
  })

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      setStepIndex(currentIndex - 1)
    })
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      setStepIndex(currentIndex + 1)
    })
  }

  return { setStepIndex }
}

export default useBlindWalkthrough
