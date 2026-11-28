import { useEffect, useMemo, useRef, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import MuscleMapModel from '@/components/workout/MuscleMapModel';
import JumpSquatDemo from '@/components/workout/JumpSquatDemo';
import { createMatcher } from '@/lib/exerciseLookup';

// Exercises with a bundled procedural vector loop. These need no image download,
// so they work offline and follow the chosen accent immediately.
const VECTOR_DEMOS = new Set(['Freehand_Jump_Squat']);

// The exercise index (~60 KB) is loaded lazily the first time a workout starts, not with the main bundle.
let matcherPromise = null;
function loadMatcher() {
  if (!matcherPromise) {
    matcherPromise = import('@/data/exerciseIndex.json')
      .then((m) => createMatcher(m.default, import.meta.env.VITE_EXERCISE_IMG_BASE || undefined))
      .catch((err) => { matcherPromise = null; throw err; });
  }
  return matcherPromise;
}

const FRAME_MS = 900;   // time each pose is held before switching
const prettyMuscle = (m) => m.replace(/\b\w/g, (c) => c.toUpperCase());

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
  );
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = (e) => setReduced(e.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

/**
 * Shows an animated demo (start pose ⇄ end pose) of the current exercise plus the muscles it works.
 * Falls back to the original body-diagram when we have no demo for the exercise or the photos can't load.
 */
export default function ExerciseDemo({ exerciseName = '', nextExerciseName = '', compact = false }) {
  const [matcher, setMatcher] = useState(null);
  const [indexFailed, setIndexFailed] = useState(false);  // the exercise list couldn't load
  const [imgFailed, setImgFailed] = useState(false);      // this exercise's photos couldn't load
  const [alt, setAlt] = useState(0);                    // which alternative (e.g. "Push-Ups or Diamond Push-Ups")
  const [frame, setFrame] = useState(0);
  const [ready, setReady] = useState(false);            // both photos downloaded
  const reduced = usePrefersReducedMotion();
  const timer = useRef(null);

  useEffect(() => { loadMatcher().then(setMatcher).catch(() => setIndexFailed(true)); }, []);

  const matches = useMemo(() => (matcher ? matcher.findAll(exerciseName) : null), [matcher, exerciseName]);
  const current = matches?.[Math.min(alt, (matches?.length || 1) - 1)] || null;
  const isVector = !!current && VECTOR_DEMOS.has(current.id);

  // New exercise → start from its first alternative and the demo tab.
  const [prevName, setPrevName] = useState(exerciseName);
  if (exerciseName !== prevName) {
    setPrevName(exerciseName);
    setAlt(0);
    setImgFailed(false);
  }

  // Download both photos before animating, so we never flash a half-loaded frame.
  const [prevCurrentId, setPrevCurrentId] = useState(current?.id);
  if (current?.id !== prevCurrentId) {
    setPrevCurrentId(current?.id);
    setReady(isVector);
    setFrame(0);
    if (isVector) setImgFailed(false);
  }
  useEffect(() => {
    if (!current || isVector) return;
    let cancelled = false;
    let loaded = 0;
    const done = () => { loaded += 1; if (loaded === 2 && !cancelled) setReady(true); };
    const fail = () => { if (!cancelled) setImgFailed(true); };
    current.frames.forEach((url) => {
      const img = new Image();
      img.onload = done; img.onerror = fail; img.src = url;
    });
    return () => { cancelled = true; };
  }, [current, isVector]);

  // Flip between the two poses. Vector demos animate themselves.
  useEffect(() => {
    clearInterval(timer.current);
    if (!ready || reduced || isVector) return;
    timer.current = setInterval(() => setFrame((f) => 1 - f), FRAME_MS);
    return () => clearInterval(timer.current);
  }, [ready, reduced, isVector, current?.id]);

  // Warm the browser cache for the next exercise so its demo appears instantly.
  useEffect(() => {
    if (!matcher || !nextExerciseName) return;
    const next = matcher.find(nextExerciseName);
    if (next && !VECTOR_DEMOS.has(next.id)) next.frames.forEach((url) => { const img = new Image(); img.src = url; });
  }, [matcher, nextExerciseName]);

  if (!exerciseName) return null;

  // No demo available (or it failed to load) → the original muscle diagram, exactly as before.
  if (indexFailed || (!isVector && imgFailed) || (matches && matches.length === 0)) {
    return <MuscleMapModel exerciseName={exerciseName} scale={compact ? 0.72 : 1} />;
  }

  // Still loading the index (or photos): reserve the space so the layout doesn't jump.
  if (!matches || !current || (!isVector && !ready)) {
    return <div className={`mx-auto rounded-2xl bg-white/5 animate-pulse ${compact ? 'w-[var(--player-demo,210px)] max-w-full aspect-[10/11]' : 'w-full max-w-sm aspect-[3/2]'}`} aria-hidden="true" />;
  }

  return (
    <div className={`mx-auto ${compact ? 'w-[var(--player-demo,210px)] max-w-full space-y-[var(--player-gap,8px)]' : 'w-full max-w-sm space-y-4'}`}>
      <Tabs.Root defaultValue="demo" className="w-full">
        <Tabs.List className={`flex p-1 bg-black/30 rounded-xl ${compact ? 'mb-2' : 'mb-4'}`}>
          <Tabs.Trigger
            value="demo"
            className={`flex-1 ${compact ? 'py-1' : 'py-1.5'} text-xs font-medium rounded-lg transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-muted-foreground`}
          >
            Demo
          </Tabs.Trigger>
          <Tabs.Trigger
            value="map"
            className={`flex-1 ${compact ? 'py-1' : 'py-1.5'} text-xs font-medium rounded-lg transition-all data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-muted-foreground`}
          >
            Body Map
          </Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="demo" className="outline-none">
          <div
            className={`relative w-full rounded-2xl overflow-hidden bg-white/5 ${isVector ? 'aspect-[10/11]' : 'aspect-square'}`}
            {...(reduced && !isVector ? {
              role: 'button',
              tabIndex: 0,
              'aria-label': 'Show next pose',
              onClick: () => setFrame((f) => 1 - f),
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  setFrame((f) => 1 - f)
                }
              },
            } : {})}
          >
            {isVector ? (
              <JumpSquatDemo
                compact={compact}
                reduced={reduced}
                primary={current.primary}
                secondary={current.secondary}
              />
            ) : (
              <>
                {!ready && <div className="absolute inset-0 animate-pulse bg-white/5" />}
                {current.frames.map((url, i) => (
                  <img
                    key={url} src={url} alt={`${current.name} - ${i === 0 ? 'start' : 'end'} position`}
                    draggable={false}
                    className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ease-in-out"
                    style={{ opacity: ready && frame === i ? 1 : 0 }}
                  />
                ))}
              </>
            )}
          </div>
        </Tabs.Content>

        <Tabs.Content value="map" className="outline-none">
          <div className="flex justify-center">
            <MuscleMapModel
              exerciseName={exerciseName}
              muscles={{ primary: current.primary, secondary: current.secondary }}
            />
          </div>
        </Tabs.Content>
      </Tabs.Root>

      {reduced && ready && !isVector && <p className="text-[10px] text-center text-muted-foreground">Tap the photo to switch between start and end position</p>}

      {matches.length > 1 && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {matches.map((m, i) => (
            <button
              key={m.id} onClick={() => setAlt(i)}
              className={`shrink-0 text-[11px] px-2.5 py-1 rounded-full border transition-colors ${i === alt ? 'border-primary/50 bg-primary/15 text-accent-ink' : 'border-white/10 text-muted-foreground'}`}
            >{m.name}</button>
          ))}
        </div>
      )}

      {/* The compact player hides the chip list: the Body Map tab already shows muscles and cues. */}
      {!compact && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {current.primary.map((m) => (
            <span key={`p-${m}`} className="text-[11px] px-2 py-0.5 rounded-full bg-primary/20 text-accent-ink font-medium">{prettyMuscle(m)}</span>
          ))}
          {current.secondary.map((m) => (
            <span key={`s-${m}`} className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-muted-foreground">{prettyMuscle(m)}</span>
          ))}
        </div>
      )}

      {!compact && (
        <p className="text-[10px] text-center text-muted-foreground">
          Showing: {current.name} · {isVector ? 'Vector loop · Muscles: ' : 'Photos: '}
          <a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener noreferrer" className="underline">Free Exercise DB</a>
        </p>
      )}
    </div>
  );
}
