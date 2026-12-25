import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { HeartPulse, MoreHorizontal, Plus, Share, Smartphone, X } from 'lucide-react'
import { motion } from 'framer-motion'
import useFocusTrap from '@/hooks/useFocusTrap'

/**
 * iPhone Safari never fires `beforeinstallprompt`, so installation is explained
 * with the actual Share → Add to Home Screen steps. The honest Apple Health
 * limitation is kept visible instead of promising native-only features.
 */
export default function IOSInstallSheet({ open, onClose, context }) {
  const contentRef = useRef(null)
  useFocusTrap(contentRef, open, onClose)

  if (!open) return null

  const inApp = Boolean(context?.inAppBrowser)
  const safari = context?.isSafari !== false

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-[140] flex items-end justify-center bg-black/70 pt-[var(--safe-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:items-center md:pt-[max(1.5rem,var(--safe-top))] md:pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      role="presentation"
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <motion.div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ios-install-title"
        tabIndex={-1}
        initial={{ y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="w-full max-w-sm overflow-y-auto rounded-t-3xl glass p-6 text-left focus:outline-none md:rounded-2xl md:border"
        style={{ maxHeight: 'calc(100dvh - 2rem)', paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
      >
        <div className="relative mb-4 flex items-start justify-between gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-accent-ink">
            <Smartphone className="h-6 w-6" aria-hidden="true" />
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent-ink">iPhone &amp; iPad</p>
        <h2 id="ios-install-title" className="mt-1 text-xl font-bold text-foreground">
          Add Uttar Fitness to your Home Screen
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          It opens full screen with its own icon — no App Store download needed.
        </p>

        {inApp ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-400/10 p-3 text-xs leading-relaxed text-foreground">
            <MoreHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
            <p>
              <span className="font-semibold">Opening from Instagram or TikTok?</span>{' '}
              Tap <span className="font-semibold">•••</span> in the top corner, choose{' '}
              <span className="font-semibold">Open in Safari</span>, then follow the steps below.
            </p>
          </div>
        ) : !safari ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-primary/25 bg-primary/10 p-3 text-xs leading-relaxed text-foreground">
            <Share className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" aria-hidden="true" />
            <p>
              For the most reliable install, open this page in <span className="font-semibold">Safari</span> first.
            </p>
          </div>
        ) : null}

        <ol className="mt-5 space-y-3">
          <li className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-foreground">1</span>
            <p className="pt-1 text-sm leading-snug text-muted-foreground">
              {safari && !inApp ? 'You are already in Safari — start with step 2.' : 'Open this page in Safari on your iPhone or iPad.'}
            </p>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-foreground">2</span>
            <p className="flex items-start gap-2 pt-1 text-sm leading-snug text-muted-foreground">
              Tap the <Share className="mt-0.5 inline h-3.5 w-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
              <span><span className="font-semibold text-foreground">Share</span> button in Safari&rsquo;s toolbar.</span>
            </p>
          </li>
          <li className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-foreground">3</span>
            <p className="flex items-start gap-2 pt-1 text-sm leading-snug text-muted-foreground">
              <Plus className="mt-0.5 inline h-3.5 w-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
              <span>Scroll down, tap <span className="font-semibold text-foreground">Add to Home Screen</span>, then <span className="font-semibold text-foreground">Add</span>.</span>
            </p>
          </li>
        </ol>

        <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-border/60 bg-secondary/40 p-3 text-[11px] leading-relaxed text-muted-foreground">
          <HeartPulse className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" aria-hidden="true" />
          <p>
            The iPhone web app includes workouts, plans, food, and Uttar AI.
            Apple Health sync requires the native iPhone app, which is coming later.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-5 h-12 w-full rounded-xl bg-primary text-sm font-semibold text-primary-foreground transition-opacity active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          Got it
        </button>
      </motion.div>
    </motion.div>,
    document.body,
  )
}
