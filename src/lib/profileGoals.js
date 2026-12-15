// Shared definitions for the numeric goals shown on the Insights page.
// Onboarding and GoalsCard both use this, so new accounts and later edits
// always write the same shape to userData.goals.

export const PROFILE_GOAL_CATEGORIES = [
  {
    key: 'workout',
    label: 'Workout Goals',
    goals: [
      { id: 'workouts_per_week', label: 'Workouts per week', unit: 'days/week', default: 3 },
      { id: 'mins_per_session', label: 'Minutes per session', unit: 'min', default: 30 },
      { id: 'weekly_minutes', label: 'Total weekly minutes', unit: 'min/week', default: 150 },
    ],
  },
  {
    key: 'nutrition',
    label: 'Nutrition Goals',
    goals: [
      { id: 'daily_calories', label: 'Daily calories', unit: 'cal', default: 2200 },
      { id: 'daily_protein', label: 'Daily protein', unit: 'g', default: 150 },
      { id: 'daily_water', label: 'Daily water', unit: 'glasses', default: 8 },
    ],
  },
  {
    key: 'sleep',
    label: 'Sleep Goals',
    goals: [
      { id: 'sleep_hours', label: 'Sleep duration', unit: 'hrs/night', default: 8 },
      { id: 'bedtime', label: 'Target bedtime', unit: 'PM', default: '10:30' },
      { id: 'wake_time', label: 'Target wake time', unit: 'AM', default: '6:30' },
    ],
  },
  {
    key: 'activity',
    label: 'Activity Goals',
    goals: [
      { id: 'daily_steps', label: 'Daily steps', unit: 'steps', default: 10000 },
      { id: 'weekly_distance', label: 'Weekly distance', unit: 'miles', default: 15 },
      { id: 'active_calories', label: 'Active calories/day', unit: 'cal', default: 500 },
    ],
  },
];

const ALL_GOALS = PROFILE_GOAL_CATEGORIES.flatMap((category) => category.goals);
const GOAL_BY_ID = new Map(ALL_GOALS.map((goal) => [goal.id, goal]));
const TIME_GOAL_IDS = new Set(['bedtime', 'wake_time']);

// Keep saved goals inside a realistic range. Without this, a mistyped number
// can make Home show things like "549 of 350,000" calories.
const GOAL_LIMITS = {
  workouts_per_week: [1, 14],
  mins_per_session: [1, 300],
  weekly_minutes: [1, 10080],
  daily_calories: [500, 10000],
  daily_protein: [1, 1000],
  daily_water: [1, 40],
  sleep_hours: [1, 24],
  daily_steps: [100, 200000],
  weekly_distance: [0.1, 1000],
  active_calories: [50, 2000],
};
const WEEKLY_CALORIE_LIMIT = 14000;

export function clampGoalValue(id, value) {
  const number = Number(typeof value === 'string' ? value.trim() : value);
  if (!Number.isFinite(number)) return GOAL_BY_ID.get(id)?.default ?? 0;
  const limits = GOAL_LIMITS[id];
  if (!limits) return Math.max(0, number);
  return Math.min(limits[1], Math.max(limits[0], number));
}

function hydrateValue(id, value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (TIME_GOAL_IDS.has(id)) return String(value).trim();
  return clampGoalValue(id, value);
}

export function goalCurrent(goals, id, fallback) {
  const entry = goals?.[id];
  if (entry === undefined || entry === null) return fallback;
  const value = typeof entry === 'object' ? entry.current : entry;
  return value === undefined || value === null || value === '' ? fallback : value;
}

export function defaultProfileGoals() {
  return Object.fromEntries(
    ALL_GOALS.map((goal) => [goal.id, { current: goal.default, history: [] }]),
  );
}

