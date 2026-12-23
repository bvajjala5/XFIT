import { useEffect, useMemo, useRef, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { Loader2, Pause, Play, Sparkles } from 'lucide-react';
import MuscleMapModel from '@/components/workout/MuscleMapModel';
import JumpSquatDemo from '@/components/workout/JumpSquatDemo';
import { createMatcher } from '@/lib/exerciseLookup';
import { findBestExerciseDbMatch } from '@/lib/exercisedb';
import { videoEntryForExercise } from '@/lib/exerciseVideos';

// Exercises with a bundled procedural vector loop. These need no image download,
// so they work offline and follow the chosen accent immediately.
const VECTOR_DEMOS = new Set(['Freehand_Jump_Squat']);

// Local Vital 1080p preview pack (website demo). Matched by normalized name.
const VITAL_DEMOS = (() => {
  const entries = [
    ['0028', 'lever lying leg curl'],
    ['0036', 'dumbbell biceps curl'],
    ['0085', 'barbell clean-grip front squat'],
    ['0151', 'lever chest press'],
    ['0154', 'dumbbell incline one arm lateral raise'],
    ['0168', 'lever leg extension'],
    ['0194', 'close-grip push-up (on knees)'],
    ['0211', 'nordic hamstring curl'],
    ['0262', 'triceps dip'],
  ];
  const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const map = new Map();
  for (const [id, name] of entries) map.set(norm(name), `/vital-demos/1080/${id}.mp4`);
  // Friendly aliases matching common workout naming.
  map.set(norm('close grip push up on knees'), '/vital-demos/1080/0194.mp4');
  map.set(norm('barbell clean grip front squat'), '/vital-demos/1080/0085.mp4');
  return map;
})();
const normVital = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function findVitalDemo(name) {
  return VITAL_DEMOS.get(normVital(name)) || null;
}

const isWeb = () => typeof window !== 'undefined' && !window?.Capacitor?.isNativePlatform?.();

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

const FRAME_MS = 1100;   // hold each pose a bit longer for a calmer, less flashy flip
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
 * Shows an exercise demo: default 2-frame (start/end) local demo, with an
 * optional tap-to-preview ExerciseDB GIF on web for a smoother loop.
 * Falls back to the original body-diagram when no demo is available.
 */
export default function ExerciseDemo({ exerciseName = '', nextExerciseName = '', compact = false }) {
  const [matcher, setMatcher] = useState(null);
  const [indexFailed, setIndexFailed] = useState(false);  // the exercise list couldn't load
  const [imgFailed, setImgFailed] = useState(false);      // this exercise's photos couldn't load
  const [alt, setAlt] = useState(0);                    // which alternative (e.g. "Push-Ups or Diamond Push-Ups")
  const [frame, setFrame] = useState(0);
  const [ready, setReady] = useState(false);            // both photos downloaded
  const [playing, setPlaying] = useState(true);
  const reduced = usePrefersReducedMotion();
  const timer = useRef(null);

  // Optional smoother GIF preview (web-only, tap-to-load, never auto-fetched).
  const [gifState, setGifState] = useState({ status: 'idle', match: null, error: '' }); // idle|loading|ready|error
  const [showGif, setShowGif] = useState(false);
  const gifReq = useRef(0);
  const [vitalPlaying, setVitalPlaying] = useState(true);

  useEffect(() => { loadMatcher().then(setMatcher).catch(() => setIndexFailed(true)); }, []);

  const matches = useMemo(() => (matcher ? matcher.findAll(exerciseName) : null), [matcher, exerciseName]);
  const current = matches?.[Math.min(alt, (matches?.length || 1) - 1)] || null;
  const isVector = !!current && VECTOR_DEMOS.has(current.id);
  const vitalSrc = findVitalDemo(exerciseName) || (current ? findVitalDemo(current.name) : null);
  // Self-shot demo (registry): our own clips outrank every stock source.
  // alt=1 flips to the other-side take for unilateral exercises.
  const selfEntry = videoEntryForExercise(exerciseName);
  const selfFile = selfEntry ? (alt === 1 && selfEntry.fileAlt ? selfEntry.fileAlt : selfEntry.file) : null;
  const selfPoster = selfEntry?.file ? selfEntry.file.replace('.webp', '-poster.png') : null;

  // New exercise → reset demo state.
  const [prevName, setPrevName] = useState(exerciseName);
  if (exerciseName !== prevName) {
    setPrevName(exerciseName);
    setAlt(0);
    setImgFailed(false);
    setShowGif(false);
    setGifState({ status: 'idle', match: null, error: '' });
    setPlaying(true);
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
    if (!ready || reduced || isVector || !playing || showGif) return;
    timer.current = setInterval(() => setFrame((f) => 1 - f), FRAME_MS);
    return () => clearInterval(timer.current);
  }, [ready, reduced, isVector, current?.id, playing, showGif]);

  // Warm the browser cache for the next exercise so its demo appears instantly.
  useEffect(() => {
    const nextSelf = videoEntryForExercise(nextExerciseName);
    if (nextSelf?.file) { const img = new Image(); img.src = nextSelf.file; }
  }, [nextExerciseName]);

  useEffect(() => {
    if (!matcher || !nextExerciseName) return;
    const next = matcher.find(nextExerciseName);
    if (next && !VECTOR_DEMOS.has(next.id)) next.frames.forEach((url) => { const img = new Image(); img.src = url; });
  }, [matcher, nextExerciseName]);

  async function loadGifPreview() {
    if (!current || !isWeb()) return;
    if (gifState.status === 'ready' && gifState.match?.gifUrl) {
      setShowGif((v) => !v);
      return;
    }
    const req = ++gifReq.current;
    setGifState({ status: 'loading', match: null, error: '' });
    setShowGif(true);
    try {
      // Prefer the matched local exercise name; it is usually cleaner than the raw typed name.
      const match = await findBestExerciseDbMatch(current.name || exerciseName);
      if (req !== gifReq.current) return;
      if (!match) {
        setGifState({ status: 'error', match: null, error: 'No smooth demo found for this move.' });
        return;
      }
      // Preload so we don't swap in a broken/half-loaded image.
      await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = resolve;
        img.onerror = () => reject(new Error('gif load failed'));
        img.src = match.gifUrl;
      });
      if (req !== gifReq.current) return;
      setGifState({ status: 'ready', match, error: '' });
    } catch {
      if (req !== gifReq.current) return;
      setGifState({ status: 'error', match: null, error: 'Could not load the smooth demo.' });
      setShowGif(false);
    }
  }

  if (!exerciseName) return null;

  // No demo available (or it failed to load) → the original muscle diagram, exactly as before.
  if (!selfFile && !vitalSrc && (indexFailed || (!isVector && imgFailed) || (matches && matches.length === 0))) {
    return <MuscleMapModel exerciseName={exerciseName} scale={compact ? 0.72 : 1} />;
  }

  // Still loading the index (or photos): reserve the space so the layout doesn't jump.
  if (!selfFile && !vitalSrc && (!matches || !current || (!isVector && !ready))) {
    return <div className={`mx-auto rounded-2xl bg-white/5 animate-pulse ${compact ? 'w-[var(--player-demo,210px)] max-w-full aspect-[10/11]' : 'w-full max-w-sm aspect-[3/2]'}`} aria-hidden="true" />;
  }

  const gifActive = showGif && gifState.status === 'ready' && gifState.match?.gifUrl;
  const gifLoading = showGif && gifState.status === 'loading';
  const hasFrames = !!current?.frames?.length;
  const primary = current?.primary || [];
  const secondary = current?.secondary || [];
  const demoName = current?.name || exerciseName;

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
            className={`relative rounded-2xl overflow-hidden bg-white/5 ${selfFile ? (compact ? 'mx-auto aspect-[4/5] h-full max-h-[300px] w-auto' : 'aspect-[4/5] w-full') : isVector ? 'aspect-[10/11] w-full' : 'aspect-square w-full'}`}
          >
            {selfFile ? (
              <>
                {/* Soft backdrop lift so dark clothing stays readable on dark themes. */}
                <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.10),transparent_72%)]" />
              {reduced && selfPoster ? (
                <img
                  src={selfPoster}
                  alt={`${exerciseName} demo (still frame)`}
                  draggable={false}
                  className="absolute inset-0 h-full w-full object-cover object-[center_35%]"
                />
              ) : (
                <img
                  key={selfFile}
                  src={selfFile}
                  alt={`${exerciseName} demo`}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="absolute inset-0 h-full w-full object-cover object-[center_35%]"
                />
              )}
              <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur-sm">
                <Sparkles className="h-3 w-3" /> Real demo
              </span>
              </>
            ) : vitalSrc ? (
              <video
                key={vitalSrc}
                src={vitalSrc}
                className="absolute inset-0 h-full w-full object-contain bg-[#141414]"
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
                ref={(el) => {
                  if (!el) return;
                  if (vitalPlaying) el.play().catch(() => {});
                  else el.pause();
                }}
              />
            ) : isVector ? (
              <JumpSquatDemo
                compact={compact}
                reduced={reduced}
                primary={primary}
                secondary={secondary}
              />
            ) : gifActive ? (
              <img
                src={gifState.match.gifUrl}
                alt={`${demoName} smooth demo`}
                loading="lazy"
                decoding="async"
                draggable={false}
                className="absolute inset-0 h-full w-full object-contain bg-white/5 p-1"
              />
            ) : hasFrames ? (
              <>
                {!ready && <div className="absolute inset-0 animate-pulse bg-white/5" />}
                {current.frames.map((url, i) => (
                  <img
                    key={url} src={url} alt={`${demoName} - ${i === 0 ? 'start' : 'end'} position`}
                    draggable={false}
                    className="absolute inset-0 w-full h-full object-cover transition-[opacity,transform] duration-700 ease-in-out"
                    style={{
                      opacity: ready && frame === i ? 1 : 0,
                      transform: ready && frame === i ? 'scale(1.03)' : 'scale(1)',
                    }}
                  />
                ))}
                {ready && !gifLoading && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between p-2">
                    <span className="rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur-sm">
                      {frame === 0 ? 'Start' : 'End'}
                    </span>
                  </div>
                )}
              </>
            ) : null}

            {gifLoading && !vitalSrc && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
                <div className="inline-flex items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-[11px] font-semibold text-white">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading smooth demo
                </div>
              </div>
            )}
          </div>

          {selfFile ? (
            <div className="mt-2 flex items-center justify-center gap-2">
              {selfEntry.fileAlt && (
                <button
                  type="button"
                  onClick={() => setAlt((a) => 1 - a)}
                  aria-pressed={alt === 1}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
                >
                  {alt === 1 ? 'Main side' : 'Other side'}
                </button>
              )}
            </div>
          ) : vitalSrc ? (
            <div className="mt-2 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setVitalPlaying((p) => !p)}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
                aria-pressed={vitalPlaying}
                aria-label={vitalPlaying ? 'Pause demo' : 'Play demo'}
              >
                {vitalPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                {vitalPlaying ? 'Pause' : 'Play'}
              </button>
              <span className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-primary/15 px-2.5 text-[10px] font-semibold text-accent-ink">
                <Sparkles className="h-3 w-3" /> Vital 1080p
              </span>
            </div>
          ) : !isVector && isWeb() && hasFrames ? (
            <div className="mt-2 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
                aria-pressed={playing}
                aria-label={playing ? 'Pause demo' : 'Play demo'}
              >
                {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                {playing ? 'Pause' : 'Play'}
              </button>
              <button
                type="button"
                onClick={loadGifPreview}
                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-2.5 text-[10px] font-semibold transition-colors ${gifActive ? 'bg-primary/20 text-accent-ink border border-primary/30' : 'border border-white/10 bg-white/5 text-muted-foreground hover:bg-white/10 hover:text-foreground'}`}
                aria-pressed={gifActive}
                aria-label={gifActive ? 'Show start/end demo' : 'Show smooth animation demo'}
              >
                <Sparkles className="h-3 w-3" />
                {gifActive ? 'Start/End demo' : 'Smooth demo'}
              </button>
            </div>
          ) : null}

          {!vitalSrc && showGif && gifState.status === 'error' && (
            <p className="mt-1.5 text-center text-[10px] text-muted-foreground">
              {gifState.error} Showing the start/end demo instead.
            </p>
          )}
        </Tabs.Content>

        <Tabs.Content value="map" className="outline-none">
          <div className="flex justify-center">
            <MuscleMapModel
              exerciseName={exerciseName}
              muscles={{ primary, secondary }}
            />
          </div>
        </Tabs.Content>
      </Tabs.Root>

      {reduced && ready && !isVector && !gifActive && !vitalSrc && <p className="text-[10px] text-center text-muted-foreground">Use Play to switch between start and end position</p>}

      {matches?.length > 1 && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {matches.map((m, i) => (
            <button
              key={m.id} onClick={() => { setAlt(i); setShowGif(false); setGifState({ status: 'idle', match: null, error: '' }); }}
              className={`shrink-0 text-[11px] px-2.5 py-1 rounded-full border transition-colors ${i === alt ? 'border-primary/50 bg-primary/15 text-accent-ink' : 'border-white/10 text-muted-foreground'}`}
            >{m.name}</button>
          ))}
        </div>
      )}

      {/* The compact player hides the chip list: the Body Map tab already shows muscles and cues. */}
      {!compact && (primary.length > 0 || secondary.length > 0) && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {primary.map((m) => (
            <span key={`p-${m}`} className="text-[11px] px-2 py-0.5 rounded-full bg-primary/20 text-accent-ink font-medium">{prettyMuscle(m)}</span>
          ))}
          {secondary.map((m) => (
            <span key={`s-${m}`} className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-muted-foreground">{prettyMuscle(m)}</span>
          ))}
        </div>
      )}

      {!compact && !selfFile && (
        <p className="text-[10px] text-center text-muted-foreground">
          Showing: {demoName} · {vitalSrc ? 'Vital 1080p demo' : gifActive ? 'Smooth demo: ExerciseDB · Photos: ' : isVector ? 'Vector loop · Muscles: ' : 'Photos: '}
          {!vitalSrc && <><a href="https://github.com/yuhonas/free-exercise-db" target="_blank" rel="noopener noreferrer" className="underline">Free Exercise DB</a>{gifActive ? <span> (GIF via ExerciseDB)</span> : null}</>}
        </p>
      )}
    </div>
  );
}
