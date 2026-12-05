export function useSmoothScrollNavigation(options = {}) {
  const siteHeader = document.querySelector('.site-header')
  let activeScrollRaf = null
  let highlightTimer = null

  function prefersReducedMotion() {
    return (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
  }

  function getHeaderOffset() {
    if (!siteHeader) return 86
    const rect = siteHeader.getBoundingClientRect()
    return Math.max(72, Math.round(rect.height + 22))
  }

  function smoothScrollToY(targetY, durationMs = 580, onDone = null) {
    if (activeScrollRaf) {
      cancelAnimationFrame(activeScrollRaf)
      activeScrollRaf = null
    }

    const startY = window.scrollY || window.pageYOffset || 0
    const clampedTargetY = Math.max(
      0,
      Math.min(targetY, Math.max(0, document.documentElement.scrollHeight - window.innerHeight)),
    )
    const deltaY = clampedTargetY - startY

    if (Math.abs(deltaY) < 2 || prefersReducedMotion()) {
      window.scrollTo(0, clampedTargetY)
      if (typeof onDone === 'function') onDone()
      return
    }

    const startTime = performance.now()
    function step(now) {
      const elapsed = now - startTime
      const progress = Math.min(Math.max(elapsed / durationMs, 0), 1)
      const eased = easeInOutCubic(progress)
      window.scrollTo(0, Math.round(startY + deltaY * eased))

      if (progress < 1) {
        activeScrollRaf = requestAnimationFrame(step)
      } else {
        activeScrollRaf = null
        if (typeof onDone === 'function') onDone()
      }
    }

    activeScrollRaf = requestAnimationFrame(step)
  }

  function pulseSectionHighlight(targetEl) {
    if (!targetEl) return
    const cardEl =
      targetEl.id === 'waitlist-form' ? targetEl.closest('.waitlist-card') || targetEl : targetEl

    document.querySelectorAll('.section-scroll-highlight').forEach((el) => {
      el.classList.remove('section-scroll-highlight')
    })

    if (highlightTimer) clearTimeout(highlightTimer)
    void cardEl.offsetWidth
    cardEl.classList.add('section-scroll-highlight')
    highlightTimer = setTimeout(() => {
      cardEl.classList.remove('section-scroll-highlight')
    }, 1150)
  }

  function setActiveNavHash(hash) {
    const normalized = hash || ''
    document.querySelectorAll('.header-nav-link, .mobile-nav-link').forEach((link) => {
      const href = link.getAttribute('href') || ''
      if (!href.includes('#')) return
      const linkHash = href.slice(href.indexOf('#'))
      link.classList.toggle('active', Boolean(normalized && linkHash === normalized))
    })

    document.querySelectorAll('.legal-toc-link').forEach((link) => {
      const href = link.getAttribute('href') || ''
      link.classList.toggle('active', Boolean(normalized && href === normalized))
    })
  }

  function extractSamePageHash(href) {
    if (!href) return null
    if (href === '#') return '#'
    if (href.startsWith('#')) return href
    const isHome = window.location.pathname === '/' || window.location.pathname === '/index.html'
    if (isHome && href.startsWith('/#')) {
      return href.slice(1)
    }
    return null
  }

  document.querySelectorAll('a[href*="#"]').forEach((anchor) => {
    anchor.addEventListener('click', (e) => {
      const rawHref = anchor.getAttribute('href') || ''
      const hash = extractSamePageHash(rawHref)
      if (!hash) return

      if (hash === '#') {
        e.preventDefault()
        if (typeof options.closeMobileNav === 'function') {
          options.closeMobileNav()
        }
        smoothScrollToY(0, 520)
        if (window.history && window.history.pushState) {
          window.history.pushState(null, '', window.location.pathname)
        }
        return
      }

      const targetId = hash.slice(1)
      const targetEl = document.getElementById(targetId)
      if (!targetEl) return

      e.preventDefault()
      if (typeof options.closeMobileNav === 'function') {
        options.closeMobileNav()
      }

      const linkLabel = (anchor.textContent || '').trim().toLowerCase()
      if (targetId === 'architecture-explorer' && linkLabel.includes('threat')) {
        const threatTrigger = document.querySelector('[data-tab-trigger="threat-model"]')
        if (threatTrigger) threatTrigger.click()
      }

      const scrollContainer =
        targetId === 'waitlist-form' ? targetEl.closest('.waitlist-card') || targetEl : targetEl
      const rect = scrollContainer.getBoundingClientRect()
      const absoluteTop = (window.scrollY || window.pageYOffset || 0) + rect.top
      const destinationY = Math.max(0, absoluteTop - getHeaderOffset())

      setActiveNavHash(hash)
      if (window.history && window.history.pushState) {
        window.history.pushState(null, '', hash)
      }

      smoothScrollToY(destinationY, 580, () => {
        pulseSectionHighlight(targetEl)
        if (targetId === 'waitlist-form') {
          const emailInput = document.getElementById('waitlist-email')
          if (emailInput && !emailInput.closest('.form-hidden')) {
            emailInput.focus({ preventScroll: true })
          }
        }
      })
    })
  })

  const spyTargets = Array.from(
    document.querySelectorAll(
      '#waitlist-form, #blind-walkthrough, #architecture-explorer, .legal-clause-card[id]',
    ),
  )

  if ('IntersectionObserver' in window && spyTargets.length > 0) {
    const visibleSections = new Map()
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = entry.target.id
          if (!id) return
          if (entry.isIntersecting) {
            visibleSections.set(id, entry.intersectionRatio)
          } else {
            visibleSections.delete(id)
          }
        })

        if (visibleSections.size > 0) {
          let topId = null
          let bestTop = Infinity
          visibleSections.forEach((_, id) => {
            const el = document.getElementById(id)
            if (!el) return
            const dist = Math.abs(el.getBoundingClientRect().top - getHeaderOffset())
            if (dist < bestTop) {
              bestTop = dist
              topId = id
            }
          })
          if (topId) {
            setActiveNavHash(`#${topId}`)
          }
        }
      },
      {
        rootMargin: '-15% 0px -55% 0px',
        threshold: [0, 0.25, 0.5, 0.75, 1],
      },
    )

    spyTargets.forEach((el) => {
      observer.observe(el)
    })
  }

  if (window.location.hash && window.location.hash.length > 1) {
    const initialEl = document.getElementById(window.location.hash.slice(1))
    if (initialEl) {
      setTimeout(() => {
        const rect = initialEl.getBoundingClientRect()
        const destinationY = Math.max(0, (window.scrollY || 0) + rect.top - getHeaderOffset())
        smoothScrollToY(destinationY, 500, () => pulseSectionHighlight(initialEl))
        setActiveNavHash(window.location.hash)
      }, 80)
    }
  }

  return {
    smoothScrollToY,
    pulseSectionHighlight,
  }
}

export default useSmoothScrollNavigation
