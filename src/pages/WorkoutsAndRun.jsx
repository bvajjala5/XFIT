import { accountStorage } from '@/lib/accountStorage'
import { useState } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { db } from '@/lib/firestore';
import { deleteDoc, doc } from 'firebase/firestore/lite';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Search, Dumbbell, Footprints, ChevronRight, SlidersHorizontal, X, Sparkles, Clock, Target, AlertTriangle, Plus, Pencil } from 'lucide-react';
import WorkoutCard from '@/components/shared/WorkoutCard';
import { fetchCustomWorkouts, fetchWorkoutLibrary } from '@/lib/workoutCache';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { shareCustomWorkout } from '@/lib/workoutShareLink';
import { track } from '@/lib/usageAnalytics';
import { pickRecommendedWorkout, workoutTypeLabel } from '@/lib/workoutRecommendation';
import { VITAL_DEMOS } from '@/lib/vitalDemos';
import { equipmentLabel } from '@/lib/equipment';
import {
  allowedVitalDemos, classifyWorkouts, equipmentCardNote, equipmentWarningText,
  exerciseEquipmentStatus, workoutEquipmentStatus, workoutRequirementIds,
} from '@/lib/workoutPersonalization';
import ExerciseDemo from '@/components/workout/ExerciseDemo';
import { previewMinutes } from '@/lib/workoutPrep';
import useWorkoutLogs from '@/hooks/useWorkoutLogs';
import { localDateStr } from '@/lib/utils';
import { hapticImpactLight } from '@/lib/nativeApp';

const TYPES = ['All','hiit','strength','cardio','yoga','mobility'];
const DIFFICULTIES = ['All','beginner','intermediate','advanced'];
const MUSCLE_GROUPS = ['All','Chest','Back','Shoulders','Arms','Core','Legs','Glutes'];
const WORKOUT_TABS = [
  { key: 'forYou', label: 'For you' },
  { key: 'library', label: 'Library' },
  { key: 'mine', label: 'My workouts' },
];
// Searchable exercise cards: full Vital Animations 480p package.
const ALL_EXERCISES = [...VITAL_DEMOS];
const exerciseEquipmentText = (entry) => entry.equipmentLabel
  || (entry.equipment?.length ? entry.equipment.map((id) => equipmentLabel(id)).join(' · ') : 'Bodyweight');

// Compact filter chip shared by the collapsible panel.
const chipClass = (active) => `pill-button text-xs capitalize ${
  active ? 'border-transparent bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground' : ''
}`;

const createdSeconds = (workout) => {
  const value = workout?.created_at;
  if (value && typeof value === 'object' && typeof value.seconds === 'number') return value.seconds;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
};

function WorkoutCardSkeleton() {
  return (
    <div className="glass rounded-2xl overflow-hidden">
      <div className="w-full h-36 animate-pulse bg-secondary/60" />
      <div className="p-3 space-y-2">
        <div className="h-4 w-3/4 animate-pulse bg-secondary/60 rounded-xl" />
        <div className="h-3 w-1/2 animate-pulse bg-secondary/60 rounded-xl" />
      </div>
    </div>
  );
}

