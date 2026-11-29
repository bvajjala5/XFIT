/* eslint-disable jsx-a11y/no-noninteractive-tabindex */
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { PhoneFrame, PREVIEW_SCREENS } from '@/components/landing/AppMocks';

// The original landing-page screen previews, reused on both public pages.
// They drift on their own and pause while someone swipes or drags them.

function PreviewCard({ screen, compact }) {
  return (
    <div className={`shrink-0 ${compact ? 'w-[250px] sm:w-[290px]' : 'w-[280px] sm:w-[300px]'}`}>
      <PhoneFrame compact={compact} shadow={false} label={`${screen.label} screen preview`} active={screen.active}>
        <screen.Component />
      </PhoneFrame>
      <div className="mx-auto mt-3 max-w-[280px] text-center">
        <p className="text-sm font-semibold">{screen.label}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{screen.caption}</p>
      </div>
    </div>
  );
}

export default function AppShowreel({ compact = false }) {
  const scrollRef = useRef(null);
  const pausedRef = useRef(false);
  const holdRef = useRef(null);
  const pressRef = useRef({ x: 0 });
  const dragRef = useRef({ active: false, startX: 0, startLeft: 0 });
  const inViewRef = useRef(true);
  const pageVisibleRef = useRef(true);
  const reduceMotion = useReducedMotion();

  // A quick tap or swipe keeps the drift going. Only holding in place pauses it.
  const startHold = () => {
    window.clearTimeout(holdRef.current);
    holdRef.current = window.setTimeout(() => { pausedRef.current = true; }, 450);
  };
  const endHold = () => {
    window.clearTimeout(holdRef.current);
    holdRef.current = null;
    pausedRef.current = false;
  };

  useEffect(() => () => window.clearTimeout(holdRef.current), []);

  // Don't burn frames while the reel is scrolled away or the tab is hidden.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => { inViewRef.current = entry.isIntersecting; },
      { threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const sync = () => { pageVisibleRef.current = !document.hidden; };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  // Drift through the previews on a real scroll container so a swipe can take
  // over at any point. The duplicate set makes the loop seamless.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || reduceMotion) return undefined;
    let frame;
    let last = performance.now();
    const step = (now) => {
      const delta = Math.min(64, now - last);
      last = now;
      if (inViewRef.current && pageVisibleRef.current && !pausedRef.current && !dragRef.current.active) {
        const loopWidth = el.firstElementChild?.offsetWidth || 0;
        el.scrollLeft += delta * 0.045;
        if (loopWidth && el.scrollLeft >= loopWidth - 1) el.scrollLeft -= loopWidth;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [reduceMotion]);

  const onPointerDown = (event) => {
    pressRef.current = { x: event.clientX };
    startHold();
    if (event.pointerType !== 'mouse' || !scrollRef.current) return;
    dragRef.current = { active: true, startX: event.clientX, startLeft: scrollRef.current.scrollLeft };
    try { scrollRef.current.setPointerCapture?.(event.pointerId); } catch { /* capture is best-effort */ }
  };

  const onPointerMove = (event) => {
    if (Math.abs(event.clientX - pressRef.current.x) > 6) window.clearTimeout(holdRef.current);
    if (!dragRef.current.active || !scrollRef.current) return;
    scrollRef.current.scrollLeft = dragRef.current.startLeft - (event.clientX - dragRef.current.startX);
  };

  const onPointerUp = (event) => {
    endHold();
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    try { scrollRef.current?.releasePointerCapture?.(event.pointerId); } catch { /* already released */ }
  };

  return (
    <div className="relative mx-auto w-full max-w-5xl overflow-hidden px-1">
      {/* Custom horizontal scroll surface: native touch scrolling plus mouse drag. */}
      <div
        ref={scrollRef}
        role="region"
        aria-label="Preview of Uttar Fitness screens. It keeps moving; scroll or swipe to explore, and press and hold to pause."
        tabIndex={0}
        className="app-showreel-scroll flex cursor-grab touch-pan-x overflow-x-auto active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={endHold}
      >
        {[0, 1].map((copy) => (
          <div
            key={copy}
            className={`flex shrink-0 gap-3 pr-3 sm:gap-4 sm:pr-4 ${compact ? 'gap-2 pr-2 sm:gap-3 sm:pr-3' : ''}`}
            aria-hidden={copy === 1 ? true : undefined}
          >
            {PREVIEW_SCREENS.map((screen) => (
              <PreviewCard key={`${copy}-${screen.key}`} screen={screen} compact={compact} />
            ))}
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-background to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent" />
    </div>
  );
}
