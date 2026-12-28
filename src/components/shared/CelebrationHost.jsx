import { createElement, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { CELEBRATE_EVENT } from '@/lib/celebrations'
import { hapticImpactMedium, hapticSuccess } from '@/lib/nativeApp'
import { resolveBadgeIcon } from './badgeIcons'
import ConfettiBurst from './ConfettiBurst'

const SHOW_MS = 3200

function isCelebrationBlocked() {
  if (typeof document === 'undefined') return false
  // Let the first-run tour and the one-question-at-a-time check-in finish
  // before layering another popup on top.
  if (document.body.dataset.checkinOpen === 'true') return true
  return Boolean(document.querySelector('[aria-label^="Tour:"]'))
}

/**
 * Single app-wide queue for visible achievement celebrations. Badges, PRs,
 * goal completions and milestones are dispatched as events and shown one at
 * a time with confetti and haptics.
 */
export default function CelebrationHost() {
  const [queue, setQueue] = useState([])
  const [active, setActive] = useState(null)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    const onCelebrate = (event) => {
      const detail = event.detail
      if (!detail?.title) return
      setQueue((prev) => [...prev, detail])
    }
    window.addEventListener(CELEBRATE_EVENT, onCelebrate)
    return () => window.removeEventListener(CELEBRATE_EVENT, onCelebrate)
  }, [])

  // Wait for blocking overlays to close, then promote the next queued item.
  useEffect(() => {
    if (active || queue.length === 0) return undefined
    let timer
    const tryShow = () => {
      if (isCelebrationBlocked()) {
        timer = window.setTimeout(tryShow, 350)
        return
      }
      setActive(queue[0])
      setQueue((prev) => prev.slice(1))
    }
    timer = window.setTimeout(tryShow, 0)
    return () => window.clearTimeout(timer)
  }, [active, queue])

  useEffect(() => {
    if (!active) return undefined
    if (active.kind === 'goal') void hapticImpactMedium()
    else void hapticSuccess()
    const timer = window.setTimeout(() => setActive(null), SHOW_MS)
    return () => window.clearTimeout(timer)
  }, [active])

  const iconName = active?.icon

  return createPortal(
    <AnimatePresence>
      {active && (
        <motion.div
          key={active.id || active.title}
          initial={{ opacity: 0, y: reduceMotion ? 0 : -18, scale: reduceMotion ? 1 : 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: reduceMotion ? 0 : -12, scale: reduceMotion ? 1 : 0.97 }}
          transition={{ type: 'spring', damping: 24, stiffness: 320 }}
          className="pointer-events-none fixed inset-x-0 top-0 z-[140] flex justify-center px-4"
          style={{ paddingTop: 'calc(env(safe-area-inset-top) + 0.75rem)' }}
          role="status"
          aria-live="polite"
        >
          <button
            type="button"
            onClick={() => setActive(null)}
            className="pointer-events-auto relative flex w-full max-w-sm items-center gap-3 overflow-visible rounded-2xl border border-primary/40 bg-card/95 px-4 py-3 text-left shadow-2xl backdrop-blur"
          >
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 ring-2 ring-primary/30">
              {createElement(resolveBadgeIcon(iconName), { className: 'h-5 w-5 text-accent-ink', 'aria-hidden': 'true' })}
              <ConfettiBurst className="scale-[1.9]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-extrabold leading-tight">{active.title}</span>
              {active.subtitle && <span className="mt-0.5 block text-xs font-semibold text-accent-ink">{active.subtitle}</span>}
              {active.description && <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{active.description}</span>}
            </span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
