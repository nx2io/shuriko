const WAITLIST_STORAGE_KEY = 'shuriko_waitlist_entries_v1'

export function useLegalCompliance() {
  const mobileNavBtn = document.getElementById('mobile-nav-toggle-btn')
  const mobileNavDrawer = document.getElementById('mobile-nav-drawer')

  function setMobileNavOpen(isOpen) {
    if (!mobileNavBtn || !mobileNavDrawer) return
    mobileNavBtn.classList.toggle('open', isOpen)
    mobileNavBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false')
    mobileNavDrawer.removeAttribute('hidden')
    mobileNavDrawer.classList.toggle('open', isOpen)
    mobileNavDrawer.setAttribute('aria-hidden', isOpen ? 'false' : 'true')
  }

  if (mobileNavBtn && mobileNavDrawer) {
    mobileNavBtn.addEventListener('click', () => {
      const isOpen = !mobileNavDrawer.classList.contains('open')
      setMobileNavOpen(isOpen)
    })

    mobileNavDrawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        setMobileNavOpen(false)
      })
    })

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && mobileNavDrawer.classList.contains('open')) {
        setMobileNavOpen(false)
      }
    })

    window.addEventListener('resize', () => {
      if (window.innerWidth > 960 && mobileNavDrawer.classList.contains('open')) {
        setMobileNavOpen(false)
      }
    })
  }

  const copyUrlBtn = document.getElementById('copy-store-url-btn')
  const copyUrlLabel = document.getElementById('copy-store-url-label')

  if (copyUrlBtn && copyUrlLabel) {
    const defaultLabel = copyUrlLabel.textContent
    copyUrlBtn.addEventListener('click', async () => {
      const targetUrl = window.location.href
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(targetUrl)
        }
        copyUrlLabel.textContent = 'Copied Store URL!'
        copyUrlBtn.classList.add('copied')
        setTimeout(() => {
          copyUrlLabel.textContent = defaultLabel
          copyUrlBtn.classList.remove('copied')
        }, 2000)
      } catch {
        copyUrlLabel.textContent = targetUrl
      }
    })
  }

  const playStoreCopyButtons = document.querySelectorAll('.playstore-copy-btn')
  playStoreCopyButtons.forEach((btn) => {
    const labelEl = btn.querySelector('.playstore-copy-label')
    const defaultLabel = labelEl ? labelEl.textContent : 'Copy'
    btn.addEventListener('click', async () => {
      const targetId = btn.getAttribute('data-copy-target')
      const targetEl = targetId ? document.getElementById(targetId) : null
      const textToCopy = targetEl ? targetEl.textContent || '' : ''
      if (!textToCopy) return
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(textToCopy)
        }
        if (labelEl) labelEl.textContent = 'Copied to Clipboard!'
        btn.classList.add('copied')
        setTimeout(() => {
          if (labelEl) labelEl.textContent = defaultLabel
          btn.classList.remove('copied')
        }, 2000)
      } catch {
        if (labelEl) labelEl.textContent = 'Select & Copy'
      }
    })
  })

  const deletionForm = document.getElementById('account-deletion-form')
  if (!deletionForm) return { setMobileNavOpen }

  let selectedScope = 'both'
  const scopeButtons = document.querySelectorAll('[data-deletion-scope]')
  const emailInput = document.getElementById('deletion-email')
  const passwordInput = document.getElementById('deletion-password')
  const reasonInput = document.getElementById('deletion-reason')
  const websiteInput = document.getElementById('deletion-website')
  const errorBanner = document.getElementById('deletion-error-banner')
  const submitBtn = document.getElementById('submit-deletion-btn')
  const submitBtnText = document.getElementById('submit-deletion-btn-text')

  const receiptCard = document.getElementById('deletion-receipt-card')
  const ticketMono = document.getElementById('deletion-ticket-mono')
  const receiptEmail = document.getElementById('deletion-receipt-email')
  const receiptScope = document.getElementById('deletion-receipt-scope')
  const receiptWaitlist = document.getElementById('deletion-receipt-waitlist')
  const receiptStatus = document.getElementById('deletion-receipt-status')
  const receiptNote = document.getElementById('deletion-receipt-note')
  const resetBtn = document.getElementById('reset-deletion-btn')

  const SCOPE_LABELS = {
    both: 'Full VPN Account + Waitlist',
    account: 'VPN Account Only',
    waitlist: 'Waitlist Entry Only',
  }

  scopeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedScope = btn.getAttribute('data-deletion-scope') || 'both'
      scopeButtons.forEach((b) => {
        b.classList.toggle('active', b === btn)
      })
    })
  })

  function showDeletionError(msg) {
    if (!errorBanner) return
    if (!msg) {
      errorBanner.textContent = ''
      errorBanner.classList.remove('visible')
    } else {
      errorBanner.textContent = msg
      errorBanner.classList.add('visible')
    }
  }

  function purgeLocalWaitlistCache(email) {
    try {
      const parsed = JSON.parse(localStorage.getItem(WAITLIST_STORAGE_KEY) || '[]')
      if (Array.isArray(parsed)) {
        const remaining = parsed.filter((item) => item.email !== email)
        localStorage.setItem(WAITLIST_STORAGE_KEY, JSON.stringify(remaining))
      }
    } catch {
      // Ignore local storage errors
    }
  }

  deletionForm.addEventListener('submit', async (e) => {
    e.preventDefault()
    showDeletionError('')

    const email = emailInput ? emailInput.value.trim().toLowerCase() : ''
    const password = passwordInput ? passwordInput.value : ''
    const reason = reasonInput ? reasonInput.value.trim() : ''
    const website = websiteInput ? websiteInput.value.trim() : ''

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showDeletionError('Please enter the valid email address associated with your account.')
      if (emailInput) emailInput.focus()
      return
    }
    if (password && password.length < 10) {
      showDeletionError(
        'Password must be at least 10 characters for immediate erasure, or leave blank for a 72h deletion ticket.',
      )
      if (passwordInput) passwordInput.focus()
      return
    }

    if (submitBtn) submitBtn.disabled = true
    if (submitBtnText) submitBtnText.textContent = 'Submitting Deletion Request…'

    try {
      const payload = {
        email,
        scope: selectedScope,
        reason,
        website,
      }
      if (password) {
        payload.password = password
      }
      const response = await fetch('/api/account-deletion', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const body = await response.json()

      if (!response.ok || !body.ok) {
        throw new Error(body.error || 'Could not submit deletion request.')
      }

      if (selectedScope === 'waitlist' || selectedScope === 'both') {
        purgeLocalWaitlistCache(email)
      }

      deletionForm.classList.add('form-hidden')
      deletionForm.style.display = 'none'
      if (receiptCard) receiptCard.classList.add('visible')
      if (ticketMono) {
        ticketMono.textContent = `TICKET · ${body.ticketId || 'DEL-VERIFIED'}`
      }
      if (receiptEmail) receiptEmail.textContent = email
      if (receiptScope) {
        receiptScope.textContent = SCOPE_LABELS[selectedScope] || SCOPE_LABELS.both
      }
      if (receiptWaitlist) {
        receiptWaitlist.textContent = body.waitlistRemoved
          ? 'Purged Immediately'
          : 'No Matching Waitlist Record'
      }
      if (receiptStatus) {
        receiptStatus.textContent =
          body.status === 'deleted_immediately' ? 'Erased Immediately' : 'Queued (Max 72h)'
      }
      if (receiptNote) {
        receiptNote.textContent =
          body.status === 'deleted_immediately'
            ? `Account and waitlist data for ${email} erased immediately (Reference ${body.ticketId}).`
            : `Deletion request ${body.ticketId} recorded (${body.storage || 'firestore'}). Save this reference ID.`
      }
    } catch (err) {
      showDeletionError(err?.message || 'Could not submit deletion request.')
    } finally {
      if (submitBtn) submitBtn.disabled = false
      if (submitBtnText) {
        submitBtnText.textContent = 'Request Permanent Data Deletion'
      }
    }
  })

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (receiptCard) receiptCard.classList.remove('visible')
      deletionForm.style.display = 'flex'
      deletionForm.classList.remove('form-hidden')
      deletionForm.classList.add('form-entering')
      setTimeout(() => deletionForm.classList.remove('form-entering'), 320)
      deletionForm.reset()
      showDeletionError('')
    })
  }

  return { setMobileNavOpen }
}

export default useLegalCompliance
