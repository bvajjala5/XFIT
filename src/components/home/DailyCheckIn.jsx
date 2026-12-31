import { checkProgressAwards } from '@/lib/socialAward'
import { hydrateProfileGoals } from '@/lib/profileGoals'
import { useEffect, useMemo, useState, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  Activity, ChevronLeft, ChevronRight, Droplets, X, CheckCircle2, Check,
  Frown, Annoyed, Meh, Smile, Laugh, BatteryWarning, BatteryLow, BatteryMedium,
  BatteryFull, Zap, Sparkles, Moon, Utensils, Waves,
} from 'lucide-react'
import { db } from '@/lib/firestore'
import { doc, getDoc, setDoc } from 'firebase/firestore/lite'
import { localDateStr } from '@/lib/utils'
import { track } from '@/lib/usageAnalytics'
import { useAuth } from '@/lib/AuthContext'
import { isHealthSyncSupported } from '@/lib/nativeHealth'
import { isHealthDeviceConnected } from '@/lib/healthDevice'
import { hapticImpactLight, hapticSuccess } from '@/lib/nativeApp'
import { noteActivityCompleted } from '@/lib/firstRun'
import useFocusTrap from '@/hooks/useFocusTrap'
import useGroundedInsight from '@/hooks/useGroundedInsight'
import { checkinReadiness, checkinFacts, checkinAdvice } from '@/lib/checkinInsight'

const SLEEP_FEEL = [[Frown, 'Awful'], [Annoyed, 'Poor'], [Meh, 'Okay'], [Smile, 'Good'], [Laugh, 'Great']]
const ENERGY = [[BatteryWarning, 'Drained'], [BatteryLow, 'Low'], [BatteryMedium, 'Okay'], [BatteryFull, 'Good'], [Zap, 'Charged']]
const SORE = [['None', 1], ['Light', 2], ['Some', 3], ['Sore', 4], ['Very', 5]]
const FOOD = [['Yes', 'yes'], ['Partly', 'partly'], ['No', 'no']]
const STRESS = [['Calm', 1], ['Okay', 2], ['Tense', 3], ['Stressed', 4], ['High', 5]]

const STEPS = [
  { id: 'sleep', icon: Moon, title: 'How did you sleep?', hint: 'Set your hours and how rested you feel.' },
  { id: 'energy', icon: Zap, title: 'How is your energy right now?', hint: 'Pick the one that feels closest.' },
  { id: 'stress', icon: Waves, title: 'How are stress levels?', hint: 'A quick read on your headspace.' },
  { id: 'nutrition', icon: Utensils, title: 'Hit your nutrition goals yesterday?', hint: 'Roughly is fine — no counting needed.' },
  { id: 'soreness', icon: Activity, title: 'Any soreness or joint pain?', hint: 'Muscles and joints — tap what fits.' },
  { id: 'hydration', icon: Droplets, title: 'How much water today?', hint: 'Tap a glass to set your total.' },
]


function Choice({ active, onClick, children, className = '' }) {
  return (
    <button type="button" onClick={onClick}
      className={`flex-1 min-h-[44px] rounded-xl text-sm transition-all active:scale-95 ${active ? 'bg-primary/20 ring-2 ring-primary text-foreground font-semibold' : 'bg-secondary/60 text-muted-foreground hover:bg-secondary'} ${className}`}>
      {children}
    </button>
  )
}

