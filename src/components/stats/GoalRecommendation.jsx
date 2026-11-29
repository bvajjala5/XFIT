import { useMemo } from 'react';
import { Sparkles, Pencil, Check } from 'lucide-react';
import useWorkoutLogs from '@/hooks/useWorkoutLogs';
import useGroundedInsight from '@/hooks/useGroundedInsight';
import { clampGoalValue, getHomeWeeklyTargets } from '@/lib/profileGoals';
import { thisWeekWorkoutLogs, workoutMinutes } from '@/lib/workoutInsightFacts';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const roundTo = (value, step) => Math.round(value / step) * step;

function buildSuggestion(logs, goals) {
  const weekLogs = thisWeekWorkoutLogs(logs);
  const sessions = weekLogs.length;
  if (!sessions) return null;

  const minutes = workoutMinutes(weekLogs);
  const targets = getHomeWeeklyTargets(goals, typeof window !== 'undefined' ? window.localStorage : null);
  const currentWorkouts = targets.workouts;
  const currentMinutes = targets.minutes;
  const proposedWorkouts = clampGoalValue('workouts_per_week', sessions + (sessions < currentWorkouts ? 1 : 0));
  const averageMinutes = minutes > 0
    ? roundTo(minutes / sessions, 5)
    : roundTo(currentMinutes / Math.max(1, currentWorkouts), 5);
  const proposedMinutes = clamp(roundTo((averageMinutes || 30) * proposedWorkouts, 10), 30, 600);

  if (proposedWorkouts === currentWorkouts && proposedMinutes === currentMinutes) return null;

  return {
    proposedWorkouts,
    proposedMinutes,
    facts: {
      period: 'sunday_to_now',
      workoutsThisWeek: sessions,
      minutesThisWeek: minutes,
      currentWorkoutsGoal: currentWorkouts,
      currentWeeklyMinutesGoal: currentMinutes,
      proposedWorkoutsPerWeek: proposedWorkouts,
      proposedWeeklyMinutes: proposedMinutes,
    },
    fallback: `After ${sessions} sessions and about ${minutes} minutes logged this week, ${proposedWorkouts} workouts and ${proposedMinutes} minutes looks realistic.`,
  };
}

/** Inline, approval-gated goal suggestion. No goal is written until Accept. */
export default function GoalRecommendation({ goals, onAccept, onEdit, saving = false }) {
  const { logs, isError } = useWorkoutLogs();
  const suggestion = useMemo(
    () => (isError ? null : buildSuggestion(logs, goals)),
    [logs, goals, isError],
  );

  const { data } = useGroundedInsight({
    kind: 'goals',
    facts: suggestion?.facts || {},
    fallback: suggestion?.fallback || '',
    enabled: Boolean(suggestion),
  });

  if (!suggestion) return null;

  return (
    <section aria-label="Smart goal recommendation" className="bg-card border border-border/50 rounded-2xl p-3 space-y-2">
      <div className="flex items-start gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-accent-ink">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold">Suggested goal update</h3>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">AI</span>
          </div>
          <p className="mt-1 text-xs leading-snug text-muted-foreground">{data || suggestion.fallback}</p>
          <p className="mt-1.5 text-sm font-bold text-foreground">
            {suggestion.proposedWorkouts} <span className="text-[10px] font-normal text-muted-foreground">days/week</span>
            <span className="mx-2 text-muted-foreground">·</span>
            {suggestion.proposedMinutes} <span className="text-[10px] font-normal text-muted-foreground">min/week</span>
          </p>
        </div>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onEdit(suggestion)}
          className="soft-button min-h-[40px] flex-1 text-xs"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => onAccept(suggestion)}
          className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl primary-gradient px-3 text-xs font-semibold text-primary-foreground transition-opacity disabled:opacity-50"
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" /> {saving ? 'Saving…' : 'Accept'}
        </button>
      </div>
    </section>
  );
}
