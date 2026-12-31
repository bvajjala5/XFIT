import { useEffect, useRef, useState } from 'react';
import { Bell, X, Gift } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { collection, doc, getDocs, updateDoc } from 'firebase/firestore/lite';
import { db } from '@/lib/firestore';
import { useAuth } from '@/lib/AuthContext';
import {
  hasNewGiftActivity,
  mergeNotifications,
  saveGiftResponse,
  refreshProPlan,
} from '@/lib/proPlanRefresh';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

// Display mirrors of the server-side plan values (worker/aiLimit.js).
// Display only — the worker validates entitlements against the gift record.
const FREE_DAILY_AI_LIMIT = 50;
const UTTAR_PRO_DAILY_LIMIT = 500;
const UTTAR_PRO_GIFT_DAYS = 30;

function loadNotifications(key) {
  try {
    const raw = key ? localStorage.getItem(key) : null;
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed)) return parsed.filter((n) => !n?.dismissed && !['reminder-workout', 'reminder-meal'].includes(n?.id));
  } catch {}
  return [];
}

export default function NotificationsButton() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const notifKey = user?.uid ? `xfit_notifications_${user.uid}` : null;
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState(() => loadNotifications(notifKey));
  const [notifKeySeen, setNotifKeySeen] = useState(notifKey);

  const [saving, setSaving] = useState(false);
  if (notifKey !== notifKeySeen) {
    setSaving(false);
    setNotifKeySeen(notifKey);
    setNotifications(loadNotifications(notifKey));
  }

  const request = useRef(0);
  const activeUid = useRef(null);
  const saveNotifications = (next) => {
    request.current++;
    notificationsRef.current = next;
    setNotifications(next);
    try { if (notifKey) localStorage.setItem(notifKey, JSON.stringify(next)); } catch {}
  };

  const uid = user?.uid || null;
  // Latest list for async handlers and the server-merge comparison, so a
  // foreground reload can tell whether a gift arrived or changed elsewhere.
  const notificationsRef = useRef(notifications);
  useEffect(() => { notificationsRef.current = notifications; }, [notifications]);

  // Load on mount (sign-in lands on Home, so a gift sent since the last
  // visit pops up here) and re-check whenever the app comes back to the
  // foreground, so a gift sent while the app is open appears without a
  // full reload.
  useEffect(() => {
    if (!uid) return undefined;
    activeUid.current = uid;
    let cancelled = false;
    const load = async () => {
      const sequence = ++request.current;
      try {
        const snap = await getDocs(collection(db, 'users', uid, 'notifications'));
        if (cancelled || sequence !== request.current) return;
        const server = snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
        if (server.length === 0) return;
        const previous = notificationsRef.current;
        const merged = mergeNotifications(previous, server);
        notificationsRef.current = merged;
        setNotifications(merged);
        try { if (notifKey) localStorage.setItem(notifKey, JSON.stringify(merged)); } catch {}
        // A gift that is new to this device, or was answered elsewhere, can
        // change the plan (accepted gift -> Pro). Refetch it from the server.
        if (hasNewGiftActivity(previous, server)) {
          await refreshProPlan(queryClient, uid);
        }
      } catch {
        // ignore (offline/rules)
      }
    };
    void load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const poll = window.setInterval(onVisible, 30000);
    window.addEventListener('xfit-native-resume', load);
    window.addEventListener('focus', load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      activeUid.current = null;
      window.clearInterval(poll);
      window.removeEventListener('xfit-native-resume', load);
      window.removeEventListener('focus', load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [uid, notifKey, queryClient]);

  const patchServerNotification = async (id, patch) => {
    if (!uid || !id) return false;
    try {
      await updateDoc(doc(db, 'users', uid, 'notifications', id), patch);
      return true;
    } catch {
      return false;
    }
  };

  const dismissNotification = (id) => {
    const nowIso = new Date().toISOString();
    saveNotifications(notifications.filter((n) => n.id !== id));
    void patchServerNotification(id, { dismissed: true, dismissedAt: nowIso });
  };

  const clearNotifications = () => {
    const markedAt = new Date().toISOString();
    const ids = notifications.map((n) => n.id);
    saveNotifications([]);
    ids.forEach((id) => {
      void patchServerNotification(id, { dismissed: true, dismissedAt: markedAt });
    });
  };

  const respondToGift = async (id, response) => {
    if (!uid || saving) return;
    setSaving(true);
    const patch = { responded: response, status: response, respondedAt: new Date().toISOString() };
    const saved = await saveGiftResponse(queryClient, uid, () => patchServerNotification(id, patch));
    if (activeUid.current !== uid) return;
    setSaving(false);
    if (!saved) {
      toast.error('Couldn’t save your response. Check your connection and try again.');
      return;
    }
    saveNotifications(notificationsRef.current.map((n) => n.id === id ? {
      ...n, ...patch,
      body: response === 'accepted' ? 'You accepted this gift.' : 'You declined this gift.',
    } : n));
  };

  const unreadCount = notifications.filter((n) => !n.dismissed && !n.responded).length;

  // Gift popup: the first pending gift that has not been popup-dismissed.
  // X only hides the popup (the gift stays actionable in the bell list);
  // Accept/Decline record the response the worker later validates.
  const popupGift = notifications.find(
    (n) => n.type === 'gift' && !n.responded && !n.dismissed && !n.popupDismissed,
  ) || null;
  const [declineConfirming, setDeclineConfirming] = useState(false);
  const [popupGiftIdSeen, setPopupGiftIdSeen] = useState(null);
  const popupGiftId = popupGift?.id || null;
  if (popupGiftId !== popupGiftIdSeen) {
    setPopupGiftIdSeen(popupGiftId);
    setDeclineConfirming(false);
  }
  const dismissGiftPopup = (id) => {
    const nowIso = new Date().toISOString();
    saveNotifications(notifications.map((n) => (n.id === id
      ? { ...n, popupDismissed: true, popupDismissedAt: nowIso }
      : n)));
    void patchServerNotification(id, { popupDismissed: true, popupDismissedAt: nowIso });
  };
  const popupDays = popupGift ? (Number(popupGift.days) || UTTAR_PRO_GIFT_DAYS) : UTTAR_PRO_GIFT_DAYS;
  const popupDailyLimit = popupGift
    ? (Number(popupGift.dailyLimit) || UTTAR_PRO_DAILY_LIMIT)
    : UTTAR_PRO_DAILY_LIMIT;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Open notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border/60 bg-secondary/40 text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">
            {unreadCount}
          </span>
        )}
      </button>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent className="bg-card border-border max-h-[min(90dvh,40rem)] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Notifications</AlertDialogTitle>
            <AlertDialogDescription className="sr-only">Your reminders and gifts</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-1">
            {notifications.length === 0 ? (
              <p className="text-sm text-muted-foreground py-4 text-center">You&apos;re all caught up.</p>
            ) : notifications.map((n) => (
              <div key={n.id} className="rounded-xl border border-border/60 bg-secondary/20 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold flex items-center gap-2">
                      {n.type === 'gift' ? <Gift className="h-4 w-4 text-accent-ink shrink-0" /> : <Bell className="h-4 w-4 text-accent-ink shrink-0" />}
                      <span className="truncate">{n.title}</span>
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{n.body}</p>
                  </div>
                  <button type="button" aria-label="Dismiss notification" onClick={() => dismissNotification(n.id)} className="shrink-0 rounded-lg p-1 text-muted-foreground hover:bg-secondary/60 hover:text-foreground">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {n.type === 'gift' && !n.responded && !n.dismissed && (
                  <div className="mt-3 flex gap-2">
                    <Button disabled={saving} type="button" size="sm" className="rounded-lg" onClick={() => respondToGift(n.id, 'accepted')}>Accept</Button>
                    <Button disabled={saving} type="button" size="sm" variant="secondary" className="rounded-lg" onClick={() => respondToGift(n.id, 'declined')}>Decline</Button>
                  </div>
                )}
                {n.type === 'gift' && (n.responded || n.dismissed) && (
                  <p className="mt-2 text-[11px] text-muted-foreground capitalize">
                    {n.responded ? `Response: ${n.responded}` : 'Dismissed'}
                  </p>
                )}
              </div>
            ))}
          </div>
          <AlertDialogFooter>
            {notifications.length > 0 && <Button disabled={saving} type="button" variant="secondary" className="rounded-xl" onClick={clearNotifications}>Clear all</Button>}
            <AlertDialogCancel className="rounded-xl">Close</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {popupGift && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-5" role="dialog" aria-modal="true" aria-labelledby="gift-popup-title">
          <div className="relative w-full max-w-sm rounded-3xl border border-border/60 bg-card p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => dismissGiftPopup(popupGift.id)}
              aria-label="Dismiss gift offer — it stays in your notifications"
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-accent-ink">
              <Gift className="h-7 w-7" aria-hidden="true" />
            </div>
            {!declineConfirming ? (
              <>
                <h2 id="gift-popup-title" className="mt-4 text-center text-lg font-bold">
                  {popupGift.tier === 'pro' ? "You've been gifted Uttar Pro" : 'You have a gift'}
                </h2>
                <p className="mt-2 text-center text-sm leading-relaxed text-muted-foreground">
                  {popupGift.tier === 'pro'
                    ? `Accept to start ${popupDays} days of Uttar Pro — ${popupDailyLimit} AI uses a day instead of ${FREE_DAILY_AI_LIMIT} on the Standard plan.`
                    : (popupGift.body || 'You have been gifted extra Uttar AI uses.')}
                </p>
                {popupGift.note && (
                  <p className="mt-2 text-center text-xs italic text-muted-foreground">&ldquo;{popupGift.note}&rdquo;</p>
                )}
                <div className="mt-5 flex gap-2">
                  <Button disabled={saving} type="button" className="flex-1 rounded-xl" onClick={() => respondToGift(popupGift.id, 'accepted')}>Accept</Button>
                  <Button disabled={saving} type="button" variant="secondary" className="flex-1 rounded-xl" onClick={() => setDeclineConfirming(true)}>Decline</Button>
                </div>
              </>
            ) : (
              <>
                <h2 id="gift-popup-title" className="mt-4 text-center text-lg font-bold">Decline this gift?</h2>
                <p className="mt-2 text-center text-sm leading-relaxed text-muted-foreground">
                  Are you sure you want to decline?{popupGift.tier === 'pro' ? ` The ${popupDays} days of Uttar Pro won't be added to your account.` : ''} This message will stay in your notifications marked as declined.
                </p>
                <div className="mt-5 flex gap-2">
                  <Button disabled={saving} type="button" variant="secondary" className="flex-1 rounded-xl" onClick={() => setDeclineConfirming(false)}>Keep gift</Button>
                  <Button disabled={saving} type="button" className="flex-1 rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => respondToGift(popupGift.id, 'declined')}>Yes, decline</Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
