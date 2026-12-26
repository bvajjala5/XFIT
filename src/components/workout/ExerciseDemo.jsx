import { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { vitalDemoForExercise } from '@/lib/vitalDemos';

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
 * Exercise demo from the bundled 480p animation pack.
 * In the workout player, pass `paused` so the animation follows the timer.
 */
export default function ExerciseDemo({ exerciseName = '', compact = false, paused }) {
  const reduced = usePrefersReducedMotion();
  const [playing, setPlaying] = useState(true);
  const [prevName, setPrevName] = useState(exerciseName);
  const playingEffective = typeof paused === 'boolean' ? !paused : playing;

  if (prevName !== exerciseName) {
    setPrevName(exerciseName);
    setPlaying(true);
  }

  if (!exerciseName) return null;

  const vital = vitalDemoForExercise(exerciseName);
  const src = vital?.video || null;
  const name = vital?.name || exerciseName;

  return (
    <div className={`mx-auto ${compact ? 'w-[var(--player-demo,210px)] max-w-full space-y-[var(--player-gap,8px)]' : 'w-full max-w-sm space-y-3'}`}>
      <div
        className={`relative overflow-hidden rounded-2xl bg-[#F7F7F8] ring-1 ring-black/5 ${compact ? 'mx-auto aspect-square h-full max-h-[300px] w-auto' : 'aspect-square w-full'}`}
      >
        {src ? (
          <video
            key={src}
            src={src}
            poster={vital?.poster || undefined}
            className="absolute inset-0 h-full w-full object-contain bg-[#F7F7F8]"
            autoPlay={!reduced && playingEffective}
            muted
            loop
            playsInline
            preload="metadata"
            ref={(el) => {
              if (!el) return;
              if (!reduced && playingEffective) el.play().catch(() => {});
              else el.pause();
            }}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
            <p className="text-sm font-medium text-slate-500">Demo not available for this exercise.</p>
          </div>
        )}
      </div>

      {src && typeof paused !== 'boolean' && !reduced && (
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-border/60 bg-secondary/60 px-2.5 text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            aria-pressed={playing}
            aria-label={playing ? 'Pause demo' : 'Play demo'}
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {playing ? 'Pause' : 'Play'}
          </button>
        </div>
      )}

      {!compact && (
        <p className="text-[10px] text-center text-muted-foreground">
          {name}{src ? <> · Animation © <a href="https://vitalanimations.com" target="_blank" rel="noopener noreferrer" className="underline">Vital Animations</a></> : null}
        </p>
      )}
    </div>
  );
}
