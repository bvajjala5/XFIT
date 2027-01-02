import { useCalorieProfile } from '@/hooks/useCalorieProfile';
import { navigateBack } from '@/lib/navigateBack'
import { primeCoach } from '@/lib/workoutCoach'
import { accountStorage } from '@/lib/accountStorage'
import { useState } from 'react';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { db } from '@/lib/firestore';
import { doc, getDoc } from 'firebase/firestore/lite';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, Play, Clock, Flame, Dumbbell, Signal, Save, Check, RotateCcw, ScanFace, Camera, AlertTriangle } from 'lucide-react';
import { motion } from 'framer-motion';
import GlassCard from '@/components/shared/GlassCard';
import NotFound from '@/components/shared/NotFound';
import { findBuiltinWorkout } from '@/lib/workoutLibrary';
import { cacheWorkout, findCachedWorkout } from '@/lib/workoutCache';
import { firstNumber, normalizeExercise, plannedWorkoutTiming, MIN_EXERCISE_SECONDS, MAX_EXERCISE_SECONDS } from '@/lib/exerciseTiming';
import { estimateWorkoutCalories } from '@/lib/workoutCalories';
import { buildPrepQuery, normalizePrepMode } from '@/lib/workoutPrep';
import { vitalDemoForExercise } from '@/lib/vitalDemos';
import { workoutEquipmentLabel, workoutEquipmentStatus } from '@/lib/workoutPersonalization';
import WorkoutModeToggle from '@/components/workout/WorkoutModeToggle';
import { movementFromExercise } from '@/lib/poseCounter';
import { MODE_REPS, MODE_TIME, resumeCard, resumeForWorkout } from '@/lib/workoutTracking';
import FormCheck from '@/components/workout/FormCheck';
import WhyThisWorkout from '@/components/workout/WhyThisWorkout';

import ShortOnTimeCard from '@/components/workout/ShortOnTimeCard';

// Workout type is a tappable-looking status chip, so it follows the chosen accent
// instead of a fixed type colour. This keeps custom accents consistent.
const typeColors = {
  hiit:'bg-primary/12 text-accent-ink', yoga:'bg-primary/12 text-accent-ink',
  strength:'bg-primary/12 text-accent-ink', cardio:'bg-primary/12 text-accent-ink',
  mobility:'bg-primary/12 text-accent-ink'
};

// ── DEFAULT DURATIONS FOR LOCKED IN ──────────────────────────────────────
// 7 core circuits share 3 mins (180s) total
// Rounds 1-6: 180 / 7 ≈ 26s each
// Round 7 (Ab Hold): 26s + 60s extra = 86s
const CORE_BASE = Math.floor(180 / 7); // 25s
const CORE_LAST = CORE_BASE + 60;      // 85s

const LOCKED_IN_DEFAULTS = {
  0:  180, // 105 Jumps Warm-Up — 3 mins
  1:  180, // Bicep Curls — 3 mins
  2:  180, // Lateral Raises — 3 mins
  3:  180, // Hammer Curls — 3 mins
  4:  180, // Ground to Overhead — 3 mins
  5:  180, // Push-Ups — 3 mins
  6:  CORE_BASE, // Core Circuit Round 1
  7:  CORE_BASE, // Core Circuit Round 2
  8:  CORE_BASE, // Core Circuit Round 3
  9:  CORE_BASE, // Core Circuit Round 4
  10: CORE_BASE, // Core Circuit Round 5
  11: CORE_BASE, // Core Circuit Round 6
  12: CORE_LAST, // Core Circuit Round 7 + Ab Hold (extra minute)
  13: 180, // Squats / Bulgarian Split Squats — 3 mins
};

function getLockedInDefault(index) {
  return LOCKED_IN_DEFAULTS[index] ?? 180;
}

function getStandardDefault(ex) {
  // Honors builder/AI fields such as duration_seconds so the detail page matches the player.
  return normalizeExercise(ex).duration;
}

const clampReps = (value) => Math.min(999, Math.max(1, Math.round(Number(value) || 10)));

function getDefaultReps(ex) {
  return clampReps(firstNumber(ex?.reps));
}

