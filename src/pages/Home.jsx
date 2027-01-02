import { useCalorieProfile } from '@/hooks/useCalorieProfile';
import FitName from '@/components/shared/FitName'
import { accountStorage } from '@/lib/accountStorage'
import { Fragment, useState, useEffect, useRef } from 'react';
import { useAuth } from '@/lib/AuthContext'
import useDailyProgress from '@/hooks/useDailyProgress'
import { useQuery } from '@tanstack/react-query'
import { collection, getDocs } from 'firebase/firestore/lite'
import { db } from '@/lib/firestore'
import { calcStreak, localDateStr, getLocalWeekday, startOfLocalWeek } from '@/lib/utils'
import { getHomeWeeklyTargets } from '@/lib/profileGoals'
import { weightKgFromProfile } from '@/lib/workoutCalories'
import { loadHealthLogsForDates } from '@/lib/healthSyncRunner'
import Onboarding from './Onboarding'
import { Link, useNavigate } from 'react-router-dom'
import { SlidersHorizontal, Sparkles, ChevronRight, Play, Trophy, Check, Zap, CalendarDays, AlertTriangle } from 'lucide-react'
import TermsModal from '@/components/shared/TermsModal'
import { primeCoach } from '@/lib/workoutCoach'
import { resumeCard, resumeForWorkout } from '@/lib/workoutTracking'
import { nextBadge } from '@/lib/progress'
import NotificationSetup from '@/components/shared/NotificationSetup'
import ProfileAvatarLink from '@/components/layout/ProfileAvatarLink'
import HomeEditor from '@/components/home/HomeEditor'
import { loadLayout, saveLayout, watchLayout } from '@/lib/homeLayout'
import { haptic } from '@/lib/haptics'
import NotificationsButton from '@/components/home/NotificationsButton'
import { seedWorkouts } from '@/lib/seedWorkouts'
import { awardDailyHabits } from '@/lib/socialAward'
import { fetchCustomWorkouts, fetchWorkoutLibrary } from '@/lib/workoutCache'
import useWorkoutLogs from '@/hooks/useWorkoutLogs'
import DailyCheckIn from '@/components/home/DailyCheckIn'
import GuidedTour from '@/components/home/GuidedTour'
import DailyCoachCard from '@/components/home/DailyCoachCard'
import GoalsTrackerButton from '@/components/home/GoalsTrackerButton'
import { HEALTH_PROMPT_DISMISSED_KEY, readHealthSources } from '@/lib/healthConnect'
import { hasHealthConnection } from '@/lib/healthSync'
import { isHealthSyncSupported } from '@/lib/nativeHealth'
import { CONTEXT_PROMPT_EVENT, promptsPaused, quietPrompts, notificationPaused, clearPendingPrompt, isTourDone, resolveContextPrompt } from '@/lib/firstRun'
import { getDailyQuote } from '@/components/home/DailyQuote'
import { previewMinutes } from '@/lib/workoutPrep'
import { pickRecommendedWorkout, workoutTypeLabel } from '@/lib/workoutRecommendation'
import { equipmentCardNote, workoutEquipmentStatus } from '@/lib/workoutPersonalization'
import { useUttarAI } from '@/components/ai/UttarAIContext'
import { toast } from 'sonner'
import { hapticImpactLight } from '@/lib/nativeApp'
import { isBirthdayToday } from '@/lib/profileBio'
import BirthdayCelebration from '@/components/shared/BirthdayCelebration'

