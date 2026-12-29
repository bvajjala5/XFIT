import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Bell, X } from 'lucide-react';
import { registerPushNotifications } from '@/lib/notifications';
import { feedbackBlocked } from '@/lib/overlayStacking';
import { toast } from 'sonner';


import { clearPendingPrompt, notificationPaused, promptsPaused, snoozeNotifications } from '@/lib/firstRun';

export default function NotificationSetup({ userId, open, onDismiss }) {
  const controlled = open !== undefined;
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);

  // Controlled mode: show soon after the contextual prompt is queued.
  const [prevOpen, setPrevOpen] = useState(open);
  if (controlled && open !== prevOpen) {
    setPrevOpen(open);
    if (!open) setShow(false);
  }
  useEffect(() => {
    if (!controlled || !open) return undefined;
    let timer;
    let waiting = false;
    const tryShow = () => {
      if (promptsPaused(userId) || notificationPaused(userId)) return;
      if (feedbackBlocked(document) || document.querySelector('[data-celebration]')) {
        waiting = true;
        timer = setTimeout(tryShow, 500);
      } else if (waiting) {
        waiting = false;
        timer = setTimeout(tryShow, 1400);
      } else {
        snoozeNotifications(userId);
        setShow(true);
      }
    };
    timer = setTimeout(tryShow, 1400);
    return () => clearTimeout(timer);
  }, [open, controlled, userId]);

  // Uncontrolled mode: self-manage with 3 s delay
  useEffect(() => {
    if (controlled || !userId) return undefined;
    if (!('Notification' in window)) return undefined;
    if (Notification.permission !== 'default') return undefined;
    const dismissed = notificationPaused(userId) || promptsPaused(userId);
    if (dismissed) return undefined;
    const t = setTimeout(() => setShow(true), 3000);
    return () => clearTimeout(t);
  }, [userId, controlled]);

  async function handleEnable() {
    setLoading(true);
    try {
      const token = await registerPushNotifications(userId);
      if (token) toast.success('Push alerts enabled');
      else toast('Push alerts are off. Check browser permissions and retry in Profile.');
    } catch {
      toast.error('Could not enable alerts. Retry in Profile.');
    }
    clearPendingPrompt(userId, 'notifications');
    setLoading(false);
    setShow(false);
  }

  function handleDismiss() {
    snoozeNotifications(userId);
    clearPendingPrompt(userId, 'notifications');
    setShow(false);
    onDismiss?.();
  }

  async function handleEnableAndDismiss() {
    await handleEnable();
    onDismiss?.();
  }

  return createPortal(
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          data-notification-prompt="" className="fixed z-[70] mx-auto max-w-sm left-[max(1rem,env(safe-area-inset-left))] right-[max(1rem,env(safe-area-inset-right))]"
          style={{ bottom: 'calc(6rem + env(safe-area-inset-bottom))' }}
        >
          <div className="bg-card border border-border/60 rounded-2xl p-4 shadow-2xl flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary/15 flex items-center justify-center shrink-0 mt-0.5">
              <Bell className="w-4 h-4 text-accent-ink" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">Stay on track</p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Get workout reminders. Choose “Not now” to pause this request for 7 days.
              </p>
              <div className="flex gap-2 mt-3">
                <button
                  onClick={handleEnableAndDismiss}
                  disabled={loading}
                  className="flex-1 min-h-11 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
                >
                  {loading ? 'Enabling…' : 'Enable'}
                </button>
                <button
                  onClick={handleDismiss}
                  className="flex-1 min-h-11 rounded-xl bg-secondary/50 text-xs font-semibold hover:bg-secondary transition-colors"
                >
                  Not now
                </button>
              </div>
            </div>
            <button aria-label="Dismiss notification setup" onClick={handleDismiss} className="-m-2 grid h-10 w-10 place-items-center text-muted-foreground hover:text-foreground shrink-0">
              <X className="w-4 h-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
