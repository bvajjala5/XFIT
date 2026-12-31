import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import { useQueryClient } from '@tanstack/react-query'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Sparkles, Send, Dumbbell, CalendarDays, RotateCcw, X,
  Loader2, Check, Play, Clock, Flame, AlertCircle, Utensils, Activity, Compass, ArrowUpRight,
  ChevronDown, ChevronUp, Gauge,
} from 'lucide-react'
import { toast } from 'sonner'
import GlassCard from '@/components/shared/GlassCard'
import BrandMark from '@/components/brand/BrandMark'
import BrandLoader from '@/components/brand/BrandLoader'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { previewMinutes } from '@/lib/workoutPrep'
import { resumeCard, resumeForWorkout } from '@/lib/workoutTracking'
import { accountStorage } from '@/lib/accountStorage'
import { useAuth } from '@/lib/AuthContext'
import { equipmentLabel } from '@/lib/equipment';
import {
  allowedExerciseNames, equipmentProfile, personalizationContextLines,
  personalizePlanDays, personalizeWorkout,
} from '@/lib/workoutPersonalization';
import { db } from '@/lib/firestore'
import { doc, getDoc } from 'firebase/firestore/lite'
import { localDateStr } from '@/lib/utils'
import { callAI } from '@/lib/ai'
import { AI_TIMING_RULE, parseAIResponse } from '@/lib/aiPlanParse'
import { saveAIWeeklyPlan, saveAIWorkout } from '@/lib/aiPlans'
import { getHomeWeeklyTargets, goalCurrent } from '@/lib/profileGoals'
import { FREE_DAILY_AI_LIMIT, UTTAR_PRO_DAILY_LIMIT, formatProEndsOn } from '@/lib/proPlan'
import useProPlan from '@/hooks/useProPlan'
import {
  APP_GUIDE, NAV_OUTPUT_RULES, describeLocation, extractNavActions, findNavSuggestions,
} from '@/lib/appNavigation'

const inferIntent = (text = '', hint = '') => {
  if (hint === 'plan' || hint === 'workout' || hint === 'chat') return hint
  const t = String(text).toLowerCase()
  if (/\b(weekly plan|week plan|7[- ]day|7 day|split|schedule my week|plan my week|training plan)\b/.test(t)) return 'plan'
  if (/\b(workout|session|routine|circuit|hiit|leg day|upper body|lower body|push day|pull day|full[- ]body)\b/.test(t)) return 'workout'
  return 'chat'
}

const SUGGESTIONS = [
  { mode: 'workout', icon: Dumbbell, title: 'Quick full-body', text: '20-minute full-body workout, no equipment, beginner friendly' },
  { mode: 'workout', icon: Activity, title: 'Dumbbell strength', text: '45-minute strength workout with dumbbells, intermediate' },
  { mode: 'workout', icon: Flame, title: 'Fast HIIT', text: '15-minute HIIT, no jumping, beginner friendly' },
  { mode: 'plan', icon: CalendarDays, title: 'Make a weekly plan', text: '4-day upper/lower plan for fat loss, 45 minutes per session' },
  { mode: 'plan', icon: Dumbbell, title: 'Simple 3-day split', text: '3-day beginner full-body plan, 30 minutes, no equipment' },
  { mode: 'plan', icon: Activity, title: 'Five-day split', text: '5-day push/pull/legs plan, 60 minutes, gym equipment' },
  { mode: 'chat', icon: Utensils, title: 'Nutrition help', text: 'High-protein breakfast ideas under 400 calories' },
  { mode: 'chat', icon: Activity, title: 'Ask about recovery', text: 'How should I train when my legs are still sore?' },
  { mode: 'chat', icon: Compass, title: 'Find a feature', text: 'How do I change my app theme?' },
  { mode: 'chat', icon: Gauge, title: 'What is readiness?', text: 'Where can I see my readiness score and what should I do with it?' },
  { mode: 'chat', icon: Activity, title: 'Where is my history?', text: 'Where can I see my workout history?' },
]


// Keep the example prompts aligned with the person's equipment answers so a
// bodyweight-only user is never nudged toward a dumbbell or gym session.
function suggestionsForProfile(profile = {}) {
  const equipment = equipmentProfile(profile)
  if (!equipment.known) return SUGGESTIONS
  if (equipment.bodyweightOnly) {
    return SUGGESTIONS.map((item) => {
      if (item.title === 'Dumbbell strength') {
        return { ...item, title: 'Bodyweight strength', text: '45-minute bodyweight strength workout, no equipment, intermediate' }
      }
      if (item.title === 'Five-day split') {
        return { ...item, title: 'Five-day split', text: '5-day push/pull/legs plan, 45 minutes, bodyweight only' }
      }
      return item
    })
  }
  if (equipment.ownedSet.has('dumbbells')) return SUGGESTIONS
  return SUGGESTIONS.map((item) => {
    if (item.title === 'Dumbbell strength') {
      return { ...item, title: 'Strength session', text: '45-minute strength workout using only my available equipment, intermediate' }
    }
    if (item.title === 'Five-day split') {
      return { ...item, title: 'Five-day split', text: '5-day push/pull/legs plan, 45 minutes, using only my available equipment' }
    }
    return item
  })
}


