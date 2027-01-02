import { tourBlocked } from '@/lib/overlayStacking';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { TOUR_DONE_KEY, isTourDone, markTourDone, noteActivityCompleted } from '@/lib/firstRun';

/**
 * Guided tours: the Uttar AI emblem "flies" from point to point, spotlighting
 * one feature at a time with a short speech bubble. Two flavours share the
 * PageTour engine:
 *  - GuidedTour (default): the first-run Home tour, shown once per device.
 *  - Help tours: replayable, launched from the "?" bubble on any tab, with
 *    steps chosen for the page the user is currently on.
 * Steps whose anchors are missing/hidden are passed over automatically.
 */
export { TOUR_DONE_KEY };

export const HOME_TOUR_STEPS = [
  {
    selector: '[data-tour="checkin"]',
    title: "Hi, I'm Uttar",
    text: 'Let\u2019s start here: tap the highlighted Check-in button and I\u2019ll explain each answer as you go. We\u2019ll pick up the rest of the tour when you\u2019re done.',
    waitsForCheckin: true,
  },
  {
    selector: '[data-tour="coach"]',
    title: 'Today\u2019s focus',
    text: 'One clear next step every day: what to train, how to fuel, and one small habit. No decisions needed.',
  },
  {
    selector: '[data-tour="start"]',
    title: 'Today’s workout',
    text: 'Tap Start workout and go — or choose another session. Short sessions count too; showing up is the metric that matters.',
  },
  {
    selector: '[data-tour="goals"]',
    title: 'Your starter goals',
    text: 'These are pre-set for you: check in, do your first workout, log a meal, set up your weekly split, and ask me for a personalized workout. They tick off automatically when you complete them.',
  },
  {
    selector: '[data-tour-nav="/insights"]',
    title: 'Insights',
    text: 'Health metrics, nutrition, and your private progress check-ins with photos. Health sync is optional in the mobile app.',
  },
  {
    selector: '[data-tour-nav="ai"]',
    title: 'That\u2019s me',
    text: 'Tap me for a workout, a weekly plan, or to ask where anything lives. Long-press me any time for a quick show-around of the screen you\u2019re on — enjoy!',
  },
];

