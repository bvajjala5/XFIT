import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ShieldCheck, X } from 'lucide-react';
import { motion } from 'framer-motion';
import useFocusTrap from '@/hooks/useFocusTrap';

/**
 * COPPA gate shown before any account is created. A child under 13 is stopped
 * here: no Google picker is opened and no user document is written. The chosen
 * band is saved on-device by the caller only after an allowed choice.
 */
export default function AgeGateDialog({ onConfirm, onClose }) {
  const [blocked, setBlocked] = useState(false);
  const contentRef = useRef(null);
  useFocusTrap(contentRef, true, onClose);

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/70 pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:items-center md:pt-[max(1.5rem,env(safe-area-inset-top))] md:pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      role="presentation"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <motion.div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="age-gate-title"
        tabIndex={-1}
        initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        className="w-full max-w-sm overflow-y-auto rounded-t-3xl border border-border bg-card p-6 text-center focus:outline-none md:rounded-2xl md:border"
        style={{ maxHeight: 'calc(100dvh - 2rem)', paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
      >
        <div className="relative mb-5 flex justify-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-accent-ink">
            <ShieldCheck className="h-7 w-7" aria-hidden="true" />
          </span>
          <button type="button" onClick={onClose} aria-label="Close"
            className="absolute -right-1 -top-1 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.18em] text-accent-ink">One quick check</p>
        <h2 id="age-gate-title" className="text-xl font-bold text-foreground">
          {blocked ? 'Not available for under 13s' : 'How old are you?'}
        </h2>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
          {blocked
            ? "Uttar Fitness is only for people aged 13 and over. Please come back when you're 13 or older."
            : 'Uttar Fitness is for people aged 13 and over. Which age group are you in?'}
        </p>

        {blocked ? (
          <button type="button" onClick={onClose}
            className="mt-6 h-12 w-full rounded-xl bg-primary font-semibold text-primary-foreground transition-opacity active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
            Got it
          </button>
        ) : (
          <div className="mt-6 space-y-2">
            <button type="button" onClick={() => setBlocked(true)}
              className="h-12 w-full rounded-xl border border-border bg-secondary/40 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
              Under 13
            </button>
            <button type="button" onClick={() => onConfirm('13-17')}
              className="h-12 w-full rounded-xl border border-border bg-card text-sm font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
              13 to 17
            </button>
            <button type="button" onClick={() => onConfirm('18+')}
              className="h-12 w-full rounded-xl bg-primary text-sm font-semibold text-primary-foreground transition-opacity active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
              18 or older
            </button>
          </div>
        )}

        <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
          Your answer stays on this device. We never show ads or collect data from children under 13.
        </p>
      </motion.div>
    </motion.div>,
    document.body
  );
}
