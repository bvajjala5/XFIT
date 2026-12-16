import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Crown, Check, X, Sparkles } from 'lucide-react';
import { fetchWorkoutLibrary } from '@/lib/workoutCache';
import { Button } from '@/components/ui/button';
import GlassCard from '@/components/shared/GlassCard';
import useFocusTrap from '@/hooks/useFocusTrap';
import { FREE_DAILY_AI_LIMIT, UTTAR_PRO_DAILY_LIMIT, formatProEndsOn } from '@/lib/proPlan';
import { track } from '@/lib/usageAnalytics';

const CONTACT_EMAIL = 'bhanu.charan.vajjala@gmail.com';

const BENEFITS = [
  `${UTTAR_PRO_DAILY_LIMIT} AI credits a day (free plan: ${FREE_DAILY_AI_LIMIT})`,
  'Priority access when AI is busy — Pro goes through even when free is full',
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
    text: 'Free is 50 AI credits a day. Pro is 500 a day \u2014 and when AI gets busy, Pro goes through first. Your end date and days left show right here.',
  },
  {
    path: '/profile',
    selector: '[data-tour="pro-crown"]',
    title: 'The gold crown',
    text: 'Like this gold crown \u2014 Pro members wear it on their avatar everywhere in the app. A small flex for keeping the habit going.',
  },
  {
    path: '/insights?view=stats',
    selector: '[data-tour="advanced-insights"]',
    activate: '[data-tour-tab="insights-stats"]',
    title: 'Advanced Insights (Pro)',
    text: '90-day readiness trends, pattern correlations, strain balance, recovery window, consistency, top PRs and a CSV report export. Free accounts see a locked preview here.',
  },
  {
    path: '/insights',
    selector: '[data-tour="meal-photo"]',
    activate: ['[data-tour-tab="insights-health"]', '[data-tour-tab="nutrition"]', '[data-tour="add-food-btn"]'],
    title: 'AI meal-photo logging',
    text: 'Tap Add food, then \u201cLog from a photo\u201d \u2014 snap a plate and Uttar AI fills in the foods and macros for you to review. Every snap counts as one credit.',
  },
  {
    path: '/workouts',
    selector: '[data-tour="workout-card"]',
    activate: '[data-tour="browse-toggle"]',
    formCheck: true,
    title: 'Camera form-check',
    text: 'This is the pre-workout screen. Tap Check Form on any exercise to count reps with the camera and check your form \u2014 Pro gets priority access and a much bigger daily pool for this.',
    doneLabel: 'Back to Pro',
  },
];

/**
 * Full-screen "coming soon" Uttar Pro paywall, opened from the Profile
 * Subscription card. No payment exists in this build: subscribe stays
 * disabled and labelled as such, and the only action is emailing for a
 * free 30-day gift. Keep the wording honest (planned price, no charge)
 * so the screen is safe for store review.
 */
export default function ProPaywallSheet({ open, onClose, email = '', isPro = false, proUntil = null, daysLeft = 0 }) {
  const sheetRef = useRef(null);
  useFocusTrap(sheetRef, open, onClose);

  // Demand funnel: paywall opens and gift-email taps are the signal for
  // whether paid Pro is worth building (billing is not enabled yet).
  useEffect(() => {
    if (open) track('pro_paywall_viewed', { isPro });
  }, [open, isPro]);

  if (!open) return null;

  const subject = encodeURIComponent('Uttar Pro — free 30 days');
  const body = encodeURIComponent(
    `Hi Bhanu,\n\nI'd like the free 30-day Uttar Pro gift for my account${email ? ` (${email})` : ''}.\n\nThanks!`,
  );
  const mailto = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;

  const handleShowFeatures = async () => {
    onClose();
    // Resolve the form-check stop to a real workout's pre-workout screen
    // when the library is available quickly; never block the tour start
    // on a slow fetch (fall back to the list-level stop after 1.2s).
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

  // Portalled to <body> (like DailyCheckIn/UttarAI): rendered deep inside
  // Profile/ProfileSheet, an ancestor can become the containing block for
  // position:fixed and leave a sliver of the screen underneath uncovered.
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
          {!isPro && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent-ink">
              Coming soon
            </span>
          )}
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
              ) : (
                'Planned at $5/month — not purchasable yet, and no payment is taken in this build. The final price is shown in your local currency at checkout.'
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
              <span className="font-semibold">{isPro ? 'Uttar Pro (active)' : 'Free'}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Daily AI uses</span>
              <span className="font-semibold">{isPro ? UTTAR_PRO_DAILY_LIMIT : FREE_DAILY_AI_LIMIT} credits/day</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Price</span>
              <span className="font-semibold">{isPro ? 'Gifted Pro' : '$5/month (planned)'}</span>
            </div>
            {!isPro && (
              <div className="flex items-center justify-between gap-3">
                <span className="shrink-0 text-muted-foreground">Billing</span>
                <span className="text-right text-[13px] font-semibold leading-snug">Renews automatically until you cancel</span>
              </div>
            )}
            {isPro && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Ends on</span>
                <span className="font-semibold">{formatProEndsOn(proUntil)} · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left</span>
              </div>
            )}
          </GlassCard>

          <div className="space-y-2.5 pt-1">
            {!isPro && (
              <Button type="button" disabled className="min-h-[48px] w-full rounded-xl">
                Subscribe — $5/month · Coming soon
              </Button>
            )}
            <a href={mailto} onClick={() => track('pro_paywall_email_clicked', { isPro })}
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90">
              {isPro ? 'Contact support' : 'Get 30 days free — email us'}
            </a>
            <Button type="button" variant="secondary" className="min-h-[48px] w-full rounded-xl" onClick={handleShowFeatures}>
            <Sparkles className="h-4 w-4" /> Show me the Pro features
          </Button>
          <p className="px-1 text-center text-[11px] leading-relaxed text-muted-foreground">
              {isPro ? (
                <>Questions about your plan? Email {CONTACT_EMAIL}.</>
              ) : (
                <>Email {CONTACT_EMAIL} and we&rsquo;ll gift 30 days of Pro to your account. No payment involved.</>
              )}
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