function getGreeting(userData) {
  if (isBirthdayToday(userData?.birthday)) return 'Happy birthday,'
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

// Determine which popup should show next after `after` (or from scratch).
// Notifications and health prompts are handled contextually by firstRun.js
// instead of competing with the first-run tour or daily check-in.
function computeNextPopup(after, uid) {
  if (!uid) return null;
  const steps = ['terms', 'checkin'];
  const startIdx = after ? steps.indexOf(after) + 1 : 0;
  for (let i = startIdx; i < steps.length; i++) {
    const s = steps[i];
    if (s === 'terms' && !localStorage.getItem('xfit_terms_agreed_' + uid)) return 'terms';
    // The first-run show-around comes before the daily check-in prompt. It
    // asks the person to tap Check-in on their own, then continues after they
    // finish.
    if (s === 'checkin' && (!isTourDone() || promptsPaused(uid))) continue;
    // Daily check-in: once per day, on the first app open after midnight.
    // The seen date is set on save and skip; the shown date is set the
    // moment the dialog auto-opens, so even killing the app mid-dialog does
    // not bring it back until tomorrow.
    if (s === 'checkin'
      && localStorage.getItem('xfit_checkin_date:' + uid) !== localDateStr()
      && localStorage.getItem('xfit_checkin_done_date:' + uid) !== localDateStr()
      && localStorage.getItem('xfit_checkin_shown_date:' + uid) !== localDateStr()) return 'checkin';
  }
  return null;
}

export default function Home() {
  const { user, userDoc, refreshUserDoc, updateUserData } = useAuth()
  const calorieProfile = useCalorieProfile(userDoc);
  const uid = user?.uid
  const [layout, setLayout] = useState(() => loadLayout(uid))
  const [editing, setEditing] = useState(false)
  const [birthdayCelebration, setBirthdayCelebration] = useState(false)
  const [dismissedFocus, setDismissedFocus] = useState(() => {
    try { return localStorage.getItem(`xfit_daily_coach_dismissed_${uid}`) } catch { return null }
  })
  const [focusSignature, setFocusSignature] = useState(null)
  const focusDismissed = Boolean(dismissedFocus && dismissedFocus === focusSignature)
  const dismissFocus = signature => {
    const key = `xfit_daily_coach_dismissed_${uid}`
    try {
      if (signature) localStorage.setItem(key, signature)
      else localStorage.removeItem(key)
    } catch { /* Keep the session usable in private mode. */ }
    setDismissedFocus(signature)
  }
  useEffect(() => watchLayout(uid, setLayout), [uid])
  const editHome = () => {
    haptic('tap')
    setEditing(true)
  }
  const saveHome = (next, restoreFocus) => {
    if (!saveLayout(uid, next)) return false
    if (restoreFocus && !next.hidden.includes('focus')) {
      dismissFocus(null)
    }
    setLayout(next)
    setEditing(false)
    haptic('success')
    return true
  }
  const openAI = useUttarAI()
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [currentPopup, setCurrentPopup] = useState(() => (user?.uid ? computeNextPopup(null, user.uid) : null))
  const [manualCheckin, setManualCheckin] = useState(false)
  const [tourDone, setTourDone] = useState(() => isTourDone())
  const [contextPrompt, setContextPrompt] = useState(null)
  const [promptTick, setPromptTick] = useState(0)
  // Green check-in icon once today's check-in is saved (or was saved earlier).
  const [checkinDate, setCheckinDate] = useState(() => {
    try { return localStorage.getItem('xfit_checkin_done_date:' + user?.uid) } catch { return null }
  })
  const navigate = useNavigate()

  // Stamp the shown-date as soon as the auto check-in opens (once-a-day guard).
  useEffect(() => {
    if (currentPopup !== 'checkin') return
    try { localStorage.setItem('xfit_checkin_shown_date:' + user?.uid, localDateStr()) } catch {}
  }, [currentPopup, user?.uid])

  useEffect(() => {
    if (!uid || !userDoc?.birthday || !isBirthdayToday(userDoc.birthday)) return
    const key = `xfit_birthday_seen_${uid}_${localDateStr()}`
    try {
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
      window.setTimeout(() => setBirthdayCelebration(true), 0)
    } catch {}
  }, [uid, userDoc?.birthday])

  // The first-run show-around waits while the check-in sheet is open, then
  // continues from the next stop once the person finishes or skips it.
  useEffect(() => {
    const open = manualCheckin || currentPopup === 'checkin'
    if (open) {
      document.body.dataset.checkinOpen = 'true'
      window.dispatchEvent(new CustomEvent('xfit-checkin-opened', { detail: { origin: 'home' } }))
      return () => { delete document.body.dataset.checkinOpen }
    } else {
      delete document.body.dataset.checkinOpen
    }
  }, [manualCheckin, currentPopup])

  // Activity completions (tour, check-in, workout, run, meal, goal) queue the
  // contextual notification/health prompts. Re-evaluate when one fires.
  useEffect(() => {
    const bump = () => {
      if (promptsPaused(user?.uid)) setContextPrompt(null)
      setPromptTick((t) => t + 1)
    }
    window.addEventListener(CONTEXT_PROMPT_EVENT, bump)
    window.addEventListener('storage', bump)
    return () => {
      window.removeEventListener(CONTEXT_PROMPT_EVENT, bump)
      window.removeEventListener('storage', bump)
    }
  }, [user?.uid])

  // First-run sequencing: the tour/check-in finish first, then notifications
  // and health-connect show one at a time after related activity, never as a
  // pile of popups over onboarding.
  useEffect(() => {
    const uid = user?.uid
    if (!uid || editing || showOnboarding || contextPrompt || promptsPaused(uid)) return
    const readFlag = (key) => { try { return localStorage.getItem(key) } catch { return null } }
    const next = resolveContextPrompt({
      uid,
      onboardingComplete: userDoc?.onboarding_complete === true,
      termsAgreed: Boolean(readFlag('xfit_terms_agreed_' + uid)),
      tourDone,
      currentPopup,
      manualCheckin,
      showOnboarding,
      notificationPermission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
      notificationDismissed: notificationPaused(uid),
      healthPromptSeen: Boolean(userDoc?.health_prompt_seen),
      healthPromptDismissed: accountStorage(uid).getItem(HEALTH_PROMPT_DISMISSED_KEY) === '1',
      healthSources: userDoc?.health_sources ?? readHealthSources(accountStorage(uid)),
      healthConnected: hasHealthConnection(userDoc),
    })
    if (next === 'notifications') {
      const timer = window.setTimeout(() => setContextPrompt('notifications'), 0)
      return () => window.clearTimeout(timer)
    }
    if (next === 'health') {
      clearPendingPrompt(uid, 'health')
      if (!isHealthSyncSupported()) return
      accountStorage(uid).setItem(HEALTH_PROMPT_DISMISSED_KEY, '1')
      updateUserData({ health_prompt_seen: true }).catch(() => {})
      toast('Connect your health app', {
        description: 'Connect Apple Health or Health Connect in the mobile app to earn step-based XP.',
        action: { label: 'Connect', onClick: () => navigate('/profile#health-data') },
        duration: 9000,
      })
    }
  }, [user?.uid, userDoc, tourDone, currentPopup, manualCheckin, editing, showOnboarding, contextPrompt, promptTick, updateUserData, navigate])

  const handleNotificationDismiss = () => {
    if (user?.uid) clearPendingPrompt(user.uid, 'notifications')
    setContextPrompt(null)
  }

  const advancePopup = (from) => setCurrentPopup(computeNextPopup(from, user?.uid));

  // Daily check-in sheet: shown by the popup queue on the first app open of
  // the day, or on demand from the Today card. Dismissing the queued one
  // (save, skip, or close) marks today as seen so it won't reappear.
  const handleCheckinDismiss = () => {
    if (currentPopup === 'checkin') {
      try { localStorage.setItem('xfit_checkin_date:' + user?.uid, localDateStr()) } catch {}
      advancePopup('checkin');
    }
    quietPrompts(user?.uid)
    setManualCheckin(false);
    window.dispatchEvent(new CustomEvent('xfit-checkin-done', { detail: { origin: 'home' } }))
  };

  // Show onboarding once the profile loads and the terms are agreed (either
  // already, or when the user accepts them while this page is open).
  const [prevUserDoc, setPrevUserDoc] = useState(null)
  if (userDoc && userDoc !== prevUserDoc) {
    setPrevUserDoc(userDoc)
    if (userDoc.onboarding_complete === false && localStorage.getItem('xfit_terms_agreed_' + user?.uid)) {
      setShowOnboarding(true)
    }
  }
  useEffect(() => {
    if (!userDoc || userDoc.onboarding_complete !== false) return undefined
    if (localStorage.getItem('xfit_terms_agreed_' + user?.uid)) return undefined
    // Wait for terms to be agreed then show onboarding
    const handler = () => setShowOnboarding(true)
    window.addEventListener('terms_agreed', handler, { once: true })
    return () => window.removeEventListener('terms_agreed', handler)
  }, [userDoc, user?.uid])

  useEffect(() => {
    seedWorkouts(user?.uid)
  }, [user?.uid])

  const { data: workouts = [], isLoading: workoutsLoading } = useQuery({
    queryKey: ['workouts'],
    queryFn: fetchWorkoutLibrary,
  })

  // One shared log source for Home, History, Stats and Profile. It merges
  // queued offline sessions and excludes incomplete fragments everywhere.
  const { logs, isError: logsError, isSuccess: logsReady, refetch: retryLogs } = useWorkoutLogs()

  const { data: customWorkouts = [], isLoading: customLoading } = useQuery({
    queryKey: ['custom-workouts', user?.uid],
    queryFn: () => fetchCustomWorkouts(user.uid),
    enabled: !!user,
  })

  const { data: schedule = {}, isLoading: scheduleLoading } = useQuery({
    queryKey: ['schedule', user?.uid],
    queryFn: async () => {
      if (!user) return {}
      const snap = await getDocs(collection(db, 'users', user.uid, 'schedule'))
      const map = {}
      snap.docs.forEach(d => { map[d.id] = { id: d.id, ...d.data() } })
      return map
    },
    enabled: !!user,
  })
  const startLoading = workoutsLoading || customLoading || scheduleLoading

  const [now, setNow] = useState(() => Date.now())

  // Keep "This week" tied to the local calendar even if the page stays open
  // across Sunday midnight or returns from a background tab.
  useEffect(() => {
    let timer
    const scheduleMidnight = () => {
      const next = new Date()
      next.setHours(24, 0, 0, 0)
      timer = window.setTimeout(() => {
        setNow(Date.now())
        scheduleMidnight()
      }, next.getTime() - Date.now() + 1000)
    }
    scheduleMidnight()
    const onVisible = () => { if (!document.hidden) setNow(Date.now()) }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  const todayStr = localDateStr()
  const { data: daily, isError: dailyError, refetch: retryDaily } = useDailyProgress(user?.uid)
  const { data: weekHealthLogs = [] } = useQuery({
    queryKey: ['health-logs-week', user?.uid, localDateStr(startOfLocalWeek(now))],
    queryFn: () => {
      const start = startOfLocalWeek(now)
      const dates = []
      for (let i = 0; i < 7; i++) {
        const d = new Date(start)
        d.setDate(start.getDate() + i)
        dates.push(localDateStr(d))
      }
      return loadHealthLogsForDates(user?.uid, dates)
    },
    enabled: !!user?.uid,
    staleTime: 60 * 1000,
  })
  const { data: externalWorkouts = [] } = useQuery({
    queryKey: ['external-workouts', user?.uid],
    queryFn: async () => {
      const snap = await getDocs(collection(db, 'users', user.uid, 'externalWorkouts'));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    enabled: !!user?.uid,
    staleTime: 60 * 1000,
  })

  // An unfinished session saved on this device means a workout is in
  // progress. Do not show or award daily completion while it is running.
  const resume = resumeCard(user?.uid)
  const activeSessionInProgress = Boolean(resume)

  // Daily habits XP: once the ring is full, ask the worker to check today's
  // documents. The app only sends the local date — the worker re-reads the
  // workout, check-in, meal and plan docs and decides whether XP is owed, so
  // nothing here can award an amount the server did not verify.
  const habitsRingComplete = (() => {
    const entry = schedule?.[getLocalWeekday()]
    const restToday = entry?.workout_id !== 'locked-in' && entry?.is_rest_day === true
    const workoutToday = logs.some((log) => log.completedDate && localDateStr(log.completedDate) === todayStr)
    const checkinToday = checkinDate === todayStr || !!daily?.checkinToday
    return !activeSessionInProgress && (restToday || workoutToday) && checkinToday && !!daily?.mealLogged
  })()
  const habitsAwardedRef = useRef(null)
  useEffect(() => {
    if (!uid || !habitsRingComplete || !userDoc?.leaderboard_opt_in) return
    const key = `${uid}:${todayStr}`
    if (habitsAwardedRef.current === key) return
    habitsAwardedRef.current = key
    void awardDailyHabits(todayStr, uid)
  }, [habitsRingComplete, todayStr, uid, userDoc?.leaderboard_opt_in])

  if (showOnboarding) {
    return <Onboarding onComplete={async () => { setShowOnboarding(false); await refreshUserDoc() }} />
  }

  const firstName = userDoc?.full_name?.split(' ')[0] || user?.displayName?.split(' ')[0] || 'there'
  const streak = calcStreak(logs)

  const weekStart = startOfLocalWeek(now)
  const weekLogs = logs.filter(l => {
    return l.completedDate && l.completedDate >= weekStart && l.completedDate <= new Date()
  })
  const weekExternalCounted = externalWorkouts.filter((w) => {
    if (w?.status !== 'counted') return false;
    const d = w?.startAt ? new Date(w.startAt) : (w?.date ? new Date(`${w.date}T00:00:00`) : null);
    return d && !Number.isNaN(d.getTime()) && d >= weekStart && d <= new Date();
  });
  const weekWorkouts = weekLogs.length + weekExternalCounted.length
  const weekMinutes = Math.round((weekLogs.reduce((s, l) => s + (l.duration_seconds || 0), 0) + weekExternalCounted.reduce((s,w)=>s+(Number(w.durationSeconds)||0),0)) / 60)
  const weekWorkoutCalories = weekLogs.reduce((s, l) => s + (l.calories_burned || 0), 0)
  const weekSteps = weekHealthLogs.reduce((sum, log) => sum + (Number(log?.steps) || 0), 0)
  const stepCalPerStep = 0.04 * (weightKgFromProfile(userDoc) / 70)
  const weekExternalCalories = weekExternalCounted.reduce((sum, w) => sum + (Number(w.activeCalories) || 0), 0)
  const weekCalories = Math.round(weekWorkoutCalories + (weekSteps * stepCalPerStep) + weekExternalCalories)

  const today = getLocalWeekday()
  const rawToday = schedule[today]
  const todaySchedule = rawToday?.workout_id === 'locked-in' ? null : rawToday   // 'Locked In' was removed
  const hasAnyPlan = Object.values(schedule).some((e) => e && e.workout_id !== 'locked-in')
  // The Today card already shows the workout assigned to today, and the plan
  // can change daily. Keep the same IDs out of the generic Start list.
  const plannedIds = new Set(Object.values(schedule)
    .map((e) => e && e.workout_id !== 'locked-in' ? e.workout_id : null)
    .filter(Boolean))
  const checkinDoneToday = checkinDate === todayStr || !!daily?.checkinToday
  const badge = nextBadge(logs, user?.uid)
  const focus = { build_muscle: 'Build muscle', lose_weight: 'Lose weight', improve_endurance: 'Get fitter', flexibility: 'Move better' }[userDoc?.fitness_goal]
  const level = userDoc?.experience_level
  const personal = [focus, level && level.charAt(0).toUpperCase() + level.slice(1)].filter(Boolean).join(' · ')
  const todayLogged = weekLogs.some(l => localDateStr(l.completedDate) === todayStr)
  const todayWorkoutComplete = todayLogged && !activeSessionInProgress

  const startableCustom = (customWorkouts || [])
    .filter((w) => !w.is_split_template && !plannedIds.has(w.id))
    .map((w) => ({ workout: w, status: workoutEquipmentStatus(w, userDoc) }))
    // Doable sessions stay first; the person's own gear workouts remain
    // reachable further down with a clear equipment warning on the row.
    .sort((a, b) => Number(b.status.compatible) - Number(a.status.compatible))
  const recommended = pickRecommendedWorkout(workouts, {
    plannedIds: [...plannedIds],
    profile: userDoc,
    logs,
    dayKey: todayStr,
  })
  const recommendedWarning = recommended ? workoutEquipmentStatus(recommended, userDoc) : null
  // Home shows one main workout, not a list. The person's own session is the
  // fallback when there is no plan or suggestion for today.
  const primaryCustom = startableCustom[0] || null

  const quote = getDailyQuote()
  // Workouts and minutes are saved as weekly goals; only daily active calories
  // are multiplied by 7. All three follow whatever the user saved in My Goals.
  const weeklyTargets = getHomeWeeklyTargets(userDoc?.goals, calorieProfile)
  const goalWorkouts = weeklyTargets.workouts
  const goalMinutes = weeklyTargets.minutes
  const cardCls = 'glass rounded-3xl'
  const fmt = (n) => n.toLocaleString()
  const durationOf = w => previewMinutes(w, accountStorage(user?.uid))

  const scheduled = todaySchedule && !todaySchedule.is_rest_day ? todaySchedule : null
  const scheduledLink = scheduled ? `/workouts/${scheduled.workout_id}` : null
  const scheduledWorkout = scheduled
    ? (customWorkouts.find((w) => w.id === scheduled.workout_id) || workouts.find((w) => w.id === scheduled.workout_id) || null)
    : null
  const scheduledMinutes = scheduledWorkout ? durationOf(scheduledWorkout) : (Number(scheduled?.workout_duration) || null)
  const rest = todaySchedule?.is_rest_day && !todayWorkoutComplete
  const tasks = [
    ...(!rest ? [{ label: 'Workout', done: todayWorkoutComplete, path: scheduled ? scheduledLink : '/workouts' }] : []),
    { label: 'Check-in', done: checkinDoneToday },
    { label: 'Meal', done: daily?.mealLogged, path: '/insights?tab=nutrition' },
  ]
  const completed = tasks.filter(t => t.done).length
  const ready = logsReady && !logsError && daily && !dailyError
  const scheduledWarning = scheduledWorkout ? workoutEquipmentStatus(scheduledWorkout, userDoc) : null
  const habitsText = logsError ? 'Session history unavailable.'
    : !logsReady ? 'Loading today’s activity…'
    : ready && completed === tasks.length ? 'All daily habits complete.'
    : rest ? 'Rest day. Recovery counts.'
    : `${completed} of ${tasks.length} done today.`

  // One strong "today" action: follow the user's plan for today when it exists.
  // If the plan says rest, respect it. Only suggest when there is no plan entry.
  const plannedToday = !!todaySchedule
  const todayPrimary = scheduled
    ? {
        id: scheduled.workout_id || scheduledWorkout?.id,
        isCustom: scheduledWorkout?.isCustom,
        title: scheduled.workout_title || scheduledWorkout?.title || scheduledWorkout?.name || 'Planned workout',
        minutes: scheduledMinutes,
        type: scheduled.workout_type || scheduledWorkout?.type,
        warning: scheduledWarning?.missingLabels || [],
        kicker: 'From your plan',
      }
    : !plannedToday && recommended
      ? {
          id: recommended.id,
          title: recommended.title || recommended.name,
          minutes: durationOf(recommended),
          type: recommended.type,
          warning: recommendedWarning?.missingLabels || [],
          kicker: 'Suggested for you',
        }
      : !plannedToday && primaryCustom
        ? {
            id: primaryCustom.workout.id,
            isCustom: true,
            title: primaryCustom.workout.title || primaryCustom.workout.name,
            minutes: durationOf(primaryCustom.workout),
            type: primaryCustom.workout.type,
            warning: primaryCustom.status.missingLabels || [],
            kicker: 'Your workout',
          }
        : null
  const todayResume = resumeForWorkout(resume, todayPrimary?.id, todayPrimary?.isCustom)
  const todayHref = todayResume?.url || (todayPrimary?.id ? `/workouts/${todayPrimary.id}` : '/workouts')

  const sections = {
    resume: (
      resume && <Link to={resume.url} onClick={() => {
        if (accountStorage(user?.uid).getItem('xfit_voice_enabled') !== 'false') primeCoach()
      }} className={`${cardCls} flex items-center gap-3 p-4`}>
        <Play size={18} className="shrink-0 text-accent-ink"/>
        <span className="min-w-0"><span className="block truncate font-semibold">Resume {resume.title}</span>
          <span className="text-xs text-muted-foreground">{resume.done ? `${resume.done} of ${resume.total} sets saved on this device` : 'In progress · Saved on this device'}</span>
        </span>
      </Link>
    ),
    today: (
      <section className={`${cardCls} p-4`}>
        <div className="flex items-center gap-3">
        <div aria-label={ready ? `${completed} of ${tasks.length} daily habits completed` : 'Daily progress unavailable'}
          role="img" className="relative grid h-14 w-14 shrink-0 place-items-center text-sm font-bold tabular-nums">
          <svg aria-hidden="true" viewBox="0 0 48 48" className="absolute inset-0 -rotate-90 fill-none stroke-[4]">
            <circle cx="24" cy="24" r="21" className="stroke-secondary" />
            <circle cx="24" cy="24" r="21" className="stroke-primary motion-safe:transition-all" pathLength="100"
              strokeDasharray={`${ready ? 100*completed/tasks.length : 0} 100`} strokeLinecap={completed && ready ? 'round' : 'butt'} />
          </svg>
          {ready ? `${completed}/${tasks.length}` : '–'}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold">Daily habits</p>
          <p className="text-sm text-muted-foreground leading-snug">{habitsText}</p>
          {!hasAnyPlan && !todayWorkoutComplete && <Link to="/plan" onClick={() => hapticImpactLight()} className="mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-accent-ink hover:underline">Set up your weekly split</Link>}
        </div>
        </div>
        <div className="mt-3 flex gap-1.5">
          {tasks.map(t => {
            const cls = `inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl text-xs font-semibold ${t.done ? 'bg-primary/10 text-accent-ink' : 'bg-secondary/60'}`
            const label = <>{t.done && <Check aria-label="Completed" size={14}/>}{t.label}</>
            return t.path ? <Link key={t.label} to={t.path} className={cls}>{label}</Link>
              : <button key={t.label} data-tour="checkin" onClick={() => { setContextPrompt(null); setManualCheckin(true) }} className={cls}>{label}</button>
          })}
        </div>
        {ready && (daily.steps > 0 || daily.water > 0) && (
          <Link to="/insights" className="mt-3 block text-xs text-muted-foreground">
            {[daily.steps > 0 && `${daily.steps.toLocaleString()} steps`, daily.water > 0 && `${daily.water} ${daily.water === 1 ? 'glass' : 'glasses'} of water`].filter(Boolean).join(' · ')}
          </Link>
        )}
        {dailyError && <p role="alert" className="mt-2 text-xs">Daily progress couldn’t refresh. <button className="min-h-11 underline" onClick={() => retryDaily()}>Try again</button></p>}
      </section>
    ),
    week: (
      <section className={`${cardCls} p-5`}>
        <div className="flex items-baseline justify-between mb-5">
          <h2 className="font-semibold">This week</h2>
          {logsReady && !logsError && <span className="text-sm text-muted-foreground">{streak}-day streak</span>}
        </div>
        {logsError && <p role="alert" className="mb-3 text-xs text-destructive">Couldn&rsquo;t load workouts right now. <button className="min-h-11 underline" onClick={() => retryLogs()}>Try again</button></p>}
        <div className="grid grid-cols-3 divide-x divide-border/50">
          {[
            ['Workouts', weekWorkouts, goalWorkouts],
            ['Minutes', weekMinutes, goalMinutes],
            ['Cal burned', weekCalories, weeklyTargets.calories],
          ].map(([label, val, goal], i) => (
            <div key={label} className={i === 0 ? 'pr-2 sm:pr-4' : i === 1 ? 'px-2 sm:px-4' : 'pl-2 sm:pl-4'}>
              <p className="text-2xl sm:text-3xl font-bold tabular-nums leading-none">{logsReady && !logsError ? fmt(val) : "–"}</p>
              <p className="whitespace-nowrap text-[13px] sm:text-sm text-muted-foreground mt-2">{label}</p>
              <div
                className="h-1.5 rounded-full bg-secondary mt-3 overflow-hidden"
                role="progressbar"
                aria-label={`Weekly ${label.toLowerCase()}`}
                aria-valuenow={logsReady && !logsError ? Math.min(val, goal) : undefined}
                aria-valuemax={goal}
                aria-valuetext={logsReady && !logsError ? `${fmt(val)} of ${fmt(goal)}` : undefined}
              >
                <div className="h-full rounded-full bg-primary transition-all duration-700" style={{ width: `${logsReady && !logsError ? Math.min(100, (val / goal) * 100) : 0}%` }} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{`of ${fmt(goal)}`}</p>
            </div>
          ))}
        </div>
        <Link to="/achievements" className="mt-4 flex min-h-11 items-center gap-3 border-t border-border/60 pt-3">
          <Trophy className="h-5 w-5 shrink-0 text-accent-ink"/>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1 text-sm font-semibold">Achievements <ChevronRight size={15} aria-hidden="true" /></p>
            <p className="text-xs text-muted-foreground">{logsReady && !logsError && badge
              ? badge.target ? `${badge.remaining} more ${badge.remaining === 1 ? badge.unit.slice(0,-1) : badge.unit} to unlock ${badge.label}` : badge.desc
              : 'Weekly challenges, badges and records'}</p>
          </div>
        </Link>
      </section>
    ),
    focus: (
      <DailyCoachCard key={user?.uid + todayStr}
        dismissedSignature={dismissedFocus}
        onSignature={setFocusSignature}
        onDismiss={dismissFocus}
        checkedIn={checkinDoneToday}
        glasses={daily?.water}
        logs={logs}
        userData={userDoc}
        recommended={recommended}
        recommendedMinutes={recommended ? durationOf(recommended) : null}
        scheduled={scheduled}
        scheduledMinutes={scheduledMinutes}
        todayLogged={todayWorkoutComplete}
        logsUnavailable={logsError}
      />
    ),
    start: (
      <section data-tour="start" className={`${cardCls} overflow-hidden`}>
        {todayWorkoutComplete ? (
          <div className="flex items-center gap-3 p-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary/12 text-accent-ink">
              <Check className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Workout done today</p>
              <p className="text-xs leading-snug text-muted-foreground">Nice work. Recover well and come back tomorrow.</p>
            </div>
            <Link to="/workouts" onClick={() => hapticImpactLight()} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-accent-ink transition-colors hover:bg-secondary/50">
              Workouts <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : startLoading ? (
          <div aria-label="Loading today’s workout" className="p-4">
            <div className="h-3 w-24 animate-pulse rounded-full bg-secondary" />
            <div className="mt-2 h-5 w-32 animate-pulse rounded-full bg-secondary" />
            <div className="mt-3 rounded-2xl border border-border/50 bg-secondary/30 p-4">
              <div className="h-6 w-2/3 animate-pulse rounded-full bg-secondary" />
              <div className="mt-2 h-3 w-1/3 animate-pulse rounded-full bg-secondary" />
              <div className="mt-4 h-12 w-full animate-pulse rounded-xl bg-secondary" />
            </div>
          </div>
        ) : rest ? (
          <div className="flex items-center gap-3 p-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary/10 text-accent-ink">
              <Check className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">From your plan</p>
              <p className="font-semibold">Rest day</p>
              <p className="text-xs leading-snug text-muted-foreground">Recovery is part of the plan. Want to move anyway?</p>
            </div>
            <Link to="/workouts" onClick={() => hapticImpactLight()} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-accent-ink transition-colors hover:bg-secondary/50">
              Workouts <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        ) : todayPrimary ? (
          <div className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-accent-ink">{todayPrimary.kicker}</p>
                <h2 className="mt-0.5 text-lg font-bold leading-tight">Today’s workout</h2>
              </div>
              {personal && (
                <span className="hidden shrink-0 rounded-full border border-border/60 bg-secondary/40 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground sm:inline-flex">{personal}</span>
              )}
            </div>
            <Link to={todayHref} onClick={() => hapticImpactLight()}
              className="mt-3 block rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-4 transition-transform active:scale-[0.99]">
              <h3 className="break-words text-xl font-bold leading-snug text-foreground">{todayPrimary.title}</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {todayPrimary.minutes ? `${todayPrimary.minutes} min · ` : ''}{workoutTypeLabel({ type: todayPrimary.type })}
              </p>
              {todayPrimary.warning.length > 0 && (
                <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-amber-400/10 px-2.5 py-2 text-[11px] leading-snug text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{equipmentCardNote(todayPrimary.warning)}</span>
                </p>
              )}
              <span className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">
                <Play className="h-4 w-4 fill-current" aria-hidden="true" /> {todayResume ? 'Resume workout' : 'Start workout'}
              </span>
            </Link>
            <Link to="/workouts" onClick={() => hapticImpactLight()} className="mt-2 flex min-h-10 w-full items-center justify-center gap-1 rounded-xl text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground">
              Choose another workout <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="p-4">
            <h2 className="font-semibold">Today’s workout</h2>
            <p className="mt-1 text-sm text-muted-foreground">No workout is available right now.</p>
            <Link to="/workouts" onClick={() => hapticImpactLight()} className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent-ink">
              Browse workouts <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        )}
      </section>
    ),
    links: (
      <div className="grid grid-cols-3 gap-3">
        <Link to="/plan" onClick={() => hapticImpactLight()} className={`text-accent-ink ${cardCls} px-3 min-h-[56px] flex items-center justify-center gap-2 transition-all duration-200 hover:border-primary/30 hover:bg-secondary/40 active:scale-[0.98]`}>
          <CalendarDays className="w-4 h-4" /><span className="text-sm font-medium">Plan</span>
        </Link>
        <button type="button" onClick={openAI} className={`text-accent-ink ${cardCls} px-3 min-h-[56px] flex items-center justify-center gap-2 transition-all duration-200 hover:border-foreground/20 hover:bg-secondary/40 active:scale-[0.98]`}>
          <Sparkles className="w-4 h-4" /><span className="text-sm font-medium">Ask AI</span>
        </button>
        <Link to="/run" className={`text-accent-ink ${cardCls} px-3 min-h-[56px] flex items-center justify-center gap-2 transition-all duration-200 hover:border-primary/30 hover:bg-secondary/40 active:scale-[0.98]`}>
          <Zap className="w-4 h-4" /><span className="text-sm font-medium">Run</span>
        </Link>
      </div>
    ),
  }

  return (
    <div className="relative z-10 max-w-2xl mx-auto px-4 pb-2 md:pb-8">
      <BirthdayCelebration show={birthdayCelebration} name={firstName} onDone={() => setBirthdayCelebration(false)} />
      <TermsModal userId={user?.uid} onDismiss={() => advancePopup('terms')} />
      <DailyCheckIn key={todayStr} userId={user?.uid} guided={!tourDone} open={manualCheckin || currentPopup === 'checkin'} onDismiss={handleCheckinDismiss} onComplete={() => setCheckinDate(localDateStr())} />
      {currentPopup === null && !showOnboarding && !editing && (
        <GuidedTour
          userId={user?.uid}
          onClose={() => {
            setTourDone(true)
            setCurrentPopup(computeNextPopup(null, user?.uid))
          }}
        />
      )}
      <NotificationSetup userId={user?.uid} open={contextPrompt === 'notifications'} onDismiss={handleNotificationDismiss} />

      {/* Static on purpose: any transform or motion wrapper on the greeting
          leaves a composited layer on iOS Safari and softens the top text. */}
      <header className="flex items-start justify-between gap-4 pb-5 pt-3 md:pt-8">
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-sm">{getGreeting(userDoc)}</p>
          <FitName className="text-3xl font-extrabold tracking-tight">{firstName}</FitName>
          {personal && (
            <p className="mt-1.5 inline-flex max-w-full items-center rounded-full border border-border/60 bg-card px-2.5 py-1 text-[11px] font-semibold leading-tight text-muted-foreground">
              <span className="min-w-0 truncate">{personal}</span>
            </p>
          )}
          {!layout.hidden.includes('quote') && (
            <blockquote className="mt-1.5 text-pretty break-words text-[13px] italic leading-snug text-muted-foreground">
              “{quote}”
            </blockquote>
          )}
        </div>
        <div className="grid shrink-0 grid-cols-2 items-center gap-1.5">
          <GoalsTrackerButton logs={logs} logsReady={logsReady && !logsError} />
          <ProfileAvatarLink />
          <button type="button" aria-label="Edit Home" title="Edit Home" aria-haspopup="dialog"
            data-haptic="off" onClick={editHome}
            className="grid size-11 place-items-center rounded-full border border-border/60 bg-secondary/40 text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground">
            <SlidersHorizontal size={19} />
          </button>
          <NotificationsButton />
        </div>
      </header>

      {editing && <HomeEditor layout={layout} focusDismissed={focusDismissed} onSave={saveHome} onCancel={() => setEditing(false)} />}
      <div className="space-y-4">
        {layout.order.map(id => layout.hidden.includes(id) ? null : (
          <Fragment key={id}>{sections[id]}</Fragment>
        ))}
        {/* Conditional cards such as Resume can all be absent today. */}
        <div className="hidden only:block rounded-3xl border border-dashed border-border p-6 text-center">
          <p className="text-sm text-muted-foreground">No cards to show right now.</p>
          <button type="button" data-haptic="off" onClick={editHome} className="min-h-11 text-sm font-semibold text-accent-ink">Edit Home</button>
        </div>
      </div>
    </div>
  )
}
