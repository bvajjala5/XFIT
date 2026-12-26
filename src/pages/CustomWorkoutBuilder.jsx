import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '@/lib/AuthContext'
import { useQueryClient } from '@tanstack/react-query'
import GlassCard from '@/components/shared/GlassCard'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { motion, AnimatePresence } from 'framer-motion'
import { Loader2, Sparkles, Play, Pencil, ChevronLeft, Trash2, Plus, Calendar, AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import { callAI } from '@/lib/ai'
import { parseAIResponse } from '@/lib/aiPlanParse'
import { saveAIWeeklyPlan, saveAIWorkout } from '@/lib/aiPlans'
import { track } from '@/lib/usageAnalytics'
import {
  allowedExerciseNames, applyProfileToExercises, firstAllowedVitalDemo,
  personalizationContextLines, personalizePlanDays, personalizeWorkout,
} from '@/lib/workoutPersonalization'

function ProfileAdjustmentNotice({ notice }) {
  if (!notice) return null
  return (
    <div role="status" className="flex items-start gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-400/10 px-3.5 py-3 text-xs leading-relaxed text-amber-700 dark:text-amber-300">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p><span className="font-semibold">Adjusted to your profile:</span> {notice}</p>
    </div>
  )
}

const EXAMPLE_PROMPTS = [
  '20 minute full body HIIT — no equipment, beginner friendly',
  'Quick 10 min morning stretch and core activation',
  'Heavy upper body day: chest, shoulders, triceps — 45 mins',
  'Leg day: squats, lunges, hip raises — 30 mins intermediate',
  "Intense 20 min dumbbell strength circuit",
  '5 min abs finisher after any workout',
  'Weekly plan for weight loss and muscle gain',
]

export default function CustomWorkoutBuilder() {
  const { user, userData } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [step, setStep] = useState(1) // 1 = describe, 2 = preview/edit
  const [prompt, setPrompt] = useState('')
  const [loading, setLoading] = useState(false)
  const [workoutName, setWorkoutName] = useState('')
  const [exercises, setExercises] = useState([])
  const [saving, setSaving] = useState(false)
  const [isPlan, setIsPlan] = useState(false)
  const [planDays, setPlanDays] = useState([])
  const [adjustNotice, setAdjustNotice] = useState('')

  async function generateWorkout() {
    if (!prompt.trim()) { toast.error('Describe your workout first'); return }
    setLoading(true)
    try {
      const profile = userData || {}
      const personalization = personalizationContextLines(profile)
      const allowedExercises = allowedExerciseNames(profile).join(', ');
      const systemPrompt = `You are a personal trainer AI that creates structured workouts.
Given a workout description, respond ONLY with valid JSON (no markdown fences, no extra text) in this exact shape:
{
  "name": "Workout Name",
  "estimated_duration": 20,
  "estimated_calories": 250,
  "difficulty": "beginner|intermediate|advanced",
  "exercises": [
    {
      "name": "Exercise Name",
      "sets": 3,
      "reps": "12",
      "duration_seconds": 45,
      "rest_seconds": 30,
      "notes": "optional tip"
    }
  ]
}
OR if they ask for a plan/weekly schedule:
{
  "type": "plan",
  "plan": {
    "Monday": { "type": "workout", "workout_title": "Chest Day", "workout_duration": 45, "exercises": [...] },
    "Tuesday": { "type": "rest", "label": "Rest Day" },
    ...
  }
}
Rules:
- duration_seconds: how long to perform the exercise (or null if pure reps)
- reps: can be a number string like "12" or a range like "8-12" or "To failure"
- Include 5-15 exercises appropriate to the description
- Be realistic with timing and difficulty
- HARD EQUIPMENT RULE: Use ONLY exercises the person can do with their listed equipment. If Equipment available says bodyweight only (no equipment), every exercise must be bodyweight-only — never include dumbbells, barbells, kettlebells, cable, machines, benches, pull-up bars, dip bars, bands or balls.
- IMPORTANT: Use ONLY exact exercise names from this allowed list (pick the closest match by equipment/goal). Do not invent or rename exercise names.
Allowed exercises: ${allowedExercises}
Personalize for this person:
${personalization.join('\n')}`
      const text = await callAI({ system: systemPrompt, messages: [{ role: 'user', content: prompt }], maxTokens: 1500, allowMock: false, mode: 'builder' })
      const result = parseAIResponse(text)
      if (!result) throw new Error('The AI did not return a usable workout.')
      track('custom_workout_generate_success')

      if (result.kind === 'plan') {
        const personalized = personalizePlanDays(result.days || [], profile)
        setAdjustNotice(personalized.notice || '')
        setIsPlan(true)
        setPlanDays(personalized.days)
        setStep(2)
      } else {
        const personalized = personalizeWorkout(result.workout, profile)
        setAdjustNotice(personalized.notice || '')
        setIsPlan(false)
        setWorkoutName(result.workout.name || 'My Workout')
        setExercises(personalized.workout.exercises || [])
        setStep(2)
      }
    } catch (err) {
      track('custom_workout_generate_failure')
      console.error(err)
      toast.error(err.message || 'Failed to generate workout. Try again.')
    } finally {
      setLoading(false)
    }
  }

  function updateExercise(id, field, value) {
    setExercises((prev) => prev.map((ex) => ex.id === id ? { ...ex, [field]: value } : ex))
  }

  function removeExercise(id) {
    setExercises((prev) => prev.filter((ex) => ex.id !== id))
  }

  function addExercise() {
    setExercises((prev) => [
      ...prev,
      { id: `ex-new-${Date.now()}`, name: firstAllowedVitalDemo(userData || {}).name, sets: 3, reps: '10', duration_seconds: null, rest_seconds: 30, notes: '' },
    ])
  }

  async function saveAndStart(startNow = false) {
    if (!workoutName.trim() || exercises.length === 0) { toast.error('Add at least one exercise'); return }
    setSaving(true)
    try {
      // Final safety pass: edited names canonicalize to bundled demos and any
      // movement needing unowned gear is swapped before it is saved.
      const safe = applyProfileToExercises(exercises, userData || {})
      if (!safe.exercises.length) { toast.error('Add at least one exercise that matches your equipment'); return }
      if (safe.notice) toast.info(safe.notice)
      const minutes = Math.round(
        safe.exercises.reduce((s, ex) => s + (ex.duration_seconds || 40) * (ex.sets || 1) + (ex.rest_seconds || 30) * (ex.sets || 1), 0) / 60
      )
      const id = await saveAIWorkout(user.uid, {
        name: workoutName,
        exercises: safe.exercises,
        estimated_duration: minutes,
      }, prompt, userData || {})
      track('custom_workout_saved', { source: 'builder' })
      queryClient.invalidateQueries({ queryKey: ['custom-workouts', user.uid] })
      toast.success('Workout saved!')
      if (startNow) navigate(`/workouts/${id}`)
      else navigate('/home')
    } catch (err) {
      console.error(err)
      toast.error('Failed to save workout')
    } finally {
      setSaving(false)
    }
  }

  async function savePlan() {
    if (!planDays.length) { toast.error('Generate a plan first'); return }
    setSaving(true)
    try {
      await saveAIWeeklyPlan(user.uid, planDays, prompt, userData || {})
      track('custom_workout_saved', { source: 'weekly-plan' })
      queryClient.invalidateQueries({ queryKey: ['schedule', user?.uid] })
      queryClient.invalidateQueries({ queryKey: ['custom-workouts', user?.uid] })
      toast.success('Weekly plan applied to your Plan page')
      navigate('/plan')
    } catch (err) {
      console.error(err)
      toast.error('Failed to save plan')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="p-4 md:p-8 max-w-2xl mx-auto space-y-6 pb-2 md:pb-8">
      {/* Header */}
      <div className="relative flex items-center justify-center">
        {step === 2 ? (
          <button type="button" onClick={() => setStep(1)} aria-label="Back to description" className="icon-button absolute left-0 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground">
            <ChevronLeft className="w-5 h-5" />
          </button>
        ) : (
          <Link to="/workouts" aria-label="Back to Workouts" className="icon-button absolute left-0 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-foreground">
            <ChevronLeft className="w-5 h-5" />
          </Link>
        )}
        <div className="px-10 text-center">
          <h1 className="text-2xl font-bold flex items-center justify-center gap-2">
            <Pencil className="w-6 h-6 text-accent-ink" />
            {step === 1 ? 'Build Workout' : isPlan ? 'Preview Weekly Plan' : 'Preview & Edit'}
          </h1>
          <p className="text-muted-foreground text-sm">
            {step === 1 ? 'Describe your workout — AI structures it for you' : isPlan ? 'Your AI-generated weekly split' : 'Tweak exercises before starting'}
          </p>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {step === 1 ? (
          <motion.div key="step1" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className="space-y-5">
            {/* Prompt input */}
            <GlassCard className="space-y-3">
              <label htmlFor="cwb-prompt" className="text-sm font-semibold">Describe your workout</label>
              <Textarea
                id="cwb-prompt"
                placeholder="e.g. 20 minute full body HIIT, no equipment, beginner friendly..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                className="bg-transparent border-white/10 resize-none min-h-[120px] text-sm"
                onKeyDown={(e) => { if (e.key === 'Enter' && e.metaKey) generateWorkout() }}
              />
              <Button onClick={generateWorkout} disabled={loading || !prompt.trim()} className="w-full rounded-xl gap-2 h-11">
                {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Generating...</> : <><Sparkles className="w-4 h-4" /> Generate with AI</>}
              </Button>
            </GlassCard>

            {/* Example prompts */}
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground uppercase tracking-wider">Try an example</p>
              <div className="grid grid-cols-1 gap-2">
                {EXAMPLE_PROMPTS.map((ex) => (
                  <button
                    key={ex}
                    onClick={() => setPrompt(ex)}
                    className="text-left glass rounded-xl px-3 py-2.5 text-xs text-muted-foreground hover:text-foreground hover:border-primary/30 border border-transparent transition-all"
                  >
                    <span className="text-accent-ink mr-2">→</span>{ex}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        ) : isPlan ? (
          <motion.div key="step2plan" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
            <ProfileAdjustmentNotice notice={adjustNotice} />
            <div className="space-y-3">
              {planDays.map((day) => (
                <GlassCard key={day.dayKey} className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-24 font-bold text-sm text-accent-ink">{day.dayLabel}</div>
                    <div className="flex flex-col">
                      <span className="font-semibold text-sm">{day.title}</span>
                      {!day.isRest && <span className="text-[10px] text-muted-foreground">{day.minutes} min · {day.exercises.length} exercises</span>}
                    </div>
                  </div>
                  {day.isRest ? <Badge variant="secondary" className="text-[10px]">Rest</Badge> : <Badge className="text-[10px]">Workout</Badge>}
                </GlassCard>
              ))}
            </div>
            <div className="flex gap-3 pt-2">
              <Button variant="outline" className="flex-1 rounded-xl h-12 gap-2" onClick={() => setStep(1)} disabled={saving}>
                Re-generate
              </Button>
              <Button className="flex-1 rounded-xl h-12 gap-2" onClick={savePlan} disabled={saving}>
                <Calendar className="w-4 h-4" />
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save to Plan'}
              </Button>
            </div>
          </motion.div>
        ) : (
          <motion.div key="step2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
            <ProfileAdjustmentNotice notice={adjustNotice} />
            {/* Workout name */}
            <GlassCard className="space-y-2">
              <label htmlFor="cwb-name" className="text-xs text-muted-foreground uppercase tracking-wider">Workout Name</label>
              <Input
                id="cwb-name"
                value={workoutName}
                onChange={(e) => setWorkoutName(e.target.value)}
                className="bg-transparent border-white/10 font-bold text-lg h-12"
              />
            </GlassCard>

            {/* Exercise list */}
            <div className="space-y-2">
              {exercises.map((ex, idx) => (
                <div key={ex.id}>
                  <GlassCard className="space-y-3">
                    <div className="flex items-start gap-3">
                      <span className="w-6 h-6 rounded-full bg-primary/20 text-accent-ink text-xs flex items-center justify-center font-bold shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <div className="flex-1 space-y-2">
                        <Input
                          value={ex.name}
                          onChange={(e) => updateExercise(ex.id, 'name', e.target.value)}
                          className="bg-transparent border-white/10 font-semibold"
                        />
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label htmlFor={`cwb-sets-${ex.id}`} className="text-[10px] text-muted-foreground">Sets</label>
                            <Input
                              id={`cwb-sets-${ex.id}`}
                              type="number"
                              value={ex.sets}
                              onChange={(e) => updateExercise(ex.id, 'sets', Number(e.target.value))}
                              className="bg-transparent border-white/10 h-8 text-sm"
                            />
                          </div>
                          <div>
                            <label htmlFor={`cwb-reps-${ex.id}`} className="text-[10px] text-muted-foreground">Reps</label>
                            <Input
                              id={`cwb-reps-${ex.id}`}
                              value={ex.reps}
                              onChange={(e) => updateExercise(ex.id, 'reps', e.target.value)}
                              className="bg-transparent border-white/10 h-8 text-sm"
                            />
                          </div>
                          <div>
                            <label htmlFor={`cwb-rest-${ex.id}`} className="text-[10px] text-muted-foreground">Rest (s)</label>
                            <Input
                              id={`cwb-rest-${ex.id}`}
                              type="number"
                              value={ex.rest_seconds}
                              onChange={(e) => updateExercise(ex.id, 'rest_seconds', Number(e.target.value))}
                              className="bg-transparent border-white/10 h-8 text-sm"
                            />
                          </div>
                        </div>
                        {ex.notes && <p className="text-[11px] text-muted-foreground">{ex.notes}</p>}
                      </div>
                      <Button variant="ghost" size="icon" className="text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg h-8 w-8 shrink-0"
                        onClick={() => removeExercise(ex.id)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </GlassCard>
                </div>
              ))}

              <button
                onClick={addExercise}
                className="w-full glass rounded-xl py-3 flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-accent-ink border border-dashed border-white/10 hover:border-primary/30 transition-all"
              >
                <Plus className="w-4 h-4" /> Add Exercise
              </button>
            </div>

            {/* Action buttons */}
            <div className="flex gap-3 pt-2">
              <Button variant="outline" className="flex-1 rounded-xl h-12 gap-2" onClick={() => saveAndStart(false)} disabled={saving}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Save for Later
              </Button>
              <Button className="flex-1 rounded-xl h-12 gap-2" onClick={() => saveAndStart(true)} disabled={saving}>
                <Play className="w-4 h-4 fill-current" />
                Start Now
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
