import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Crown, Check, X, Sparkles, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { fetchWorkoutLibrary } from '@/lib/workoutCache';
import { Button } from '@/components/ui/button';
import GlassCard from '@/components/shared/GlassCard';
import useFocusTrap from '@/hooks/useFocusTrap';
import { FREE_DAILY_AI_LIMIT, UTTAR_PRO_DAILY_LIMIT, formatProEndsOn } from '@/lib/proPlan';
import { refreshProPlan } from '@/lib/proPlanRefresh';
import { isPlayBillingAvailable, getProProduct, purchasePro, restoreProPurchases, openManageSubscription } from '@/lib/playBilling';
import { track } from '@/lib/usageAnalytics';
import { useAuth } from '@/lib/AuthContext';

const CONTACT_EMAIL = 'uttarfitness.support@gmail.com';
const PRICE_LABEL = '$4.99/month';
// Temporarily hidden until payments/legal setup is ready.
const PURCHASES_ENABLED = false;

const BENEFITS = [
  `${UTTAR_PRO_DAILY_LIMIT} AI credits a day (Standard plan: ${FREE_DAILY_AI_LIMIT})`,
  'Priority access when AI is busy — Pro goes through when Standard capacity is full',
  'Priority camera form-check and rep counting',
  'AI meal-photo logging — snap a plate, we fill in the macros',
  'Advanced insights — 90-day trends, correlations and report export',
  'Resets daily at midnight UTC — unused credits do not roll over',
  'Gold crown on your avatar',
];

export const PRO_TOUR_STEPS = [
  {
    path: '/profile',
    selector: '[data-tour="pro-subscription"]',
    title: 'Your plan lives here',
    text: 'Standard includes 50 AI credits a day. Pro is 500 a day — and when AI gets busy, Pro goes through first. Your end date and days left show right here.',
  },
  {
    path: '/profile',
    selector: '[data-tour="pro-crown"]',
    title: 'The gold crown',
    text: 'Like this gold crown — Pro members wear it on their avatar everywhere in the app. A small flex for keeping the habit going.',
  },
  {
    path: '/insights?view=stats',
    selector: '[data-tour="advanced-insights"]',
    activate: '[data-tour-tab="insights-stats"]',
    title: 'Advanced Insights (Pro)',
    text: '90-day readiness trends, pattern correlations, strain balance, recovery window, consistency, top PRs and a CSV report export. Standard accounts see a locked preview here.',
  },
  {
    path: '/insights',
    selector: '[data-tour="meal-photo"]',
    activate: ['[data-tour-tab="insights-health"]', '[data-tour-tab="nutrition"]', '[data-tour="add-food-btn"]'],
    title: 'AI meal-photo logging',
    text: 'Tap Add food, then “Log from a photo” — snap a plate and Uttar AI fills in the foods and macros for you to review. Every snap counts as one credit.',
  },
  {
    path: '/workouts',
    selector: '[data-tour="workout-card"]',
    activate: '[data-tour-tab="library"]',
    formCheck: true,
    title: 'Camera form-check',
    text: 'This is the pre-workout screen. Tap Check Form on any exercise to count reps with the camera and check your form — Pro gets priority access and a much bigger daily pool for this.',
    doneLabel: 'Back to Pro',
  },
];

/**
 * Uttar Pro paywall. Android uses Google Play Billing; web falls back to
 * email/gift until Stripe checkout is added. No client-side entitlement
 * writes — the Worker verifies purchases and writes subscription/current.
 */