export function hydrateProfileGoals(saved) {
  const result = defaultProfileGoals();
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return result;

  ALL_GOALS.forEach((goal) => {
    const entry = saved[goal.id];
    if (entry === undefined || entry === null) return;
    if (typeof entry === 'object') {
      result[goal.id] = {
        current: hydrateValue(goal.id, entry.current, goal.default),
        history: Array.isArray(entry.history) ? entry.history : [],
      };
    } else {
      result[goal.id] = { current: hydrateValue(goal.id, entry, goal.default), history: [] };
    }
  });
  return result;
}

/**
 * Goals to write from a setup/onboarding run. Only fields this run actually
 * changed (or the account already had) are persisted, so re-running setup
 * cannot reset an untouched saved goal to its default.
 */
export function goalsToPersist(goalData, savedGoals, touchedIds) {
  const saved = new Set(Object.keys(savedGoals || {}));
  const touched = touchedIds instanceof Set ? touchedIds : new Set(touchedIds || []);
  return Object.fromEntries(
    Object.entries(goalData || {})
      .filter(([id]) => touched.has(id) || saved.has(id))
      .map(([id, entry]) => [
        id,
        {
          current: normalizeGoalValue(id, entry?.current),
          history: Array.isArray(entry?.history) ? entry.history : [],
        },
      ]),
  );
}

export function isValidGoalValue(id, value) {
  const goal = GOAL_BY_ID.get(id);
  if (!goal) return false;
  const raw = typeof value === 'string' ? value.trim() : value;
  if (TIME_GOAL_IDS.has(id)) return typeof raw === 'string' && raw.length > 0;
  if (raw === '' || raw === null || raw === undefined) return false;
  const number = Number(raw);
  return Number.isFinite(number) && number >= 0;
}

export function normalizeGoalValue(id, value) {
  const goal = GOAL_BY_ID.get(id);
  if (!goal) return value;
  if (!isValidGoalValue(id, value)) return goal.default;
  if (TIME_GOAL_IDS.has(id)) return String(value).trim();
  return clampGoalValue(id, value);
}

// Mirror the editable goals into the device-local keys used by Home, water,
// steps, nutrition and sleep trackers. Firestore remains the source of truth.
export function syncProfileGoalsToLocalStorage(goals, storage, dispatchEvent) {
  if (!storage || typeof storage.setItem !== 'function') return;
  const set = (key, value) => {
    try { storage.setItem(key, String(value)); } catch { /* private mode */ }
  };
  const current = (id) => {
    const entry = goals?.[id];
    const raw = entry && typeof entry === 'object' ? entry.current : entry;
    const number = Number(typeof raw === 'string' ? raw.trim() : raw);
    return Number.isFinite(number) ? clampGoalValue(id, number) : null;
  };

  const water = current('daily_water');
  if (water !== null) set('xfit_water_goal', water);
  const steps = current('daily_steps');
  if (steps !== null) set('xfit_steps_goal', steps);
  const workouts = current('workouts_per_week');
  if (workouts !== null) set('xfit_goals_workouts_per_week', workouts);
  const activeCalories = current('active_calories');
  if (activeCalories !== null) {
    set('xfit_goals_weekly_calories', Math.min(WEEKLY_CALORIE_LIMIT, activeCalories * 7));
    set('xfit_calories_goal', activeCalories);
  }
  const weeklyMinutes = current('weekly_minutes');
  if (weeklyMinutes !== null) set('xfit_goals_weekly_minutes', weeklyMinutes);
  const minutesPerSession = current('mins_per_session');
  if (minutesPerSession !== null) set('xfit_goals_mins_per_session', minutesPerSession);
  const sleepHours = current('sleep_hours');
  if (sleepHours !== null) set('xfit_sleep_goal', sleepHours);

  const nutritionMap = { daily_calories: 'calories', daily_protein: 'protein' };
  const nutritionGoals = { calories: 2000, protein: 150, carbs: 250, fat: 65 };
  let hasNutritionChange = false;
  Object.entries(nutritionMap).forEach(([id, key]) => {
    const value = current(id);
    if (value !== null) {
      nutritionGoals[key] = value;
      hasNutritionChange = true;
    }
  });
  if (hasNutritionChange) {
    try {
      const stored = storage.getItem('xfit_nutrition_goals');
      const parsed = stored ? JSON.parse(stored) : {};
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        Object.assign(nutritionGoals, parsed, Object.fromEntries(
          Object.entries(nutritionMap)
            .map(([id, key]) => [key, current(id)])
            .filter(([, value]) => value !== null),
        ));
      }
    } catch {
      // A corrupt stored value should not block the new goals.
    }
    set('xfit_nutrition_goals', JSON.stringify(nutritionGoals));
  }

  if (typeof dispatchEvent === 'function') dispatchEvent(new Event('storage'));
}

