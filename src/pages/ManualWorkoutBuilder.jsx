import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/lib/AuthContext'
import { useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle, ArrowDown, ArrowUp, Check, ChevronLeft, Dumbbell, Loader2, Minus, Play, Plus, Save, Search, Trash2, X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { saveManualWorkout } from '@/lib/aiPlans'
import { cacheWorkout } from '@/lib/workoutCache'
import { exerciseEquipmentStatus } from '@/lib/workoutPersonalization'
import { vitalDemoForExercise } from '@/lib/vitalDemos'
import { plannedWorkoutMinutes } from '@/lib/exerciseTiming'
import { track } from '@/lib/usageAnalytics'
import {
  MANUAL_BODY_PART_FILTERS, MANUAL_DIFFICULTIES, MANUAL_EXERCISE_CATALOG, MANUAL_LIMITS,
  MANUAL_MAX_EXERCISES, MANUAL_TYPES, makeManualExercise, manualTotalSets, manualWorkoutErrors,
  moveManualExercise,
} from '@/lib/manualWorkout'

const TYPE_LABELS = {
  strength: 'Strength',
  hiit: 'HIIT',
  cardio: 'Cardio',
  yoga: 'Yoga',
  mobility: 'Mobility',
}

const capitalize = (value = '') => String(value).charAt(0).toUpperCase() + String(value).slice(1)

const chipClass = (active) => `pill-button text-xs capitalize ${
  active ? 'border-transparent bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground' : ''
}`

function NumberStepper({ label, value, display, min, max, step = 1, onChange }) {
  const decrease = () => onChange(Math.max(min, value - step))
  const increase = () => onChange(Math.min(max, value + step))
  return (
    <div>
      <p className="text-center text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <div className="mt-1 flex items-center justify-between rounded-xl border border-border/60 bg-background/50">
        <button
          type="button"
          aria-label={`Decrease ${label.toLowerCase()}`}
          onClick={decrease}
          disabled={value <= min}
          className="grid h-11 w-9 place-items-center rounded-l-xl text-foreground transition-colors hover:bg-secondary/60 disabled:opacity-30"
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <span className="min-w-0 flex-1 text-center text-sm font-bold tabular-nums">{display ?? value}</span>
        <button
          type="button"
          aria-label={`Increase ${label.toLowerCase()}`}
          onClick={increase}
          disabled={value >= max}
          className="grid h-11 w-9 place-items-center rounded-r-xl text-foreground transition-colors hover:bg-secondary/60 disabled:opacity-30"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

export default function ManualWorkoutBuilder() {
  const { user, userData } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [name, setName] = useState('')
  const [type, setType] = useState('strength')
  const [difficulty, setDifficulty] = useState('intermediate')
  const [exercises, setExercises] = useState([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [selectedNames, setSelectedNames] = useState([])
  const [pickerQuery, setPickerQuery] = useState({ search: '', part: 'all', limit: 60 })
  const [saving, setSaving] = useState(null)

  const existingNames = useMemo(() => new Set(exercises.map((exercise) => exercise.name)), [exercises])

  const filteredCatalog = useMemo(() => {
    const q = pickerQuery.search.trim().toLowerCase()
    return MANUAL_EXERCISE_CATALOG.filter((entry) => {
      if (pickerQuery.part !== 'all' && entry.bodyPartGroup !== pickerQuery.part) return false
      if (!q) return true
      return entry.name.toLowerCase().includes(q)
        || entry.bodyPart.toLowerCase().includes(q)
        || entry.target.toLowerCase().includes(q)
        || entry.equipmentLabel.toLowerCase().includes(q)
    })
  }, [pickerQuery.search, pickerQuery.part])
  const visibleCatalog = filteredCatalog.slice(0, pickerQuery.limit)

  const totalSets = manualTotalSets(exercises)
  const estimatedMinutes = exercises.length ? plannedWorkoutMinutes({ exercises }) : 0
  const exerciseSummary = `${exercises.length} ${exercises.length === 1 ? 'exercise' : 'exercises'} · ${totalSets} ${totalSets === 1 ? 'set' : 'sets'}`

  useEffect(() => {
    if (!pickerOpen) return undefined
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      setPickerOpen(false)
      setSelectedNames([])
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pickerOpen])

  function openPicker() {
    setPickerQuery({ search: '', part: 'all', limit: 60 })
    setSelectedNames([])
    setPickerOpen(true)
  }

  function closePicker() {
    setPickerOpen(false)
    setSelectedNames([])
  }

  function toggleSelected(exerciseName) {
    setSelectedNames((prev) => (
      prev.includes(exerciseName)
        ? prev.filter((item) => item !== exerciseName)
        : [...prev, exerciseName]
    ))
  }

  function addSelected() {
    if (!selectedNames.length) return
    const room = MANUAL_MAX_EXERCISES - exercises.length
    if (room <= 0) {
      toast.error(`A workout can have up to ${MANUAL_MAX_EXERCISES} exercises`)
      return
    }
    const additions = selectedNames
      .filter((exerciseName) => !existingNames.has(exerciseName))
      .slice(0, room)
      .map((exerciseName) => makeManualExercise(exerciseName))
    if (!additions.length) return
    setExercises((prev) => [...prev, ...additions])
    if (selectedNames.length > room) {
      toast.info(`Added ${room} — ${MANUAL_MAX_EXERCISES} is the exercise limit`)
    }
    closePicker()
  }

  function updateExercise(exerciseName, patch) {
    setExercises((prev) => prev.map((exercise) => (
      exercise.name === exerciseName ? { ...exercise, ...patch } : exercise
    )))
  }

  function moveExercise(index, direction) {
    setExercises((prev) => moveManualExercise(prev, index, direction))
  }

  function removeExercise(exerciseName) {
    setExercises((prev) => prev.filter((exercise) => exercise.name !== exerciseName))
  }

  async function handleSave(startNow) {
    if (!user || saving) return
    const draft = { name, type, difficulty, exercises }
    const errors = manualWorkoutErrors(draft)
    if (errors.length) {
      toast.error(errors[0])
      return
    }
    setSaving(startNow ? 'start' : 'save')
    try {
      const { id, workout } = await saveManualWorkout(user.uid, draft)
      cacheWorkout({ ...workout, id, isCustom: true }, user.uid)
      queryClient.invalidateQueries({ queryKey: ['custom-workouts', user.uid] })
      queryClient.invalidateQueries({ queryKey: ['goal-context', user.uid] })
      track('custom_workout_saved', { source: 'manual' })
      toast.success('Custom workout saved')
      navigate(startNow ? `/workouts/${id}` : '/workouts')
    } catch (error) {
      console.error(error)
      toast.error(error?.message || 'Could not save workout')
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 pt-5 pb-2 md:pb-8">
      {/* Header */}
      <div className="relative flex items-center justify-center">
        <Link
          to="/workouts"
          aria-label="Back to Workouts"
          className="icon-button absolute left-0 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <div className="px-12 text-center">
          <h1 className="flex items-center justify-center gap-2 text-2xl font-bold">
            <Dumbbell className="h-6 w-6 text-accent-ink" aria-hidden="true" />
            Custom Workout
          </h1>
          <p className="text-sm text-muted-foreground">Build your own from the exercise library</p>
        </div>
      </div>

      {/* Name, type and level */}
      <section className="glass space-y-3 rounded-3xl p-4">
        <div>
          <label htmlFor="manual-workout-name" className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Workout name
          </label>
          <Input
            id="manual-workout-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            placeholder="e.g. Push Day A"
            className="mt-1.5 h-12 rounded-xl border-border/60 bg-background/60 text-base font-bold"
          />
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Type</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Workout type">
            {MANUAL_TYPES.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={type === option}
                onClick={() => setType(option)}
                className={chipClass(type === option)}
              >
                {TYPE_LABELS[option]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Level</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Difficulty level">
            {MANUAL_DIFFICULTIES.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={difficulty === option}
                onClick={() => setDifficulty(option)}
                className={chipClass(difficulty === option)}
              >
                {capitalize(option)}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Exercise list */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold">
            Exercises {exercises.length > 0 && <span className="font-normal text-muted-foreground">({exercises.length})</span>}
          </h2>
          {exercises.length > 0 && (
            <span className="text-xs text-muted-foreground">~{estimatedMinutes} min</span>
          )}
        </div>

        {exercises.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border/70 bg-card/40 px-4 py-8 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/12 text-accent-ink">
              <Dumbbell className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm font-semibold">No exercises yet</p>
            <p className="mx-auto mt-1 max-w-xs text-xs text-muted-foreground">
              Add exercises from the library, then set your own sets, reps and rest.
            </p>
            <Button type="button" onClick={openPicker} className="mt-4 min-h-11 rounded-xl px-5">
              <Plus className="h-4 w-4" aria-hidden="true" /> Add exercises
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {exercises.map((exercise, index) => {
              const demo = vitalDemoForExercise(exercise.name)
              const equipmentText = demo?.equipmentLabel || 'Bodyweight'
              const reps = Math.round(Number(exercise.reps) || 10)
              const sets = Math.round(Number(exercise.sets) || 3)
              const rest = Math.round(Number(exercise.rest_seconds) || 0)
              return (
                <article key={exercise.name} className="glass rounded-2xl p-3">
                  <div className="flex items-start gap-3">
                    {demo?.poster ? (
                      <img
                        src={demo.poster}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        className="h-14 w-14 shrink-0 rounded-xl bg-[#F7F7F8] object-contain ring-1 ring-black/5"
                      />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-accent-ink">
                        <Dumbbell className="h-5 w-5" aria-hidden="true" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-1.5">
                        <span
                          aria-hidden="true"
                          className="mt-px flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-md bg-primary/15 px-1 text-[10px] font-bold leading-none text-accent-ink"
                        >
                          {index + 1}
                        </span>
                        <p className="min-w-0 break-words text-sm font-bold leading-snug">{exercise.name}</p>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-muted-foreground">{equipmentText}</p>
                    </div>
                    <div className="flex shrink-0 items-center">
                      <button
                        type="button"
                        aria-label={`Move ${exercise.name} up`}
                        onClick={() => moveExercise(index, -1)}
                        disabled={index === 0}
                        className="grid h-9 w-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground disabled:opacity-25"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${exercise.name} down`}
                        onClick={() => moveExercise(index, 1)}
                        disabled={index === exercises.length - 1}
                        className="grid h-9 w-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground disabled:opacity-25"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${exercise.name}`}
                        onClick={() => removeExercise(exercise.name)}
                        className="grid h-9 w-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <NumberStepper
                      label="Sets"
                      value={sets}
                      min={MANUAL_LIMITS.sets.min}
                      max={MANUAL_LIMITS.sets.max}
                      onChange={(value) => updateExercise(exercise.name, { sets: value })}
                    />
                    <NumberStepper
                      label="Reps"
                      value={reps}
                      min={MANUAL_LIMITS.reps.min}
                      max={MANUAL_LIMITS.reps.max}
                      onChange={(value) => updateExercise(exercise.name, { reps: String(value) })}
                    />
                    <NumberStepper
                      label="Rest"
                      value={rest}
                      display={`${rest}s`}
                      min={MANUAL_LIMITS.rest.min}
                      max={MANUAL_LIMITS.rest.max}
                      step={15}
                      onChange={(value) => updateExercise(exercise.name, { rest_seconds: value })}
                    />
                  </div>
                </article>
              )
            })}

            <button
              type="button"
              onClick={openPicker}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-border/70 bg-card/40 text-sm font-semibold text-accent-ink transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add exercise
            </button>
          </div>
        )}
      </section>

      {/* Summary + actions */}
      <section className="glass space-y-3 rounded-3xl p-4">
        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>{exerciseSummary}</span>
          <span className="font-semibold text-foreground">~{estimatedMinutes} min</span>
        </div>
        <div className="flex gap-3">
          <Button
            type="button"
            variant="outline"
            className="min-h-12 flex-1 rounded-xl"
            onClick={() => handleSave(false)}
            disabled={!!saving}
          >
            {saving === 'save'
              ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              : <Save className="h-4 w-4" aria-hidden="true" />}
            {saving === 'save' ? 'Saving…' : 'Save for later'}
          </Button>
          <Button
            type="button"
            className="min-h-12 flex-1 rounded-xl"
            onClick={() => handleSave(true)}
            disabled={!!saving}
          >
            {saving === 'start'
              ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              : <Play className="h-4 w-4 fill-current" aria-hidden="true" />}
            {saving === 'start' ? 'Saving…' : 'Start now'}
          </Button>
        </div>
      </section>

      {/* Exercise picker */}
      {pickerOpen && (
        <div className="fixed inset-0 z-[85] flex items-end justify-center sm:items-center sm:p-4">
          <button
            type="button"
            aria-label="Close exercise picker"
            onClick={closePicker}
            className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Add exercises"
            className="relative z-10 flex h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-border/60 bg-background shadow-2xl sm:h-[min(85dvh,760px)] sm:rounded-3xl"
          >
            <div className="flex items-center gap-2 border-b border-border/60 px-4 py-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-bold">Add exercises</h2>
                <p className="text-[11px] text-muted-foreground">
                  {filteredCatalog.length} {filteredCatalog.length === 1 ? 'exercise' : 'exercises'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close exercise picker"
                onClick={closePicker}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2 border-b border-border/60 px-4 py-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  value={pickerQuery.search}
                  onChange={(event) => setPickerQuery((prev) => ({ ...prev, search: event.target.value, limit: 60 }))}
                  placeholder="Search exercises..."
                  aria-label="Search exercises"
                  className="h-10 border-border/60 bg-background/60 pl-9"
                />
              </div>
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                {MANUAL_BODY_PART_FILTERS.map((filter) => {
                  const active = pickerQuery.part === filter.key
                  return (
                    <button
                      key={filter.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPickerQuery((prev) => ({ ...prev, part: filter.key, limit: 60 }))}
                      className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-transparent bg-primary text-primary-foreground'
                          : 'border-border/60 bg-card/60 text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {filter.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3">
              {visibleCatalog.length === 0 ? (
                <div className="px-4 py-12 text-center text-muted-foreground">
                  <Dumbbell className="mx-auto mb-3 h-10 w-10 opacity-30" aria-hidden="true" />
                  <p className="text-sm">No exercises found</p>
                </div>
              ) : (
                visibleCatalog.map((entry) => {
                  const alreadyAdded = existingNames.has(entry.name)
                  const selected = selectedNames.includes(entry.name)
                  const missingLabels = exerciseEquipmentStatus(entry, userData || {}).missingLabels
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      disabled={alreadyAdded}
                      aria-pressed={selected}
                      onClick={() => toggleSelected(entry.name)}
                      className={`flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition-colors ${
                        alreadyAdded
                          ? 'cursor-default border-border/40 bg-card/40 opacity-60'
                          : selected
                            ? 'border-primary/60 bg-primary/10'
                            : 'border-border/50 bg-card/70 hover:bg-secondary/40'
                      }`}
                    >
                      <img
                        src={entry.poster}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                        className="h-12 w-12 shrink-0 rounded-xl bg-[#F7F7F8] object-contain ring-1 ring-black/5"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{entry.name}</span>
                        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                          {entry.equipmentLabel} · {capitalize(entry.bodyPart)}
                        </span>
                        {missingLabels.length > 0 && !alreadyAdded && (
                          <span className="mt-1 flex items-start gap-1 text-[10px] leading-snug text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Needs {missingLabels.join(', ')}</span>
                          </span>
                        )}
                      </span>
                      <span
                        className={`grid h-7 w-7 shrink-0 place-items-center rounded-full border ${
                          alreadyAdded || selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border/70 text-muted-foreground'
                        }`}
                        aria-hidden="true"
                      >
                        {alreadyAdded || selected
                          ? <Check className="h-4 w-4" />
                          : <Plus className="h-4 w-4" />}
                      </span>
                    </button>
                  )
                })
              )}
              {visibleCatalog.length < filteredCatalog.length && (
                <button
                  type="button"
                  onClick={() => setPickerQuery((prev) => ({ ...prev, limit: prev.limit + 60 }))}
                  className="soft-button min-h-11 w-full justify-center text-xs"
                >
                  Show more exercises ({filteredCatalog.length - visibleCatalog.length} remaining)
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-border/60 bg-card/80 p-3">
              <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                {selectedNames.length
                  ? `${selectedNames.length} selected`
                  : 'Tap exercises to select'}
              </p>
              <Button type="button" variant="ghost" onClick={closePicker} className="min-h-11 rounded-xl">
                Cancel
              </Button>
              <Button type="button" onClick={addSelected} disabled={!selectedNames.length} className="min-h-11 rounded-xl px-4">
                <Plus className="h-4 w-4" aria-hidden="true" />
                {selectedNames.length ? `Add ${selectedNames.length}` : 'Add'}
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
