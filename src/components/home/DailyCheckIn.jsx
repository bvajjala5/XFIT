import { useEffect, useMemo, useState, useRef } from 'react';
import { toast } from 'sonner'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion, useDragControls } from 'framer-motion'
import { Droplets, X, CheckCircle2, Frown, Annoyed, Meh, Smile, Laugh, BatteryWarning, BatteryLow, BatteryMedium, BatteryFull, Zap, Sparkles } from 'lucide-react'
import { db } from '@/lib/firestore'
import { doc, getDoc, setDoc } from 'firebase/firestore/lite'
import { localDateStr } from '@/lib/utils'
import { track } from '@/lib/usageAnalytics'
import { useAuth } from '@/lib/AuthContext'
import { isHealthSyncSupported } from '@/lib/nativeHealth'
import { isHealthDeviceConnected } from '@/lib/healthDevice'
import useFocusTrap from '@/hooks/useFocusTrap'
import useGroundedInsight from '@/hooks/useGroundedInsight'

const SLEEP_FEEL = [[Frown, 'Awful'], [Annoyed, 'Poor'], [Meh, 'Okay'], [Smile, 'Good'], [Laugh, 'Great']]
const ENERGY = [[BatteryWarning, 'Drained'], [BatteryLow, 'Low'], [BatteryMedium, 'Okay'], [BatteryFull, 'Good'], [Zap, 'Charged']]
const SORE = [['None', 1], ['Light', 2], ['Some', 3], ['Sore', 4], ['Very', 5]]
const FOOD = [['Yes', 'yes'], ['Partly', 'partly'], ['No', 'no']]
const STRESS = [['Calm', 1], ['Okay', 2], ['Tense', 3], ['Stressed', 4], ['High', 5]]

import { checkinReadiness, checkinFacts, checkinAdvice } from '@/lib/checkinInsight'

const waterKey = () => 'xfit_water_' + localDateStr()
const readWater = () => { try { return Number(localStorage.getItem(waterKey())) || 0 } catch { return 0 } }
const waterGoal = () => { try { return Number(localStorage.getItem('xfit_water_goal')) || 8 } catch { return 8 } }

