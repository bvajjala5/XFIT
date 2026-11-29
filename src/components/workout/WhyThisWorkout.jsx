import { useMemo } from 'react';
import { Sparkles, ArrowUpRight } from 'lucide-react';
import useWorkoutLogs from '@/hooks/useWorkoutLogs';
import { useAuth } from '@/lib/AuthContext';
import { useUttarAI } from '@/components/ai/UttarAIContext';
import useGroundedInsight from '@/hooks/useGroundedInsight';
import { getHomeWeeklyTargets } from '@/lib/profileGoals';
import { thisWeekWorkoutLogs, workoutMinutes } from '@/lib/workoutInsightFacts';

/** Explains how the session connects to recent training and saved goals. */
export default function WhyThisWorkout({ workout, durationMinutes }) {
  const { userData } = useAuth();
  const openAI = useUttarAI();
  const { logs, isError } = useWorkoutLogs();

  const insight = useMemo(() => {
    const weekLogs = thisWeekWorkoutLogs(logs);
    const workouts = weekLogs.length;
    const minutes = workoutMinutes(weekLogs);
    const targets = getHomeWeeklyTargets(
      userData?.goals,
      typeof window !== 'undefined' ? window.localStorage : null,
    );
    const goalWorkouts = targets.workouts;
    const goalMinutes = targets.minutes;
    const type = String(workout?.type || workout?.category || 'workout').replace(/_/g, ' ').slice(0, 32);
    const duration = Math.max(1, Math.round(Number(durationMinutes) || 0));
    const fallback = isError
      ? `This ${duration}-minute ${type} session adds useful volume. Your weekly progress is unavailable right now.`
      : workouts === 0
        ? `This ${duration}-minute ${type} session is a simple way to start toward ${goalWorkouts} workouts this week.`
        : workouts >= goalWorkouts
          ? `You’ve already logged ${workouts} workouts this week. This ${duration}-minute ${type} session adds useful volume.`
          : `You’ve logged ${workouts} of ${goalWorkouts} workouts this week. This ${duration}-minute ${type} session keeps you on track.`;
    return {
      facts: {
        period: 'sunday_to_now',
        workoutsThisWeek: workouts,
        minutesThisWeek: minutes,
        goalWorkouts,
        goalMinutes,
        workoutType: type,
        durationMinutes: duration,
        exerciseCount: workout?.exercises?.length || 0,
      },
      fallback,
    };
  }, [logs, userData?.goals, workout?.type, workout?.category, workout?.exercises?.length, durationMinutes, isError]);

  const { data } = useGroundedInsight({
    kind: 'whyWorkout',
    facts: insight.facts,
    fallback: insight.fallback,
    enabled: !isError,
  });

  return (
    <div className="bg-card border border-border/50 rounded-3xl p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-accent-ink">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">Why this workout?</h2>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">AI</span>
          </div>
          <p className="mt-1 text-sm leading-snug text-muted-foreground">{data || insight.fallback}</p>
        </div>
        <button
          type="button"
          onClick={openAI}
          aria-label="Ask Uttar AI about this workout"
          className="icon-button flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-accent-ink"
        >
          <ArrowUpRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