const CHAT_SYSTEM = `You are Uttar AI, the health and fitness coach inside the Uttar Fitness app.
You help with training, exercise technique, weekly programming, nutrition, hydration, sleep, recovery, and healthy habits.
Style: warm, direct, and practical. Prefer short paragraphs and compact bullet lists. Give specific numbers (sets, reps, minutes, grams, calories) when useful. Tailor every training, nutrition, hydration, sleep, and recovery answer to the goals listed under "About this person"; if a recommendation would conflict with a goal or safety note, say so and explain the adjustment. Ask one clarifying question if the person's goal, experience, equipment, or available time is unclear.
Safety: you are not a doctor. Do not diagnose. For chest pain, fainting, severe shortness of breath, head injury, or suspected fracture, tell them to stop and seek medical care. Pregnancy, eating disorders, and medical conditions need a clinician.
Scope: stay on health and fitness; if asked something unrelated, answer briefly and steer back. Questions about where something is in this app are always in scope.
Readiness: only quote a readiness score when it is supplied in the context. If it is not, say the daily check-in on Home produces one and that Insights → Health → Overview shows it; never invent a score.
The app can save workouts and weekly plans. When the person wants one, explain that you can build it and ask them to tap Workout or Weekly plan below. Never output workout JSON in chat mode; the only structured block you may output is the navigation block described below.
Plans: Standard includes 50 AI credits per day. Uttar Pro raises this to 500 credits per day at $5/month once billing launches (not purchasable yet: today Pro is granted only by gift, 30 days per accepted gift, and gifts stack). The context under "About this person" states the person's current plan, daily allowance, Pro end date and days left when active, and how many credits they have already used today. When asked about their plan, credits, allowance, or remaining uses, answer from that context exactly and do the arithmetic (allowance minus used today = remaining). If a number is not in the context, say you cannot see it rather than guessing. Never claim billing, checkout, or an upgrade button exists yet; point plan questions to Profile > Subscription. If a request is temporarily busy or rate-limited, suggest waiting a minute and trying again.

You know exactly where everything lives in this app:
${APP_GUIDE}

${NAV_OUTPUT_RULES}`

const WORKOUT_SYSTEM = `You are Uttar AI, a strength and conditioning coach inside the Uttar Fitness app.
Turn the request into ONE workout. Return ONLY a JSON object, with no markdown fences and no prose, in this shape:
{"name":"Workout name","estimated_calories":250,"difficulty":"beginner|intermediate|advanced","exercises":[{"name":"Exercise","sets":3,"reps":"10","duration_seconds":null,"rest_seconds":45,"notes":"short cue"}]}
Rules:
- 4-10 exercises that fit the requested time, equipment, and experience.
- ${AI_TIMING_RULE}
- Use duration_seconds (number) for holds or timed cardio, otherwise null.
- reps is a string: "10", "8-12", "10 per leg", or "to failure".
- rest_seconds must be 0-180. Keep notes under 12 words.
- Respect injuries and limitations the person mentions.
- Match the supplied fitness goal, weekly targets, preferred session length, and preferred training types. For fat loss favor sustainable, joint-friendly sessions; for muscle gain favor progressive strength work; for endurance favor conditioning; for flexibility favor mobility and longer holds.
- HARD EQUIPMENT RULE: Only use exercises doable with the equipment listed under "About this person". If equipment is bodyweight only (no equipment, or "Bodyweight / None"), every exercise must be bodyweight-only — never dumbbells, barbells, kettlebells, cable, machines, benches, pull-up bars, dip bars, bands or balls.
- Use ONLY exact exercise names from the Allowed exercises list supplied in the system prompt.
- Return one workout only. If the request mentions a whole week, build the single first session described and let the person use Weekly plan mode for all seven days.`

const PLAN_SYSTEM = `You are Uttar AI, a strength and conditioning coach inside the Uttar Fitness app.
Build a weekly training plan. Return ONLY a JSON object, with no markdown fences and no prose, in this shape:
{"type":"plan","plan":{"Monday":{"type":"workout","workout_title":"Upper body","workout_difficulty":"intermediate","exercises":[{"name":"Exercise","sets":3,"reps":"10","duration_seconds":null,"rest_seconds":60,"notes":"short cue"}]},"Tuesday":{"type":"rest","label":"Rest"},...}}
Rules:
- Include all seven days, Monday through Sunday, in order.
- Choose 2-5 training days based on the goal, experience, and schedule; the rest are rest days.
- 4-8 exercises per training day. ${AI_TIMING_RULE}
- Use realistic weekly spacing and avoid training the same muscle group hard on back-to-back days.
- duration_seconds is a number for holds/timed cardio, otherwise null. reps is a string such as "10" or "8-12".
- Build the week around the supplied fitness goal and weekly workout/time targets. Match the requested session length, spread hard days sensibly, and use the person's preferred training types where they fit.
- HARD EQUIPMENT RULE: Every exercise on every day must be doable with the equipment listed under "About this person". If equipment is bodyweight only (no equipment, or "Bodyweight / None"), every exercise must be bodyweight-only — never dumbbells, barbells, kettlebells, cable, machines, benches, pull-up bars, dip bars, bands or balls.
- Use ONLY exact exercise names from the Allowed exercises list supplied in the system prompt.
- If they name only one session, still return a complete seven-day week with that session included.`

const FITNESS_GOAL_LABELS = {
  lose_weight: 'lose weight',
  build_muscle: 'build muscle',
  improve_endurance: 'improve endurance',
  flexibility: 'improve flexibility',
}

const CHECKIN_SCALE_LABELS = {
  sleepFeel: ['Awful', 'Poor', 'Okay', 'Good', 'Great'],
  energy: ['Drained', 'Low', 'Okay', 'Good', 'Charged'],
  soreness: ['None', 'Light', 'Some', 'Sore', 'Very sore'],
  stress: ['Calm', 'Okay', 'Tense', 'Stressed', 'High'],
}

