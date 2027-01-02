import { useEffect, useRef } from 'react';
import { vitalDemoForExercise } from '@/lib/vitalDemos';

/**
 * Exercise demo from the Vital Animations 480p pack.
 * In the workout player, pass `paused` so the animation follows the timer.
 */
export default function ExerciseDemo({ exerciseName = '', compact = false, paused }) {
  const playingEffective = !paused;
  const videoRef = useRef(null);
  const vital = exerciseName ? vitalDemoForExercise(exerciseName) : null;
  const src = vital?.video || null;
  const name = vital?.name || exerciseName;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return undefined;
    // Essential instructional animation: keep it playing even when the OS has
    // "reduce motion" enabled (e.g. Android emulators with animator scale 0).
    el.muted = true;
    el.defaultMuted = true;
    if (!playingEffective) {
      el.pause();
      return undefined;
    }
    const tryPlay = () => {
      const result = el.play();
      if (result?.catch) result.catch(() => {});
    };
    tryPlay();
    el.addEventListener('canplay', tryPlay);
    el.addEventListener('loadeddata', tryPlay);
    return () => {
      el.removeEventListener('canplay', tryPlay);
      el.removeEventListener('loadeddata', tryPlay);
    };
  }, [src, playingEffective]);

  if (!exerciseName) return null;

  return (
    <div className={`mx-auto ${compact ? 'w-[var(--player-demo,210px)] max-w-full space-y-[var(--player-gap,8px)]' : 'w-full max-w-sm space-y-3'}`}>
      <div
        className={`relative overflow-hidden rounded-2xl bg-[#F7F7F8] ring-1 ring-black/5 ${compact ? 'mx-auto aspect-square h-full max-h-[300px] w-auto' : 'aspect-square w-full'}`}
      >
        {src ? (
          <video
            key={src}
            ref={videoRef}
            src={src}
            poster={vital?.poster || undefined}
            className="absolute inset-0 h-full w-full object-contain bg-[#F7F7F8]"
            autoPlay={playingEffective}
            muted
            loop
            playsInline
            preload="auto"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
            <p className="text-sm font-medium text-slate-500">Demo not available for this exercise.</p>
          </div>
        )}
      </div>

      {!compact && (
        <p className="text-[10px] text-center text-muted-foreground">
          {name}{src ? <> · Animation © <a href="https://vitalanimations.com" target="_blank" rel="noopener noreferrer" className="underline">Vital Animations</a></> : null}
        </p>
      )}
    </div>
  );
}