export default function WorkoutDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, userData } = useAuth();
  const calorieProfile = useCalorieProfile(userData);
  const prefs = accountStorage(user?.uid);
  const durationKey = `xfit_durations_${id}`;
  const repsKey = `xfit_reps_${id}`;
  const setsKey = `xfit_sets_${id}`;
  const restsKey = `xfit_rests_${id}`;
  const modeKey = `xfit_prep_mode_${id}`;
  const totalKey = 'xfit_total_duration_' + id;
  const isLockedIn = id === 'locked-in';

  const [customDurations, setCustomDurations] = useState({});
  const [customReps, setCustomReps] = useState({});
  const [customSets, setCustomSets] = useState({});
  const [customRests, setCustomRests] = useState({});
  const [prepMode, setPrepMode] = useState(MODE_TIME);
  const [justSaved, setJustSaved] = useState(false);
  const [formExercise, setFormExercise] = useState(null);

  const { data: workout, isLoading } = useQuery({
    queryKey: ['workout', id, user?.uid],
    queryFn: async () => {
      try {
        const snap = await getDoc(doc(db, 'workouts', id));
        if (snap.exists()) {
          const remote = { id: snap.id, ...snap.data(), isCustom: false };
          cacheWorkout(remote, user?.uid);
          return remote;
        }
        // AI-saved and builder workouts live under the user, but are linked from
        // the plan, Home and the library grid. Resolve them here so those links
        // reach the same pre-workout page as catalog workouts.
        if (user) {
          const customSnap = await getDoc(doc(db, 'users', user.uid, 'customWorkouts', id));
          if (customSnap.exists()) {
            const custom = { id: customSnap.id, ...customSnap.data(), isCustom: true };
            cacheWorkout(custom, user.uid);
            return custom;
          }
        }
        return findBuiltinWorkout(id) || findCachedWorkout(id, user?.uid);
      } catch (error) {
        console.warn('Workout detail is offline; using the cached copy.', error);
        return findCachedWorkout(id, user?.uid) || findBuiltinWorkout(id);
      }
    },
    enabled: !!id,
  });
  const isCustom = !!workout?.isCustom;
  const resume = resumeForWorkout(resumeCard(user?.uid), workout?.id, isCustom);
  const isRepsMode = prepMode === MODE_REPS;

  // Load the saved slider values once the workout resolves (and when navigating
  // between workouts), adjusting state during render instead of in an effect.
  const [loadedFor, setLoadedFor] = useState(null);
  if (workout && loadedFor !== workout.id) {
    setLoadedFor(workout.id);
    const readMap = (key) => {
      try {
        const parsed = JSON.parse(prefs.getItem(key) || 'null');
        return parsed && typeof parsed === 'object' ? parsed : {};
      } catch {
        prefs.removeItem(key);
        return {};
      }
    };
    setCustomDurations(readMap(durationKey));
    setCustomReps(readMap(repsKey));
    setCustomSets(readMap(setsKey));
    setCustomRests(readMap(restsKey));
    try {
      setPrepMode(normalizePrepMode(prefs.getItem(modeKey)) || MODE_TIME);
    } catch {
      setPrepMode(MODE_TIME);
    }
  }

  const getDefaultDuration = (ex, i) => {
    const raw = isLockedIn ? getLockedInDefault(i) : getStandardDefault(ex)
    return Math.min(MAX_EXERCISE_SECONDS, Math.max(MIN_EXERCISE_SECONDS, Math.round(Number(raw) || MIN_EXERCISE_SECONDS)))
  }

  const getDuration = (ex, i) => {
    const raw = customDurations[i] !== undefined ? customDurations[i] : getDefaultDuration(ex, i)
    return Math.min(MAX_EXERCISE_SECONDS, Math.max(MIN_EXERCISE_SECONDS, Math.round(Number(raw) || MIN_EXERCISE_SECONDS)))
  }

  const getReps = (ex, i) =>
    customReps[i] !== undefined ? clampReps(customReps[i]) : getDefaultReps(ex);

  const getSets = (ex, i) => {
    const raw = customSets[i] !== undefined ? customSets[i] : (Number(ex?.sets) || 1);
    return Math.min(20, Math.max(1, Math.round(Number(raw) || 1)));
  };

  const getRest = (ex, i) => {
    const fallback = ex?.rest_seconds != null ? Number(ex.rest_seconds) : (isRepsMode ? 15 : 30);
    const raw = customRests[i] !== undefined ? customRests[i] : fallback;
    return Math.min(300, Math.max(0, Math.round(Number(raw) || 0)));
  };

  const handleSave = () => {
    try {
      prefs.setItem(durationKey, JSON.stringify(customDurations));
      prefs.setItem(repsKey, JSON.stringify(customReps));
      prefs.setItem(setsKey, JSON.stringify(customSets));
      prefs.setItem(restsKey, JSON.stringify(customRests));
      prefs.setItem(modeKey, prepMode);
    } catch {
      // Private mode: the current session still uses these values.
    }
    try {
      prefs.setItem(totalKey, String(totalCustomMins));
    } catch { /* storage may be disabled */ }
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2000);
  };

  // Reset a single exercise to its default in the active tab.
  const handleReset = (ex, i) => {
    setCustomDurations((prev) => ({ ...prev, [i]: getDefaultDuration(ex, i) }));
    setCustomReps((prev) => ({ ...prev, [i]: getDefaultReps(ex) }));
    setCustomSets((prev) => { const next = { ...prev }; delete next[i]; return next; });
    setCustomRests((prev) => { const next = { ...prev }; delete next[i]; return next; });
  };

  // Reset ALL exercises to defaults and go back to the time sliders.
  const handleResetAll = () => {
    setCustomDurations({});
    setCustomReps({});
    setCustomSets({});
    setCustomRests({});
    setPrepMode(MODE_TIME);
    try {
      prefs.removeItem(durationKey);
      prefs.removeItem(repsKey);
      prefs.removeItem(setsKey);
      prefs.removeItem(restsKey);
      prefs.removeItem(modeKey);
      prefs.removeItem(totalKey);
    } catch { /* storage may be disabled */ }
  };

  // Send exactly the settings used for this preview to the player.
  const prep = {
    mode: prepMode,
    durations: workout?.exercises?.map(getDuration),
    reps: workout?.exercises?.map(getReps),
    sets: workout?.exercises?.map(getSets),
    rests: workout?.exercises?.map(getRest),
  };
  const { seconds: plannedSeconds, restSeconds } = workout ? plannedWorkoutTiming(workout, {
    prep,
    totalOverride: workout.exercises?.length ? null : prefs.getItem(totalKey),
  }) : { seconds: 0 };
  const totalCustomMins = Math.max(1, Math.round(plannedSeconds / 60));
  // Calories follow the duration currently on screen, not the fixed catalog
  // number. A one-minute version of a five-minute routine should not promise
  // the full workout's burn.
  const estimatedCalories = workout
    ? estimateWorkoutCalories(workout, plannedSeconds, { profile: calorieProfile, restSeconds })
    : 0;

  const buildPlayerUrl = () => {
    if (!workout) return '#';
    const base = isCustom ? `/player/custom/${workout.id}` : `/player/${workout.id}`;
    return `${base}${buildPrepQuery(prep)}`;
  };

  if (isLoading) return (
    <div className="min-h-dvh-screen bg-background">
      <div className="max-w-4xl mx-auto pt-[calc(1.5rem+var(--safe-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] md:pl-[max(2rem,env(safe-area-inset-left))] md:pr-[max(2rem,env(safe-area-inset-right))]">
        <div className="flex items-start gap-3">
          <div className="glass h-11 w-11 shrink-0 rounded-full animate-pulse" />
          <div className="min-w-0 flex-1 text-center">
            <div className="mx-auto mb-3 h-5 w-16 rounded-full bg-muted/60 animate-pulse" />
            <div className="mx-auto h-9 w-56 max-w-full rounded-xl bg-muted/60 animate-pulse" />
            <div className="mx-auto mt-3 h-4 w-28 rounded-lg bg-muted/40 animate-pulse" />
          </div>
          <div className="h-11 w-11 shrink-0" aria-hidden="true" />
        </div>
      </div>
      <div className="max-w-4xl mx-auto px-4 md:px-8 py-6 space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="glass rounded-2xl p-4 animate-pulse">
              <div className="mx-auto mb-2 h-5 w-5 rounded bg-muted/60" />
              <div className="mx-auto h-6 w-16 rounded bg-muted/60" />
              <div className="mx-auto mt-2 h-3 w-14 rounded bg-muted/40" />
            </div>
          ))}
        </div>
        <div className="glass rounded-2xl p-5 space-y-3 animate-pulse">
          <div className="h-5 w-28 rounded bg-muted/60" />
          <div className="h-4 w-full rounded bg-muted/40" />
          <div className="h-4 w-2/3 rounded bg-muted/40" />
        </div>
        <div className="space-y-3">
          <div className="h-6 w-32 rounded bg-muted/60 animate-pulse" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="glass rounded-2xl p-4 flex items-center gap-4 animate-pulse">
              <div className="h-11 w-11 rounded-full bg-muted/60 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-40 max-w-full rounded bg-muted/60" />
                <div className="h-3 w-24 rounded bg-muted/40" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
  if (id === 'locked-in') return <Navigate to="/workouts" replace />;
  if (!workout) return <NotFound
    title="Workout not found"
    message="This workout doesn’t exist or may have been removed."
    actionTo="/workouts"
    actionLabel="Browse workouts"
  />;

  const hasAnyCustom = isRepsMode
    || Object.keys(customDurations).length > 0
    || Object.keys(customReps).length > 0
    || Object.keys(customSets).length > 0
    || Object.keys(customRests).length > 0;
  const equipmentText = workoutEquipmentLabel(workout);
  const gearStatus = workoutEquipmentStatus(workout, userData);

  return (
    <div className="relative z-10 min-h-dvh-screen">
      {/* Header: the back arrow sits beside a centred title above the stats. */}
      <div className="relative z-10 max-w-4xl mx-auto pt-[calc(1.5rem+var(--safe-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] md:pl-[max(2rem,env(safe-area-inset-left))] md:pr-[max(2rem,env(safe-area-inset-right))]">
        <div className="flex items-start gap-3">
          <button onClick={() => navigateBack(navigate, '/workouts')} aria-label="Back" className="glass icon-button rounded-full w-11 h-11 shrink-0 flex items-center justify-center text-foreground hover:text-foreground">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <Badge className={`${typeColors[workout.type] || ''} border-0 mb-2 inline-flex text-[10px] uppercase tracking-wider`}>
              {workout.type}
            </Badge>
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight break-words text-center">{workout.title || workout.name}</h1>
            <p className="text-muted-foreground mt-1 capitalize">{workout.category?.replace(/_/g, ' ')}</p>
          </div>
          <span aria-hidden="true" className="w-11 shrink-0" />
        </div>
      </div>

      <div className="p-4 md:p-8 max-w-4xl mx-auto space-y-6 mt-2">
        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { icon: Clock,   label: 'Duration',  value: `${totalCustomMins} min` },
            { icon: Flame,   label: 'Calories',  value: `${estimatedCalories || '—'}` },
            { icon: Signal,  label: 'Level',     value: workout.difficulty },
            { icon: Dumbbell,label: 'Equipment', value: equipmentText },
          ].map(({ icon: Icon, label, value }) => (
            <GlassCard key={label} className="min-w-0 text-center py-3 px-2 sm:px-3">
              <Icon className="w-4 h-4 text-accent-ink mx-auto mb-1" />
              <div className="text-xs sm:text-sm font-bold capitalize leading-tight break-words" title={String(value)}>{value}</div>
              <div className="text-[10px] text-muted-foreground">{label}</div>
            </GlassCard>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground -mt-2">Calories are an estimate based on your profile and workout.</p>

        {gearStatus.missingLabels.length > 0 && (
          <div role="note" className="flex items-start gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-400/10 px-3.5 py-3 text-xs leading-relaxed text-amber-700 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">Equipment you might not have:</span>{' '}
              {gearStatus.missingLabels.join(', ')}. Update your equipment in Profile, or ask AI to swap in a session you can do.
            </p>
          </div>
        )}

        {/* Description */}
        <div>
          <h2 className="font-semibold mb-2">About this workout</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {workout.description || 'A great workout to challenge yourself.'}
          </p>
        </div>

        <WhyThisWorkout workout={workout} durationMinutes={totalCustomMins} />

        <ShortOnTimeCard workout={workout} durationMinutes={totalCustomMins} />

        <div className="mx-auto w-full max-w-sm space-y-1.5 text-center">
          <WorkoutModeToggle mode={prepMode} onChange={setPrepMode} />
          <p className="text-xs text-muted-foreground">
            {isRepsMode
              ? 'Set a rep target per set. Count with +, voice or camera where available.'
              : 'Set a countdown per set. Choose Count reps to use voice or camera.'}
          </p>
        </div>

        {/* Exercises */}
        {workout.exercises?.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <h2 className="font-semibold">Exercises ({workout.exercises.length})</h2>
              <div className="flex items-center gap-2">
                {/* Reset all button */}
                {hasAnyCustom && (
                  <button onClick={handleResetAll}
                    className="soft-button min-h-[40px] text-xs text-muted-foreground hover:text-foreground">
                    <RotateCcw className="w-3 h-3" /> Reset all
                  </button>
                )}
                {/* Save button */}
                <button onClick={handleSave}
                  className={`soft-button min-h-[40px] text-xs ${justSaved ? 'border-green-500/30 bg-green-500/20 text-green-400' : 'border-primary/30 bg-primary/15 text-accent-ink hover:bg-primary/25'}`}>
                  {justSaved ? <Check className="w-3 h-3" /> : <Save className="w-3 h-3" />}
                  {justSaved ? 'Saved!' : 'Save'}
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {workout.exercises.map((ex, i) => {
                const dur = getDuration(ex, i);
                const reps = getReps(ex, i);
                const sets = getSets(ex, i);
                const rest = getRest(ex, i);
                const defaultDur = getDefaultDuration(ex, i);
                const defaultReps = getDefaultReps(ex);
                const isCustomized = isRepsMode
                  ? (customReps[i] !== undefined && customReps[i] !== defaultReps) || customSets[i] !== undefined || customRests[i] !== undefined
                  : (customDurations[i] !== undefined && customDurations[i] !== defaultDur) || customSets[i] !== undefined || customRests[i] !== undefined;
                const mins = Math.floor(dur / 60), secs = dur % 60;
                const displayTime = mins > 0 ? `${mins}m${secs > 0 ? ' ' + secs + 's' : ''}` : `${secs}s`;
                const metric = isRepsMode ? `${sets} × ${reps} reps` : `${sets} × ${displayTime}`;
                const demo = vitalDemoForExercise(ex.name);

                return (
                  <motion.div key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04 }} className="glass rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#F7F7F8] ring-1 ring-black/5">
                          {demo?.video ? (
                            <video
                              src={demo.video}
                              poster={demo.poster}
                              className="h-full w-full object-contain bg-[#F7F7F8]"
                              autoPlay
                              muted
                              loop
                              playsInline
                              preload="metadata"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-primary/10 text-accent-ink">
                              <Dumbbell className="h-5 w-5" aria-hidden="true" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-start gap-1.5">
                            <span
                              aria-hidden="true"
                              className="mt-px flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-md bg-primary/15 px-1 text-[10px] font-bold leading-none text-accent-ink"
                            >
                              {i + 1}
                            </span>
                            <div className="min-w-0 font-medium text-sm leading-snug">{demo?.name || ex.name}
                              {movementFromExercise(ex.name) && (
                                <Camera className="ml-1.5 inline-block h-3.5 w-3.5 text-accent-ink" role="img" aria-label="Supports camera rep counting" />
                              )}
                            </div>
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            {sets} {sets === 1 ? 'set' : 'sets'} · {isRepsMode ? `${reps} reps` : displayTime} · {rest}s rest
                            {ex.weight ? ` · ${ex.weight}` : ''}
                          </div>
                          <button
                            type="button"
                            data-tour="form-check"
                            onClick={() => setFormExercise(ex.name)}
                            className="pill-button mt-1 border-primary/20 bg-primary/10 text-[10px] text-accent-ink hover:bg-primary/20"
                          >
                            <ScanFace className="h-3 w-3" /> Check Form
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-sm font-bold text-accent-ink ${isCustomized ? 'underline decoration-primary/50 underline-offset-4' : ''}`} title={isCustomized ? 'Edited' : undefined}>
                          {metric}
                        </span>
                        {/* Per-exercise reset button */}
                        {isCustomized && (
                          <button onClick={() => handleReset(ex, i)}
                            title="Reset to default"
                            className="icon-button h-9 w-9 text-muted-foreground hover:text-foreground">
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 px-1">
                      <label className="text-[10px] text-muted-foreground">
                        Sets
                        <div className="mt-1 flex items-center gap-2">
                          <input type="range" min={1} max={10} step={1} value={sets}
                            onChange={e => setCustomSets(prev => ({ ...prev, [i]: Number(e.target.value) }))}
                            style={{ '--range-progress': `${((sets - 1) / 9) * 100}%` }}
                            className="accent-range flex-1 h-1.5 cursor-pointer" />
                          <span className="w-6 text-right text-[11px] font-semibold text-foreground">{sets}</span>
                        </div>
                      </label>
                      <label className="text-[10px] text-muted-foreground">
                        Rest
                        <div className="mt-1 flex items-center gap-2">
                          <input type="range" min={0} max={180} step={5} value={rest}
                            onChange={e => setCustomRests(prev => ({ ...prev, [i]: Number(e.target.value) }))}
                            style={{ '--range-progress': `${(rest / 180) * 100}%` }}
                            className="accent-range flex-1 h-1.5 cursor-pointer" />
                          <span className="w-10 text-right text-[11px] font-semibold text-foreground">{rest}s</span>
                        </div>
                      </label>
                    </div>

                    {isRepsMode ? (
                      <div className="flex items-center gap-2 px-1">
                        <span className="text-[10px] text-muted-foreground w-10">Reps</span>
                        <input type="range" min={1} max={50} step={1} value={reps}
                          onChange={e => setCustomReps(prev => ({ ...prev, [i]: Number(e.target.value) }))}
                          style={{ '--range-progress': `${Math.min(100, Math.max(0, ((reps - 1) / 49) * 100))}%` }}
                          className="accent-range flex-1 h-1.5 cursor-pointer" />
                        <span className="text-[10px] text-muted-foreground w-8 text-right">{reps}</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 px-1">
                        <span className="text-[10px] text-muted-foreground w-10">Time</span>
                        <input type="range" min={MIN_EXERCISE_SECONDS} max={MAX_EXERCISE_SECONDS} step={15} value={dur}
                          onChange={e => setCustomDurations(prev => ({ ...prev, [i]: Number(e.target.value) }))}
                          style={{ '--range-progress': `${Math.min(100, Math.max(0, ((dur - MIN_EXERCISE_SECONDS) / (MAX_EXERCISE_SECONDS - MIN_EXERCISE_SECONDS)) * 100))}%` }}
                          className="accent-range flex-1 h-1.5 cursor-pointer" />
                        <span className="text-[10px] text-muted-foreground w-12 text-right">{displayTime}</span>
                      </div>
                    )}
                  </motion.div>
                );
              })}
            </div>
          </div>
        )}

        <Button className="w-full h-14 rounded-2xl text-lg font-bold gap-2"
          onClick={() => {
            if (prefs.getItem('xfit_voice_enabled') !== 'false') primeCoach();
            navigate(resume?.url || buildPlayerUrl());
          }}>
          <Play className="w-5 h-5" fill="currentColor" />
          {resume ? 'Resume workout' : `Start Workout · ${totalCustomMins} min`}
        </Button>
      </div>

      <FormCheck
        open={!!formExercise}
        exerciseName={formExercise}
        onClose={() => setFormExercise(null)}
      />
    </div>
  );
}