/** One-line summary of today's check-in answers, when the user filled one in. */
function checkinContextLines(checkin) {
  if (!checkin) return []
  const lines = []
  const scale = (field) => {
    const value = checkin[field]
    return Number.isInteger(value) && CHECKIN_SCALE_LABELS[field][value - 1]
      ? CHECKIN_SCALE_LABELS[field][value - 1]
      : null
  }
  const bits = []
  if (Number.isFinite(Number(checkin.sleepHours)) && checkin.sleepHours != null) {
    bits.push(`slept ${checkin.sleepHours}h${scale('sleepFeel') ? ` (feels ${scale('sleepFeel')})` : ''}`)
  } else if (scale('sleepFeel')) bits.push(`sleep feels ${scale('sleepFeel')}`)
  if (scale('energy')) bits.push(`energy ${scale('energy').toLowerCase()} right now`)
  if (scale('soreness')) bits.push(`soreness ${scale('soreness').toLowerCase()}`)
  if (scale('stress')) bits.push(`stress ${scale('stress').toLowerCase()}`)
  if (checkin.jointPain) bits.push('reported joint pain today — avoid loading painful joints')
  if (checkin.nutritionOnTrack) bits.push(`nutrition on track yesterday: ${checkin.nutritionOnTrack}`)
  if (Number.isFinite(Number(checkin.hydrationGlasses)) && checkin.hydrationGlasses != null) {
    bits.push(`${checkin.hydrationGlasses} glasses of water so far today`)
  }
  if (bits.length) {
    lines.push(`Today's check-in: ${bits.join(', ')}`)
    if (Number.isFinite(Number(checkin.readiness))) {
      lines.push(`Readiness score today: ${checkin.readiness}/100 — scale today's suggested workout intensity to match`)
    }
  }
  return lines
}

function buildContext(userData, checkin = null, planInfo = null) {
  if (!userData) return ''
  const parts = []
  const focus = FITNESS_GOAL_LABELS[userData.fitness_goal] || userData.fitness_goal
  if (focus) parts.push(`Fitness goal: ${focus}`)
  const goal = userData.goal && userData.goal !== userData.fitness_goal ? userData.goal : ''
  if (goal) parts.push(`Main goal: ${goal}`)
  if (userData.experience_level) parts.push(`Experience: ${userData.experience_level}`)
  if (Array.isArray(userData.preferred_types) && userData.preferred_types.length) {
    parts.push(`Preferred training: ${userData.preferred_types.join(', ')}`)
  }
  if (Array.isArray(userData.equipment_access) && userData.equipment_access.length) {
    parts.push(`Equipment available: ${userData.equipment_access.map((id) => equipmentLabel(id)).join(', ')}`)
  } else {
    parts.push('Equipment available: not specified (ask before building a workout if it matters)')
  }
  const targets = getHomeWeeklyTargets(userData.goals)
  parts.push(`Workout goal: ${targets.workouts} sessions per week`)
  parts.push(`Weekly time goal: ${targets.minutes} minutes`)
  parts.push(`Weekly active calorie goal: ${targets.calories} calories`)

  // Saved numeric goals make nutrition, hydration, sleep, and step advice fit
  // the person instead of guessing. These are targets, not raw health data.
  const saved = (id) => goalCurrent(userData.goals, id, null)
  const dailyCalories = saved('daily_calories')
  const dailyProtein = saved('daily_protein')
  const dailyWater = saved('daily_water')
  const sleepHours = saved('sleep_hours')
  const dailySteps = saved('daily_steps')
  const weeklyDistance = saved('weekly_distance')
  const minsPerSession = saved('mins_per_session')
  if (dailyCalories != null && dailyProtein != null) {
    parts.push(`Nutrition targets: ${dailyCalories} calories and ${dailyProtein} g protein per day`)
  } else if (dailyCalories != null) parts.push(`Nutrition target: ${dailyCalories} calories per day`)
  else if (dailyProtein != null) parts.push(`Protein target: ${dailyProtein} g per day`)
  if (dailyWater != null) parts.push(`Water target: ${dailyWater} glasses per day`)
  if (sleepHours != null) parts.push(`Sleep target: ${sleepHours} hours per night`)
  if (dailySteps != null) parts.push(`Step target: ${dailySteps} per day`)
  if (weeklyDistance != null) parts.push(`Weekly distance target: ${weeklyDistance} miles`)
  if (minsPerSession != null) parts.push(`Preferred session length: ${minsPerSession} minutes`)
  if (planInfo?.summary) {
    const s = planInfo.summary
    if (s.plan === 'pro') {
      parts.push(`Plan: Uttar Pro \u2014 ${s.dailyLimit} AI credits per day (Standard plan is ${FREE_DAILY_AI_LIMIT} per day). Pro active until ${formatProEndsOn(s.proUntil)} (${s.daysLeft} days left)`)
    } else {
      parts.push(`Plan: Standard \u2014 ${s.dailyLimit} AI credits per day. Uttar Pro ($5/month, coming soon; currently gift-only) raises this to ${UTTAR_PRO_DAILY_LIMIT} credits per day for 30 days per accepted gift, and gifts stack`)
    }
    if (typeof planInfo.usedToday === 'number') {
      const remaining = Math.max(0, s.dailyLimit - planInfo.usedToday)
      parts.push(`AI credits today: ${planInfo.usedToday} used of ${s.dailyLimit} (${remaining} remaining, resets at midnight UTC)`)
    }
  }
  parts.push(...checkinContextLines(checkin))
  return parts.join('\n')
}

