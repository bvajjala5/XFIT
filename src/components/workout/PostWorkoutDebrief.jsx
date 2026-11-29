import { useMemo } from 'react';
import { Sparkles } from 'lucide-react';
import useWorkoutLogs from '@/hooks/useWorkoutLogs';
import useGroundedInsight from '@/hooks/useGroundedInsight';

/** Compact debrief shown on the completion screen. No health data, no writes. */
export default function PostWorkoutDebrief({ workout, totalTime = 0, calories = 0, session, tooFast = false }) {
  const { logs, isError } = useWorkoutLogs();

  const insight = useMemo(() => {
    const type = String(workout?.type || workout?.category || 'workout').replace(/_/g, ' ').slice(0, 32);
    const minutes = Math.max(0, Math.round(totalTime / 60));
    const exerciseCount = workout?.exercises?.length || 0;
    const similar = isError ? [] : logs.filter((log) => {
      const candidate = String(log.workout_type || log.workoutType || log.type || '').replace(/_/g, ' ');
      return candidate && candidate === type;
    });
    const durations = similar
      .map((log) => Math.round((log.duration_seconds || 0) / 60))
      .filter((value) => value > 0);
    const average = durations.length
      ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
      : 0;
    const delta = average > 0 ? Math.round(((minutes - average) / average) * 100) : 0;
    const completedSets = session?.exercises?.reduce(
      (sum, ex) => sum + (ex?.sets?.filter((set) => set?.completed).length || 0),
      0,
    ) || 0;

    let fallback;
    if (isError) {
      fallback = `Good session. You finished ${exerciseCount} exercises in ${minutes} minutes. Next time, add one set or five minutes.`;
    } else if (tooFast) {
      fallback = 'This session ended early. Restart it when you have the full time to get the most from the plan.';
    } else if (average >= 5 && delta >= 10) {
      fallback = `Nice work. You trained ${delta}% longer than your recent ${type} sessions. Keep that pace and add one controlled set next time.`;
    } else if (average >= 5) {
      fallback = `Good session. Your recent ${type} sessions average ${average} minutes. Next time, add five minutes or one more set.`;
    } else {
      fallback = `Good session. You finished ${exerciseCount} exercises in ${minutes} minutes. Next time, add one set or five minutes.`;
    }

    return {
      facts: {
        workoutType: type,
        durationMinutes: minutes,
        calories: Math.round(Number(calories) || 0),
        exerciseCount,
        completedSets,
        recentSimilarSessions: similar.length,
        recentAverageMinutes: average,
        durationChangePercent: delta,
        tooFast,
      },
      fallback,
    };
  }, [logs, isError, workout?.type, workout?.category, workout?.exercises?.length, totalTime, calories, session, tooFast]);

  const { data } = useGroundedInsight({
    kind: 'debrief',
    facts: insight.facts,
    fallback: insight.fallback,
    enabled: !isError,
  });

  return (
    <div className="rounded-2xl border border-border/50 bg-card/70 px-3 py-2 text-left">
      <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
        <Sparkles className="h-3 w-3 text-accent-ink" /> Post-workout debrief
      </p>
      <p className="mt-1 text-xs leading-snug text-muted-foreground">{data || insight.fallback}</p>
    </div>
  );
}
