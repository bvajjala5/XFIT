import { useMemo } from 'react';
import { Sparkles, ArrowUpRight } from 'lucide-react';
import useGroundedInsight from '@/hooks/useGroundedInsight';
import { useUttarAI } from '@/components/ai/UttarAIContext';
import { getHomeWeeklyTargets } from '@/lib/profileGoals';
import { thisWeekWorkoutLogs, workoutMinutes } from '@/lib/workoutInsightFacts';

/** Plain-English explanation of the charts, using counts and goals only. */
export default function StatsInsight({ logs = [], userData, bestWeek = 0, previousWeekWorkouts = 0, totalMinutes = 0 }) {
  const openAI = useUttarAI();

  const insight = useMemo(() => {
    const weekLogs = thisWeekWorkoutLogs(logs);
    const weekWorkouts = weekLogs.length;
    const weekMinutes = workoutMinutes(weekLogs);
    const targets = getHomeWeeklyTargets(
      userData?.goals,
      typeof window !== 'undefined' ? window.localStorage : null,
    );
    const goalWorkouts = targets.workouts;
    const goalMinutes = targets.minutes;
    let fallback;
    if (!logs.length) {
      fallback = 'Complete a workout to get a plain-English summary of your training trend.';
    } else if (weekWorkouts >= goalWorkouts) {
      fallback = `Your best week was ${bestWeek} sessions. This week you already hit ${goalWorkouts}, with ${weekMinutes} minutes logged.`;
    } else if (weekWorkouts > previousWeekWorkouts) {
      fallback = `Your best week was ${bestWeek} sessions. This week is up to ${weekWorkouts} with ${weekMinutes} minutes logged.`;
    } else {
      fallback = `Your best week was ${bestWeek} sessions. This week you’re at ${weekWorkouts} toward ${goalWorkouts}, with ${weekMinutes} minutes logged.`;
    }
    return {
      facts: {
        period: 'sunday_to_now',
        allTimeWorkouts: logs.length,
        allTimeMinutes: totalMinutes,
        workoutsThisWeek: weekWorkouts,
        minutesThisWeek: weekMinutes,
        previousWeekWorkouts,
        bestWeek,
        goalWorkouts,
        goalMinutes,
      },
      fallback,
    };
  }, [logs, userData?.goals, bestWeek, previousWeekWorkouts, totalMinutes]);

  const { data } = useGroundedInsight({
    kind: 'insights',
    facts: insight.facts,
    fallback: insight.fallback,
    enabled: logs.length > 0,
  });

  return (
    <div className="rounded-3xl border border-border/60 bg-card/70 p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-accent-ink">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-sm">Your week, in plain English</h3>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">AI</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{data || insight.fallback}</p>
        </div>
        <button
          type="button"
          onClick={openAI}
          aria-label="Ask Uttar AI about my progress"
          className="icon-button flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-accent-ink"
        >
          <ArrowUpRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