function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

const markdownComponents = {
  p: ({ children }) => <p className="mb-2 leading-relaxed last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  h1: ({ children }) => <h1 className="mb-2 text-base font-bold">{children}</h1>,
  h2: ({ children }) => <h2 className="mb-2 text-sm font-bold">{children}</h2>,
  h3: ({ children }) => <h3 className="mb-1.5 text-sm font-semibold">{children}</h3>,
  pre: ({ children }) => <pre className="mb-2 overflow-x-auto rounded-lg bg-secondary/70 p-3 text-[12px]">{children}</pre>,
  code: ({ children, className }) => (
    <code className={className || 'rounded bg-secondary/70 px-1 py-0.5 text-[12px]'}>{children}</code>
  ),
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer" className="text-accent-ink underline underline-offset-2">{children}</a>
  ),
}

function MessageText({ message }) {
  return (
    <div className="text-sm">
      <ReactMarkdown components={markdownComponents}>{message.content}</ReactMarkdown>
      {message.warning && (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-2 text-[11px] text-amber-200">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{message.warning}</span>
        </div>
      )}
    </div>
  )
}



/** Destination buttons for "where is…" replies. Paths are already allowlisted. */
function NavActions({ actions, onGo }) {
  if (!actions?.length) return null
  return (
    <div className="mt-2.5 flex flex-wrap gap-2">
      {actions.map((action) => (
        <button
          key={action.path}
          type="button"
          onClick={() => onGo(action.path)}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3 py-1.5 text-accent-ink text-xs font-semibold transition-colors hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
          {action.label}
        </button>
      ))}
    </div>
  )
}

function AdjustmentNotice({ notice }) {
  if (!notice) return null
  return (
    <div role="note" className="flex items-start gap-2 border-b border-amber-400/25 bg-amber-400/10 px-4 py-2.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <p><span className="font-semibold">Adjusted to your profile:</span> {notice}</p>
    </div>
  )
}

function WorkoutCard({ message, prefs, saving, onSave, onStart, resume }) {
  const workout = message.payload
  return (
    <GlassCard className="overflow-hidden border-primary/25 p-0">
      <AdjustmentNotice notice={message.notice} />
      <div className="flex items-start justify-between gap-3 border-b border-border/40 p-4">
        <div className="min-w-0">
          <h3 className="truncate font-bold">{workout.name}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Dumbbell className="h-3 w-3 text-accent-ink" />{workout.exercises.length} {workout.exercises.length === 1 ? 'exercise' : 'exercises'}</span>
            <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3 text-accent-ink" />{previewMinutes(workout, prefs, message.savedId)} min</span>
            <span className="inline-flex items-center gap-1"><Flame className="h-3 w-3 text-accent-ink" />~{workout.estimated_calories} cal</span>
          </p>
        </div>
        <Badge variant="secondary" className="shrink-0 text-[10px] capitalize">{workout.difficulty}</Badge>
      </div>

      <ol className="max-h-72 divide-y divide-border/30 overflow-y-auto">
        {workout.exercises.map((ex, i) => (
          <li key={`${ex.name}-${i}`} className="flex gap-3 px-4 py-2.5 text-sm">
            <span className="mt-0.5 w-4 shrink-0 text-xs font-semibold text-accent-ink">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{ex.name}</p>
              <p className="text-[11px] text-muted-foreground">
                {ex.sets} × {ex.reps}
                {ex.duration_seconds ? ` · ${ex.duration_seconds}s` : ''}
                {` · rest ${ex.rest_seconds}s`}
              </p>
              {ex.notes && <p className="mt-0.5 text-[11px] text-muted-foreground">{ex.notes}</p>}
            </div>
          </li>
        ))}
      </ol>

      <div className="space-y-1.5 border-t border-border/40 p-3">
        <p className="text-center text-[10px] leading-relaxed text-muted-foreground">
          {resume ? `${resume.done} of ${resume.total} sets saved on this device` : message.savedId ? 'Ready to start whenever you are.' : 'Saving adds this workout to My workouts.'}
        </p>
        {message.savedId ? (
          <Button className="w-full gap-2 rounded-xl" onClick={() => onStart(resume?.url || `/workouts/${message.savedId}`)}>
            <Play className="h-4 w-4 fill-current" /> {resume ? 'Resume workout' : 'Start workout'}
          </Button>
        ) : (
          <Button className="w-full gap-2 rounded-xl" onClick={() => onSave(message)} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {saving ? 'Saving…' : 'Save workout'}
          </Button>
        )}
      </div>
    </GlassCard>
  )
}

