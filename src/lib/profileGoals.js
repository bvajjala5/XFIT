import { weightKgFromProfile } from './workoutCalories.js';
import { ageFromBirthday } from './profileBio.js';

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
      { id: 'active_calories', label: 'Active calories/day', unit: 'cal', default: 400 },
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

export function hydrateProfileGoals(saved, profile = null) {
  const result = defaultProfileGoals();
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = {};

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
  result.active_calories.current = resolveActiveCalorieGoal(saved, profile);
  if (isAutomatic(saved.active_calories, LEGACY_DEFAULT_ACTIVE_CALORIES)) result.active_calories.automatic = true;
  result.daily_calories.current = resolveDailyCalorieGoal(saved, profile);
  if (isAutomatic(saved.daily_calories, LEGACY_DEFAULT_DAILY_CALORIES)) result.daily_calories.automatic = true;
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
          ...(id === 'active_calories' && !touched.has(id) && entry?.automatic ? { automatic: true } : {}),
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

// The old flat default every account was created with. A saved value that
// still equals it, and that was never edited, is treated as "not chosen yet"
// so the profile-derived goal can apply without overwriting deliberate edits.
export const LEGACY_DEFAULT_ACTIVE_CALORIES = 500;

// Roughly how many active calories a minute of training costs at 75 kg
// (the MET model in workoutCalories.js lands at 6-8 for most sessions).
const ACTIVE_CALORIES_PER_TRAINING_MINUTE = 8;
const LEGACY_DEFAULT_DAILY_CALORIES = 2200;
function clampBetween(min, max, value) {
  return Math.min(max, Math.max(min, value));
}

function profileStats(profile = {}) {
  const safeProfile = profile && typeof profile === 'object' ? profile : {};
  const goals = safeProfile.goals && typeof safeProfile.goals === 'object' ? safeProfile.goals : {};
  const age = Number.isFinite(Number(safeProfile.age)) && Number(safeProfile.age) > 0
    ? Number(safeProfile.age)
    : ageFromBirthday(safeProfile.birthday);
  const sex = String(safeProfile.sex || safeProfile.gender || '').toLowerCase();
  const weightKg = weightKgFromProfile(safeProfile);
  const height = Number(safeProfile.height_cm ?? safeProfile.heightCm ?? safeProfile.height);
  const heightCm = Number.isFinite(height) && height >= 120 && height <= 230 ? height : 170;
  const weeklyMinutesSaved = Number(goalCurrent(goals, 'weekly_minutes', NaN));
  const workouts = Number(goalCurrent(goals, 'workouts_per_week', safeProfile.training_days));
  const session = Number(goalCurrent(goals, 'mins_per_session', safeProfile.session_minutes));
  const weeklyMinutes = Number.isFinite(weeklyMinutesSaved) && weeklyMinutesSaved > 0
    ? weeklyMinutesSaved
    : (Number.isFinite(workouts * session) && workouts > 0 && session > 0 ? workouts * session : 150);
  return { age: Number.isFinite(age) ? age : null, sex, weightKg, heightCm, weeklyMinutes, isMinor: Number.isFinite(age) && age > 0 && age < 18 };
}

// Mifflin-St Jeor BMR. Neutral sex uses the average of male/female constants.
export function profileBmr(profile = {}) {
  const { age, sex, weightKg, heightCm } = profileStats(profile);
  const a = Number.isFinite(age) ? age : 30;
  const sexConst = sex.startsWith('f') ? -161 : sex.startsWith('m') ? 5 : -78;
  return (10 * weightKg) + (6.25 * heightCm) - (5 * a) + sexConst;
}

export function profileTdee(profile = {}) {
  const { weeklyMinutes } = profileStats(profile);
  const bmr = profileBmr(profile);
  const activity = weeklyMinutes >= 300 ? 1.725
    : weeklyMinutes >= 150 ? 1.55
      : weeklyMinutes >= 75 ? 1.375
        : 1.2;
  return bmr * activity;
}

export function profileDailyCalories(profile = {}) {
  const safeProfile = profile && typeof profile === 'object' ? profile : {};
  const { isMinor, sex } = profileStats(safeProfile);
  const tdee = profileTdee(safeProfile);
  const fitnessGoal = String(safeProfile.fitness_goal || '');
  let target = tdee;
  if (fitnessGoal === 'lose_weight') target = tdee * 0.85;
  else if (fitnessGoal === 'build_muscle') target = tdee * 1.1;
  else if (fitnessGoal === 'improve_endurance') target = tdee * 1.05;
  // Minors should not get aggressive deficit targets.
  if (isMinor) target = Math.max(target, tdee * 0.95);
  const min = isMinor ? 1600 : (sex.startsWith('f') ? 1400 : 1600);
  const max = sex.startsWith('f') ? 3200 : 3800;
  return clampGoalValue('daily_calories', Math.round(clampBetween(min, max, target) / 50) * 50);
}

/**
 * Daily active-calorie goal (movement/exercise calories, not total TDEE).
 * Uses training volume plus a baseline activity allowance scaled by body/profile.
 */
export function profileActiveCalories(profile = {}) {
  const safeProfile = profile && typeof profile === 'object' ? profile : {};
  const { weeklyMinutes, weightKg, age, sex, isMinor } = profileStats(safeProfile);
  const fitnessGoal = String(safeProfile.fitness_goal || '');

  const weightFactor = clampBetween(0.8, 1.35, weightKg / 75);
  const ageFactor = isMinor ? 0.9
    : Number.isFinite(age) && age >= 60 ? 0.85
      : Number.isFinite(age) && age >= 45 ? 0.93
        : 1;
  const sexFactor = sex.startsWith('f') ? 0.9 : 1;
  const baseline = ({ lose_weight: 280, build_muscle: 260, improve_endurance: 320, flexibility: 220 }[fitnessGoal] || 260);

  // Training calories spread across the week + daily movement baseline.
  const dailyTraining = (weeklyMinutes / 7) * ACTIVE_CALORIES_PER_TRAINING_MINUTE;
  const movementBaseline = 350;
  const total = (dailyTraining + baseline + movementBaseline) * weightFactor * ageFactor * sexFactor;
  const rounded = Math.round(total / 25) * 25;
  return clampGoalValue('active_calories', clampBetween(250, isMinor ? 800 : 1400, rounded));
}

function isAutomatic(entry, legacyDefault = LEGACY_DEFAULT_ACTIVE_CALORIES) {
  if (entry == null) return true;
  if (typeof entry !== 'object') return false;
  if (entry.history?.length) return false;
  return entry.automatic === true || entry.current == null
    || (Number(entry.current) === legacyDefault && !entry.updatedAt && !entry.edited);
}

export function resolveActiveCalorieGoal(savedGoals, profile = null) {
  const value = Number(goalCurrent(savedGoals, 'active_calories', NaN));
  if (!isAutomatic(savedGoals?.active_calories, LEGACY_DEFAULT_ACTIVE_CALORIES) && Number.isFinite(value) && value > 0) {
    return clampGoalValue('active_calories', value);
  }
  return profileActiveCalories({ ...profile, goals: savedGoals ?? profile?.goals });
}

export function resolveDailyCalorieGoal(savedGoals, profile = null) {
  const value = Number(goalCurrent(savedGoals, 'daily_calories', NaN));
  if (!isAutomatic(savedGoals?.daily_calories, LEGACY_DEFAULT_DAILY_CALORIES) && Number.isFinite(value) && value > 0) {
    return clampGoalValue('daily_calories', value);
  }
  return profileDailyCalories({ ...profile, goals: savedGoals ?? profile?.goals });
}

// Only the final schedule is authoritative. Keep the exact saved history
// (including deliberate edits back to 500) when setup is run again.
export function onboardingGoals(schedule, profile, touched) {
  const goals = goalsToPersist(schedule, profile?.goals, [
    ...touched, 'workouts_per_week', 'mins_per_session', 'weekly_minutes',
  ]);
  const previousActive = profile?.goals?.active_calories;
  if (isAutomatic(previousActive, LEGACY_DEFAULT_ACTIVE_CALORIES)) {
    goals.active_calories = {
      current: profileActiveCalories({ ...profile, goals }), history: [], automatic: true,
    };
  } else {
    goals.active_calories = previousActive;
  }
  const previousDaily = profile?.goals?.daily_calories;
  if (isAutomatic(previousDaily, LEGACY_DEFAULT_DAILY_CALORIES)) {
    goals.daily_calories = {
      current: profileDailyCalories({ ...profile, goals }), history: [], automatic: true,
    };
  } else {
    goals.daily_calories = previousDaily;
  }
  return goals;
}

// Use the active profile (including its UID-keyed offline cache) as the
// single source of truth. The old device-wide goal mirror has no owner.
export function getHomeGoals(savedGoals, profile = null) {
  const goals = hydrateProfileGoals(savedGoals);
  return {
    workouts: goals.workouts_per_week.current,
    minutes: goals.weekly_minutes.current,
    activeCalories: resolveActiveCalorieGoal(savedGoals, profile),
  };
}

export function getHomeWeeklyTargets(savedGoals, profile = null) {
  const { workouts, minutes, activeCalories } = getHomeGoals(savedGoals, profile);
  // Older profiles may only contain the session count and length.
  const savedMinutes = Number(goalCurrent(savedGoals, 'weekly_minutes', NaN));
  const session = Number(goalCurrent(savedGoals, 'mins_per_session', NaN));
  const count = Number(goalCurrent(savedGoals, 'workouts_per_week', NaN));
  const derive = !Number.isFinite(savedMinutes) && Number.isFinite(count * session) && count > 0 && session > 0;
  const weeklyMinutes = derive ? clampGoalValue('weekly_minutes', count * session) : minutes;
  // Home tracks calories burned from logged workouts this week. Keep the goal
  // achievable by basing it on planned training time (users also burn calories
  // outside the app that aren't logged here).
  const weightFactor = clampBetween(0.8, 1.35, weightKgFromProfile(profile) / 75);
  const workoutCalorieGoal = Math.round((weeklyMinutes * 8 * weightFactor) / 25) * 25;
  return {
    workouts,
    minutes: weeklyMinutes,
    calories: Math.max(200, workoutCalorieGoal || activeCalories * 7),
  };
}

export function nutritionTargets(savedGoals, profile = null) {
  const goals = hydrateProfileGoals(savedGoals, profile);
  return {
    calories: goals.daily_calories.current,
    protein: goals.daily_protein.current,
    carbs: 250,
    fat: 65,
  };
}