/**
 * Goals for the Home summary. Firestore goals win; device-local values are a
 * fallback for signed-out/older accounts and are always clamped before use.
 */
/** Keep total weekly minutes consistent with workouts per week and session length. */
export function withDerivedWeeklyMinutes(goals) {
  const workouts = Number(goalCurrent(goals, 'workouts_per_week', NaN));
  const minutes = Number(goalCurrent(goals, 'mins_per_session', NaN));
  if (!Number.isFinite(workouts) || !Number.isFinite(minutes) || workouts <= 0 || minutes <= 0) return goals;
  return {
    ...goals,
    weekly_minutes: { ...goals.weekly_minutes, current: clampGoalValue('weekly_minutes', workouts * minutes) },
  };
}

export function getHomeGoals(savedGoals, storage) {
  const goals = hydrateProfileGoals(savedGoals);
  const read = (id, key, fallback) => {
    const fromGoals = Number(goalCurrent(goals, id, NaN));
    if (Number.isFinite(fromGoals)) return clampGoalValue(id, fromGoals);
    const stored = storage?.getItem?.(key);
    const fromStorage = Number(stored);
    return Number.isFinite(fromStorage) ? clampGoalValue(id, fromStorage) : fallback;
  };

  const workouts = read('workouts_per_week', 'xfit_goals_workouts_per_week', 3);
  const minutes = read('weekly_minutes', 'xfit_goals_weekly_minutes', 150);
  const activeCalories = read('active_calories', 'xfit_calories_goal', 500);
  return { workouts, minutes, activeCalories };
}

/**
 * Targets for Home's "This week" card. Workouts and minutes are already saved
 * as weekly goals; only active calories is a daily goal, so it gets ×7.
 */
export function getHomeWeeklyTargets(savedGoals, storage) {
  const { workouts, minutes, activeCalories } = getHomeGoals(savedGoals, storage);
  let weeklyMinutes = minutes;

  // Older accounts may have workouts/session length but no saved weekly total.
  // Derive it from those goals instead of showing the untouched default.
  const savedNumber = (value) => (
    value === null || value === undefined || value === '' ? NaN : Number(value)
  );
  const hasSavedMinutes = Number.isFinite(savedNumber(goalCurrent(savedGoals, 'weekly_minutes', null)))
    || Number.isFinite(savedNumber(storage?.getItem?.('xfit_goals_weekly_minutes')));
  if (!hasSavedMinutes) {
    const sessions = savedNumber(goalCurrent(savedGoals, 'workouts_per_week', null));
    const perSession = savedNumber(goalCurrent(savedGoals, 'mins_per_session', null));
    const storedSessions = savedNumber(storage?.getItem?.('xfit_goals_workouts_per_week'));
    const storedPerSession = savedNumber(storage?.getItem?.('xfit_goals_mins_per_session'));
    const sourceSessions = Number.isFinite(sessions) ? sessions : storedSessions;
    const sourcePerSession = Number.isFinite(perSession) ? perSession : storedPerSession;
    if (sourceSessions > 0 && sourcePerSession > 0) {
      weeklyMinutes = clampGoalValue('weekly_minutes', sourceSessions * sourcePerSession);
    }
  }

  return { workouts, minutes: weeklyMinutes, calories: activeCalories * 7 };
}