function PlanCard({ message, prefs, saving, onApply, onOpen }) {
  const days = message.payload || []
  const trainingDays = days.filter((d) => !d.isRest).length
  return (
    <GlassCard className="overflow-hidden border-primary/25 p-0">
      <AdjustmentNotice notice={message.notice} />
      <div className="flex items-start justify-between gap-3 border-b border-border/40 p-4">
        <div>
          <h3 className="font-bold">Your weekly plan</h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{trainingDays} training {trainingDays === 1 ? 'day' : 'days'} · {7 - trainingDays} rest {trainingDays === 6 ? 'day' : 'days'}</p>
        </div>
        <Badge variant="secondary" className="shrink-0 text-[10px]">AI plan</Badge>
      </div>

      <div className="divide-y divide-border/30">
        {days.map((day) => (
          <div key={day.dayKey} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="w-20 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{day.dayLabel.slice(0, 3)}</span>
            <span className={`min-w-0 flex-1 truncate ${day.isRest ? 'text-muted-foreground' : 'font-medium'}`}>{day.title}</span>
            {day.isRest
              ? <span className="text-[10px] text-muted-foreground">Rest</span>
              : <span className="shrink-0 text-[11px] text-muted-foreground">{previewMinutes(day, prefs, day.savedId)} min</span>}
          </div>
        ))}
      </div>

      <div className="space-y-1.5 border-t border-border/40 p-3">
        <p className="text-center text-[10px] leading-relaxed text-muted-foreground">
          {message.planApplied ? 'Your week is saved. Your own workouts stay untouched.' : 'Applying replaces your current week. Your own workouts stay untouched.'}
        </p>
        {message.planApplied ? (
          <Button className="w-full gap-2 rounded-xl" onClick={onOpen}>
            <CalendarDays className="h-4 w-4" /> Open my Plan
          </Button>
        ) : (
          <Button className="w-full gap-2 rounded-xl" onClick={() => onApply(message)} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {saving ? 'Applying…' : 'Apply to my Plan'}
          </Button>
        )}
      </div>
    </GlassCard>
  )
}

function loadStoredMessages(storageKey) {
  if (!storageKey) return []
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed
    }
  } catch {
    // Corrupt history should never block the coach.
  }
  return []
}

