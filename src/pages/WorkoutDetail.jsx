import { useState } from 'react';
import { useParams, useNavigate, Navigate } from 'react-router-dom';
import { db } from '@/lib/firestore';
import { doc, getDoc } from 'firebase/firestore/lite';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, Play, Clock, Flame, Dumbbell, Signal, Save, Check, RotateCcw, ScanFace } from 'lucide-react';
import { motion } from 'framer-motion';
import GlassCard from '@/components/shared/GlassCard';
import NotFound from '@/components/shared/NotFound';
import { findBuiltinWorkout } from '@/lib/workoutLibrary';
import { cacheWorkout, findCachedWorkout } from '@/lib/workoutCache';
import { normalizeExercise, plannedWorkoutSeconds } from '@/lib/exerciseTiming';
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

export default function WorkoutDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const storageKey = `xfit_durations_${id}`;
  const isLockedIn = id === 'locked-in';

  const [customDurations, setCustomDurations] = useState({});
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
        // AI-saved and builder workouts live under the user, but are linked from the same
        // library grid as global workouts. Resolve them here so the detail page doesn't 404.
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

  // Load the saved slider values once the workout resolves (and when navigating
  // between workouts), adjusting state during render instead of in an effect.
  const [loadedFor, setLoadedFor] = useState(null);
  if (workout && loadedFor !== workout.id) {
    setLoadedFor(workout.id);
    let value = {};
    const stored = localStorage.getItem(storageKey);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        value = parsed && typeof parsed === 'object' ? parsed : {};
      } catch {
        localStorage.removeItem(storageKey);
        value = {};
      }
    }
    setCustomDurations(value);
  }

  const getDefaultDuration = (ex, i) =>
    isLockedIn ? getLockedInDefault(i) : getStandardDefault(ex);

  const getDuration = (ex, i) =>
    customDurations[i] !== undefined ? customDurations[i] : getDefaultDuration(ex, i);


  const handleSave = () => {
    localStorage.setItem(storageKey, JSON.stringify(customDurations));
    // Also save total duration so workout cards can display it correctly
    const totalSecs = workout?.exercises?.reduce((s, ex, i) => {
      const d = customDurations[i] !== undefined ? customDurations[i] : getDefaultDuration(ex, i);
      return s + d;
    }, 0) || 0;
    localStorage.setItem('xfit_total_duration_' + id, String(Math.round(totalSecs / 60)));
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 2000);
  };

  // Reset a single exercise to its default
  const handleReset = (ex, i) => {
    const defaultDur = getDefaultDuration(ex, i);
    setCustomDurations(prev => ({ ...prev, [i]: defaultDur }));
  };

  // Reset ALL exercises to defaults
  const handleResetAll = () => {
    setCustomDurations({});
    localStorage.removeItem(storageKey);
    localStorage.removeItem('xfit_total_duration_' + id);
  };

  let savedTotalOverride = null;
  try { savedTotalOverride = localStorage.getItem('xfit_total_duration_' + id); } catch {}
  const customDurationList = workout?.exercises?.map((_, i) => customDurations[i]) ?? null;
  const plannedSeconds = workout
    ? plannedWorkoutSeconds(workout, { durationOverrides: customDurationList, totalOverride: savedTotalOverride })
    : 0;
  const totalCustomMins = Math.max(1, Math.round(plannedSeconds / 60));

  const buildPlayerUrl = () => {
    if (!workout) return '#';
    const durations = workout.exercises?.map((ex, i) => getDuration(ex, i));
    const base = isCustom ? `/player/custom/${workout.id}` : `/player/${workout.id}`;
    return `${base}?durations=${encodeURIComponent(JSON.stringify(durations))}`;
  };

  if (isLoading) return (
    <div className="flex items-center justify-center min-h-dvh-screen">
      <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
    </div>
  );
  if (id === 'locked-in') return <Navigate to="/workouts" replace />;
  if (!workout) return <NotFound
    title="Workout not found"
    message="This workout doesn’t exist or may have been removed."
    actionTo="/workouts"
    actionLabel="Browse workouts"
  />;

  const hasAnyCustom = Object.keys(customDurations).length > 0;

  return (
    <div className="relative z-10 min-h-dvh-screen">
      {/* Header: the back arrow sits beside a centred title above the stats. */}
      <div className="relative z-10 max-w-4xl mx-auto pt-[calc(1.5rem+env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] md:pl-[max(2rem,env(safe-area-inset-left))] md:pr-[max(2rem,env(safe-area-inset-right))]">
        <div className="flex items-start gap-3">
          <button onClick={() => navigate(-1)} aria-label="Back" className="glass icon-button rounded-full w-11 h-11 shrink-0 flex items-center justify-center text-foreground hover:text-foreground">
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
            { icon: Flame,   label: 'Calories',  value: `${workout.calories_estimate || '—'}` },
            { icon: Signal,  label: 'Level',     value: workout.difficulty },
            { icon: Dumbbell,label: 'Equipment', value: workout.equipment || 'None' },
          ].map(({ icon: Icon, label, value }) => (
            <GlassCard key={label} className="min-w-0 text-center py-3 px-2 sm:px-3">
              <Icon className="w-4 h-4 text-accent-ink mx-auto mb-1" />
              <div className="text-xs sm:text-sm font-bold capitalize leading-tight break-words" title={String(value)}>{value}</div>
              <div className="text-[10px] text-muted-foreground">{label}</div>
            </GlassCard>
          ))}
        </div>

        {/* Description */}
        <div>
          <h2 className="font-semibold mb-2">About this workout</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {workout.description || 'A great workout to challenge yourself.'}
          </p>
        </div>

        <WhyThisWorkout workout={workout} durationMinutes={totalCustomMins} />

        <ShortOnTimeCard workout={workout} durationMinutes={totalCustomMins} />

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
                const defaultDur = getDefaultDuration(ex, i);
                const isCustomized = customDurations[i] !== undefined && customDurations[i] !== defaultDur;
                const mins = Math.floor(dur / 60), secs = dur % 60;
                const displayTime = mins > 0 ? `${mins}m${secs > 0 ? ' ' + secs + 's' : ''}` : `${secs}s`;

                return (
                  <motion.div key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04 }} className="glass rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-accent-ink text-sm font-bold shrink-0">
                          {i + 1}
                        </div>
                        <div>
                          <div className="font-medium text-sm">{ex.name}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {ex.reps ? `${ex.reps} reps` : ''}
                            {ex.weight ? ` · ${ex.weight}` : ''}
                          </div>
                          <button
                            type="button"
                            onClick={() => setFormExercise(ex.name)}
                            className="pill-button mt-1 border-primary/20 bg-primary/10 text-[10px] text-accent-ink hover:bg-primary/20"
                          >
                            <ScanFace className="h-3 w-3" /> Check Form
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-bold text-accent-ink ${isCustomized ? 'underline decoration-primary/50 underline-offset-4' : ''}`} title={isCustomized ? 'Edited duration' : undefined}>
                          {displayTime}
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
                    <div className="flex items-center gap-2 px-1">
                      <span className="text-[10px] text-muted-foreground w-6">15s</span>
                      <input type="range" min={15} max={600} step={15} value={dur}
                        onChange={e => setCustomDurations(prev => ({ ...prev, [i]: Number(e.target.value) }))}
                        style={{ '--range-progress': `${Math.min(100, Math.max(0, ((dur - 15) / 585) * 100))}%` }}
                        className="accent-range flex-1 h-1.5 cursor-pointer" />
                      <span className="text-[10px] text-muted-foreground w-8 text-right">10m</span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        )}

        <Button className="w-full h-14 rounded-2xl text-lg font-bold gap-2"
          onClick={() => navigate(buildPlayerUrl())}>
          <Play className="w-5 h-5" fill="currentColor" />
          Start Workout · {totalCustomMins} min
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
