/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */
import { useCallback, useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  BarChart3, CalendarDays, Check, Clock, Dumbbell, Flame, Footprints,
  Home, Mic, Minus, Play, Plus, Sparkles, User,
} from 'lucide-react';

// A compact, silent showreel for the public pages. Every screen is drawn with
// local markup: no video file, no network fetch, no health data, no writes.
// It drifts on its own and pauses while someone swipes or drags it.

const NAV_ITEMS = [
  { key: 'home', label: 'Home', icon: Home },
  { key: 'workouts', label: 'Workouts', icon: Dumbbell },
  { key: 'insights', label: 'Insights', icon: BarChart3 },
  { key: 'profile', label: 'Profile', icon: User },
];

function MiniNav({ active }) {
  return (
    <div className="mt-auto flex shrink-0 items-center justify-around rounded-xl bg-neutral-100 px-1.5 py-1.5">
      {NAV_ITEMS.map(({ key, label, icon: Icon }) => (
        <div key={key} className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg py-1 ${active === key ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-400'}`}>
          <Icon className="h-3.5 w-3.5" strokeWidth={2} />
          <span className="text-[6px] font-bold leading-none">{label}</span>
        </div>
      ))}
    </div>
  );
}

function SceneShell({ tag, active, children }) {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-[1.35rem] border border-neutral-200 bg-white px-3 pb-2 pt-2 text-neutral-900">
      <div className="mb-1.5 flex shrink-0 items-center justify-between text-[7px] font-semibold text-neutral-400">
        <span>9:41</span>
        <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[6px] font-black uppercase tracking-wider text-neutral-500">{tag}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
      {active && <MiniNav active={active} />}
    </div>
  );
}

const Stat = ({ label, value }) => (
  <div className="rounded-lg border border-neutral-200 px-1.5 py-1.5">
    <p className="text-sm font-black leading-none tabular-nums">{value}</p>
    <p className="mt-0.5 text-[6px] text-neutral-400">{label}</p>
  </div>
);

function HomeScene() {
  return (
    <SceneShell tag="Home" active="home">
      <p className="text-[8px] text-neutral-400">Good morning</p>
      <p className="text-lg font-black leading-tight">Bhanu</p>
      <div className="mt-2 rounded-xl border border-neutral-200 p-2">
        <p className="text-[9px] font-bold">Today</p>
        <p className="mt-0.5 text-[7px] text-neutral-500">Recovery/Core · 30 min</p>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-900 text-white"><Play className="h-2.5 w-2.5" fill="currentColor" /></span>
          <span className="text-[7px] font-semibold">Start today’s session</span>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1">
        <Stat label="Workouts" value="3" />
        <Stat label="Minutes" value="10" />
        <Stat label="Calories" value="549" />
      </div>
      <div className="mt-2 flex gap-1">
        {['Plan', 'Ask AI', 'Run'].map((label) => (
          <span key={label} className="flex-1 rounded-lg border border-neutral-200 py-1 text-center text-[7px] font-semibold text-neutral-600">{label}</span>
        ))}
      </div>
    </SceneShell>
  );
}