export default function DailyCheckIn({ userId, open, onDismiss, onComplete, guided = false }) {
  const { userData } = useAuth()
  const navigate = useNavigate()
  const reduceMotion = useReducedMotion()
  const [step, setStep] = useState(0)
  const [sleepHours, setSleepHours] = useState(7.5)
  const [sleepTouched, setSleepTouched] = useState(false)
  const sleepTouchedRef = useRef(false)
  const [sleepFeel, setSleepFeel] = useState(null)
  const [energy, setEnergy] = useState(null)
  const [food, setFood] = useState(null)
  const [soreness, setSoreness] = useState(null)
  const [stress, setStress] = useState(null)
  const [jointPain, setJointPain] = useState(false)
  const [water, setWater] = useState(0)
  const waterTouched = useRef(false)
  const [saving, setSaving] = useState(false)
  const queryClient = useQueryClient()
  const [result, setResult] = useState(null)
  const contentRef = useRef(null)
  const goal = hydrateProfileGoals(userData?.goals).daily_water.current
  const alreadyAnsweredToday = (() => { try { return localStorage.getItem('xfit_checkin_done_date:' + userId) === localDateStr() } catch { return false } })()

  // Prefill today's earlier answers when reopening to update, instead of
  // presenting blank defaults that hide what was already chosen.
  useEffect(() => {
    if (!open || !userId) return undefined;
    sleepTouchedRef.current = false;
    waterTouched.current = false;
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'users', userId, 'checkins', localDateStr()));
        if (cancelled || !snap.exists()) return;
        const d = snap.data() || {};
        // Functional guards: never overwrite an answer the user just tapped
        // while this fetch was in flight.
        if (typeof d.sleepHours === 'number' && !sleepTouchedRef.current) { setSleepHours(d.sleepHours); setSleepTouched(true); sleepTouchedRef.current = true }
        if (Number.isInteger(d.sleepFeel)) setSleepFeel((prev) => prev ?? d.sleepFeel);
        if (Number.isInteger(d.energy)) setEnergy((prev) => prev ?? d.energy);
        if (d.nutritionOnTrack) setFood((prev) => prev ?? d.nutritionOnTrack);
        if (Number.isInteger(d.soreness)) setSoreness((prev) => prev ?? d.soreness);
        if (Number.isInteger(d.stress)) setStress((prev) => prev ?? d.stress);
        if (typeof d.jointPain === 'boolean') setJointPain((prev) => prev || d.jointPain)
        if (!waterTouched.current && typeof d.hydrationGlasses === 'number') setWater(d.hydrationGlasses);
      } catch { /* start blank */ }
    })();
    return () => { cancelled = true; };
  }, [open, userId]);

  // Reset the dialog to the first question each time it opens (adjust state
  // during render so the reset lands in the same commit as the open change).
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setStep(0)
      setWater(0)
      setSleepHours(7.5)
      setSleepTouched(false)
      setSleepFeel(null)
      setEnergy(null)
      setFood(null)
      setSoreness(null)
      setStress(null)
      setJointPain(false)
      setResult(null)
    }
  }
  useFocusTrap(contentRef, open, onDismiss)

  // Health Connect state for this device/account, mirroring the Health tab:
  // the local marker proves this phone holds the grants.
  const hcSupported = isHealthSyncSupported()
  const accountConnected = Boolean(userData?.health_connected_at)
    || Object.values(userData?.health_metrics || {}).some((state) => state === 'granted')
  const hcConnected = hcSupported && accountConnected && isHealthDeviceConnected(userId)

  // When Health Connect already synced last night's sleep, prefill the
  // slider with it instead of making the user re-enter a known value.
  useEffect(() => {
    if (!open || !userId || !hcConnected) return undefined
    let cancelled = false
    ;(async () => {
      try {
        const snap = await getDoc(doc(db, 'users', userId, 'healthLogs', localDateStr()))
        if (cancelled || !snap.exists()) return
        const log = snap.data() || {}
        const fromHealth = log.sources?.sleep_duration_hours === 'health_connect'
          || log.sources?.sleep === 'health_connect'
        const hours = Number(log.sleep_duration_hours)
        if (fromHealth && Number.isFinite(hours) && hours > 0) {
          setSleepHours(Math.min(12, Math.max(3, hours)))
          setSleepTouched(true)
        }
      } catch { /* manual entry still works without the prefill */ }
    })()
    return () => { cancelled = true }
  }, [open, userId, hcConnected])

  const insightFacts = useMemo(() => result?.facts || {}, [result])
  const insightFallback = useMemo(() => (result ? `${result.title} ${result.body}` : ''), [result])
  const { data: aiTip } = useGroundedInsight({
    kind: 'readiness',
    facts: insightFacts,
    fallback: insightFallback,
    enabled: !!result,
  })

  const setGlasses = (n) => {
    const next = Math.max(0, Math.min(12, n))
    waterTouched.current = true
    setWater(next)
  }

  const answered = sleepTouched || sleepFeel || energy || food || soreness || stress || jointPain || water > 0
  const current = STEPS[step] || STEPS[0]
  const StepIcon = current.icon
  const isLast = step === STEPS.length - 1

  // Skipping counts as "seen today" so the first-open prompt does not nag
  // again until tomorrow. The dialog can still be opened manually any time.
  const skipToday = () => {
    try {
      const today = localDateStr()
      localStorage.setItem('xfit_checkin_date:' + userId, today)
    } catch {}
    track('checkin_skipped')
    onDismiss?.()
  }

  const save = async () => {
    if (saving || !userId) return
    setSaving(true)
    const today = localDateStr()
    const data = {
      sleepHours: sleepTouched ? sleepHours : null,
      sleepFeel, energy, nutritionOnTrack: food, soreness, stress, jointPain,
      hydrationGlasses: water, date: today, createdAt: new Date(),
    }
    const score = checkinReadiness({ sleepHours: data.sleepHours, sleepFeel, energy, soreness, jointPain, stress })
    data.readiness = score
    try {
      await setDoc(doc(db, 'users', userId, 'checkins', today), data)
      checkProgressAwards(userId, today, 'checkin', userData)
    } catch {
      setSaving(false)
      toast.error('Check-in could not be saved. Check your connection and try again.')
      return
    }
    try {
      localStorage.setItem('xfit_checkin_date:' + userId, today)
      localStorage.setItem('xfit_checkin_done_date:' + userId, today)
    } catch {}
    queryClient.invalidateQueries({ queryKey: ['quest-checkins', userId] })
    queryClient.invalidateQueries({ queryKey: ['goal-context', userId] })
    track('checkin_saved')
    noteActivityCompleted(userId, 'checkin')
    hapticSuccess()
    const checkinData = {
      score, sleepHours: data.sleepHours, sleepFeel, energy, soreness, stress,
      jointPain, food, hydrationGlasses: water, waterGoal: goal,
    }
    setResult({ score, ...checkinAdvice(checkinData), facts: checkinFacts(checkinData) })
    setSaving(false)
    onComplete?.(data)
  }

  const goBack = () => {
    if (step <= 0) return
    hapticImpactLight()
    setStep((s) => Math.max(0, s - 1))
  }

  const goNext = () => {
    if (!isLast) {
      hapticImpactLight()
      setStep((s) => Math.min(STEPS.length - 1, s + 1))
      return
    }
    void save()
  }

  // Portal to <body>: the page content sits in its own stacking layer, below the bottom nav.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
          onClick={() => onDismiss?.()}>
          <motion.div
            ref={contentRef}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.97 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
            transition={{ type: 'spring', damping: 28, stiffness: 340 }}
            onClick={(e) => e.stopPropagation()}
            role="dialog" aria-modal="true" aria-labelledby="daily-checkin-title"
            tabIndex={-1}
            className="max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto overscroll-contain rounded-[1.75rem] border border-border/60 bg-card p-5 shadow-2xl focus:outline-none"
          >
            {result ? (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-2 text-center">
                <motion.div
                  initial={{ scale: 0.6 }} animate={{ scale: 1 }}
                  transition={{ type: 'spring', damping: 12, stiffness: 240 }}
                  className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-500/15"
                >
                  <CheckCircle2 className="h-9 w-9 text-green-400" />
                </motion.div>
                <p role="status" className="text-sm font-semibold text-accent-ink">Check-in complete · {result.score == null ? "Saved for today" : `Readiness ${result.score}/100`}</p>
                <p id="daily-checkin-title" className="text-xl font-extrabold">{result.title}</p>
                <p className="mx-auto max-w-xs text-sm text-muted-foreground">{result.body}</p>
                {aiTip && aiTip !== insightFallback && (
                  <p className="mx-auto flex max-w-xs items-start gap-2 rounded-xl bg-primary/5 p-3 text-left text-xs leading-relaxed text-foreground/85">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-ink" /> {aiTip}
                  </p>
                )}
                <button onClick={() => onDismiss?.()} className="mt-4 min-h-[44px] w-full rounded-2xl primary-gradient font-semibold text-primary-foreground active:scale-[0.98]">Done</button>
              </motion.div>
            ) : (
              <>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Daily check-in</p>
                    <p className="text-xs text-muted-foreground">Question {step + 1} of {STEPS.length} · optional</p>
                  </div>
                  <button onClick={() => onDismiss?.()} aria-label="Close" className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground">
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="mb-5 flex gap-1.5" aria-hidden="true">
                  {STEPS.map((s, i) => (
                    <span key={s.id} className={`h-1.5 flex-1 rounded-full transition-colors ${i < step ? 'bg-primary/50' : i === step ? 'bg-primary' : 'bg-secondary'}`} />
                  ))}
                </div>

                {guided && step === 0 && (
                  <div className="mb-4 flex items-start gap-2 rounded-xl border border-primary/25 bg-primary/10 p-2.5 text-[11px] leading-relaxed text-foreground/85">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
                    <span>
                      <strong className="font-semibold">Uttar AI:</strong> One quick question at a time. No wrong answers — saving gives you a readiness score I use for today&rsquo;s workout.
                    </span>
                  </div>
                )}

                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={current.id}
                    initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 14 }}
                    animate={reduceMotion ? { opacity: 1 } : { opacity: 1, x: 0 }}
                    exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -14 }}
                    transition={{ duration: 0.18 }}
                    className="space-y-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-accent-ink">
                        <StepIcon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h2 id="daily-checkin-title" className="text-lg font-extrabold leading-snug tracking-tight">{current.title}</h2>
                        <p className="text-xs text-muted-foreground">{current.hint}</p>
                      </div>
                    </div>

                    {current.id === 'sleep' && (
                      <div className="space-y-3 pt-1">
                        <div className="flex items-baseline justify-between">
                          <span className="text-xs text-muted-foreground">Hours slept</span>
                          <span className="text-sm font-bold tabular-nums">{sleepTouched ? `${sleepHours} h` : 'Slide to set'}</span>
                        </div>
                        <input type="range" min="3" max="12" step="0.5" value={sleepHours} aria-label="Hours slept"
                          onChange={(e) => { setSleepHours(Number(e.target.value)); setSleepTouched(true); sleepTouchedRef.current = true }}
                          className="h-8 w-full accent-[hsl(var(--primary))]" />
                        <div className="flex gap-1.5">
                          {SLEEP_FEEL.map(([Icon, l], i) => (
                            <Choice key={l} active={sleepFeel === i + 1} onClick={() => setSleepFeel(i + 1)} className="px-0.5">
                              <Icon className="mx-auto h-5 w-5" strokeWidth={1.75} />
                              <span className="mt-0.5 block text-[10px]">{l}</span>
                            </Choice>
                          ))}
                        </div>
                        {hcConnected ? (
                          <p className="text-[11px] leading-relaxed text-muted-foreground">Last night&rsquo;s sleep filled in from Google Health Connect.</p>
                        ) : hcSupported ? (
                          <p className="text-[11px] leading-relaxed text-muted-foreground">
                            Connect Google Health Connect in Insights to fill sleep and steps automatically.{' '}
                            <button type="button" onClick={() => { onDismiss?.(); navigate('/insights?tab=overview') }}
                              className="font-semibold text-accent-ink underline-offset-2 hover:underline">Connect in Insights</button>
                          </p>
                        ) : null}
                      </div>
                    )}

                    {current.id === 'energy' && (
                      <div className="flex gap-1.5 pt-1">
                        {ENERGY.map(([Icon, l], i) => (
                          <Choice key={l} active={energy === i + 1} onClick={() => setEnergy(i + 1)} className="px-0.5">
                            <Icon className="mx-auto h-5 w-5" strokeWidth={1.75} />
                            <span className="mt-1 block text-[10px]">{l}</span>
                          </Choice>
                        ))}
                      </div>
                    )}

                    {current.id === 'stress' && (
                      <div className="flex gap-1.5 pt-1">
                        {STRESS.map(([l, v]) => (
                          <Choice key={v} active={stress === v} onClick={() => setStress(v)} className="px-0.5 text-xs">{l}</Choice>
                        ))}
                      </div>
                    )}

                    {current.id === 'nutrition' && (
                      <div className="flex gap-1.5 pt-1">
                        {FOOD.map(([l, v]) => (
                          <Choice key={v} active={food === v} onClick={() => setFood(v)}>{l}</Choice>
                        ))}
                      </div>
                    )}

                    {current.id === 'soreness' && (
                      <div className="space-y-2 pt-1">
                        <div className="flex gap-1.5">
                          {SORE.map(([l, v]) => (
                            <Choice key={v} active={soreness === v} onClick={() => setSoreness(v)} className="px-0.5 text-xs">{l}</Choice>
                          ))}
                        </div>
                        <button type="button" onClick={() => setJointPain(!jointPain)} aria-pressed={jointPain}
                          className={`min-h-[44px] w-full rounded-xl text-sm transition-all ${jointPain ? 'bg-red-500/15 font-semibold text-foreground ring-2 ring-red-400/60' : 'bg-secondary/60 text-muted-foreground hover:bg-secondary'}`}>
                          {jointPain ? 'Joint pain: yes' : 'Any joint pain?'}
                        </button>
                      </div>
                    )}

                    {current.id === 'hydration' && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold tabular-nums">{water} / {goal} glasses</span>
                          <div className="flex gap-1.5">
                            <button type="button" onClick={() => setGlasses(water - 1)} aria-label="Remove a glass"
                              className="flex h-9 w-9 items-center justify-center rounded-xl bg-secondary/60 text-muted-foreground active:scale-95">−</button>
                            <button type="button" onClick={() => setGlasses(water + 1)} aria-label="Add a glass"
                              className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 font-bold text-accent-ink active:scale-95">+</button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-0.5">
                          {Array.from({ length: Math.max(goal, water) }, (_, i) => (
                            <button key={i} type="button" onClick={() => setGlasses(i < water ? i : i + 1)} aria-label={`${i + 1} glasses`}
                              className="flex h-10 w-10 items-center justify-center rounded-xl transition-transform active:scale-90">
                              <Droplets className={`h-6 w-6 ${i < water ? 'fill-blue-400/30 text-blue-400' : 'text-muted-foreground/40'}`} />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>

                <div className="mt-5 flex items-center gap-2">
                  {step > 0 && (
                    <button type="button" onClick={goBack}
                      className="flex min-h-[44px] items-center justify-center gap-0.5 rounded-2xl bg-secondary/60 px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary active:scale-[0.98]">
                      <ChevronLeft className="h-4 w-4" /> Back
                    </button>
                  )}
                  <button type="button" onClick={goNext} disabled={saving || (isLast && !answered)}
                    className="flex min-h-[46px] flex-1 items-center justify-center gap-1 rounded-2xl primary-gradient px-4 text-sm font-semibold text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-40">
                    {isLast ? (
                      saving ? 'Saving…' : (<>{alreadyAnsweredToday ? 'Update check-in' : 'Save check-in'} <Check className="h-4 w-4" /></>)
                    ) : (
                      <>Next <ChevronRight className="h-4 w-4" /></>
                    )}
                  </button>
                </div>

                {isLast && !answered && (
                  <p role="status" className="mt-2 text-center text-xs text-muted-foreground">Answer at least one question to save a check-in.</p>
                )}
                {!alreadyAnsweredToday && (
                  <button onClick={skipToday}
                    className="mt-2 min-h-[40px] w-full rounded-2xl text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/60 active:scale-[0.98]">
                    Skip for today
                  </button>
                )}
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