export default function WorkoutsAndRun() {
  const { user, userData } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState('forYou');
  const [search, setSearch] = useState('');
  const [type, setType] = useState('All');
  const [difficulty, setDifficulty] = useState('All')
  const [muscleGroup, setMuscleGroup] = useState('All');
  const [quick, setQuick] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sharingId, setSharingId] = useState(null);
  const [searchMode, setSearchMode] = useState('workouts');
  const [selectedExercise, setSelectedExercise] = useState(null);
  const [showGearWorkouts, setShowGearWorkouts] = useState(false);
  const [gearWarningHidden, setGearWarningHidden] = useState(false);
  const [showGearExercises, setShowGearExercises] = useState(false);
  const [gearExerciseWarningHidden, setGearExerciseWarningHidden] = useState(false);

  const { data: workouts = [], isLoading: workoutsLoading } = useQuery({
    queryKey: ['workouts'],
    queryFn: fetchWorkoutLibrary,
  });

  const { data: customWorkouts = [], isLoading: customLoading } = useQuery({
    queryKey: ['custom-workouts', user?.uid],
    queryFn: () => fetchCustomWorkouts(user.uid),
    enabled: !!user,
  });

  const { logs = [] } = useWorkoutLogs(user?.uid);

  const allWorkouts = [...workouts, ...customWorkouts];
  const isLoading = workoutsLoading || customLoading;
  const minutesOf = w => previewMinutes(w, accountStorage(user?.uid))

  const MUSCLE_MAP = {
    Chest: ['chest','push','press','fly'],
    Back: ['back','row','pull','lat','deadlift'],
    Shoulders: ['shoulder','overhead','lateral','delt'],
    Arms: ['bicep','tricep','curl','arm'],
    Core: ['core','ab','plank','crunch','twist'],
    Legs: ['squat','lunge','leg','quad','hamstring'],
    Glutes: ['glute','hip raise','bridge','bulgarian'],
  }

  // Library is the bundled / shared workout catalogue. Personal and AI-made
  // sessions live in My workouts so the two never blend into one long list.
  const filtered = workouts.filter(w => {
    const title = w.title || w.name || '';
    const matchSearch = !search || title.toLowerCase().includes(search.toLowerCase());
    const matchType = type === 'All' || w.type === type;
    const matchDiff = difficulty === 'All' || w.difficulty === difficulty;
    const matchMuscle = muscleGroup === 'All' || (MUSCLE_MAP[muscleGroup] || []).some(kw =>
      title.toLowerCase().includes(kw) ||
      w.category?.toLowerCase().includes(kw) ||
      w.exercises?.some(e => e.name?.toLowerCase().includes(kw))
    );
    const mins = minutesOf(w);
    const matchQuick = quick === 'short' ? mins <= 20
      : quick === 'no_equipment' ? workoutRequirementIds(w).length === 0
      : true;
    return matchSearch && matchType && matchDiff && matchMuscle && matchQuick;
  });

  // Split the matching workouts into doable-now vs needs-unowned-gear so the
  // grid stays personal by default while still pushing incompatible sessions
  // behind a clearly labelled "View more" option.
  const filteredGroups = classifyWorkouts(filtered, userData || {});
  const compatibleFiltered = filteredGroups.compatible.map((entry) => entry.workout);
  const gearFiltered = filteredGroups.incompatible.map((entry) => entry.workout);
  const visibleFiltered = showGearWorkouts ? [...compatibleFiltered, ...gearFiltered] : compatibleFiltered;
  const gearFilteredWarning = equipmentWarningText(filteredGroups.missingLabels);

  // Report matches rather than library size so the header and grid never
  // disagree, and surface the active filters with a one-tap reset.
  const activeFilters = [];
  if (search.trim()) activeFilters.push({ key: 'search', label: `“${search.trim()}”`, clear: () => setSearch('') });
  if (type !== 'All') activeFilters.push({ key: 'type', label: type, clear: () => setType('All') });
  if (difficulty !== 'All') activeFilters.push({ key: 'difficulty', label: difficulty, clear: () => setDifficulty('All') });
  if (muscleGroup !== 'All') activeFilters.push({ key: 'muscle', label: muscleGroup, clear: () => setMuscleGroup('All') });
  if (quick === 'short') activeFilters.push({ key: 'quick', label: 'Short (≤20 min)', clear: () => setQuick('') });
  if (quick === 'no_equipment') activeFilters.push({ key: 'quick', label: 'No equipment', clear: () => setQuick('') });
  const isFiltered = activeFilters.length > 0;
  // Counts the panel filters only; the search box has its own control.
  const filterCount = (type !== 'All' ? 1 : 0) + (difficulty !== 'All' ? 1 : 0) + (muscleGroup !== 'All' ? 1 : 0) + (quick ? 1 : 0);
  const resetFilters = () => { setSearch(''); setType('All'); setDifficulty('All'); setMuscleGroup('All'); setQuick(''); };

  const allowedExerciseNamesSet = new Set(allowedVitalDemos(userData || {}).map((entry) => entry.name));
  const exerciseMatches = ALL_EXERCISES.filter((entry) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return entry.name.toLowerCase().includes(q) || entry.slug.includes(q.replace(/\s+/g, '-'));
  });
  const compatibleExercises = exerciseMatches.filter((entry) => allowedExerciseNamesSet.has(entry.name));
  const gearExercises = exerciseMatches.filter((entry) => !allowedExerciseNamesSet.has(entry.name));
  const visibleExercises = showGearExercises ? [...compatibleExercises, ...gearExercises] : compatibleExercises;
  const gearExerciseLabels = [...new Set(gearExercises.flatMap((entry) => exerciseEquipmentStatus(entry, userData || {}).missingLabels))];

  const recommended = pickRecommendedWorkout(allWorkouts, {
    profile: userData,
    logs,
    dayKey: localDateStr(),
  });
  const recommendedGear = recommended ? workoutEquipmentStatus(recommended, userData || {}) : null;

  const quickPicks = (() => {
    if (!allWorkouts.length) return [];
    // Every quick option must be doable with the saved equipment (or have no
    // equipment answers yet, where all sessions remain eligible).
    const compatiblePool = allWorkouts.filter((w) => w?.id && workoutEquipmentStatus(w, userData || {}).compatible);
    const base = compatiblePool.filter((w) => w.id !== recommended?.id);
    const short = [...base].sort((a, b) => minutesOf(a) - minutesOf(b)).find((w) => minutesOf(w) <= 20);
    const recovery = base.find((w) => ['mobility', 'yoga'].includes(String(w.type || '').toLowerCase()));
    const goalMatch = pickRecommendedWorkout(base, { profile: userData, logs, dayKey: localDateStr() + '-alt' });
    const picks = [goalMatch, short, recovery].filter(Boolean);
    const seen = new Set([recommended?.id].filter(Boolean));
    return picks.filter((w) => {
      if (!w?.id || seen.has(w.id)) return false;
      seen.add(w.id);
      return true;
    }).slice(0, 3);
  })();

  const myWorkouts = [...customWorkouts].sort((a, b) => createdSeconds(b) - createdSeconds(a));

  const goalLabel = ({
    lose_weight: 'your weight-loss goal',
    build_muscle: 'your strength goal',
    improve_endurance: 'your endurance goal',
    flexibility: 'your mobility goal',
  })[userData?.fitness_goal] || 'your goals';

  const headerSubtitle = isLoading
    ? 'Loading workouts…'
    : tab === 'mine'
      ? `${myWorkouts.length} saved ${myWorkouts.length === 1 ? 'workout' : 'workouts'}`
      : tab === 'library' && isFiltered
        ? searchMode === 'exercises'
          ? `${visibleExercises.length} exercises match`
          : `${visibleFiltered.length} of ${workouts.length} workouts match`
        : `${allWorkouts.length} workouts available`;

  async function handleDeleteWorkout(workout) {
    if (!workout.isCustom) return;

    if (!confirm(`Are you sure you want to delete "${workout.title || workout.name}"?`)) return;

    try {
      await deleteDoc(doc(db, 'users', user.uid, 'customWorkouts', workout.id));
      qc.invalidateQueries({ queryKey: ['custom-workouts', user.uid] });
      toast.success('Workout deleted');
    } catch (err) {
      console.error(err);
      toast.error('Failed to delete workout');
    }
  }

  async function handleShareWorkout(workout) {
    setSharingId(workout.id);
    try {
      const result = await shareCustomWorkout(workout);
      // Only `channel` is allowlisted; the raw share result is never recorded.
      track('custom_workout_shared', { channel: 'link' });
      if (result === 'copied') toast.success('Workout link copied — send it to anyone');
      else if (result === 'failed') toast.error('Could not share workout');
    } finally {
      setSharingId(null);
    }
  }

  function selectTab(next) {
    if (next === tab) return;
    hapticImpactLight();
    setTab(next);
  }

  return (
    <div className="max-w-2xl mx-auto px-4 pt-5 pb-2 space-y-4 md:pb-8">

      {/* ── Header ───────────────────────────────────────────── */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <Link to="/plan" onClick={() => hapticImpactLight()} className="soft-button min-h-[44px] justify-self-start text-xs">
          Plan
        </Link>
        <div className="min-w-0 text-center">
          <h1 className="text-xl font-black flex items-center justify-center gap-2">
            <Dumbbell className="w-5 h-5 text-accent-ink"/> Workouts
          </h1>
          <p className="text-muted-foreground text-xs mt-0.5">{headerSubtitle}</p>
        </div>
        <Link to="/builder" onClick={() => hapticImpactLight()} className="soft-button min-h-[44px] justify-self-end text-xs">
          Build
        </Link>
      </div>

      {/* ── Three clear sections ─────────────────────────────── */}
      <div role="tablist" aria-label="Workouts sections" className="grid grid-cols-3 gap-1 rounded-2xl border border-border/60 bg-card/60 p-1">
        {WORKOUT_TABS.map(({ key, label }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              id={`workouts-tab-${key}`}
              aria-selected={active}
              aria-controls={`workouts-panel-${key}`}
              data-tour-tab={key === 'library' ? 'library' : undefined}
              data-tour={key === 'library' ? 'workouts-library-tab' : undefined}
              onClick={() => selectTab(key)}
              className={`flex min-h-10 items-center justify-center rounded-xl px-2 text-xs font-semibold transition-colors sm:text-sm ${
                active
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground'
              }`}
            >
              <span className="truncate">{label}</span>
              {key === 'mine' && myWorkouts.length > 0 && (
                <span className={`ml-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold tabular-nums ${active ? 'bg-primary-foreground/20' : 'bg-secondary'}`}>
                  {myWorkouts.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Run and the custom builder stay available, but as a small secondary row. */}
      {tab !== 'mine' && (
        <div className="grid grid-cols-2 gap-2">
          <Link
            to="/run"
            onClick={() => hapticImpactLight()}
            className="soft-button min-h-[38px] justify-center gap-1.5 px-3 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            <Footprints className="h-3.5 w-3.5" aria-hidden="true" /> Run tracker
          </Link>
          <Link
            to="/builder/manual"
            onClick={() => hapticImpactLight()}
            className="soft-button min-h-[38px] justify-center gap-1.5 px-3 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Custom workout
          </Link>
        </div>
      )}

      {/* ── For you ──────────────────────────────────────────── */}
      {tab === 'forYou' && (
        <div id="workouts-panel-forYou" role="tabpanel" aria-labelledby="workouts-tab-forYou" className="space-y-4">
          {workoutsLoading && !recommended ? (
            <div className="grid grid-cols-2 gap-3">
              {[1,2].map(i => <WorkoutCardSkeleton key={i} />)}
            </div>
          ) : recommended ? (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Start here</p>
                    <h2 className="text-sm font-bold text-foreground">Suggested for you</h2>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold text-accent-ink">
                    <Sparkles className="h-3 w-3" /> Matches {goalLabel}
                  </span>
                </div>

                <Link
                  to={`/workouts/${recommended.id}`}
                  onClick={() => {
                    hapticImpactLight();
                    track('workout_recommendation_opened', { workout_id: recommended.id, surface: 'workouts_tab' });
                  }}
                  className="block rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/12 via-card to-card p-4 shadow-sm transition-transform active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-accent-ink">Recommended today</p>
                      <h3 className="mt-1 text-lg font-black leading-tight text-foreground">{recommended.title || recommended.name}</h3>
                      <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                        {recommended.description || `A good ${workoutTypeLabel(recommended).toLowerCase()} session based on your profile.`}
                      </p>
                      {recommendedGear?.missingLabels?.length > 0 && (
                        <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-amber-400/10 px-2.5 py-2 text-[11px] leading-snug text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{equipmentCardNote(recommendedGear.missingLabels)}</span>
                        </p>
                      )}
                    </div>
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                      <ChevronRight className="h-5 w-5" />
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-secondary/70 px-2.5 py-1 font-medium text-foreground">
                      <Clock className="h-3 w-3 text-muted-foreground" /> {minutesOf(recommended)} min
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-secondary/70 px-2.5 py-1 font-medium text-foreground">
                      <Target className="h-3 w-3 text-muted-foreground" /> {workoutTypeLabel(recommended)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-secondary/70 px-2.5 py-1 font-medium capitalize text-foreground">
                      {recommended.difficulty || 'all levels'}
                    </span>
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <span className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">
                      View workout
                    </span>
                  </div>
                </Link>

                {quickPicks.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">More good options</p>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {quickPicks.map((w) => {
                        const reason = ['mobility', 'yoga'].includes(String(w.type || '').toLowerCase())
                          ? 'Recovery / mobility'
                          : minutesOf(w) <= 20
                            ? 'Short on time'
                            : 'Matches your goal';
                        return (
                          <Link
                            key={w.id}
                            to={`/workouts/${w.id}`}
                            onClick={() => {
                              hapticImpactLight();
                              track('workout_quick_pick_opened', { workout_id: w.id, surface: 'workouts_tab' });
                            }}
                            className="rounded-2xl border border-border/60 bg-card/70 p-3 transition-colors hover:bg-secondary/30 active:scale-[0.99]"
                          >
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-accent-ink">{reason}</p>
                            <p className="mt-1 text-sm font-bold leading-snug text-foreground line-clamp-2">{w.title || w.name}</p>
                            <p className="mt-1 text-[11px] text-muted-foreground">{minutesOf(w)} min · {workoutTypeLabel(w)}</p>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-3xl border border-dashed border-border/70 bg-card/40 px-4 py-10 text-center">
              <Dumbbell className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm text-muted-foreground">No workouts available right now.</p>
              <button type="button" onClick={() => selectTab('library')} className="soft-button mt-3 min-h-[40px] px-4 text-xs">
                Open Library
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Library ──────────────────────────────────────────── */}
      {tab === 'library' && (
        <div id="workouts-panel-library" role="tabpanel" aria-labelledby="workouts-tab-library" className="space-y-3">
          {searchMode === 'workouts' && !workoutsLoading && !search && (
            <div className="flex flex-wrap gap-2">
              {[
                { key: 'short', label: 'Short (10–20 min)' },
                { key: 'no_equipment', label: 'No equipment' },
                { key: 'beginner', label: 'Beginner' },
              ].map(({ key, label }) => {
                const active = key === 'beginner' ? difficulty === 'beginner' : quick === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      hapticImpactLight();
                      if (key === 'beginner') setDifficulty((d) => d === 'beginner' ? 'All' : 'beginner');
                      else setQuick((q) => q === key ? '' : key);
                    }}
                    className={chipClass(active)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {/* ── Search mode toggle: workouts vs individual exercises ── */}
          <div className="flex rounded-full border border-border/60 bg-card/60 p-1" role="group" aria-label="Search mode">
            {[['workouts', 'Workouts'], ['exercises', 'Exercises']].map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={searchMode === key}
                onClick={() => {
                  hapticImpactLight();
                  setSearchMode(key);
                }}
                className={`flex-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  searchMode === key
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* ── Search + filter toggle ───────────────────────────── */}
          <div className="flex items-center gap-2">
            <div data-tour="workout-search" className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground"/>
              <Input value={search} onChange={e => setSearch(e.target.value)}
                placeholder={searchMode === 'exercises' ? 'Search exercises...' : 'Search workouts...'}
                className="pl-9 bg-card border-border/60 h-10"/>
            </div>
            {searchMode === 'workouts' && (
            <button
              type="button" data-tour="workout-filters"
              onClick={() => {
                hapticImpactLight();
                setFiltersOpen(open => !open);
              }}
              aria-expanded={filtersOpen}
              aria-controls="workout-filters"
              className={`soft-button h-10 shrink-0 text-xs ${
                filtersOpen || filterCount
                  ? 'border-primary/30 bg-primary/10 text-accent-ink hover:text-accent-ink'
                  : ''
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Filters
              {filterCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                  {filterCount}
                </span>
              )}
            </button>
            )}
          </div>

          {/* Active filters */}
          {searchMode === 'workouts' && isFiltered && (
            <div className="flex flex-wrap items-center gap-2">
              {activeFilters.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => {
                    hapticImpactLight();
                    f.clear();
                  }}
                  aria-label={`Remove filter ${f.label}`}
                  className="pill-button border-primary/20 bg-primary/10 text-xs capitalize text-accent-ink hover:bg-primary/20"
                >
                  {f.label}
                  <X className="w-3 h-3" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  hapticImpactLight();
                  resetFilters();
                }}
                className="pill-button text-xs"
              >
                Reset filters
              </button>
            </div>
          )}

          {/* Collapsible filters — hidden by default so the grid fits the screen */}
          {searchMode === 'workouts' && filtersOpen && (
            <div id="workout-filters" className="space-y-3 rounded-2xl glass p-3">
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Type</p>
                <div className="flex flex-wrap gap-1.5">
                  {TYPES.map(t => (
                    <button key={t} type="button" aria-pressed={type===t} onClick={() => { hapticImpactLight(); setType(t); }} className={chipClass(type===t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Level</p>
                <div className="flex flex-wrap gap-1.5">
                  {DIFFICULTIES.map(d => (
                    <button key={d} type="button" aria-pressed={difficulty===d} onClick={() => { hapticImpactLight(); setDifficulty(d); }} className={chipClass(difficulty===d)}>
                      {d}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Muscle group</p>
                <div className="flex flex-wrap gap-1.5">
                  {MUSCLE_GROUPS.map(mg => (
                    <button key={mg} type="button" aria-pressed={muscleGroup===mg} onClick={() => { hapticImpactLight(); setMuscleGroup(mg); }} className={chipClass(muscleGroup===mg)}>
                      {mg}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {workoutsLoading && (
            <div className="grid grid-cols-2 gap-3">
              {[1,2,3,4,5,6].map(i => <WorkoutCardSkeleton key={i} />)}
            </div>
          )}

          {/* Exercise grid (search-by-exercise mode) */}
          {searchMode === 'exercises' && (
            <>
              {visibleExercises.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <Dumbbell className="w-10 h-10 mx-auto mb-3 opacity-30"/>
                  <p>{gearExercises.length > 0 && !showGearExercises ? 'No exercises match your equipment yet' : 'No exercises found'}</p>
                </div>
              ) : (
                <>
                  <p className="text-[11px] text-muted-foreground">
                    {showGearExercises
                      ? `${visibleExercises.length} exercises`
                      : `${visibleExercises.length} exercises that fit your equipment`}
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {visibleExercises.map((entry) => {
                      const poster = entry.poster;
                      const missingLabels = exerciseEquipmentStatus(entry, userData || {}).missingLabels;
                      return (
                        <button
                          key={entry.slug}
                          type="button"
                          onClick={() => {
                            hapticImpactLight();
                            setSelectedExercise(entry);
                          }}
                          className="glass overflow-hidden rounded-2xl text-left transition-transform active:scale-[0.99]"
                        >
                          <span className="relative block aspect-square w-full overflow-hidden bg-[#F7F7F8]">
                            <img
                              src={poster}
                              alt={`${entry.name} demo`}
                              loading="lazy"
                              decoding="async"
                              draggable={false}
                              className="absolute inset-0 h-full w-full object-contain bg-[#F7F7F8]"
                            />
                          </span>
                          <span className="block p-3">
                            <span className="block truncate text-sm font-bold">{entry.name}</span>
                            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                              {exerciseEquipmentText(entry)}
                            </span>
                            {missingLabels.length > 0 && (
                              <span className="mt-1 flex items-start gap-1 text-[10px] leading-snug text-amber-600 dark:text-amber-400">
                                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>Needs {missingLabels.join(', ')}</span>
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {gearExercises.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-border/50 bg-secondary/20 p-3">
                  {!gearExerciseWarningHidden && (
                    <div className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                      <span className="min-w-0 flex-1">
                        These exercises include equipment you might not have: {gearExerciseLabels.join(', ')}.
                      </span>
                      <button
                        type="button"
                        onClick={() => setGearExerciseWarningHidden(true)}
                        aria-label="Hide equipment note"
                        className="shrink-0 rounded-lg p-1 text-muted-foreground/70 hover:bg-secondary/60 hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        hapticImpactLight();
                        setShowGearExercises((value) => !value);
                      }}
                      aria-expanded={showGearExercises}
                      className="soft-button min-h-[36px] px-3 text-[11px] font-semibold"
                    >
                      {showGearExercises ? 'Hide exercises needing equipment' : `View more exercises (${gearExercises.length})`}
                    </button>
                    {gearExerciseWarningHidden && (
                      <button
                        type="button"
                        onClick={() => setGearExerciseWarningHidden(false)}
                        className="text-[11px] text-muted-foreground underline underline-offset-2"
                      >
                        Show note
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Workout grid */}
          {searchMode === 'workouts' && !workoutsLoading && (
            <>
              {visibleFiltered.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <Dumbbell className="w-10 h-10 mx-auto mb-3 opacity-30"/>
                  <p>{filtered.length === 0 ? 'No workouts found' : 'No workouts match your equipment yet'}</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {visibleFiltered.map((w) => {
                    const missingLabels = workoutEquipmentStatus(w, userData || {}).missingLabels;
                    return (
                      <WorkoutCard
                        key={w.id}
                        workout={w}
                        isCustom={w.isCustom}
                        note={equipmentCardNote(missingLabels)}
                        onDelete={handleDeleteWorkout}
                        onShare={handleShareWorkout}
                        sharing={sharingId === w.id}
                      />
                    );
                  })}
                </div>
              )}

              {gearFiltered.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-border/50 bg-secondary/20 p-3">
                  {!gearWarningHidden && (
                    <div className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                      <span className="min-w-0 flex-1">{gearFilteredWarning}</span>
                      <button
                        type="button"
                        onClick={() => setGearWarningHidden(true)}
                        aria-label="Hide equipment note"
                        className="shrink-0 rounded-lg p-1 text-muted-foreground/70 hover:bg-secondary/60 hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        hapticImpactLight();
                        setShowGearWorkouts((value) => !value);
                      }}
                      aria-expanded={showGearWorkouts}
                      className="soft-button min-h-[36px] px-3 text-[11px] font-semibold"
                    >
                      {showGearWorkouts ? 'Hide workouts needing equipment' : `View more workouts (${gearFiltered.length})`}
                    </button>
                    {gearWarningHidden && (
                      <button
                        type="button"
                        onClick={() => setGearWarningHidden(false)}
                        className="text-[11px] text-muted-foreground underline underline-offset-2"
                      >
                        Show note
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── My workouts ──────────────────────────────────────── */}
      {tab === 'mine' && (
        <div id="workouts-panel-mine" role="tabpanel" aria-labelledby="workouts-tab-mine" className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <Link
              to="/builder/manual"
              onClick={() => hapticImpactLight()}
              className="flex items-center gap-3 rounded-2xl border border-primary/25 bg-primary/10 px-3.5 py-3 transition-colors hover:bg-primary/15 active:scale-[0.99]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-foreground">Create manually</span>
                <span className="block text-[11px] text-muted-foreground">Pick exercises, sets and reps</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
            <Link
              to="/builder"
              onClick={() => hapticImpactLight()}
              className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card/70 px-3.5 py-3 transition-colors hover:bg-secondary/40 active:scale-[0.99]"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-accent-ink">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-foreground">Build with AI</span>
                <span className="block text-[11px] text-muted-foreground">Describe it and AI creates it</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </div>

          {customLoading ? (
            <div className="grid grid-cols-2 gap-3">
              {[1,2].map(i => <WorkoutCardSkeleton key={i} />)}
            </div>
          ) : myWorkouts.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border/70 bg-card/40 px-4 py-10 text-center">
              <Dumbbell className="w-10 h-10 mx-auto mb-3 opacity-30" aria-hidden="true" />
              <p className="text-sm font-semibold">No custom workouts yet</p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                Create one manually or describe it to Uttar AI. Your saved workouts show up here.
              </p>
            </div>
          ) : (
            <>
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Your saved workouts</p>
              <div className="grid grid-cols-2 gap-3">
                {myWorkouts.map((w) => {
                  const missingLabels = workoutEquipmentStatus(w, userData || {}).missingLabels;
                  return (
                    <WorkoutCard
                      key={w.id}
                      workout={w}
                      isCustom
                      note={equipmentCardNote(missingLabels)}
                      onDelete={handleDeleteWorkout}
                      onShare={handleShareWorkout}
                      sharing={sharingId === w.id}
                    />
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Exercise detail sheet */}
      {selectedExercise && (
        <div className="fixed inset-0 z-[70]">
          <button
            type="button"
            aria-label="Close exercise details"
            onClick={() => setSelectedExercise(null)}
            className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm"
          />
          <div className="pointer-events-none absolute inset-0 flex overflow-y-auto p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selectedExercise.name}
            className="glass pointer-events-auto relative m-auto w-full max-w-sm space-y-3 rounded-3xl p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-base font-bold">{selectedExercise.name}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {selectedExercise.equipmentLabel
                    || (selectedExercise.equipment.length
                      ? selectedExercise.equipment.map((id) => equipmentLabel(id)).join(' · ')
                      : 'Bodyweight — no equipment')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedExercise(null)}
                aria-label="Close exercise details"
                className="soft-button h-9 w-9 shrink-0 px-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ExerciseDemo exerciseName={selectedExercise.name} />
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
