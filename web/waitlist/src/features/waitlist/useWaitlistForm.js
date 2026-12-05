const WAITLIST_STORAGE_KEY = 'shuriko_waitlist_entries_v1'

export function useWaitlistForm(options = {}) {
  const getSelectedServer = options.getSelectedServer
  const getPlan = options.getPlan

  let selectedPlatform = 'Android'

  const waitlistForm = document.getElementById('waitlist-form')
  const inputName = document.getElementById('waitlist-name')
  const inputEmail = document.getElementById('waitlist-email')
  const inputX = document.getElementById('waitlist-x')
  const inputWebsite = document.getElementById('waitlist-website')
  const platformButtons = document.querySelectorAll('.platform-pill')
  const formErrorBanner = document.getElementById('form-error-banner')
  const submitBtn = document.getElementById('submit-waitlist-btn')
  const submitBtnText = document.getElementById('submit-waitlist-btn-text')
  const countBadge = document.getElementById('waitlist-count-badge')

  const reservationPass = document.getElementById('reservation-pass')
  const passBadgeLabel = document.getElementById('pass-badge-label')
  const passIdMono = document.getElementById('pass-id-mono')
  const passNameVal = document.getElementById('pass-name-val')
  const passEmailVal = document.getElementById('pass-email-val')
  const passPlatformVal = document.getElementById('pass-platform-val')
  const passXVal = document.getElementById('pass-x-val')
  const passStorageNote = document.getElementById('pass-storage-note')
  const resetFormBtn = document.getElementById('reset-waitlist-btn')

  function updateCountBadge(count) {
    if (!countBadge || typeof count !== 'number') return
    countBadge.textContent = count > 0 ? `BATCH 01 · ${count} RESERVED` : 'BATCH 01 · OPEN'
  }

  async function refreshWaitlistStats() {
    if (!countBadge) return
    try {
      const res = await fetch('/api/waitlist/stats')
      if (!res.ok) return
      const data = await res.json()
      if (data && data.ok && typeof data.count === 'number') {
        updateCountBadge(data.count)
      }
    } catch {
      // Keep default badge if offline
    }
  }

  function cacheWaitlistEntryLocally(id, record) {
    try {
      const parsed = JSON.parse(localStorage.getItem(WAITLIST_STORAGE_KEY) || '[]')
      const existing = Array.isArray(parsed) ? parsed : []
      const filtered = existing.filter((item) => item.email !== record.email)
      filtered.unshift({ id, ...record })
      localStorage.setItem(WAITLIST_STORAGE_KEY, JSON.stringify(filtered.slice(0, 50)))
    } catch {
      // Ignore localStorage quota errors
    }
  }

  function showFormError(msg) {
    if (!formErrorBanner) return
    if (!msg) {
      formErrorBanner.textContent = ''
      formErrorBanner.classList.remove('visible')
    } else {
      formErrorBanner.textContent = msg
      formErrorBanner.classList.add('visible')
    }
  }

  function renderReservationPass(result) {
    const rec = result.record || {}
    if (waitlistForm) {
      waitlistForm.classList.add('form-hidden')
      waitlistForm.style.display = 'none'
    }
    if (reservationPass) {
      reservationPass.classList.add('visible')
    }
    if (passBadgeLabel) {
      passBadgeLabel.textContent = result.alreadyRegistered
        ? 'EXISTING PASS RESTORED'
        : 'STEALTH PASS RESERVED'
    }

    if (passIdMono) {
      passIdMono.textContent = `ID · ${String(result.id || rec.passId || 'SHURIKO').toUpperCase()}`
    }
    if (passNameVal) passNameVal.textContent = rec.name || 'Anonymous'
    if (passEmailVal) passEmailVal.textContent = rec.email || '—'
    if (passPlatformVal) passPlatformVal.textContent = rec.platform || 'Android'
    if (passXVal) passXVal.textContent = rec.xUsername || 'Not linked'
    if (passStorageNote) {
      passStorageNote.textContent = result.alreadyRegistered
        ? 'Existing reservation pass restored from the Shuriko waitlist.'
        : 'Verified & saved to the Shuriko waitlist (`waitlist` collection).'
    }
    if (typeof result.count === 'number') {
      updateCountBadge(result.count)
    }
  }

  platformButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedPlatform = btn.getAttribute('data-platform') || 'Android'
      platformButtons.forEach((b) => {
        b.classList.toggle('active', b === btn)
      })
    })
  })

  if (waitlistForm) {
    waitlistForm.addEventListener('submit', async (e) => {
      e.preventDefault()
      showFormError('')

      const email = inputEmail ? inputEmail.value.trim().toLowerCase() : ''
      const name = inputName ? inputName.value.trim() : ''
      const rawX = inputX ? inputX.value.trim() : ''
      const website = inputWebsite ? inputWebsite.value.trim() : ''

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showFormError('Please enter a valid email address.')
        if (inputEmail) inputEmail.focus()
        return
      }

      if (submitBtn) submitBtn.disabled = true
      if (submitBtnText) submitBtnText.textContent = 'Minting Blind Reservation…'

      try {
        const srv = getSelectedServer ? getSelectedServer() : { id: 'ch-zrh-01' }
        const currentPlan = getPlan ? getPlan() : 'free'
        const payload = {
          email,
          name,
          platform: selectedPlatform,
          xUsername: rawX,
          preferredServer: srv.id,
          planInterest: currentPlan === 'paid' ? 'pro' : 'free',
          website,
        }

        const response = await fetch('/api/waitlist', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        })
        const body = await response.json()

        if (!response.ok || !body.ok) {
          throw new Error(body.error || 'Could not complete registration.')
        }

        cacheWaitlistEntryLocally(body.id, body.record)
        renderReservationPass(body)
      } catch (err) {
        showFormError(err?.message || 'Could not complete registration.')
      } finally {
        if (submitBtn) submitBtn.disabled = false
        if (submitBtnText) submitBtnText.textContent = 'Join Stealth Waitlist'
      }
    })
  }

  if (resetFormBtn) {
    resetFormBtn.addEventListener('click', () => {
      if (reservationPass) reservationPass.classList.remove('visible')
      if (waitlistForm) {
        waitlistForm.style.display = 'flex'
        waitlistForm.classList.remove('form-hidden')
        waitlistForm.classList.add('form-entering')
        setTimeout(() => waitlistForm.classList.remove('form-entering'), 320)
        waitlistForm.reset()
      }
      showFormError('')
    })
  }

  refreshWaitlistStats()

  return {
    getSelectedPlatform: () => selectedPlatform,
    refreshWaitlistStats,
  }
}

export default useWaitlistForm