function Row({ title, hint, children }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

function Choice({ active, onClick, children, className = '' }) {
  return (
    <button type="button" onClick={onClick}
      className={`flex-1 min-h-[40px] rounded-xl text-sm transition-all active:scale-95 ${active ? 'bg-primary/20 ring-2 ring-primary text-foreground font-semibold' : 'bg-secondary/60 text-muted-foreground'} ${className}`}>
      {children}
    </button>
  )
}

export default function DailyCheckIn({ userId, open, onDismiss, onComplete, guided = false }) {
  const { userData } = useAuth()
  const navigate = useNavigate()
  const reduceMotion = useReducedMotion()
  const dragControls = useDragControls()
  const [sleepHours, setSleepHours] = useState(7.5)
  const [sleepTouched, setSleepTouched] = useState(false)
  const sleepTouchedRef = useRef(false)
  const [sleepFeel, setSleepFeel] = useState(null)
  const [energy, setEnergy] = useState(null)
  const [food, setFood] = useState(null)
  const [soreness, setSoreness] = useState(null)
  const [stress, setStress] = useState(null)
  const [jointPain, setJointPain] = useState(false)
  const [water, setWater] = useState(readWater)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState(null)
  const contentRef = useRef(null)
  const goal = waterGoal()
  const alreadyAnsweredToday = (() => { try { return localStorage.getItem('xfit_checkin_done_date:' + userId) === localDateStr() } catch { return false } })()

  // Prefill today's earlier answers when reopening to update, instead of
  // presenting blank defaults that hide what was already chosen.
  useEffect(() => {
    if (!open || !userId) return undefined;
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
        if (typeof d.hydrationGlasses === 'number') setWater((prev) => prev || d.hydrationGlasses);
      } catch { /* start blank */ }
    })();
    return () => { cancelled = true; };
  }, [open, userId]);

  // Reset the sheet each time it opens (adjust state during render instead of
  // an effect so the reset lands in the same commit as the open change).
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) { setWater(readWater()); setStress(null); setResult(null) }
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
    setWater(next)
    try { localStorage.setItem(waterKey(), String(next)) } catch {}   // same place the water tracker uses
  }

  const answered = sleepTouched || sleepFeel || energy || food || soreness || stress || jointPain || water > 0

  // Skipping counts as "seen today" so the first-open prompt does not nag
  // again until tomorrow. The sheet can still be opened manually any time.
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
    } catch {
      setSaving(false)
      toast.error('Check-in could not be saved. Check your connection and try again.')
      return
    }
    try {
      localStorage.setItem('xfit_checkin_date:' + userId, today)
      localStorage.setItem('xfit_last_checkin', today)
      localStorage.setItem('xfit_checkin_done_date:' + userId, today)
    } catch {}
    track('checkin_saved')
    const checkinData = {
      score, sleepHours: data.sleepHours, sleepFeel, energy, soreness, stress,
      jointPain, food, hydrationGlasses: water, waterGoal: goal,
    }
    setResult({ ...checkinAdvice(checkinData), facts: checkinFacts(checkinData) })
    setSaving(false)
    onComplete?.(data)
  }

  // Portal to <body>: the page content sits in its own stacking layer, below the bottom nav.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className={`fixed inset-0 z-[60] bg-black/60 flex ${result ? 'items-center justify-center p-5' : 'items-end justify-center'}`} onClick={() => onDismiss?.()}>
          <motion.div
            ref={contentRef}
            initial={reduceMotion ? { opacity: 0 } : { y: 60, opacity: 0 }} animate={reduceMotion ? { opacity: 1 } : { y: 0, opacity: 1 }} exit={reduceMotion ? { opacity: 0 } : { y: 60, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            drag={reduceMotion ? false : 'y'}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.02, bottom: 0.35 }}
            onDragEnd={(_, info) => { if (info.offset.y > 120 || info.velocity.y > 700) onDismiss?.() }}
            onClick={(e) => e.stopPropagation()}
            role="dialog" aria-modal="true" aria-labelledby="daily-checkin-title"
            tabIndex={-1}
            className={result
              ? 'w-full max-w-sm rounded-[1.75rem] border border-border/60 bg-card p-6 shadow-2xl focus:outline-none'
              : 'w-full sm:max-w-lg glass rounded-t-[1.75rem] border-b-0 px-5 mt-[max(0.5rem,env(safe-area-inset-top))] h-[calc(100dvh-max(0.5rem,env(safe-area-inset-top)))] overflow-y-auto overscroll-contain focus:outline-none'}
            style={result ? undefined : { paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}>
            {!result && (<>
            <div className="flex justify-center pt-2 pb-1 -mb-1 cursor-grab active:cursor-grabbing touch-none" onPointerDown={(e) => dragControls.start(e)} aria-hidden="true">
              <div className="h-1.5 w-10 rounded-full bg-border" />
            </div>

            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 id="daily-checkin-title" className="text-xl font-extrabold tracking-tight">Check-in</h2>
                <p className="text-xs text-muted-foreground">Takes 20 seconds. Skip anything you like.</p>
              </div>
              <button onClick={() => onDismiss?.()} aria-label="Close" className="w-11 h-11 -mr-2 flex items-center justify-center text-muted-foreground">
                <X className="w-5 h-5" />
              </button>
            </div></>)}

            {result ? (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="text-center space-y-2">
                <CheckCircle2 className="w-12 h-12 text-green-400 mx-auto" />
                <p className="text-xl font-extrabold">{result.title}</p>
                <p className="text-sm text-muted-foreground max-w-xs mx-auto">{result.body}</p>
                {aiTip && aiTip !== insightFallback && (
                  <p className="mx-auto flex max-w-xs items-start gap-2 rounded-xl bg-primary/5 p-3 text-left text-xs leading-relaxed text-foreground/85">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-ink" /> {aiTip}
                  </p>
                )}
                <button onClick={() => onDismiss?.()} className="mt-5 w-full min-h-[44px] rounded-2xl primary-gradient text-primary-foreground font-semibold">Done</button>
              </motion.div>
            ) : (
              <div className="space-y-3">
                {guided && (
                  <div className="flex items-start gap-2 rounded-xl border border-primary/25 bg-primary/10 p-2.5 text-[11px] leading-relaxed text-foreground/85">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
                    <span>
                      <strong className="font-semibold">Uttar AI:</strong> This is your daily check-in. Tap how you slept, your energy, soreness and stress — there are no wrong answers, and you can skip anything you&rsquo;re unsure about. Saving gives you a readiness score I use for today&rsquo;s workout.
                    </span>
                  </div>
                )}
                <div className="rounded-xl bg-secondary/40 px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  {hcConnected ? (
                    <>Google Health Connect is linked on this phone — last night&rsquo;s sleep filled in automatically when available. Your answers add how you feel today, and Uttar AI uses them to personalize today&rsquo;s workout.</>
                  ) : hcSupported ? (
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>Not linked yet: connect Google Health Connect in Insights and sleep/steps sync automatically. Your answers here still personalize today&rsquo;s workout.</span>
                      <button
                        type="button"
                        onClick={() => { onDismiss?.(); navigate('/insights?tab=overview') }}
                        className="font-semibold text-accent-ink underline-offset-2 hover:underline"
                      >
                        Connect in Insights
                      </button>
                    </span>
                  ) : (
                    <>Your answers personalize today&rsquo;s workout suggestion — Uttar AI factors in how you slept, your energy, and any soreness.</>
                  )}
                </div>
                <Row title="Sleep" hint={sleepTouched ? `${sleepHours} h` : 'Slide to set hours'}>
                  <input type="range" min="3" max="12" step="0.5" value={sleepHours} aria-label="Hours slept"
                    onChange={(e) => { setSleepHours(Number(e.target.value)); setSleepTouched(true); sleepTouchedRef.current = true }}
                    className="w-full accent-[hsl(var(--primary))] h-8" />
                  <div className="flex gap-1.5">
                    {SLEEP_FEEL.map(([Icon, l], i) => (
                      <Choice key={l} active={sleepFeel === i + 1} onClick={() => setSleepFeel(i + 1)}>
                        <Icon className="w-5 h-5 mx-auto" strokeWidth={1.75} />
                        <span className="block text-[10px] mt-0.5">{l}</span>
                      </Choice>
                    ))}
                  </div>
                </Row>

                <Row title="Energy right now">
                  <div className="flex gap-1.5">
                    {ENERGY.map(([Icon, l], i) => (
                      <Choice key={l} active={energy === i + 1} onClick={() => setEnergy(i + 1)}>
                        <Icon className="w-5 h-5 mx-auto" strokeWidth={1.75} />
                        <span className="block text-[10px] mt-1">{l}</span>
                      </Choice>
                    ))}
                  </div>
                </Row>

                <Row title="Stress right now">
                  <div className="flex gap-1.5">
                    {STRESS.map(([l, v]) => <Choice key={v} active={stress === v} onClick={() => setStress(v)} className="text-xs">{l}</Choice>)}
                  </div>
                </Row>

                <Row title="Hit your nutrition goals yesterday?">
                  <div className="flex gap-1.5">
                    {FOOD.map(([l, v]) => <Choice key={v} active={food === v} onClick={() => setFood(v)}>{l}</Choice>)}
                  </div>
                </Row>

                <Row title="Soreness" hint="Muscles and joints">
                  <div className="flex gap-1.5">
                    {SORE.map(([l, v]) => <Choice key={v} active={soreness === v} onClick={() => setSoreness(v)} className="text-xs">{l}</Choice>)}
                  </div>
                  <button type="button" onClick={() => setJointPain(!jointPain)} aria-pressed={jointPain}
                    className={`w-full min-h-[40px] rounded-xl text-sm transition-all ${jointPain ? 'bg-red-500/15 ring-2 ring-red-400/60 text-foreground font-semibold' : 'bg-secondary/60 text-muted-foreground'}`}>
                    {jointPain ? 'Joint pain: yes' : 'Any joint pain?'}
                  </button>
                </Row>

                <Row title="Hydration" hint={`${water} / ${goal} glasses`}>
                  <div className="flex flex-wrap gap-0.5">
                    {Array.from({ length: Math.max(goal, water) }, (_, i) => (
                      <button key={i} type="button" onClick={() => setGlasses(i < water ? i : i + 1)} aria-label={`${i + 1} glasses`}
                        className="h-10 w-10 rounded-xl flex items-center justify-center active:scale-90 transition-transform">
                        <Droplets className={`w-6 h-6 ${i < water ? 'text-blue-400 fill-blue-400/30' : 'text-muted-foreground/40'}`} />
                      </button>
                    ))}
                  </div>
                </Row>

                <button onClick={save} disabled={saving || !answered}
                  className="w-full min-h-[48px] rounded-2xl primary-gradient text-primary-foreground font-semibold disabled:opacity-40 active:scale-[0.98] transition-transform">
                  {saving ? 'Saving…' : (alreadyAnsweredToday ? 'Update check-in' : 'Save check-in')}
                </button>
                {!alreadyAnsweredToday && (
                  <button onClick={skipToday}
                    className="w-full min-h-[40px] rounded-2xl text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/60 active:scale-[0.98]">
                    Skip for today
                  </button>
                )}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