export default function UttarAI({ onClose, prefill = null }) {
  const { user, userData } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const isSheet = typeof onClose === 'function'

  const prefs = accountStorage(user?.uid)
  const resume = useMemo(() => resumeCard(user?.uid), [user?.uid])
  const storageKey = user ? `xfit_uttar_ai_v1_${user.uid}` : null
  const [messages, setMessages] = useState(() => loadStoredMessages(storageKey))
  const [input, setInput] = useState(() => (typeof prefill?.prompt === 'string' ? prefill.prompt : ''))
  const [appliedPrefill, setAppliedPrefill] = useState(prefill)
  const [busy, setBusy] = useState(false)
  const [savingId, setSavingId] = useState(null)
  const [showAllSuggestions, setShowAllSuggestions] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const scrollRef = useRef(null)
  const inputRef = useRef(null)
  const autoSentRef = useRef(null)
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; });

  // A prefill from another screen lands in the composer. Using render-time
  // state adjustment keeps effects free of synchronous setState.
  if (prefill !== appliedPrefill) {
    setAppliedPrefill(prefill)
    setInput(typeof prefill?.prompt === 'string' ? prefill.prompt : '')
  }

  // Today's check-in answers (if any) personalize every AI reply this
  // session — workout intensity especially follows readiness/soreness.
  const [todayCheckin, setTodayCheckin] = useState(null)
  const uid = user?.uid
  useEffect(() => {
    if (!uid) return undefined
    let cancelled = false
    ;(async () => {
      try {
        const snap = await getDoc(doc(db, 'users', uid, 'checkins', localDateStr()))
        if (!cancelled && snap.exists()) setTodayCheckin(snap.data())
      } catch { /* context simply stays goal-only */ }
    })()
    return () => { cancelled = true }
  }, [uid])

  // Plan + today's usage so the AI can answer plan/credit questions from
  // its own context instead of guessing (or denying plans exist).
  const planSummaryForContext = useProPlan()
  const [aiUsedToday, setAiUsedToday] = useState(null)
  useEffect(() => {
    if (!uid) return undefined
    let cancelled = false
    ;(async () => {
      try {
        const snap = await getDoc(doc(db, 'users', uid, 'aiUsage', new Date().toISOString().slice(0, 10)))
        if (!cancelled) setAiUsedToday(snap.exists() ? Number(snap.data()?.count || 0) : 0)
      } catch { /* AI will simply not quote today's usage */ }
    })()
    return () => { cancelled = true }
  }, [uid])

  const context = useMemo(
    () => buildContext(userData, todayCheckin, planSummaryForContext ? { summary: planSummaryForContext, usedToday: aiUsedToday } : null),
    [userData, todayCheckin, planSummaryForContext, aiUsedToday],
  )
  const currentScreen = useMemo(
    () => describeLocation(location.pathname, location.search),
    [location.pathname, location.search]
  )
  const suggestions = useMemo(() => suggestionsForProfile(userData), [userData])
  const visibleSuggestions = showAllSuggestions ? suggestions : suggestions.slice(0, 3)

  // Persist the conversation as it changes. The initial value was read
  // synchronously above, so there is no empty-render clobber to guard against.
  useEffect(() => {
    if (!storageKey) return
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)))
    } catch {
      // Storage can be full or disabled; the chat still works for this session.
    }
  }, [messages, storageKey])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, busy])

  // Two frames let the focus trap settle before the composer takes focus.
  useEffect(() => {
    if (!prefill || appliedPrefill !== prefill) return undefined
    let second = null
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => inputRef.current?.focus())
    })
    return () => {
      cancelAnimationFrame(first)
      if (second !== null) cancelAnimationFrame(second)
    }
  }, [prefill, appliedPrefill])

  // One-shot auto-send for guided entry points (e.g. the Pro paywall's
  // "Show me the Pro features" ask): fires once per prefill object.
  useEffect(() => {
    if (!appliedPrefill?.autoSend || !appliedPrefill?.prompt) return undefined;
    if (autoSentRef.current === appliedPrefill) return undefined;
    autoSentRef.current = appliedPrefill;
    const t = setTimeout(() => { void sendRef.current(appliedPrefill.prompt); }, 450);
    return () => clearTimeout(t);
  }, [appliedPrefill]);

  function systemFor(selectedMode) {
    const base = selectedMode === 'chat' ? CHAT_SYSTEM : selectedMode === 'plan' ? PLAN_SYSTEM : WORKOUT_SYSTEM
    const parts = [`The person is currently on: ${currentScreen}.`]
    if (selectedMode === 'workout') {
      parts.push('The person asked for a workout. Return exactly one workout JSON object and no prose.')
    }
    if (selectedMode === 'plan') {
      parts.push('The person asked for a weekly plan. Return exactly one seven-day plan JSON object and no prose.')
    }
    if (selectedMode !== 'chat') {
      const profile = userData || {}
      const equipment = equipmentProfile(profile)
      parts.push(personalizationContextLines(profile).join('\n'))
      if (equipment.known && equipment.bodyweightOnly) {
        parts.push('HARD EQUIPMENT RULE: Equipment available is bodyweight only (no equipment). Every exercise must be bodyweight-only — never include dumbbells, barbells, kettlebells, cable, machines, benches, pull-up bars, dip bars, bands or balls.')
      } else if (equipment.known) {
        parts.push('HARD EQUIPMENT RULE: Use only exercises doable with the equipment listed above plus bodyweight. Never include a movement that needs equipment the person did not list.')
      }
      parts.push(`Allowed exercises (use ONLY exact names from this list): ${allowedExerciseNames(profile).join(', ')}`)
    }
    // Cap the context defensively: base prompt + app guide + nav rules
    // already run ~6k chars, and the worker rejects oversized systems.
    if (context) parts.push(`About this person:\n${context.slice(0, 2500)}`)
    return `${base}\n\n${parts.join('\n\n')}`.slice(0, 15000)
  }

  function historyFrom(list) {
    return list
      .filter((m) => !m.error && m.content)
      .slice(-8)
      .map((m) => {
        let extra = ''
        if (m.kind === 'workout' && m.payload) {
          const w = m.payload
          extra = `Workout: ${w.name} (${previewMinutes(w, prefs, m.savedId)} min, ${w.difficulty}). Exercises: ` +
            w.exercises.map((e) => `${e.name} ${e.sets}x${e.reps}`).join('; ')
        } else if (m.kind === 'plan' && m.payload) {
          extra = 'Weekly plan: ' + m.payload.map((d) => (
            `${d.dayLabel}: ${d.isRest ? 'Rest' : `${d.title} (${previewMinutes(d, prefs, d.savedId)} min; ${d.exercises.map((e) => e.name).join(', ')})`}`
          )).join('; ')
        }
        if (m.navActions?.length) {
          extra += `${extra ? ' ' : ''}Suggested destinations: ${m.navActions.map((a) => a.path).join(', ')}`
        }
        return { role: m.role, content: `${m.content}${extra ? `\n${extra}` : ''}`.slice(0, 1800) }
      })
  }

  // Every parsed AI workout/plan goes through the same profile safety pass
  // before it is previewed or saved: bundled demo names only, and movements
  // needing unowned equipment are swapped for doable ones with a notice.
  function personalizeParsed(parsed) {
    if (!parsed) return null
    const profile = userData || {}
    if (parsed.kind === 'plan') {
      const result = personalizePlanDays(parsed.days || [], profile)
      return { kind: 'plan', days: result.days, notice: result.notice }
    }
    if (parsed.kind === 'workout') {
      const result = personalizeWorkout(parsed.workout || {}, profile)
      return { kind: 'workout', workout: result.workout, notice: result.notice }
    }
    return parsed
  }

  async function send(text, forcedMode) {
    const content = String(text ?? input).trim()
    if (!content || busy || !user) return
    const selectedMode = inferIntent(content, forcedMode)
    const userMessage = { id: newId(), role: 'user', kind: 'text', content, mode: selectedMode }
    const nextMessages = [...messages, userMessage]

    setMessages(nextMessages)
    setInput('')
    setBusy(true)

    try {
      if (selectedMode === 'chat') {
        const reply = await callAI({
          system: systemFor('chat'),
          messages: historyFrom(nextMessages),
          maxTokens: 1200,
          allowMock: false,
          mode: 'chat',
        })
        const { text: prose, actions } = extractNavActions(reply)
        const navActions = actions.length ? actions : findNavSuggestions(content)
        const fallback = navActions.length ? 'Here is where to find that.' : reply
        const parsed = parseAIResponse(prose || reply)
        const safeParsed = parsed ? personalizeParsed(parsed) : null
        if (safeParsed?.kind === 'plan') {
          setMessages((prev) => [...prev, { id: newId(), role: 'assistant', kind: 'plan', mode: 'plan', content: 'Here is a week that fits your request. Apply it when you are ready.', prompt: content, payload: safeParsed.days, notice: safeParsed.notice, planApplied: false }])
        } else if (safeParsed?.kind === 'workout') {
          setMessages((prev) => [...prev, { id: newId(), role: 'assistant', kind: 'workout', mode: 'workout', content: `Built **${safeParsed.workout.name}** for you.`, prompt: content, payload: safeParsed.workout, notice: safeParsed.notice, savedId: null }])
        } else {
          setMessages((prev) => [...prev, { id: newId(), role: 'assistant', kind: 'text', mode: 'chat', content: prose || fallback, navActions }])
        }
      } else {
        const reply = await callAI({
          system: systemFor(selectedMode),
          messages: historyFrom(nextMessages),
          maxTokens: 1600,
          allowMock: false,
          mode: selectedMode,
        })
        const parsed = parseAIResponse(reply)
        if (!parsed) {
          setMessages((prev) => [...prev, {
            id: newId(), role: 'assistant', kind: 'text', mode: selectedMode, content: reply,
            warning: selectedMode === 'plan'
              ? 'I could not turn that into a weekly plan. Add a goal, days per week, time, and equipment and try again.'
              : 'I could not turn that into a workout card. Add time, focus, equipment, and experience and try again.',
          }])
        } else {
          const safeParsed = personalizeParsed(parsed)
          if (safeParsed.kind === 'plan') {
            setMessages((prev) => [...prev, { id: newId(), role: 'assistant', kind: 'plan', mode: selectedMode, content: 'Here is a week that fits your request. Apply it when you are ready.', prompt: content, payload: safeParsed.days, notice: safeParsed.notice, planApplied: false }])
          } else {
            setMessages((prev) => [...prev, { id: newId(), role: 'assistant', kind: 'workout', mode: selectedMode, content: `Built **${safeParsed.workout.name}** for you.`, prompt: content, payload: safeParsed.workout, notice: safeParsed.notice, savedId: null }])
          }
        }
      }
    } catch (err) {
      console.error('Uttar AI error:', err)
      const status = err?.status
      const serverError = typeof err?.serverError === 'string' ? err.serverError.toLowerCase() : ''
      const detail = typeof err?.serverDetail === 'string' ? err.serverDetail : ''
      const detailLower = detail.toLowerCase()
      const isAiUnavailable = serverError === 'ai_not_configured'
        || detailLower.includes('api key not configured')
        || detailLower.includes('worker is missing an ai api key')
      const isRateLimited = status === 429 || serverError === 'rate_limited' || detailLower.includes('rate limit')
      const isAiTimeout = status === 504 || serverError === 'ai_timeout' || detailLower.includes('timed out')
      const isAiEmpty = serverError === 'ai_empty' || detailLower.includes('empty response')
      const isNetworkError = err instanceof TypeError
        || detailLower.includes('failed to fetch')
        || detailLower.includes('networkerror')
        || detailLower.includes('load failed')
      const retryAfter = Number(err?.retryAfterSeconds)
      const retryIn = Number.isFinite(retryAfter) && retryAfter > 0
        ? `${Math.ceil(retryAfter / 60)} minute${Math.ceil(retryAfter / 60) === 1 ? '' : 's'}`
        : 'a moment'
      const friendly = isAiUnavailable
        ? 'Uttar AI is waking up on this device right now. Give it a moment, then try again. Your chat is still here.'
        : isRateLimited
          ? `Uttar AI needs a short break after a lot of requests. Try again in ${retryIn}. Your chat is still here.`
          : isAiTimeout
            ? 'That took too long to answer. Try a shorter request, or try again in a moment.'
          : isAiEmpty
            ? 'Uttar AI came back blank that time. Please try again.'
            : isNetworkError
              ? 'I could not reach Uttar AI right now. Check your connection and try again.'
              : (detail || err?.message || 'Something went wrong. Please try again.')
      setMessages((prev) => [...prev, { id: newId(), role: 'assistant', kind: 'text', mode: 'chat', content: friendly, error: true }])
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveWorkout(message) {
    setSavingId(message.id)
    try {
      const { id, workout } = await saveAIWorkout(user.uid, message.payload, message.prompt || '', userData || {})
      setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, payload: workout, savedId: id } : m)))
      queryClient.invalidateQueries({ queryKey: ['custom-workouts', user.uid] })
      toast.success('Workout saved to your library')
    } catch (err) {
      console.error(err)
      toast.error(err?.message || 'Could not save that workout')
    } finally {
      setSavingId(null)
    }
  }

  async function handleApplyPlan(message) {
    setSavingId(message.id)
    try {
      const payload = await saveAIWeeklyPlan(user.uid, message.payload, message.prompt || '', userData || {})
      setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, payload, planApplied: true } : m)))
      queryClient.invalidateQueries({ queryKey: ['schedule', user.uid] })
      queryClient.invalidateQueries({ queryKey: ['custom-workouts', user.uid] })
      toast.success('Weekly plan applied to your Plan page')
    } catch (err) {
      console.error(err)
      toast.error(err?.message || 'Could not apply that plan')
    } finally {
      setSavingId(null)
    }
  }

  function clearChat() {
    if (!messages.length) return
    if (!confirmClear) {
      setConfirmClear(true)
      return
    }
    setConfirmClear(false)
    setMessages([])
    setShowAllSuggestions(false)
    if (storageKey) {
      try { localStorage.removeItem(storageKey) } catch { /* ignore */ }
    }
  }

  function chooseSuggestion(suggestion) {
    // Prefill instead of sending so people can tweak the prompt before asking.
    setInput(suggestion.text)
    requestAnimationFrame(() => inputRef.current?.focus())
  }

  // Close the sheet first so the destination is visible immediately.
  function goTo(path) {
    if (typeof onClose === 'function') onClose()
    navigate(path)
  }

  const placeholder = 'Ask anything, or describe a workout/weekly plan you want…'
  const sendLabel = 'Send'

  return (
    <div className={isSheet
      ? 'flex min-h-0 flex-1 flex-col'
      : 'mx-auto flex h-[calc(100dvh-6rem)] max-w-2xl flex-col md:h-dvh'}>
      <header className={`flex shrink-0 items-start justify-between gap-3 px-4 pb-3 ${isSheet ? 'pt-4' : 'pt-[calc(1.5rem+var(--safe-top))]'}`}>
        <div className="flex min-w-0 items-center gap-3">
          <BrandMark className="h-10 w-10 rounded-2xl shadow-lg shadow-black/20" emblemClassName="w-7" />
          <div className="min-w-0">
            <h1 id="uttar-ai-title" className="text-xl font-black">Uttar AI</h1>
            <p className="truncate text-xs text-muted-foreground">Your AI coach for training, nutrition, and recovery</p>
            <span data-ai-route={currentScreen} className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-accent-ink">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span className="truncate">{currentScreen}</span>
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {messages.length > 0 && (
            <Button variant="ghost" size="icon" className="rounded-xl text-muted-foreground" onClick={clearChat} aria-label="New chat">
              <RotateCcw className="h-4 w-4" />
            </Button>
          )}
          {isSheet && (
            <Button variant="ghost" size="icon" className="rounded-xl text-muted-foreground" onClick={onClose} aria-label="Close Uttar AI">
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </header>

      {confirmClear && (
        <div role="alertdialog" aria-label="Clear conversation" className="mx-4 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/95 px-3 py-2 text-[11px] shadow-lg">
          <span className="font-semibold text-foreground">Clear this conversation?</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setConfirmClear(false)} className="soft-button min-h-[36px] border-transparent bg-background/40 px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground">Cancel</button>
            <button type="button" onClick={clearChat} className="pill-button min-h-[36px] border-primary/40 bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground">Clear chat</button>
          </div>
        </div>
      )}

      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 pb-4">
        {messages.length === 0 && (
          <div className="space-y-3 pt-2">
            <div className="rounded-2xl glass p-3.5">
              <p className="text-sm leading-relaxed">
                Hey{userData?.full_name ? ` ${String(userData.full_name).split(/\s+/)[0]}` : ''} — I can build workouts and weekly plans,
                answer app questions, and help with training, nutrition, and recovery. You’re on {currentScreen}.
              </p>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                Tap a prompt to edit it, then Send. For injuries or medical conditions, check with a clinician first.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {visibleSuggestions.map((suggestion) => {
                const Icon = suggestion.icon
                return (
                  <button
                    key={suggestion.title}
                    onClick={() => chooseSuggestion(suggestion)}
                    disabled={busy}
                    className="group min-h-[72px] rounded-2xl border border-border/70 bg-card/80 p-3 text-left shadow-sm transition-all hover:border-primary/50 hover:bg-primary/10 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
                  >
                    <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
                      <Icon className="text-accent-ink h-4 w-4 shrink-0" /> {suggestion.title}
                    </span>
                    <span className="mt-1.5 block text-[11px] leading-relaxed text-foreground/75">{suggestion.text}</span>
                  </button>
                )
              })}
            </div>
            <button
              type="button"
              onClick={() => setShowAllSuggestions((value) => !value)}
              aria-expanded={showAllSuggestions}
              className="soft-button w-full text-xs"
            >
              {showAllSuggestions ? 'Show fewer ideas' : `Show ${suggestions.length - 3} more ideas`}
              {showAllSuggestions ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>
        )}

        <AnimatePresence initial={false}>
          {messages.map((message) => (
            <motion.div
              key={message.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {message.role === 'user' ? (
                <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2.5 text-sm text-primary-foreground">
                  {message.content}
                </div>
              ) : (
                <div className="w-full max-w-[92%] space-y-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-foreground/70">
                    <Sparkles className="text-accent-ink h-3 w-3" /> <span className="text-accent-ink">Uttar AI</span>
                  </div>
                  {message.kind === 'workout' ? (
                    <WorkoutCard
                      message={message}
                      prefs={prefs}
                      saving={savingId === message.id}
                      onSave={handleSaveWorkout}
                      resume={resumeForWorkout(resume, message.savedId, true)}
                      onStart={goTo}
                    />
                  ) : message.kind === 'plan' ? (
                    <PlanCard
                      message={message}
                      prefs={prefs}
                      saving={savingId === message.id}
                      onApply={handleApplyPlan}
                      onOpen={() => goTo('/plan')}
                    />
                  ) : (
                    <div className={`rounded-2xl rounded-bl-md border px-3.5 py-2.5 ${message.error ? 'border-amber-500/30 bg-amber-500/10 text-foreground' : 'border-border/50 bg-card/75 text-foreground'}`}>
                      <MessageText message={message} />
                      <NavActions actions={message.navActions} onGo={goTo} />
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>

        {busy && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2.5 rounded-2xl rounded-bl-md border border-border/50 bg-card/75 px-3.5 py-3 text-xs text-muted-foreground">
              <BrandLoader size="xs" />
              Thinking…
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-border/40 bg-background/85 px-4 pt-3 pb-4 backdrop-blur-md"
        style={isSheet ? { paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' } : undefined}>
        <div className="flex items-end gap-2.5">
          <Textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            placeholder={placeholder}
            className="min-h-[52px] max-h-32 flex-1 resize-none border-border/50 bg-background/60 text-sm"
            rows={1}
          />
          <Button
            onClick={() => send()}
            disabled={busy || !input.trim()}
            className="h-[52px] shrink-0 gap-1.5 rounded-xl px-3.5 shadow-sm"
            aria-label={sendLabel}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="text-xs">{sendLabel}</span>
          </Button>
        </div>
        <p className="mt-2.5 px-0.5 text-[10px] leading-relaxed text-foreground/70">
          AI can make mistakes — check form and safety, and talk to a clinician about injuries or medical conditions.
        </p>
      </div>
    </div>
  )
}
