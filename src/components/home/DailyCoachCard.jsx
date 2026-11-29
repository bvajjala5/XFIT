import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Droplets, Dumbbell, Sparkles, Utensils, X } from 'lucide-react';
import { useUttarAI } from '@/components/ai/UttarAIContext';
import useGroundedInsight from '@/hooks/useGroundedInsight';
import { plannedWorkoutMinutes } from '@/lib/exerciseTiming';
import { clampGoalValue, getHomeWeeklyTargets } from '@/lib/profileGoals';
import { localDateStr } from '@/lib/utils';
import { thisWeekWorkoutLogs, workoutMinutes } from '@/lib/workoutInsightFacts';

// Small local hash so the dismissed value never has to store the prompt text.
function hashInsight(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function readPositiveNumber(key, fallback) {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && value > 0 ? value : fallback;
  } catch {
    return fallback;
  }
}

function nutritionTarget(userData) {
  const goals = userData?.goals || {};
  const stored = (() => {
    try { return JSON.parse(localStorage.getItem('xfit_nutrition_goals') || '{}'); }
    catch { return {}; }
  })();
  const savedCalories = goals.daily_calories?.current ?? goals.daily_calories ?? stored?.calories;
  const savedProtein = goals.daily_protein?.current ?? goals.daily_protein ?? stored?.protein;
  return {
    calories: clampGoalValue('daily_calories', savedCalories ?? 2000),
    protein: clampGoalValue('daily_protein', savedProtein ?? 150),
  };
}

function waterState() {
  const goal = readPositiveNumber('xfit_water_goal', 8);
  const hadWater = readPositiveNumber(`xfit_water_${localDateStr()}`, 0);
  const remaining = Math.max(0, goal - hadWater);
  const bucket = hadWater <= 0 ? 'none' : remaining > 0 ? 'in_progress' : 'done';
  return { remaining, bucket };
}

/** One dismissible, data-grounded focus card on Home. No health data, no writes. */
export default function DailyCoachCard({ logs = [], userData, recommended, scheduled, todayLogged, userId, logsUnavailable = false }) {
  const openAI = useUttarAI();

  const focus = useMemo(() => {
    const weekLogs = thisWeekWorkoutLogs(logs);
    const workouts = weekLogs.length;
    const minutes = workoutMinutes(weekLogs);
    const goalWorkouts = getHomeWeeklyTargets(
      userData?.goals,
      typeof window !== 'undefined' ? window.localStorage : null,
    ).workouts;

    const today = localDateStr();
    let checkedIn = false;
    try { checkedIn = localStorage.getItem('xfit_checkin_date') === today } catch {}

    const water = waterState();
    const nutrition = nutritionTarget(userData);
    const focusId = scheduled?.workout_id || recommended?.id || 'rest';
    const suggestedType = scheduled?.workout_type || recommended?.type || 'recovery';
    const typeLabel = String(suggestedType).replace(/_/g, ' ');

    const workoutText = todayLogged
      ? 'Done — recovery next'
      : scheduled
        ? `${scheduled.workout_title || 'Planned workout'} · ${Math.max(1, Number(scheduled.workout_duration) || 0)} min`
        : recommended
          ? `${recommended.title || 'Suggested workout'} · ${plannedWorkoutMinutes(recommended)} min`
          : 'No workout planned';

    const habitText = checkedIn
      ? water.remaining > 0
        ? `${water.remaining} more water ${water.remaining === 1 ? 'glass' : 'glasses'}`
        : 'Check-in complete — keep it going'
      : 'Log today’s check-in';

    const fallback = logsUnavailable
      ? 'Couldn’t load your workouts right now. Refresh the page to check your weekly progress.'
      : todayLogged
        ? 'Workout done. Recovery counts too — come back ready tomorrow.'
        : !checkedIn
          ? 'Start with your check-in, then keep today simple and steady.'
          : workouts >= goalWorkouts
            ? `You’ve hit ${goalWorkouts} sessions this week. Keep any extra movement easy.`
            : `You’ve trained ${workouts} of ${goalWorkouts} sessions this week. A short ${typeLabel} session keeps the momentum going.`;

    // No dates, file names, document IDs, or exact macro values go to Uttar AI.
    const facts = {
      period: 'sunday_to_now',
      workoutsThisWeek: workouts,
      minutesThisWeek: minutes,
      goalWorkouts,
      todayLogged,
      checkinDone: checkedIn,
      waterBucket: water.bucket,
      hasScheduledWorkout: Boolean(scheduled),
      suggestedType: String(suggestedType).slice(0, 32),
    };

    return {
      date: today,
      focusId,
      facts,
      fallback,
      workoutText,
      fuelText: `≈${nutrition.calories.toLocaleString()} cal · ${nutrition.protein}g protein`,
      habitText,
    };
  }, [logs, userData, recommended, scheduled, todayLogged, logsUnavailable]);

  const signature = useMemo(() => hashInsight(JSON.stringify({
    date: focus.date,
    focusId: focus.focusId,
    text: focus.fallback,
    facts: focus.facts,
  })), [focus]);

  const storageKey = useMemo(
    () => `xfit_daily_coach_dismissed_${userId || 'anon'}`,
    [userId],
  );
  const [dismissedSignature, setDismissedSignature] = useState(() => {
    try { return localStorage.getItem(storageKey) } catch { return null }
  });

  // A new day, workout, check-in, or goal state produces a new signature and
  // brings the card back even if the person hid the previous message.
  useEffect(() => {
    let stored = null;
    try { stored = localStorage.getItem(storageKey) } catch {}
    setDismissedSignature(stored);
  }, [storageKey, signature]);

  const dismissed = dismissedSignature === signature;

  const { data } = useGroundedInsight({
    kind: 'focus',
    facts: focus.facts,
    fallback: focus.fallback,
    enabled: !logsUnavailable && Boolean(logs.length || todayLogged) && !dismissed,
  });

  if (dismissed) return null;

  const dismiss = () => {
    try { localStorage.setItem(storageKey, signature) } catch {}
    setDismissedSignature(signature);
  };

  const items = [
    { label: 'Train', icon: Dumbbell, value: focus.workoutText },
    { label: 'Fuel', icon: Utensils, value: focus.fuelText },
    { label: 'Habit', icon: Droplets, value: focus.habitText },
  ];

  return (
    <section aria-label="Today's focus" className="bg-card border border-border/50 rounded-3xl px-4 py-3.5">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-accent-ink">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">Today’s focus</h2>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">AI</span>
          </div>
          <p className="mt-1 text-sm leading-snug text-muted-foreground">{data || focus.fallback}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={openAI}
            aria-label="Ask Uttar AI"
            title="Ask Uttar AI"
            className="icon-button h-9 w-9 rounded-full"
          >
            <ArrowUpRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss today's focus"
            title="Hide this until something changes"
            className="icon-button h-9 w-9 rounded-full"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {items.map(({ label, icon: Icon, value }) => (
          <div key={label} className="min-w-0 rounded-xl bg-secondary/35 px-2.5 py-2">
            <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
              <Icon className="h-3 w-3 shrink-0 text-accent-ink" aria-hidden="true" /> {label}
            </p>
            <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-foreground/90">{value}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">Read-only. It comes back when your focus changes. Nothing here saves anything.</p>
    </section>
  );
}
