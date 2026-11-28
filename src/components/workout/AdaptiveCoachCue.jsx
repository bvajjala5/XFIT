import { Sparkles } from 'lucide-react';
import useGroundedInsight from '@/hooks/useGroundedInsight';
import { MODE_REPS, MODE_TIME } from '@/lib/workoutTracking';

// Coarse buckets only: the AI query key must not change every timer tick.
function paceBucketFor(elapsed, target, secondsTarget, setCount) {
  const expected = Math.max(1, Number(secondsTarget || target || 30) / Math.max(1, setCount || 1));
  const ratio = Math.max(0, Number(elapsed) || 0) / expected;
  if (ratio < 0.5) return 'under_half';
  if (ratio < 1.15) return 'near_target';
  return 'over_target';
}

function repBucketFor(mode, actual, target) {
  if (mode !== MODE_REPS) return 'not_applicable';
  const done = Math.max(0, Number(actual) || 0);
  const goal = Math.max(1, Number(target) || 1);
  if (done <= 0) return 'just_starting';
  if (done < goal / 2) return 'under_half';
  if (done < goal) return 'almost_there';
  return 'target_reached';
}

function restBucketFor(phase, restLeft, restSeconds) {
  if (phase === 'transition') return 'transition';
  if (phase !== 'rest') return 'none';
  const total = Math.max(1, Number(restSeconds) || 30);
  const ratio = Math.max(0, Number(restLeft) || 0) / total;
  if (ratio > 0.6) return 'early';
  if (ratio > 0.3) return 'middle';
  return 'late';
}

function fallbackFor({ phase, mode, repBucket, paceBucket, setPosition, setCount }) {
  if (phase === 'transition') return 'Transition coming up — breathe and get ready for the next exercise.';
  if (phase === 'rest') return 'Use this rest to reset your breathing, then keep the next set steady.';
  if (mode === MODE_TIME) {
    if (paceBucket === 'over_target') return 'Time is up on this interval — finish the set with control.';
    if (paceBucket === 'near_target') return 'Almost at the target — hold your form and stay steady.';
    return 'Settle into a steady rhythm and keep your form clean.';
  }
  if (repBucket === 'target_reached') return 'Reps are done — stand tall and finish this set cleanly.';
  if (setPosition >= setCount) return 'Last set — stay focused and move with control.';
  return 'Keep the reps smooth and brace through each set.';
}

/** Compact in-player cue. Read-only: it never speaks or touches session state. */
export default function AdaptiveCoachCue({ session, exState, phase, isPaused, isComplete, setIndex, elapsed, actual, restLeft }) {
  const enabled = Boolean(session && exState && !isPaused && !isComplete);
  const setCount = Math.max(1, Number(exState?.setCount) || 1);
  const setPosition = Math.max(1, (Number(setIndex) || 0) + 1);
  const mode = exState?.mode === MODE_REPS ? MODE_REPS : MODE_TIME;
  const paceBucket = paceBucketFor(elapsed, exState?.target, exState?.secondsTarget, setCount);
  const repBucket = repBucketFor(mode, actual, exState?.target);
  const restBucket = restBucketFor(phase, restLeft, exState?.restSeconds);
  const safePhase = phase === 'rest' || phase === 'transition' ? phase : 'work';

  const fallback = fallbackFor({ phase: safePhase, mode, repBucket, paceBucket, setPosition, setCount });
  const { data } = useGroundedInsight({
    kind: 'adaptive',
    facts: {
      phase: safePhase,
      setIndex: setPosition,
      setCount,
      mode,
      paceBucket,
      repBucket,
      restBucket,
    },
    fallback,
    enabled,
  });

  if (!enabled) return null;
  return (
    <div className="flex items-start justify-center gap-1.5 pb-1 text-center text-[11px] leading-snug text-muted-foreground" aria-live="polite">
      <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-accent-ink" aria-hidden="true" />
      <span className="max-w-[32rem]">{data || fallback}</span>
    </div>
  );
}