export default function ProPaywallSheet({ open, onClose, email = '', isPro = false, proUntil = null, daysLeft = 0 }) {
  const sheetRef = useRef(null);
  useFocusTrap(sheetRef, open, onClose);
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState('');
  const [priceLabel, setPriceLabel] = useState(PRICE_LABEL);
  const playBilling = isPlayBillingAvailable();

  useEffect(() => {
    if (open) track('pro_paywall_viewed', { isPro, playBilling });
  }, [open, isPro, playBilling]);

  useEffect(() => {
    if (!open || !playBilling) return;
    let cancelled = false;
    getProProduct().then((p) => {
      if (!cancelled && p?.formattedPrice) setPriceLabel(`${p.formattedPrice}/month`);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [open, playBilling]);

  if (!open) return null;

  const subject = encodeURIComponent('Uttar Pro — 30-day gift');
  const body = encodeURIComponent(
    `Hi Bhanu,\n\nI'd like the 30-day Uttar Pro gift for my account${email ? ` (${email})` : ''}.\n\nThanks!`,
  );
  const mailto = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;

  const refreshPro = () => {
    void refreshProPlan(queryClient, user?.uid);
  };

  const handleSubscribe = async () => {
    if (!playBilling) return;
    setBusy('buy');
    try {
      const result = await purchasePro();
      if (result?.cancelled) return;
      if (result?.verified?.entitled) {
        toast.success('Uttar Pro is active');
        refreshPro();
        onClose();
      } else {
        toast.success('Purchase received. Refreshing your plan…');
        refreshPro();
      }
    } catch (err) {
      toast.error(err?.message || 'Could not start purchase.');
    } finally {
      setBusy('');
    }
  };

  const handleRestore = async () => {
    if (!playBilling) return;
    setBusy('restore');
    try {
      const result = await restoreProPurchases();
      if (result?.restored && result?.verified?.entitled) {
        toast.success('Uttar Pro restored');
        refreshPro();
        onClose();
      } else {
        toast.info('No active Uttar Pro subscription found for this Google Play account.');
      }
    } catch (err) {
      toast.error(err?.message || 'Could not restore purchases.');
    } finally {
      setBusy('');
    }
  };

  const handleManage = async () => {
    try {
      await openManageSubscription();
    } catch (err) {
      toast.error(err?.message || 'Could not open subscription settings.');
    }
  };

  const handleShowFeatures = async () => {
    onClose();
    let steps = PRO_TOUR_STEPS;
    try {
      const list = await Promise.race([
        fetchWorkoutLibrary(),
        new Promise((resolve) => { window.setTimeout(() => resolve(null), 1200); }),
      ]);
      const first = Array.isArray(list) ? list.find((w) => w?.id) : null;
      if (first?.id) {
        steps = PRO_TOUR_STEPS.map((step) => (step.formCheck
          ? { ...step, path: `/workouts/${first.id}`, selector: '[data-tour="form-check"]', activate: undefined }
          : step));
      }
    } catch { /* keep the default steps */ }
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('xfit:show-tour', { detail: { steps, returnToPaywall: true } }));
    }, 350);
  };

  return createPortal(
    <div ref={sheetRef} role="dialog" aria-modal="true" aria-labelledby="pro-paywall-title"
      className="animate-in fade-in-0 slide-in-from-bottom-4 fixed inset-0 z-[90] flex flex-col bg-background duration-300">
      <div className="shrink-0 border-b border-border/40 bg-background" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex h-14 items-center gap-3 px-4">
          <button type="button" onClick={onClose} aria-label="Back to profile"
            className="icon-button flex h-10 w-10 items-center justify-center rounded-xl">
            <X className="h-5 w-5" />
          </button>
          <span id="pro-paywall-title" className="text-sm font-bold">Uttar Pro</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain" style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}>
        <div className="mx-auto w-full max-w-md space-y-4 px-4 py-6">
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-500">
              <Crown className="h-7 w-7" fill="currentColor" strokeWidth={1.5} aria-hidden="true" />
            </div>
            <p className="mt-4 text-2xl font-extrabold tracking-tight">Uttar Pro</p>
            <p className="mx-auto mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">
              {isPro ? (
                <>You&rsquo;re on Pro until <span className="font-semibold text-foreground">{formatProEndsOn(proUntil)}</span> · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left.</>
              ) : PURCHASES_ENABLED ? (
                <>{priceLabel}. Cancel anytime in Google Play. No payment is taken until you confirm the purchase.</>
              ) : (
                <>Uttar Pro is coming soon. We&rsquo;re finishing setup before opening subscriptions.</>
              )}
            </p>
          </div>

          <GlassCard className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Everything in Pro</p>
            <ul className="space-y-2.5">
              {BENEFITS.map((benefit) => (
                <li key={benefit} className="flex items-start gap-2.5 text-sm leading-snug">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-accent-ink">
                    <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                  </span>
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
          </GlassCard>

          <GlassCard className="space-y-2 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Plan details</p>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Current plan</span>
              <span className="font-semibold">{isPro ? 'Uttar Pro (active)' : 'Standard'}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Daily AI uses</span>
              <span className="font-semibold">{isPro ? UTTAR_PRO_DAILY_LIMIT : FREE_DAILY_AI_LIMIT} credits/day</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Price</span>
              <span className="font-semibold">{priceLabel}</span>
            </div>
            {isPro && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Ends on</span>
                <span className="font-semibold">{formatProEndsOn(proUntil)} · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left</span>
              </div>
            )}
          </GlassCard>

          <div className="space-y-2.5 pt-1">
            {PURCHASES_ENABLED && !isPro && playBilling && (
              <Button type="button" className="min-h-[48px] w-full rounded-xl" disabled={!!busy} onClick={handleSubscribe}>
                {busy === 'buy' ? <><Loader2 className="h-4 w-4 animate-spin" /> Processing…</> : `Subscribe — ${priceLabel}`}
              </Button>
            )}
            {PURCHASES_ENABLED && !isPro && !playBilling && (
              <Button type="button" disabled className="min-h-[48px] w-full rounded-xl">
                Subscribe in the Android app
              </Button>
            )}
            {PURCHASES_ENABLED && playBilling && !isPro && (
              <Button type="button" variant="secondary" className="min-h-[48px] w-full rounded-xl" disabled={!!busy} onClick={handleRestore}>
                {busy === 'restore' ? <><Loader2 className="h-4 w-4 animate-spin" /> Restoring…</> : 'Restore purchases'}
              </Button>
            )}
            {playBilling && isPro && (
              <Button type="button" variant="secondary" className="min-h-[48px] w-full rounded-xl" onClick={handleManage}>
                Manage subscription
              </Button>
            )}
            {!PURCHASES_ENABLED && !isPro && (
              <div className="rounded-xl border border-amber-300/50 bg-amber-50 px-4 py-3 text-center text-sm text-amber-900">
                Subscriptions aren&rsquo;t available yet. We&rsquo;ll announce when Pro is ready.
              </div>
            )}
            <a href={mailto} onClick={() => track('pro_paywall_email_clicked', { isPro })}
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:bg-secondary/70">
              {isPro ? 'Contact support' : 'Contact us'}
            </a>
            <Button type="button" variant="secondary" className="min-h-[48px] w-full rounded-xl" onClick={handleShowFeatures}>
              <Sparkles className="h-4 w-4" /> Show me the Pro features
            </Button>
            <p className="px-1 text-center text-[11px] leading-relaxed text-muted-foreground">
              {isPro && playBilling
                ? <>Subscriptions renew automatically unless cancelled in Google Play. Manage or cancel anytime in Google Play subscriptions.</>
                : PURCHASES_ENABLED
                  ? <>Web purchases are coming soon. You can subscribe in the Android app, or email {CONTACT_EMAIL} for a 30-day gift.</>
                  : <>Pro features are listed here for preview. Subscription purchases are temporarily unavailable.</>}
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
