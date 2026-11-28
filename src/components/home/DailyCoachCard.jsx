import { useMemo } from 'react';
import { Sparkles, ArrowUpRight } from 'lucide-react';
import { useUttarAI } from '@/components/ai/UttarAIContext';
import useGroundedInsight from '@/hooks/useGroundedInsight';
import { goalCurrent } from '@/lib/profileGoals';
import { localDateStr } from '@/lib/utils';
import { recentWorkoutLogs, workoutMinutes } from '@/lib/workoutInsightFacts';

/** One daily, data-grounded nudge on Home. No health data and no automatic writes. */
export default function DailyCoachCard({ logs = [], userData, recommended, scheduled, todayLogged }) {
  const openAI = useUttarAI();

  const coach = useMemo(() => {
    const weekLogs = recentWorkoutLogs(logs);
    const workouts = weekLogs.length;
    const minutes = workoutMinutes(weekLogs);
    const goals = userData?.goals || {};
    const goalWorkouts = Number(goalCurrent(goals, 'workouts_per_week', localStorage.getItem('xfit_goals_workouts_per_week') || 3)) || 3;
    const goalMinutes = Number(goalCurrent(goals, 'weekly_minutes', localStorage.getItem('xfit_goals_weekly_minutes') || 150)) || 150;
    const suggestedType = scheduled?.workout_type || recommended?.type || 'full body';
    const fallback = todayLogged
      ? 'Workout done. Recovery counts too — come back ready tomorrow.'
      : workouts >= goalWorkouts
        ? `You’ve already hit ${goalWorkouts} sessions this week. Keep any extra movement easy.`
        : `You’ve trained ${workouts} of ${goalWorkouts} sessions this week. A short ${String(suggestedType).replace('_', ' ')} session keeps the momentum going.`;
    const facts = {
      workoutsThisWeek: workouts,
      minutesThisWeek: minutes,
      goalWorkouts,
      goalMinutes,
      todayLogged,
      hasScheduledWorkout: Boolean(scheduled),
      suggestedType: String(suggestedType).slice(0, 32),
      date: localDateStr(),
    };
    return { facts, fallback };
  }, [logs, userData?.goals, recommended?.type, scheduled, todayLogged]);

  const { data } = useGroundedInsight({
    kind: 'home',
    facts: coach.facts,
    fallback: coach.fallback,
    enabled: Boolean(logs.length || todayLogged),
  });

  return (
    <section className="bg-card border border-border/50 rounded-3xl px-4 py-3.5">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-accent-ink">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">Daily coach</h2>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">AI</span>
          </div>
          <p className="mt-1 text-sm leading-snug text-muted-foreground">{data || coach.fallback}</p>
        </div>
        <button
          type="button"
          onClick={openAI}
          aria-label="Ask Uttar AI"
          className="icon-button flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-accent-ink"
        >
          <ArrowUpRight className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