function WorkoutsScene() {
  const list = [
    ['Core Crusher', 'Strength · 5 min'],
    ['Athletic HIIT', 'HIIT · 30 min'],
    ['Mobility Reset', 'Recovery · 20 min'],
    ['Upper Body Blast', 'Strength · 35 min'],
  ];
  return (
    <SceneShell tag="Workouts" active="workouts">
      <p className="text-base font-black leading-tight">Workouts</p>
      <p className="mt-0.5 text-[7px] text-neutral-400">Pick a session and start when you’re ready</p>
      <div className="mt-2 space-y-1.5">
        {list.map(([name, meta], i) => (
          <div key={name} className={`flex items-center gap-2 rounded-xl border p-2 ${i === 0 ? 'border-neutral-300 bg-neutral-50' : 'border-neutral-200'}`}>
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${i === 0 ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-500'}`}><Play className="h-2.5 w-2.5" fill="currentColor" /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[8px] font-bold">{name}</span>
              <span className="block text-[6px] text-neutral-400">{meta}</span>
            </span>
          </div>
        ))}
      </div>
    </SceneShell>
  );
}

function InsightsScene() {
  const bars = [
    ['Mon', 38], ['Tue', 72], ['Wed', 50], ['Thu', 86], ['Fri', 62], ['Sat', 95],
  ];
  return (
    <SceneShell tag="Insights" active="insights">
      <p className="text-base font-black leading-tight">Insights</p>
      <div className="mt-2 grid grid-cols-3 gap-1">
        <Stat label="Workouts" value="3" />
        <Stat label="Minutes" value="10" />
        <Stat label="Calories" value="549" />
      </div>
      <div className="mt-2 rounded-xl border border-neutral-200 p-2">
        <p className="text-[8px] font-bold">Last 7 days</p>
        <div className="mt-2 flex h-16 items-end gap-1.5">
          {bars.map(([day, height]) => (
            <div key={day} className="flex flex-1 flex-col items-center gap-1">
              <span className="w-full rounded-t bg-neutral-900" style={{ height: `${height}%` }} />
              <span className="text-[6px] text-neutral-400">{day}</span>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-2 rounded-lg bg-neutral-100 px-2 py-1.5 text-[7px] text-neutral-600">Your plan is on track</p>
    </SceneShell>
  );
}

function ProfileScene() {
  return (
    <SceneShell tag="Profile" active="profile">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-neutral-900 text-[10px] font-black text-white">B</span>
        <span>
          <span className="block text-[9px] font-bold">Bhanu</span>
          <span className="block text-[6px] text-neutral-400">Personal bests · 4 this month</span>
        </span>
      </div>
      <div className="mt-2 rounded-xl border border-neutral-200 p-2">
        <p className="text-[8px] font-bold">Customization</p>
        <div className="mt-1.5 space-y-1 text-[7px] text-neutral-600">
          <div className="flex justify-between rounded-lg bg-neutral-100 px-2 py-1"><span>Theme</span><span className="font-bold">Auto mode</span></div>
          <div className="flex justify-between rounded-lg bg-neutral-100 px-2 py-1"><span>Accent</span><span className="font-bold">Neutral ink</span></div>
        </div>
      </div>
      <div className="mt-2 rounded-xl border border-neutral-200 p-2">
        <p className="text-[8px] font-bold">Data tools</p>
        <p className="mt-1 text-[7px] text-neutral-500">Export or import your own data, only from Profile.</p>
      </div>
    </SceneShell>
  );
}

function WorkoutScene() {
  return (
    <SceneShell tag="Workout">
      <div className="flex items-center justify-between text-[7px] font-semibold text-neutral-400">
        <span>Set 1 of 2</span><span>1 / 5 exercises</span>
      </div>
      <p className="mt-2 text-center text-sm font-black">Plank</p>
      <div className="mt-3 rounded-2xl border border-neutral-200 py-4 text-center">
        <p className="text-[7px] font-black uppercase tracking-widest text-neutral-400">Seconds left</p>
        <p className="mt-1 text-4xl font-black leading-none tabular-nums">0:45</p>
        <p className="mt-1 text-[7px] text-neutral-400">/ 1:00</p>
      </div>
      <div className="mt-3 flex items-center gap-1.5">
        <span className="flex h-7 w-8 items-center justify-center rounded-lg border border-neutral-200"><Minus className="h-3 w-3" /></span>
        <span className="flex h-7 flex-1 items-center justify-center gap-1 rounded-lg bg-neutral-900 text-[8px] font-bold text-white"><Play className="h-2.5 w-2.5" fill="currentColor" /> Next exercise</span>
        <span className="flex h-7 w-8 items-center justify-center rounded-lg border border-neutral-200"><Plus className="h-3 w-3" /></span>
      </div>
      <div className="mt-2 flex items-center justify-center gap-1 rounded-full bg-neutral-100 py-1 text-[7px] font-semibold text-neutral-500"><Mic className="h-2.5 w-2.5" /> Say the next rep</div>
      <p className="mt-2 text-center text-[7px] text-neutral-400">Voice counting · plus/minus always works</p>
    </SceneShell>
  );
}

function NutritionScene() {
  return (
    <SceneShell tag="Nutrition">
      <p className="text-base font-black leading-tight">Food log</p>
      <p className="mt-0.5 text-[7px] text-neutral-400">Breakfast · today</p>
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-neutral-200 p-2">
        <span className="text-2xl leading-none">🍎</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[9px] font-bold">Apple</span>
          <span className="block text-[7px] text-neutral-400">1 medium · 95 cal</span>
        </span>
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Check className="h-3 w-3" /></span>
      </div>
      <div className="mt-2 rounded-xl bg-neutral-900 p-2 text-center text-[8px] font-bold text-white">Add to Log</div>
      <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2 py-1.5 text-[7px] text-neutral-600"><Flame className="h-3 w-3" /> 620 of 2,000 calories</div>
      <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2 py-1.5 text-[7px] text-neutral-600"><Clock className="h-3 w-3" /> Logged in seconds</div>
    </SceneShell>
  );
}

function AIScene() {
  return (
    <SceneShell tag="Uttar AI">
      <div className="flex items-center gap-1.5">
        <span className="flex h-5 w-5 items-center justify-center rounded-lg bg-neutral-900 text-white"><Sparkles className="h-3 w-3" /></span>
        <span className="text-[9px] font-black">Uttar AI</span>
      </div>
      <div className="mt-3 ml-auto max-w-[88%] rounded-xl rounded-br-sm bg-neutral-900 px-2 py-1.5 text-[8px] leading-snug text-white">Plan my next session</div>
      <div className="mt-2 max-w-[92%] rounded-xl rounded-bl-sm border border-neutral-200 px-2 py-1.5 text-[8px] leading-snug text-neutral-700">
        3 workouts this week. A 20 minute core session fits your split.
      </div>
      <p className="mt-2 text-[6px] font-bold uppercase tracking-wider text-neutral-400">Next actions</p>
      <div className="mt-1 flex gap-1">
        <span className="rounded-full bg-neutral-900 px-2 py-1 text-[7px] font-bold text-white">Start workout</span>
        <span className="rounded-full border border-neutral-200 px-2 py-1 text-[7px] font-bold text-neutral-600">View plan</span>
      </div>
      <p className="mt-3 text-[7px] text-neutral-400">You review every change. Nothing writes by itself.</p>
    </SceneShell>
  );
}

function RunScene() {
  return (
    <SceneShell tag="Run">
      <div className="flex items-center gap-1.5">
        <Footprints className="h-3.5 w-3.5" />
        <span className="text-[9px] font-black">Run tracker</span>
      </div>
      <div className="mt-3 flex items-end gap-1">
        <span className="text-3xl font-black leading-none tabular-nums">2.4</span>
        <span className="pb-0.5 text-[9px] font-bold text-neutral-400">mi</span>
      </div>
      <div className="mt-1 flex gap-3 text-[7px] text-neutral-500"><span>8:12 /mi</span><span>19:40</span></div>
      <div className="relative mt-3 h-16 overflow-hidden rounded-xl border border-neutral-200 bg-neutral-50">
        <span className="absolute left-3 top-9 h-2 w-2 rounded-full bg-neutral-900" />
        <span className="absolute left-10 top-5 h-1.5 w-1.5 rounded-full bg-neutral-400" />
        <span className="absolute left-16 top-9 h-1.5 w-1.5 rounded-full bg-neutral-400" />
        <span className="absolute right-4 top-3 h-2 w-2 rounded-full bg-neutral-900" />
        <div className="absolute inset-x-5 top-9 h-px rotate-[-12deg] bg-neutral-300" />
      </div>
      <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-neutral-100 px-2 py-1.5 text-[7px] text-neutral-600"><CalendarDays className="h-3 w-3" /> Added to your weekly plan</div>
      <div className="mt-auto rounded-xl bg-neutral-900 py-2 text-center text-[8px] font-bold text-white">Finish run</div>
    </SceneShell>
  );
}

const SCENES = [
  { key: 'home', label: 'Home tab', element: <HomeScene /> },
  { key: 'workouts', label: 'Workouts tab', element: <WorkoutsScene /> },
  { key: 'insights', label: 'Insights tab', element: <InsightsScene /> },
  { key: 'profile', label: 'Profile tab', element: <ProfileScene /> },
  { key: 'workout', label: 'Guided workout player', element: <WorkoutScene /> },
  { key: 'nutrition', label: 'Logging an apple', element: <NutritionScene /> },
  { key: 'ai', label: 'Uttar AI chat', element: <AIScene /> },
  { key: 'run', label: 'Run tracking', element: <RunScene /> },
];

function SceneCard({ scene }) {
  return (
    <div className="w-[178px] shrink-0 sm:w-[208px]">
      <div className="h-[306px] rounded-[1.5rem] border border-neutral-200 bg-neutral-50 p-1.5 shadow-[0_18px_36px_-24px_rgba(0,0,0,0.45)] sm:h-[356px]">
        {scene.element}
      </div>
      <p className="mt-2 text-center text-[9px] font-semibold text-neutral-500">{scene.label}</p>
    </div>
  );
}

export default function AppShowreel() {
  const scrollRef = useRef(null);
  const pausedRef = useRef(false);
  const resumeRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, startLeft: 0 });
  const reduceMotion = useReducedMotion();

  const pause = useCallback(() => {
    pausedRef.current = true;
    window.clearTimeout(resumeRef.current);
    resumeRef.current = window.setTimeout(() => { pausedRef.current = false; }, 3500);
  }, []);

  useEffect(() => () => window.clearTimeout(resumeRef.current), []);

  // Drift through the scenes on a real scroll container so a swipe can take
  // over at any point. The duplicate set makes the loop seamless.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || reduceMotion) return undefined;
    let frame;
    let last = performance.now();
    const step = (now) => {
      const delta = Math.min(64, now - last);
      last = now;
      if (!pausedRef.current && !dragRef.current.active) {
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
    pause();
    if (event.pointerType !== 'mouse' || !scrollRef.current) return;
    dragRef.current = { active: true, startX: event.clientX, startLeft: scrollRef.current.scrollLeft };
    try { scrollRef.current.setPointerCapture?.(event.pointerId); } catch { /* capture is best-effort */ }
  };

  const onPointerMove = (event) => {
    if (!dragRef.current.active || !scrollRef.current) return;
    scrollRef.current.scrollLeft = dragRef.current.startLeft - (event.clientX - dragRef.current.startX);
  };

  const onPointerUp = (event) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    try { scrollRef.current?.releasePointerCapture?.(event.pointerId); } catch { /* already released */ }
  };

  return (
    <div className="relative mx-auto w-full max-w-5xl overflow-hidden px-1">
      {/* This is a custom horizontal scroll surface: native touch scrolling plus mouse drag. */}
      <div
        ref={scrollRef}
        role="region"
        aria-label="Preview of Uttar Fitness screens. Scroll or swipe to explore; it also moves on its own."
        tabIndex={0}
        className="app-showreel-scroll flex cursor-grab touch-pan-x overflow-x-auto active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={pause}
        onTouchStart={pause}
        onKeyDown={pause}
        onFocus={pause}
      >
        {[0, 1].map((copy) => (
          <div
            key={copy}
            className="flex shrink-0 gap-3 pr-3 sm:gap-4 sm:pr-4"
            aria-hidden={copy === 1 ? true : undefined}
          >
            {SCENES.map((scene) => <SceneCard key={`${copy}-${scene.key}`} scene={scene} />)}
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-background to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-background to-transparent" />
    </div>
  );
}