export const PAGE_TOUR_STEPS = {
  workouts: [
    {
      selector: '[data-tour="workout-search"]',
      activate: '[data-tour-tab="library"]',
      title: 'Find your session',
      text: 'Search by workout name, or use Filters to narrow by type, level, muscle and equipment.',
    },
    {
      selector: '[data-tour="workout-filters"]',
      activate: '[data-tour-tab="library"]',
      title: 'Filters',
      text: 'Set your equipment once — bodyweight, dumbbells or full gym — and every list respects it.',
    },
    {
      selector: '[data-tour="workout-card"]',
      activate: '[data-tour-tab="library"]',
      title: 'Tap a card',
      text: 'Open any workout to see its exercises and your personal records. Short sessions count too.',
    },
  ],
  insights: [
    {
      selector: '[data-tour="health-tabs"]',
      activate: '[data-tour-tab="insights-health"]',
      title: 'Health sections',
      text: 'Overview for today\u2019s readiness and metrics, Weight for trends, Nutrition for your food log, and Progress for private check-ins with photos.',
    },
    {
      selector: '[data-tour="readiness"]',
      activate: ['[data-tour-tab="insights-health"]', '[data-tour-tab="overview"]'],
      title: 'Readiness',
      text: 'Your daily check-in becomes a 0\u2013100 readiness score, with a short explanation and a trend. Use it to decide whether to push hard or take it easier.',
    },
    {
      selector: '[data-tour="metrics"]',
      activate: ['[data-tour-tab="insights-health"]', '[data-tour-tab="overview"]'],
      title: 'Today\u2019s metrics',
      text: 'Steps, sleep, heart rate and more. Tap any card to log manually — values synced from your health app are marked.',
    },
    {
      selector: '[data-tour="sync-card"]',
      activate: ['[data-tour-tab="insights-health"]', '[data-tour-tab="overview"]'],
      title: 'It just syncs',
      text: 'Connect Apple Health or Health Connect here. Permitted metrics refresh when you open the app.',
    },
    {
      selector: '[data-tour="nutrition-tab"]',
      activate: ['[data-tour-tab="insights-health"]', '[data-tour-tab="nutrition"]'],
      title: 'Nutrition',
      text: 'Log meals and see calories/macros here. The daily check-in also feeds what Uttar AI suggests.',
    },
    {
      selector: '[data-tour="progress-tab"]',
      activate: ['[data-tour-tab="insights-health"]', '[data-tour-tab="progress"]'],
      title: 'Progress check-ins',
      text: 'Private photos, measurements and notes — only you can see them. Great for tracking real change over time.',
    },
    {
      selector: '[data-tour="stats-overview"]',
      activate: '[data-tour-tab="insights-stats"]',
      title: 'Stats',
      text: 'Your streak, workouts, minutes and trends live here. Switch ranges to see how you’re doing over time.',
    },
    {
      selector: '[data-tour="stats-activity"]',
      activate: '[data-tour-tab="insights-stats"]',
      title: 'Activity chart',
      text: 'This chart shows when you trained. Consistency matters more than perfect days.',
    },
  ],
  ranks: [
    {
      selector: '[data-tour="rank-tabs"]',
      title: 'Three leaderboards',
      text: 'Friends for your circle, Groups for private challenges, and Global for the weekly league. Everything here is opt-in.',
    },
    {
      selector: '[data-tour="how-xp"]',
      title: 'How XP works',
      text: 'Workouts, synced steps, daily habits (+15 XP), weekly challenges (+25 XP) and group consistency challenges (+50 XP) earn XP. Manual entries never earn any.',
    },
  ],
  profile: [
    {
      selector: '[data-tour="leaderboard-card"]',
      title: 'Leaderboard switch',
      text: 'Off by default. Turning it on adds the Rank tab — you only become visible after picking a handle in Rank.',
    },
    {
      selector: '[data-tour="focus-link"]',
      title: 'Focus Mode',
      text: 'Camera-counted reps that can lock distracting apps while you train. Emergency calling is never blocked.',
    },
  ],
};

/** Tour steps for a route, or null when the page has no anchored tour. */
export function tourStepsForPathname(pathname = '') {
  if (pathname.startsWith('/workouts')) return PAGE_TOUR_STEPS.workouts;
  if (pathname.startsWith('/insights') || pathname.startsWith('/health')) return PAGE_TOUR_STEPS.insights;
  if (pathname.startsWith('/ranks')) return PAGE_TOUR_STEPS.ranks;
  if (pathname.startsWith('/profile')) return PAGE_TOUR_STEPS.profile;
  if (pathname === '/' || pathname.startsWith('/home')) return HOME_TOUR_STEPS;
  return null;
}

function findVisible(selector) {
  const nodes = document.querySelectorAll(selector);
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return { el: node, rect };
  }
  return null;
}

/** The flying-mascot + bubble + spotlight engine. Renders while mounted. */
const MAX_ACTIVATE_TRIES = 60;

function activateSelectors(step) {
  if (Array.isArray(step?.activate)) return step.activate;
  return step?.activate ? [step.activate] : [];
}

function rectsEqual(a, b) {
  if (!a || !b) return false;
  return (
    Math.abs(a.left - b.left) < 1 &&
    Math.abs(a.top - b.top) < 1 &&
    Math.abs(a.width - b.width) < 1 &&
    Math.abs(a.height - b.height) < 1
  );
}

