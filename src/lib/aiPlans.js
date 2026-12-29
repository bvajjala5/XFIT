// Saving AI-built workouts and weekly plans. Kept in one place so the Uttar AI tab and the
// Build Workout page write the same document shape the player and the Plan page already read.
import { queryClientInstance } from '@/lib/query-client'
import { db } from '@/lib/firestore'
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore/lite'
import { restEntry, workoutEntry } from '@/lib/weeklyPlan'
import { plannedWorkoutMinutes } from '@/lib/exerciseTiming'
import { personalizePlanDays, personalizeWorkout } from '@/lib/workoutPersonalization'
import { manualWorkoutDoc } from '@/lib/manualWorkout'

export function workoutDocFromAI(workout, prompt = '') {
  const minutes = plannedWorkoutMinutes({ exercises: workout.exercises })
  return {
    name: workout.name,
    title: workout.name,
    type: 'strength',
    difficulty: workout.difficulty || 'intermediate',
    description: '',
    exercises: workout.exercises,
    duration: minutes,
    estimated_duration: minutes,
    calories_estimate: Number(workout.estimated_calories) || minutes * 7,
    source: 'uttar_ai',
    prompt: prompt || '',
    created_at: serverTimestamp(),
  }
}

/**
 * Save a single AI workout to users/{uid}/customWorkouts and return its id and final exercise list.
 * The profile safety pass makes sure only exercises with bundled demos and
 * equipment the person owns can be persisted, even from an older draft.
 */
export async function saveAIWorkout(uid, workout, prompt = '', profile = {}) {
  const safeWorkout = personalizeWorkout(workout || {}, profile || {}).workout
  if (!safeWorkout.exercises?.length) throw new Error('That workout has no exercises that match your equipment.')
  const batch = writeBatch(db)
  const ref = doc(collection(db, 'users', uid, 'customWorkouts'))
  batch.set(ref, workoutDocFromAI(safeWorkout, prompt))
  await batch.commit()
  queryClientInstance.invalidateQueries({ queryKey: ['goal-context', uid] })
  try { window.dispatchEvent(new Event('xfit-goals-changed')) } catch { /* no-op */ }
  return { id: ref.id, workout: safeWorkout }
}

/**
 * Save a manually built workout to users/{uid}/customWorkouts.
 * The person chose these exercises themselves, so names are canonicalized to
 * the bundled demo pack but working exercises are not swapped or removed.
 */
export async function saveManualWorkout(uid, draft = {}) {
  const payload = manualWorkoutDoc(draft)
  if (!payload.name) throw new Error('Give your workout a name.')
  if (!payload.exercises.length) throw new Error('Add at least one exercise from the library.')
  const batch = writeBatch(db)
  const ref = doc(collection(db, 'users', uid, 'customWorkouts'))
  batch.set(ref, { ...payload, created_at: serverTimestamp() })
  await batch.commit()
  queryClientInstance.invalidateQueries({ queryKey: ['goal-context', uid] })
  try { window.dispatchEvent(new Event('xfit-goals-changed')) } catch { /* no-op */ }
  return { id: ref.id, workout: payload }
}

/**
 * Save a generated week to the schedule. Each training day gets its own customWorkout doc so it
 * opens in the normal player. Days not present in `days` are left untouched.
 * @param {Array<{dayKey:string,isRest:boolean,title:string,minutes:number,difficulty:string,exercises:object[]}>} days
 */
export async function saveAIWeeklyPlan(uid, days, prompt = '', profile = {}) {
  const safeDays = personalizePlanDays(days || [], profile || {}).days
  const batch = writeBatch(db)
  const appliedDays = []

  for (const day of safeDays) {
    if (!day?.dayKey) continue
    if (day.isRest || !day.exercises?.length) {
      batch.set(doc(db, 'users', uid, 'schedule', day.dayKey), { ...restEntry(day.dayKey), updatedAt: new Date() })
      appliedDays.push({ ...day, isRest: true, minutes: 0 })
      continue
    }

    const ref = doc(collection(db, 'users', uid, 'customWorkouts'))
    const workout = {
      name: day.title,
      exercises: day.exercises,
      difficulty: day.difficulty,
    }
    const savedWorkout = workoutDocFromAI(workout, prompt)
    batch.set(ref, savedWorkout)
    const entry = workoutEntry(day.dayKey, day.title, {
      id: ref.id,
      title: day.title,
      minutes: savedWorkout.duration,
      difficulty: day.difficulty,
      custom: true,
    })
    batch.set(doc(db, 'users', uid, 'schedule', day.dayKey), { ...entry, updatedAt: new Date() })
    appliedDays.push({ ...day, minutes: savedWorkout.duration, savedId: ref.id })
  }

  await batch.commit()
  queryClientInstance.invalidateQueries({ queryKey: ['goal-context', uid] })
  try { window.dispatchEvent(new Event('xfit-goals-changed')) } catch { /* no-op */ }
  return appliedDays
}
