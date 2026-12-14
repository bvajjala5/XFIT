import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';

/**
 * First-run guided tour: the Uttar AI emblem "flies" from point to point on
 * the Home screen, spotlighting one feature at a time with a short speech
 * bubble. Runs once (localStorage flag), skippable at any step, and steps
 * whose anchors are missing/hidden (e.g. Rank before opting in, desktop
 * sidebar layout) are passed over automatically.
 */
const TOUR_DONE_KEY = 'xfit_guided_tour_v1';

const STEPS = [
  {
    selector: '[data-tour="checkin"]',
    title: "Hi, I'm Uttar",
    text: 'Start your day with the daily check-in — 20 seconds on sleep, energy and soreness. I use it to shape today\u2019s workout.',
  },
  {
    selector: '[data-tour="coach"]',
    title: 'Today\u2019s focus',
    text: 'One clear next step every day: what to train, how to fuel, and one small habit. No decisions needed.',
  },
  {
    selector: '[data-tour="start"]',
    title: 'Just start',
    text: 'Tap a session and go. Short sessions count too — showing up is the metric that matters.',
  },
  {
    selector: '[data-tour-nav="/insights"]',
    title: 'Insights',
    text: 'Health metrics, nutrition, and your private progress check-ins with photos. On Android, Health Connect syncs automatically.',
  },
  {
    selector: '[data-tour-nav="ai"]',
    title: 'That\u2019s me',
    text: 'Tap any time for a workout, a weekly plan, or to ask where anything lives. I\u2019ll take it from here — enjoy!',
  },
];

function findVisible(selector) {
  const nodes = document.querySelectorAll(selector);
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return { el: node, rect };
  }
  return null;
}

export default function GuidedTour() {
  const reduceMotion = useReducedMotion();
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const scrolledForStep = useRef(new Set());

  const finish = useCallback(() => {
    try { localStorage.setItem(TOUR_DONE_KEY, '1'); } catch { /* private mode */ }
    setActive(false);
  }, []);

  // Arm shortly after mount; Home only renders us once its own popups are done.
  useEffect(() => {
    let done = false;
    try { done = localStorage.getItem(TOUR_DONE_KEY) === '1'; } catch { /* ignore */ }
    if (done) return undefined;
    const timer = window.setTimeout(() => setActive(true), 1400);
    return () => window.clearTimeout(timer);
  }, []);

  const measure = useCallback(() => {
    const step = STEPS[stepIndex];
    if (!step) return;
    const found = findVisible(step.selector);
    if (!found) {
      // Anchor missing (hidden tab, filtered layout) — move on.
      if (stepIndex + 1 >= STEPS.length) finish();
      else setStepIndex((i) => i + 1);
      return;
    }
    // Bring an off-screen anchor into view once per step; the poll below
    // re-measures as the smooth scroll lands.
    if (!scrolledForStep.current.has(stepIndex)) {
      scrolledForStep.current.add(stepIndex);
      const { rect: r } = found;
      if (r.top < 0 || r.bottom > window.innerHeight) {
        found.el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
        return;
      }
    }
    setRect(found.rect);
  }, [stepIndex, finish, reduceMotion]);

  useEffect(() => {
    if (!active) return undefined;
    // Measure after paint (and keep tracking on scroll/resize) rather than
    // synchronously in the effect body.
    const raf = window.requestAnimationFrame(measure);
    const onChange = () => measure();
    window.addEventListener('resize', onChange);
    window.addEventListener('scroll', onChange, { capture: true, passive: true });
    const poll = window.setInterval(measure, 600);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onChange);
      window.removeEventListener('scroll', onChange, { capture: true });
      window.clearInterval(poll);
    };
  }, [active, measure]);

  if (!active || !rect) return null;
  const step = STEPS[stepIndex];
  if (!step) return null;

  const last = stepIndex >= STEPS.length - 1;
  const next = () => { if (last) finish(); else setStepIndex((i) => i + 1); };
  const back = () => setStepIndex((i) => Math.max(0, i - 1));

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
    <div className="fixed inset-0 z-[70] pointer-events-none" aria-live="polite">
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
              onClick={finish}
              aria-label="Skip tour"
              className="-mr-1 -mt-1 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary/70"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{step.text}</p>
          <div className="mt-3 flex items-center justify-between">
            <div className="flex gap-1" aria-hidden="true">
              {STEPS.map((s, i) => (
                <span
                  key={s.selector}
                  className={`h-1.5 rounded-full transition-all ${i === stepIndex ? 'w-4 bg-primary' : 'w-1.5 bg-border'}`}
                />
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
                {last ? 'Start exploring' : 'Next'} <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
