import { useEffect, useState } from 'react';
import { Bell, X, Gift } from 'lucide-react';
import { collection, doc, getDocs, updateDoc } from 'firebase/firestore/lite';
import { db } from '@/lib/firestore';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

function defaultNotifications() {
  return [
    { id: 'reminder-workout', type: 'reminder', title: 'Workout reminder', body: 'Plan your next workout and keep your streak going.', createdAt: new Date().toISOString() },
    { id: 'reminder-meal', type: 'reminder', title: 'Meal reminder', body: 'Log your meals to keep nutrition insights accurate.', createdAt: new Date().toISOString() },
  ];
}

function loadNotifications(key) {
  try {
    const raw = key ? localStorage.getItem(key) : null;
    const parsed = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed)) return parsed;
  } catch {}
  return defaultNotifications();
}

export default function NotificationsButton() {
  const { user } = useAuth();
  const notifKey = user?.uid ? `xfit_notifications_${user.uid}` : null;
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState(() => loadNotifications(notifKey));
  const [notifKeySeen, setNotifKeySeen] = useState(notifKey);

  if (notifKey !== notifKeySeen) {
    setNotifKeySeen(notifKey);
    setNotifications(loadNotifications(notifKey));
  }

  const saveNotifications = (next) => {
    setNotifications(next);
    try { if (notifKey) localStorage.setItem(notifKey, JSON.stringify(next)); } catch {}
  };

  useEffect(() => {
    if (!user?.uid) return;
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'users', user.uid, 'notifications'));
        if (cancelled) return;
        const server = snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
        if (server.length === 0) return;
        setNotifications((prev) => {
          const byId = new Map(prev.map((n) => [n.id, n]));
          for (const n of server) {
            const existing = byId.get(n.id) || {};
            byId.set(n.id, { ...n, ...existing, ...n, responded: existing.responded || n.responded || null, dismissed: existing.dismissed || n.dismissed || false });
          }
          const merged = Array.from(byId.values());
          try { if (notifKey) localStorage.setItem(notifKey, JSON.stringify(merged)); } catch {}
          return merged;
        });
      } catch {
        // ignore (offline/rules)
      }
    })();
    return () => { cancelled = true; };
  }, [user?.uid, notifKey]);

  const patchServerNotification = async (id, patch) => {
    if (!user?.uid || !id) return;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'notifications', id), patch);
    } catch {}
  };

  const dismissNotification = (id) => {
    const target = notifications.find((n) => n.id === id);
    if (target?.type === 'gift') {
      const next = notifications.map((n) => n.id === id ? { ...n, dismissed: true, dismissedAt: new Date().toISOString() } : n);
      saveNotifications(next);
      void patchServerNotification(id, { dismissed: true, dismissedAt: new Date().toISOString() });
      return;
    }
    saveNotifications(notifications.filter((n) => n.id !== id));
  };

  const clearNotifications = () => saveNotifications([]);

  const respondToGift = (id, response) => {
    const next = notifications.map((n) => n.id === id ? {
      ...n,
      responded: response,
      status: response,
      body: response === 'accepted'
        ? 'You accepted this Uttar Pro gift. It will be applied to your account.'
        : 'You declined this gift.',
      respondedAt: new Date().toISOString(),
    } : n);
    saveNotifications(next);
    void patchServerNotification(id, { responded: response, status: response, respondedAt: new Date().toISOString() });
  };

  const unreadCount = notifications.filter((n) => !n.dismissed && !n.responded).length;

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
            <AlertDialogDescription>Reminders and gifts. No workout/meal CRUD alerts.</AlertDialogDescription>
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
                    <Button type="button" size="sm" className="rounded-lg" onClick={() => respondToGift(n.id, 'accepted')}>Accept</Button>
                    <Button type="button" size="sm" variant="secondary" className="rounded-lg" onClick={() => respondToGift(n.id, 'declined')}>Decline</Button>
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
            {notifications.length > 0 && <Button type="button" variant="secondary" className="rounded-xl" onClick={clearNotifications}>Clear all</Button>}
            <AlertDialogCancel className="rounded-xl">Close</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