export function PageTour({ steps, onClose, onStepChange }) {
  const reduceMotion = useReducedMotion();
  const location = useLocation();
  const navigate = useNavigate();
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState(null);
  // While the check-in sheet is open, the tour steps aside instead of covering
  // it. The sheet carries Uttar AI's own explanation, then this resumes at the
  // next stop when the person taps Done or Skip.
  const [pausedForCheckin, setPausedForCheckin] = useState(
    () => typeof document !== 'undefined' && document.body.dataset.checkinOpen === 'true',
  );
  const [pausedForOverlay, setPausedForOverlay] = useState(false);
  // Button label + dots both come from what is actually reachable, so we never
  // show "Start exploring" while two dots still promise more stops.
  const [hasNext, setHasNext] = useState(false);
  const [dotState, setDotState] = useState(() => steps.map(() => true));
  const scrolledForStep = useRef(new Set());
  const attemptsForStep = useRef(new Map());
  const clickedForStep = useRef(new Map());
  const failedSteps = useRef(new Set());
  const lastShownIndex = useRef(-1);
  const notFoundSince = useRef(new Map());
  const rectRef = useRef(null);

  const isCandidate = useCallback((i) => {
    const step = steps[i];
    if (!step || failedSteps.current.has(i)) return false;
    // Cross-page stops are always reachable: measure() navigates to
    // step.path first, then looks for the anchor there. Without this,
    // a path-only stop (no activators) reads as "no next step".
    if (step.path) return true;
    if (findVisible(step.selector)) return true;
    return activateSelectors(step).length > 0;
  }, [steps]);

  const nextCandidate = useCallback((from) => {
    for (let i = from; i < steps.length; i += 1) if (isCandidate(i)) return i;
    return -1;
  }, [isCandidate, steps.length]);

  const prevCandidate = useCallback((from) => {
    for (let i = from; i >= 0; i -= 1) if (isCandidate(i)) return i;
    return -1;
  }, [isCandidate]);

  useEffect(() => {
    onStepChange?.(stepIndex, steps[stepIndex] || null);
  }, [stepIndex, steps, onStepChange]);

  const syncDots = useCallback((current) => {
    const next = steps.map((_, i) => i === current || isCandidate(i));
    setDotState((prev) => (
      prev.length === next.length && prev.every((value, i) => value === next[i]) ? prev : next
    ));
  }, [isCandidate, steps]);

  useEffect(() => {
    const onOpened = () => setPausedForCheckin(true);
    const onDone = () => {
      setPausedForCheckin(false);
      setStepIndex((current) => {
        if (!steps[current]?.waitsForCheckin) return current;
        const next = nextCandidate(current + 1);
        return next === -1 ? current : next;
      });
    };
    window.addEventListener('xfit-checkin-opened', onOpened);
    window.addEventListener('xfit-checkin-done', onDone);
    return () => {
      window.removeEventListener('xfit-checkin-opened', onOpened);
      window.removeEventListener('xfit-checkin-done', onDone);
    };
  }, [steps, nextCandidate]);

  // Pause the tour while another modal/sheet/drawer is open so it doesn't
  // fight with or sit behind the user's current task.
  const host = useRef(null);
  const blocked = useCallback(() => {
    const step = steps[stepIndex];
    const leaving = step?.path && step.path !== host.current?.path;
    return tourBlocked(document, step?.selector, leaving ? host.current?.el : null);
  }, [steps, stepIndex]);

  useEffect(() => {
    let raf = 0;
    const sync = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const paused = blocked();
        if (paused) notFoundSince.current.delete(stepIndex);
        setPausedForOverlay((prev) => (prev === paused ? prev : paused));
      });
    };
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state', 'style', 'class', 'aria-modal', 'open', 'data-checkin-open'] });
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      obs.disconnect();
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [blocked, stepIndex]);

  const measure = useCallback(() => {
    const step = steps[stepIndex];
    if (!step) return;
    if (failedSteps.current.has(stepIndex) || pausedForCheckin || blocked()) return;

    // Cross-page stops (step.path): navigate first; the 300ms poll
    // re-measures and spotlights the anchor once the page renders it.
    // Query-less paths compare by pathname only — otherwise activator
    // clicks that set search params (e.g. ?tab=nutrition) look like a
    // mismatch and the navigation below strips them right back off.
    if (step.path) {
      const here = step.path.includes('?') ? `${location.pathname}${location.search}` : location.pathname;
      if (here !== step.path) {
        navigate(step.path, { replace: true });
        return;
      }
    }

    setHasNext(nextCandidate(stepIndex + 1) !== -1);
    syncDots(stepIndex);

    const found = findVisible(step.selector);
    if (found) {
      host.current = { path: step.path, el: found.el.closest('[role="dialog"], [data-vaul-drawer]') };
      notFoundSince.current.delete(stepIndex);
      attemptsForStep.current.delete(stepIndex);
      clickedForStep.current.delete(stepIndex);
      lastShownIndex.current = stepIndex;
      // Bring an off-screen anchor into view once per step; the poll below
      // re-measures as the smooth scroll lands.
      if (!scrolledForStep.current.has(stepIndex)) {
        scrolledForStep.current.add(stepIndex);
        const r = found.rect;
        if (r.top < 0 || r.bottom > window.innerHeight) {
          found.el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
        }
      }
      // Only re-render when the anchor actually moved; otherwise the 300ms
      // poll would repaint the whole bubble forever.
      if (!rectsEqual(rectRef.current, found.rect) || !rect) {
        rectRef.current = found.rect;
        setRect(found.rect);
      }
      return;
    }

    // Already spotlighting this stop: if the anchor temporarily vanishes
    // (tab-switch remount, dialog opening), keep the last rect instead of
    // re-clicking activators (which can toggle dialogs) or skipping ahead.
    if (lastShownIndex.current === stepIndex) return;

    // The anchor may live inside a hidden tab/section. Click its activator
    // while the UI switches, but never toggle something already active.
    const activates = activateSelectors(step);
    const attempts = attemptsForStep.current.get(stepIndex) || 0;
    if (activates.length > 0 && attempts < MAX_ACTIVATE_TRIES) {
      let clickedAny = false;
      const clickedSet = clickedForStep.current.get(stepIndex) || new Set();
      for (const sel of activates) {
        const el = findVisible(sel)?.el || document.querySelector(sel);
        if (!el) continue;
        const style = window.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const visible = style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0;
        if (!visible) continue;
        const expanded = el.getAttribute('aria-expanded');
        const selected = el.getAttribute('aria-selected');
        // Already active/open — don't toggle it closed.
        if (expanded === 'true' || selected === 'true') continue;
        // Click each activator at most once per step attempt: plain
        // buttons (e.g. "Log Food" opening a dialog) have no aria state,
        // so re-clicking every poll would toggle their dialog open/shut.
        // Stateful tab/toggle activators are exempt — their aria guard
        // above already prevents toggling, and they may need a re-click
        // if an earlier state change was undone.
        const isStateful = el.hasAttribute('aria-selected') || el.hasAttribute('aria-expanded');
        if (!isStateful && clickedSet.has(sel)) continue;
        try { el.click(); clickedAny = true; clickedSet.add(sel); } catch { /* ignore */ }
      }
      if (clickedAny) clickedForStep.current.set(stepIndex, clickedSet);
      // Only count attempts that actually clicked something. Polls firing
      // while the destination chunk/tab is still mounting (or rapid scroll
      // events during navigation) must not burn the budget and fail steps
      // that would have appeared moments later.
      if (clickedAny) attemptsForStep.current.set(stepIndex, attempts + 1);
      return;
    }

    // Grace period before declaring this stop missing: cross-page stops
    // and lazy chunks need time to mount their anchor after navigation.
    // (Activate-less stops previously failed on the very first poll.)
    const nowTs = Date.now();
    if (!notFoundSince.current.has(stepIndex)) {
      notFoundSince.current.set(stepIndex, nowTs);
      return;
    }
    if (nowTs - notFoundSince.current.get(stepIndex) < 4000) return;

    // If we can't show this stop, move forward to the next real one. If there
    // is no next real stop, keep the last shown stop visible (don't close).
    failedSteps.current.add(stepIndex);
    const nextI = nextCandidate(stepIndex + 1);
    if (nextI !== -1) { setStepIndex(nextI); return; }
    const prevShown = lastShownIndex.current;
    if (prevShown >= 0 && prevShown !== stepIndex) {
      setStepIndex(prevShown);
      return;
    }
    // Already on last shown step, or nothing was ever shown.
    if (prevShown >= 0) return;
    onClose();
  }, [blocked, pausedForCheckin, stepIndex, steps, onClose, reduceMotion, nextCandidate, syncDots, rect, location.pathname, location.search, navigate]);

  useEffect(() => {
    const raf = window.requestAnimationFrame(measure);
    let poll = 0;
    const onChange = () => measure();
    const startPoll = () => {
      if (poll || document.hidden) return;
      poll = window.setInterval(measure, 800);
    };
    const stopPoll = () => {
      if (!poll) return;
      window.clearInterval(poll);
      poll = 0;
    };
    const onVisibility = () => {
      if (document.hidden) stopPoll();
      else { measure(); startPoll(); }
    };
    window.addEventListener('resize', onChange);
    window.addEventListener('scroll', onChange, { capture: true, passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    startPoll();
    return () => {
      window.cancelAnimationFrame(raf);
      stopPoll();
      window.removeEventListener('resize', onChange);
      window.removeEventListener('scroll', onChange, { capture: true });
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [measure]);

  if (!rect) return null;
  if (pausedForCheckin || pausedForOverlay) return null;
  const step = steps[stepIndex];
  if (!step) return null;

  // Declared cross-page stops ahead count as "there is a next step" even
  // when they are not candidates from this page yet (their anchors live
  // on the destination page) — otherwise the button flips to the final
  // label one stop early and the remaining stops become unreachable.
  const last = !hasNext && !steps.slice(stepIndex + 1).some((s) => s.path);
  const next = () => {
    if (last) { onClose(); return; }
    const i = nextCandidate(stepIndex + 1);
    if (i === -1) {
      // Candidates are evaluated against the CURRENT page, so cross-page
      // stops look unreachable until their page is active. Trust the
      // declared step order and advance anyway; measure() will navigate
      // (step.path) and skip truly missing anchors on its own.
      if (stepIndex + 1 < steps.length) { setStepIndex(stepIndex + 1); return; }
      setHasNext(false);
      return;
    }
    setStepIndex(i);
  };
  const back = () => {
    const i = prevCandidate(stepIndex - 1);
    if (i === -1) {
      if (stepIndex - 1 >= 0) setStepIndex(stepIndex - 1);
      return;
    }
    setStepIndex(i);
  };

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const bubbleWidth = Math.min(300, vw - 24);
  const left = Math.min(Math.max(12, rect.left), Math.max(12, vw - bubbleWidth - 12));
  const placeBelow = rect.bottom + 210 < vh;
  const top = placeBelow ? rect.bottom + 14 : Math.max(12, rect.top - 196);

  const spring = reduceMotion
    ? { duration: 0 }
    : { type: 'spring', stiffness: 260, damping: 28 };

  return createPortal(
    <div className="fixed inset-0 z-[110] pointer-events-none" aria-live="polite">
      {/* Spotlight cut-out around the current feature */}
      <motion.div
        aria-hidden="true"
        className="absolute rounded-[20px] border-2 border-primary"
        style={{ boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)' }}
        initial={false}
        animate={{
          left: rect.left - 6,
          top: rect.top - 6,
          width: rect.width + 12,
          height: rect.height + 12,
        }}
        transition={spring}
      />
      {/* The coach + speech bubble, flying between stops */}
      <motion.div
        className="absolute w-[300px] max-w-[calc(100vw-24px)] pointer-events-auto"
        initial={false}
        animate={{ left, top }}
        transition={spring}
        role="dialog"
        aria-label={`Tour: ${step.title}`}
      >
        <div className="flex items-end gap-2 pl-1">
          <motion.span
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full primary-gradient text-primary-foreground shadow-lg"
            animate={reduceMotion ? undefined : { y: [0, -4, 0] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            <Sparkles className="h-5 w-5" />
          </motion.span>
          <span className="pb-1 text-xs font-bold text-white drop-shadow">Uttar AI</span>
        </div>
        <div className="mt-1.5 rounded-2xl glass p-3.5 shadow-2xl" style={{ width: bubbleWidth }}>
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-bold">{step.title}</h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Skip tour"
              className="-mr-1 -mt-1 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary/70"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{step.text}</p>
          <div className="mt-3 flex items-center justify-between">
            <div className="flex gap-1" aria-hidden="true">
              {steps.map((s, i) => (
                dotState[i] ? (
                  <span
                    key={s.selector}
                    className={`h-1.5 rounded-full transition-all ${i === stepIndex ? 'w-4 bg-primary' : 'w-1.5 bg-border'}`}
                  />
                ) : null
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              {stepIndex > 0 && (
                <button
                  type="button"
                  onClick={back}
                  className="inline-flex min-h-[36px] items-center gap-0.5 rounded-xl px-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-secondary/70"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Back
                </button>
              )}
              <button
                type="button"
                onClick={next}
                className="inline-flex min-h-[36px] items-center gap-0.5 rounded-xl primary-gradient px-3 text-xs font-semibold text-primary-foreground transition-transform active:scale-95"
              >
                {last ? (step.doneLabel || 'Start exploring') : 'Next'} <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}

/** Always-mounted tour host (App root). AppLayout can be absent on direct
 * /profile loads (no background route), which previously left tours
 * launched from the Profile sheet with no listener and no renderer. */
export function TourHost() {
  const navigate = useNavigate();
  const [steps, setSteps] = useState(null);
  const returnPaywallAtRef = useRef(0);
  const currentTourStepRef = useRef(null);

  useEffect(() => {
    const onShowTour = (event) => {
      const next = event.detail?.steps;
      if (event.detail?.returnToPaywall) returnPaywallAtRef.current = Date.now();
      if (Array.isArray(next) && next.length) setSteps(next);
    };
    const onRequestCurrent = () => {
      if (currentTourStepRef.current) {
        window.dispatchEvent(new CustomEvent('xfit:tour-step', { detail: currentTourStepRef.current }));
      }
    };
    window.addEventListener('xfit:show-tour', onShowTour);
    window.addEventListener('xfit:tour-request-current', onRequestCurrent);
    return () => {
      window.removeEventListener('xfit:show-tour', onShowTour);
      window.removeEventListener('xfit:tour-request-current', onRequestCurrent);
    };
  }, []);

  const handleStepChange = useCallback((index, step) => {
    currentTourStepRef.current = { index, selector: step?.selector || null };
    window.dispatchEvent(new CustomEvent('xfit:tour-step', { detail: currentTourStepRef.current }));
  }, []);

  const close = useCallback(() => {
    setSteps(null);
    currentTourStepRef.current = null;
    window.dispatchEvent(new CustomEvent('xfit:tour-step', { detail: { index: -1, selector: null } }));
    const at = returnPaywallAtRef.current;
    returnPaywallAtRef.current = 0;
    if (at && Date.now() - at < 10 * 60 * 1000) {
      navigate('/profile');
      window.setTimeout(() => window.dispatchEvent(new CustomEvent('xfit:reopen-paywall')), 650);
    }
  }, [navigate]);

  if (!steps) return null;
  return <PageTour steps={steps} onClose={close} onStepChange={handleStepChange} />;
}

/** First-run Home tour: arms shortly after mount, once per device. */
export default function GuidedTour({ userId, onClose }) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (isTourDone()) return undefined;
    const timer = window.setTimeout(() => setArmed(true), 1400);
    return () => window.clearTimeout(timer);
  }, []);

  const close = useCallback(() => {
    markTourDone();
    // Finishing (or skipping) the show-around counts as real exploration:
    // notification/health prompts are queued for after the tour, never before.
    noteActivityCompleted(userId, 'tour');
    setArmed(false);
    onClose?.();
  }, [onClose, userId]);

  if (!armed) return null;
  return <PageTour steps={HOME_TOUR_STEPS} onClose={close} />;
}
