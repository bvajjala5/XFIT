import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/lib/AuthContext'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { collection, getDocs, doc, deleteDoc } from 'firebase/firestore/lite'
import { db } from '@/lib/firestore'
import { calcStreak, localDateStr, getLocalWeekday, startOfLocalWeek } from '@/lib/utils'
import { getHomeWeeklyTargets, hydrateProfileGoals, syncProfileGoalsToLocalStorage } from '@/lib/profileGoals'
import Onboarding from './Onboarding'
import { Link, useNavigate } from 'react-router-dom'
import { Sparkles, ChevronRight, Play, Circle, CheckCircle2, ClipboardCheck, Zap, Share2, CalendarDays, AlertTriangle, Clock } from 'lucide-react'
import TermsModal from '@/components/shared/TermsModal'
import WeeklyRecap from '@/components/shared/WeeklyRecap'
import NotificationSetup from '@/components/shared/NotificationSetup'
import { shareCustomWorkout } from '@/lib/workoutShareLink'
import ProfileAvatarLink from '@/components/layout/ProfileAvatarLink'
import NotificationsButton from '@/components/home/NotificationsButton'
import { seedWorkouts } from '@/lib/seedWorkouts'
import { fetchCustomWorkouts, fetchWorkoutLibrary } from '@/lib/workoutCache'
import useWorkoutLogs from '@/hooks/useWorkoutLogs'
import { track } from '@/lib/usageAnalytics'
import DailyCheckIn from '@/components/home/DailyCheckIn'
import GuidedTour, { TOUR_DONE_KEY } from '@/components/home/GuidedTour'
import DailyCoachCard from '@/components/home/DailyCoachCard'
import GoalsTrackerButton from '@/components/home/GoalsTrackerButton'
import { HEALTH_PROMPT_DISMISSED_KEY, readHealthSources } from '@/lib/healthConnect'
import { getDailyQuote } from '@/components/home/DailyQuote'
import { plannedWorkoutMinutes } from '@/lib/exerciseTiming'
import { pickRecommendedWorkout, workoutTypeLabel } from '@/lib/workoutRecommendation'
import { equipmentCardNote, workoutEquipmentStatus } from '@/lib/workoutPersonalization'
import { useUttarAI } from '@/components/ai/UttarAIContext'
import { toast } from 'sonner'
import { hapticImpactLight, hapticImpactMedium } from '@/lib/nativeApp'
import { Footprints, Flame, Heart as HeartIcon, Moon, Droplets, Route, Plus, X, LayoutGrid } from 'lucide-react'

function getGreeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

const tourCompleted = () => {
  try { return localStorage.getItem(TOUR_DONE_KEY) === '1' } catch { return false }
}

// Determine which popup should show next after `after` (or from scratch)
function computeNextPopup(after, uid) {
  if (!uid) return null;
  const steps = ['terms', 'checkin', 'notifications'];
  const startIdx = after ? steps.indexOf(after) + 1 : 0;
  for (let i = startIdx; i < steps.length; i++) {
    const s = steps[i];
    if (s === 'terms' && !localStorage.getItem('xfit_terms_agreed_' + uid)) return 'terms';
    // The first-run show-around comes before the daily prompts. It asks the
    // person to tap Check-in on their own, then continues after they finish.
    if ((s === 'checkin' || s === 'notifications') && !tourCompleted()) continue;
    // Daily check-in: once per day, on the first app open after midnight.
    // The done date is set on save *and* on skip; the shown date is set the
    // moment the sheet auto-opens, so even killing the app mid-sheet does
    // not bring it back until tomorrow.
    if (s === 'checkin'
      && localStorage.getItem('xfit_checkin_date') !== localDateStr()
      && localStorage.getItem('xfit_checkin_shown_date') !== localDateStr()) return 'checkin';
    if (s === 'recap') {
      const today = new Date();
      if (today.getDay() === 0) {
        const thisWeek = `${today.getFullYear()}-W${Math.ceil(today.getDate()/7)}`;
        if (localStorage.getItem('xfit_recap_shown') !== thisWeek) return 'recap';
      }
    }
    if (s === 'notifications') {
      if ('Notification' in window && Notification.permission === 'default' && !localStorage.getItem('xfit_notif_dismissed_' + uid)) return 'notifications';
    }
  }
  return null;
}

// One row shape for every session in "Start a workout". The suggested row
// keeps an accent border; custom sessions use the same card, icon tile and
// Start affordance so the list reads as one set instead of two styles.
function StartWorkoutRow({ workout, suggested = false, meta, warning = '', onShare, sharing = false }) {
  const title = workout?.title || workout?.name || 'Workout'
  const href = `/workouts/${workout.id}`
  return (
    <div>
      <div className="flex min-h-[64px] items-center gap-1.5 rounded-2xl border border-border/60 bg-card px-3 py-2.5 transition-colors duration-200 hover:bg-secondary/60">
        <Link to={href} onClick={() => hapticImpactLight()} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
            <Play className="h-4 w-4 fill-current text-accent-ink" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{title}</p>
            {suggested && typeof meta === 'string' && meta.startsWith('Suggested') ? (
              <p className="truncate text-xs">
                <span className="font-bold text-accent-ink">{meta.slice(0, 9)}</span>
                <span className="text-muted-foreground">{meta.slice(9)}</span>
              </p>
            ) : (
              <p className="truncate text-xs text-muted-foreground">{meta}</p>
            )}
            {warning && (
              <p className="mt-0.5 flex items-start gap-1 text-[10px] leading-snug text-amber-600 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{warning}</span>
              </p>
            )}
          </div>
        </Link>
        {onShare && (
          <button
            type="button"
            onClick={() => { void hapticImpactLight(); onShare(workout) }}
            disabled={sharing}
            aria-label={`Share ${title}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-accent-ink disabled:opacity-50"
          >
            <Share2 className="h-4 w-4" />
          </button>
        )}
        <Link
          to={href}
          onClick={() => hapticImpactLight()}
          aria-label={`Start ${title}`}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-border/60 bg-card px-3 py-1.5 text-xs font-bold text-accent-ink transition-transform duration-200 hover:bg-secondary active:scale-95"
        >
          Start <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  )
}

const HOME_WIDGETS_KEY = 'xfit_home_widgets_v1'
const HOME_HIDDEN_WORKOUTS_KEY = 'xfit_home_hidden_workouts_v1'

const WIDGET_CATALOG = [
  { type: 'today', label: 'Today', size: 'full', desc: 'Today status and check-in' },
  { type: 'this_week', label: 'This Week', size: 'full', desc: 'Workouts, minutes, calories' },
  { type: 'coach', label: 'Daily Coach', size: 'full', desc: 'Your daily focus and guidance' },
  { type: 'start_workout', label: 'Start a Workout', size: 'full', desc: 'Suggested and custom workouts' },
  { type: 'quick_links', label: 'Quick Links', size: 'full', desc: 'Plan, Ask AI, Run' },
  { type: 'metric_steps', label: 'Steps', size: 'small', desc: 'Today’s steps' },
  { type: 'metric_calories', label: 'Active Calories', size: 'small', desc: 'Calories burned today' },
  { type: 'metric_heart', label: 'Heart Rate', size: 'small', desc: 'Latest heart rate' },
  { type: 'metric_sleep', label: 'Sleep', size: 'small', desc: 'Last night’s sleep' },
  { type: 'metric_water', label: 'Water', size: 'small', desc: 'Water logged today' },
  { type: 'metric_distance', label: 'Distance', size: 'small', desc: 'Distance today' },
  { type: 'streak', label: 'Streak', size: 'half', desc: 'Your current streak' },
  { type: 'weekly_minutes', label: 'Weekly Minutes', size: 'half', desc: 'Minutes this week' },
]

const DEFAULT_HOME_WIDGETS = [
  { id: 'w_today', type: 'today' },
  { id: 'w_week', type: 'this_week' },
  { id: 'w_coach', type: 'coach' },
  { id: 'w_start', type: 'start_workout' },
  { id: 'w_links', type: 'quick_links' },
]

const isRequiredWidget = (widget, widgets) => {
  if (!Array.isArray(widgets) || widgets.length === 0) return false
  const idx = widgets.indexOf(widget)
  if (idx === 0) return true
  // fallback for copied objects
  if (idx === -1) return widgets[0]?.id === widget?.id && !widgets.slice(1).some((w) => w?.id === widget?.id)
  return false
}

const widgetDef = (type) => WIDGET_CATALOG.find((w) => w.type === type) || WIDGET_CATALOG[0]
const widgetSize = (type) => widgetDef(type).size
const WIDGET_SPAN = { full: 'col-span-2', half: 'col-span-1', small: 'col-span-1' }

function loadHomeWidgets() {
  try {
    const raw = JSON.parse(localStorage.getItem(HOME_WIDGETS_KEY) || 'null')
    if (Array.isArray(raw) && raw.length) {
      const seen = new Set()
      const cleaned = raw.filter((w) => {
        if (!w || typeof w.id !== 'string' || !WIDGET_CATALOG.some((c) => c.type === w.type)) return false
        if (seen.has(w.id)) return false
        seen.add(w.id)
        return true
      })
      if (cleaned.length) return cleaned
    }
  } catch { /* ignore */ }
  return DEFAULT_HOME_WIDGETS
}
function saveHomeWidgets(items) {
  try { localStorage.setItem(HOME_WIDGETS_KEY, JSON.stringify(items)) } catch { /* ignore */ }
}
function loadHiddenWorkoutIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(HOME_HIDDEN_WORKOUTS_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : []
  } catch { return [] }
}
function saveHiddenWorkoutIds(ids) {
  try { localStorage.setItem(HOME_HIDDEN_WORKOUTS_KEY, JSON.stringify(ids)) } catch { /* ignore */ }
}

function LongPressWorkoutRow({ children, onLongPress }) {
  const timerRef = useRef(null)
  const movedRef = useRef(false)
  const firedRef = useRef(false)
  const startRef = useRef({ x: 0, y: 0 })
  const clear = () => { if (timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null } }
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- long-press gesture on list row
    <li
      className="relative rounded-2xl"
      onContextMenu={(e) => { if (onLongPress) e.preventDefault() }}
      onClickCapture={(e) => {
        if (firedRef.current) {
          e.preventDefault()
          e.stopPropagation()
          firedRef.current = false
        }
      }}
      onPointerDown={(e) => {
        if (!onLongPress) return
        if (e.pointerType === 'mouse' && e.button !== 0) return
        e.stopPropagation()
        movedRef.current = false
        firedRef.current = false
        startRef.current = { x: e.clientX, y: e.clientY }
        clear()
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null
          if (movedRef.current) return
          firedRef.current = true
          void hapticImpactMedium()
          onLongPress()
        }, 420)
      }}
      onPointerMove={(e) => {
        if (!timerRef.current) return
        e.stopPropagation()
        if (Math.abs(e.clientX - startRef.current.x) > 8 || Math.abs(e.clientY - startRef.current.y) > 8) {
          movedRef.current = true
          clear()
        }
      }}
      onPointerUp={(e) => { if (onLongPress) e.stopPropagation(); clear() }}
      onPointerLeave={(e) => { if (onLongPress) e.stopPropagation(); clear() }}
      onPointerCancel={(e) => { if (onLongPress) e.stopPropagation(); clear() }}
    >
      {children}
    </li>
  )
}

export default function Home() {
  const { user, userDoc, refreshUserDoc, updateUserData } = useAuth()
  const openAI = useUttarAI()
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [sharingId, setSharingId] = useState(null)
  const [workoutAction, setWorkoutAction] = useState(null)
  const [homeWidgets, setHomeWidgets] = useState(loadHomeWidgets)
  const [editMode, setEditMode] = useState(false)
  const [editingWidgetId, setEditingWidgetId] = useState(null)
  const [replacingWidgetId, setReplacingWidgetId] = useState(null)
  const [hiddenWorkoutIds, setHiddenWorkoutIds] = useState(loadHiddenWorkoutIds)
  const [dragId, setDragId] = useState(null)
  const [dragOverId, setDragOverId] = useState(null)
  const dragRef = useRef({ id: null, pointerId: null, startX: 0, startY: 0, timer: null, active: false, moved: false, lifted: false })
  const suppressWidgetClickRef = useRef(false)
  const [currentPopup, setCurrentPopup] = useState(() => (user?.uid ? computeNextPopup(null, user.uid) : null))
  const [manualCheckin, setManualCheckin] = useState(false)
  // Green check-in icon once today's check-in is saved (or was saved earlier).
  const [checkinDoneToday, setCheckinDoneToday] = useState(() => {
    try { return localStorage.getItem('xfit_checkin_done_date') === localDateStr() } catch { return false }
  })
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const persistWidgets = (next) => { setHomeWidgets(next); saveHomeWidgets(next) }
  const removeWidget = (id) => {
    const target = homeWidgets.find((w) => w.id === id)
    if (isRequiredWidget(target, homeWidgets)) { setEditingWidgetId(null); return }
    const next = homeWidgets.filter((w) => w.id !== id)
    persistWidgets(next)
    setEditingWidgetId(null)
  }
  const replaceWidget = (id, type) => {
    const next = homeWidgets.map((w) => w.id === id ? { ...w, type } : w)
    persistWidgets(next)
    setReplacingWidgetId(null)
    setEditingWidgetId(null)
  }
  const addWidget = (type) => {
    const n = homeWidgets.reduce((m, w) => {
      const tail = Number(String(w.id || '').split('_').pop())
      return Number.isFinite(tail) ? Math.max(m, tail) : m
    }, 0) + 1
    const id = `w_${type}_${n}`
    persistWidgets([...homeWidgets, { id, type }])
    setReplacingWidgetId(null)
  }
  const toggleEditMode = () => {
    void hapticImpactLight()
    setEditMode((v) => !v)
    setDragId(null)
    setDragOverId(null)
  }
  const openWidgetEditor = (id) => {
    void hapticImpactMedium()
    setEditingWidgetId(id)
  }
  const hideWorkoutFromHome = (id) => {
    void hapticImpactLight()
    const next = [...new Set([...hiddenWorkoutIds, id])]
    setHiddenWorkoutIds(next)
    saveHiddenWorkoutIds(next)
    toast.success('Cleared from Home')
  }
  const deleteWorkoutFromHome = async (w) => {
    if (!user?.uid || !w?.id) return
    if (!w.isCustom) { hideWorkoutFromHome(w.id); return }
    void hapticImpactLight()
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'customWorkouts', w.id))
      toast.success('Workout deleted')
      const next = hiddenWorkoutIds.filter((x) => x !== w.id)
      setHiddenWorkoutIds(next); saveHiddenWorkoutIds(next)
      queryClient.invalidateQueries({ queryKey: ['custom-workouts', user.uid] })
      queryClient.invalidateQueries({ queryKey: ['schedule', user.uid] })
    } catch (e) {
      console.error(e)
      toast.error('Could not delete workout')
    }
  }

  // Stamp the shown-date as soon as the auto check-in opens (once-a-day guard).
  useEffect(() => {
    if (currentPopup !== 'checkin') return
    try { localStorage.setItem('xfit_checkin_shown_date', localDateStr()) } catch {}
  }, [currentPopup])

  // The first-run show-around waits while the check-in sheet is open, then
  // continues from the next stop once the person finishes or skips it.
  useEffect(() => {
    const open = manualCheckin || currentPopup === 'checkin'
    if (open) {
      document.body.dataset.checkinOpen = 'true'
      window.dispatchEvent(new CustomEvent('xfit-checkin-opened', { detail: { origin: 'home' } }))
    } else {
      delete document.body.dataset.checkinOpen
    }
  }, [manualCheckin, currentPopup])

  // One-time reminder instead of a permanent home card: show it once after
  // onboarding, then mark it seen locally and in the profile so it never nags.
  useEffect(() => {
    if (!userDoc?.onboarding_complete || userDoc?.health_prompt_seen) return
    const profileSources = Array.isArray(userDoc?.health_sources) ? userDoc.health_sources : []
    if (readHealthSources().length > 0 || profileSources.length > 0) return
    try {
      if (localStorage.getItem(HEALTH_PROMPT_DISMISSED_KEY) === '1') return
      localStorage.setItem(HEALTH_PROMPT_DISMISSED_KEY, '1')
    } catch { return }
    updateUserData({ health_prompt_seen: true }).catch(() => {})
    toast('Connect your health app', {
      description: 'Step-based XP and the Rank tab need a connected health app — Google Health Connect in the Android app.',
      action: { label: 'Connect', onClick: () => navigate('/profile#health-data') },
      duration: 9000,
    })
  }, [userDoc?.onboarding_complete, userDoc?.health_prompt_seen, userDoc?.health_sources, updateUserData, navigate])

  const advancePopup = (from) => setCurrentPopup(computeNextPopup(from, user?.uid));

  // Daily check-in sheet: shown by the popup queue on the first app open of
  // the day, or on demand from the Today card. Dismissing the queued one
  // (save, skip, or close) marks today as seen so it won't reappear.
  const handleCheckinDismiss = () => {
    if (currentPopup === 'checkin') {
      try { localStorage.setItem('xfit_checkin_date', localDateStr()) } catch {}
      advancePopup('checkin');
    }
    setManualCheckin(false);
    window.dispatchEvent(new CustomEvent('xfit-checkin-done', { detail: { origin: 'home' } }))
  };

  async function handleShare(w) {
    setSharingId(w.id)
    try {
      const result = await shareCustomWorkout(w)
      // Only `channel` is allowlisted; the raw share result is never recorded.
      track('custom_workout_shared', { channel: 'link' })
      if (result === 'copied') toast.success('Workout link copied — send it to anyone')
      else if (result === 'failed') toast.error('Could not share workout')
    } finally {
      setSharingId(null)
    }
  }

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

  // Repair stale device-local goal keys (older builds could write huge calorie
  // goals) from the user's saved goals, without firing a storage event.
  useEffect(() => {
    if (!userDoc?.goals || typeof window === 'undefined') return
    syncProfileGoalsToLocalStorage(hydrateProfileGoals(userDoc.goals), window.localStorage)
  }, [userDoc?.goals])

  const { data: workouts = [] } = useQuery({
    queryKey: ['workouts'],
    queryFn: fetchWorkoutLibrary,
  })

  // One shared log source for Home, History, Stats and Profile. It merges
  // queued offline sessions and excludes incomplete fragments everywhere.
  const { logs, isError: logsError } = useWorkoutLogs()

  const { data: customWorkouts = [] } = useQuery({
    queryKey: ['custom-workouts', user?.uid],
    queryFn: () => fetchCustomWorkouts(user.uid),
    enabled: !!user,
  })

  const { data: schedule = {} } = useQuery({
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

  const todayKey = localDateStr()
  const { data: todayHealth = {} } = useQuery({
    queryKey: ['home-health', user?.uid, todayKey],
    queryFn: async () => {
      if (!user) return {}
      const { doc, getDoc } = await import('firebase/firestore/lite')
      const snap = await getDoc(doc(db, 'users', user.uid, 'healthLogs', todayKey))
      return snap.exists() ? snap.data() : {}
    },
    enabled: !!user,
    staleTime: 60_000,
  })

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

  if (showOnboarding) {
    return <Onboarding onComplete={async () => { setShowOnboarding(false); await refreshUserDoc() }} />
  }

  const firstName = userDoc?.full_name?.split(' ')[0] || user?.displayName?.split(' ')[0] || 'there'
  const streak = calcStreak(logs)

  const weekStart = startOfLocalWeek(now)
  const weekLogs = logs.filter(l => {
    const d = new Date(l.completedAt?.toDate?.() || l.completedAt || 0)
    return d >= weekStart
  })
  const weekWorkouts = weekLogs.length
  const weekMinutes = Math.round(weekLogs.reduce((s, l) => s + (l.duration_seconds || 0), 0) / 60)
  const weekCalories = weekLogs.reduce((s, l) => s + (l.calories_burned || 0), 0)

  const today = getLocalWeekday()
  const rawToday = schedule[today]
  const todaySchedule = rawToday?.workout_id === 'locked-in' ? null : rawToday   // 'Locked In' was removed
  const hasAnyPlan = Object.values(schedule).some((e) => e && e.workout_id !== 'locked-in')
  // The Today card already shows the workout assigned to today, and the plan
  // can change daily. Keep the same IDs out of the generic Start list.
  const plannedIds = new Set(Object.values(schedule)
    .map((e) => e && e.workout_id !== 'locked-in' ? e.workout_id : null)
    .filter(Boolean))
  const todayStr = localDateStr()
  const todayLogged = logs.some(l => {
    const d = new Date(l.completedAt?.toDate?.() || l.completedAt || 0)
    return localDateStr(d) === todayStr
  })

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
  // Keep the section to three rows total. The suggestion takes one slot so the
  // list stays calm instead of growing into a second workout library.
  const startCustom = startableCustom.slice(0, recommended ? 2 : 3)

  const quote = getDailyQuote()
  // Workouts and minutes are saved as weekly goals; only daily active calories
  // are multiplied by 7. All three follow whatever the user saved in My Goals.
  const weeklyTargets = getHomeWeeklyTargets(
    userDoc?.goals,
    typeof window !== 'undefined' ? window.localStorage : null,
  )
  const goalWorkouts = weeklyTargets.workouts
  const goalMinutes = weeklyTargets.minutes
  const cardCls = 'glass rounded-3xl'
  const fmt = (n) => n.toLocaleString()
  const savedTotal = (w) => { try { return localStorage.getItem('xfit_total_duration_' + w.id) } catch { return null } }
  const durationOf = (w) => Math.max(1, plannedWorkoutMinutes(w, { totalOverride: savedTotal(w) })) || '—'

  const scheduled = todaySchedule && !todaySchedule.is_rest_day ? todaySchedule : null
  const scheduledLink = scheduled ? `/workouts/${scheduled.workout_id}` : null
  const scheduledWorkout = scheduled
    ? (customWorkouts.find((w) => w.id === scheduled.workout_id) || workouts.find((w) => w.id === scheduled.workout_id) || null)
    : null
  const scheduledMinutes = scheduledWorkout ? durationOf(scheduledWorkout) : (Number(scheduled?.workout_duration) || null)
  const todayText = todayLogged
    ? 'Workout done. Rest up and recover.'
    : scheduled ? `${scheduled.workout_title}${scheduledMinutes ? ` · ${scheduledMinutes} min` : ''}`
    : todaySchedule?.is_rest_day ? 'Rest day. Recovery counts.'
    : 'Your day is ready when you are.'
  const scheduledWarning = scheduledWorkout ? workoutEquipmentStatus(scheduledWorkout, userDoc) : null

  const metricValue = (type) => {
    switch (type) {
      case 'metric_steps': return { label: 'Steps', value: fmt(Number(todayHealth.steps) || 0), icon: Footprints, color: 'text-blue-400' }
      case 'metric_calories': return { label: 'Active cal', value: fmt(Number(todayHealth.calories_burned) || 0), icon: Flame, color: 'text-orange-400' }
      case 'metric_heart': return { label: 'Heart rate', value: todayHealth.heart_rate_current ? `${Number(todayHealth.heart_rate_current)}` : '—', icon: HeartIcon, color: 'text-red-400', suffix: todayHealth.heart_rate_current ? 'bpm' : '' }
      case 'metric_sleep': return { label: 'Sleep', value: todayHealth.sleep_duration_hours ? `${Number(todayHealth.sleep_duration_hours).toFixed(1)}` : '—', icon: Moon, color: 'text-indigo-400', suffix: todayHealth.sleep_duration_hours ? 'hrs' : '' }
      case 'metric_water': {
        let water = 0
        try { water = Number(localStorage.getItem(`xfit_water_${todayStr}`)) || 0 } catch {}
        return { label: 'Water', value: `${water}`, icon: Droplets, color: 'text-cyan-400', suffix: 'glasses' }
      }
      case 'metric_distance': return { label: 'Distance', value: todayHealth.distance_km ? `${Number(todayHealth.distance_km).toFixed(1)}` : '—', icon: Route, color: 'text-green-400', suffix: todayHealth.distance_km ? 'km' : '' }
      default: return null
    }
  }

  const beginWidgetPress = (e, id) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const d = { id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, timer: null, active: false, moved: false, lifted: false }
    d.timer = window.setTimeout(() => {
      const cur = dragRef.current
      if (!cur || cur.id !== id || cur.active) return
      // Hold: lift card (haptic). Drag to reorder; release without moving to open edit menu.
      cur.lifted = true
      cur.active = true
      setDragId(id)
      void hapticImpactMedium()
    }, 420)
    dragRef.current = d
  }
  const moveWidgetPress = (e, id) => {
    const d = dragRef.current
    if (!d || d.id !== id) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (!d.active) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      // Quick drag (moved before hold timer fired).
      if (d.timer) { window.clearTimeout(d.timer); d.timer = null }
      d.moved = true
      d.active = true
      setDragId(id)
      void hapticImpactLight()
    }
    if (!d.active) return
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) d.moved = true
    e.preventDefault()
    try { e.currentTarget?.setPointerCapture?.(e.pointerId) } catch {}
    const el = document.elementFromPoint(e.clientX, e.clientY)
    const over = el?.closest?.('[data-widget-id]')?.getAttribute('data-widget-id') || null
    if (over && over !== d.id) {
      setDragOverId(over)
      setHomeWidgets((prev) => {
        const from = prev.findIndex((w) => w.id === d.id)
        const to = prev.findIndex((w) => w.id === over)
        if (from < 0 || to < 0 || from === to) return prev
        const next = prev.slice()
        const [item] = next.splice(from, 1)
        next.splice(to, 0, item)
        saveHomeWidgets(next)
        return next
      })
    }
  }
  const endWidgetPress = (id) => {
    const d = dragRef.current
    if (d?.timer) { window.clearTimeout(d.timer); d.timer = null }
    if (d?.id === id) {
      if (d.active || d.moved || d.lifted) {
        suppressWidgetClickRef.current = true
        window.setTimeout(() => { suppressWidgetClickRef.current = false }, 0)
      }
      const wasLiftOnly = d.lifted && !d.moved
      const wasTap = !d.lifted && !d.active && !d.moved
      if (d.active) {
        setDragId(null)
        setDragOverId(null)
      }
      // Hold then release (no drag) opens the edit menu.
      if (wasLiftOnly) openWidgetEditor(id)
      // Simple tap in edit mode opens replace.
      else if (wasTap && editMode) {
        void hapticImpactLight()
        setReplacingWidgetId(id)
      }
      dragRef.current = { id: null, pointerId: null, startX: 0, startY: 0, timer: null, active: false, moved: false, lifted: false }
    }
  }

  const visibleStartCustom = startCustom.filter(({ workout: w }) => !hiddenWorkoutIds.includes(w.id))
  const visibleRecommended = recommended && !hiddenWorkoutIds.includes(recommended.id) ? recommended : null

  const WidgetPreview = ({ type }) => {
    const def = widgetDef(type)
    const metric = metricValue(type)
    const shell = 'rounded-2xl border border-border/50 bg-card/90 p-3 h-full'
    if (type === 'today') return (
      <div className={shell}>
        <div className="flex items-center gap-2 mb-2"><Circle className="w-4 h-4 text-muted-foreground" /><span className="text-xs font-semibold">Today</span></div>
        <div className="h-2 w-3/4 rounded bg-secondary mb-1.5" />
        <div className="h-2 w-1/2 rounded bg-secondary" />
        <div className="mt-3 flex justify-end"><div className="h-7 w-16 rounded-full bg-primary/15" /></div>
      </div>
    )
    if (type === 'this_week') return (
      <div className={shell}>
        <p className="text-xs font-semibold mb-3">This week</p>
        <div className="grid grid-cols-3 gap-2">
          {['Workouts','Minutes','Cal'].map((l) => (
            <div key={l}><div className="h-4 w-6 rounded bg-foreground/15 mb-1" /><div className="h-1.5 w-full rounded bg-secondary" /><p className="text-[8px] text-muted-foreground mt-1">{l}</p></div>
          ))}
        </div>
      </div>
    )
    if (type === 'coach') return (
      <div className={shell}>
        <div className="flex items-center gap-2 mb-2"><Sparkles className="w-4 h-4 text-accent-ink" /><span className="text-xs font-semibold">Daily Coach</span></div>
        <div className="h-2 w-full rounded bg-secondary mb-1.5" />
        <div className="h-2 w-5/6 rounded bg-secondary mb-1.5" />
        <div className="h-8 w-full rounded-xl bg-primary/10 mt-2" />
      </div>
    )
    if (type === 'start_workout') return (
      <div className={shell}>
        <p className="text-xs font-semibold mb-2">Start a workout</p>
        {[1,2].map((i) => (
          <div key={i} className="mb-1.5 flex items-center gap-2 rounded-xl border border-border/50 bg-background/60 px-2 py-1.5">
            <div className="h-6 w-6 rounded-lg bg-primary/10" />
            <div className="flex-1"><div className="h-2 w-16 rounded bg-foreground/15 mb-1" /><div className="h-1.5 w-10 rounded bg-secondary" /></div>
          </div>
        ))}
      </div>
    )
    if (type === 'quick_links') return (
      <div className={shell}>
        <div className="grid grid-cols-3 gap-2 h-full items-center">
          {['Plan','Ask AI','Run'].map((l) => (
            <div key={l} className="rounded-xl border border-border/50 bg-background/60 py-3 text-center text-[9px] font-semibold text-accent-ink">{l}</div>
          ))}
        </div>
      </div>
    )
    if (type === 'streak') return (
      <div className={shell}><div className="flex items-center gap-2 text-muted-foreground mb-3"><Flame className="h-4 w-4 text-orange-400" /><span className="text-[10px] font-medium">Streak</span></div><p className="text-2xl font-bold">{streak || 0}</p><p className="text-[10px] text-muted-foreground">day streak</p></div>
    )
    if (type === 'weekly_minutes') return (
      <div className={shell}><div className="flex items-center gap-2 text-muted-foreground mb-3"><Clock className="h-4 w-4 text-accent-ink" /><span className="text-[10px] font-medium">Weekly minutes</span></div><p className="text-2xl font-bold">{weekMinutes || 0}</p><p className="text-[10px] text-muted-foreground">this week</p></div>
    )
    if (metric) {
      const Icon = metric.icon
      return (
        <div className={shell}>
          <div className="flex items-center gap-2 text-muted-foreground mb-3"><Icon className={`h-4 w-4 ${metric.color}`} /><span className="text-[10px] font-medium">{metric.label}</span></div>
          <p className="text-2xl font-bold">{metric.value}</p>
          <p className="text-[10px] text-muted-foreground mt-1">{metric.suffix || 'Today'}</p>
        </div>
      )
    }
    return <div className={shell}><p className="text-xs font-semibold">{def.label}</p></div>
  }

  const renderWidget = (widget) => {
    const type = widget.type
    const isDragging = dragId === widget.id
    const isOver = dragOverId === widget.id && dragId && dragId !== widget.id
    const commonWrap = (child, extra = '') => (
      <div
        key={widget.id}
        data-widget-id={widget.id}
        className={`${WIDGET_SPAN[widgetSize(type)]} ${extra}`}
        style={{ touchAction: dragId ? 'none' : undefined }}
        onPointerDown={(e) => beginWidgetPress(e, widget.id)}
        onPointerMove={(e) => moveWidgetPress(e, widget.id)}
        onPointerUp={() => endWidgetPress(widget.id)}
        onPointerCancel={() => endWidgetPress(widget.id)}
      >
        <div className={`relative transition-transform duration-150 ${editMode && !isDragging ? 'animate-[wiggle_.34s_ease-in-out_infinite]' : ''} ${isDragging ? 'scale-[1.03] z-40 opacity-90 shadow-xl' : ''} ${isOver ? 'scale-[0.98] opacity-70' : ''}`}>
          {editMode && !isRequiredWidget(widget, homeWidgets) && (
            <button
              type="button"
              aria-label={`Remove ${widgetDef(type).label} widget`}
              className="absolute -left-1.5 -top-1.5 z-30 flex h-6 w-6 items-center justify-center rounded-full bg-red-500 text-white shadow-md"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); void hapticImpactLight(); removeWidget(widget.id) }}
            >
              <span className="text-sm font-bold leading-none">−</span>
            </button>
          )}
          {editMode && <div className="pointer-events-none absolute inset-0 z-10 rounded-3xl ring-2 ring-primary/15" />}
          <div className={editMode ? 'pointer-events-none select-none' : ''}>
            {child}
          </div>
        </div>
      </div>
    )

    if (type === 'today') {
      return commonWrap(
        <section className={`${cardCls} px-5 py-4 flex items-center gap-3`}>
          {todayLogged
            ? <CheckCircle2 className="w-6 h-6 text-green-400 shrink-0" />
            : <Circle className="w-6 h-6 text-muted-foreground shrink-0" />}
          <div className="flex-1 min-w-0">
            <p className="font-semibold">Today</p>
            <p className="text-sm text-muted-foreground leading-snug">{todayText}</p>
            {!todayLogged && scheduledWarning?.missingLabels?.length > 0 && (
              <p className="mt-1 flex items-start gap-1 text-[11px] leading-snug text-amber-600 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{equipmentCardNote(scheduledWarning.missingLabels)}</span>
              </p>
            )}
            {!hasAnyPlan && !todayLogged && <Link to="/plan" onClick={() => hapticImpactLight()} className="mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-accent-ink hover:underline">Set up your weekly split</Link>}
          </div>
          {scheduled && !todayLogged && (
            <Link to={scheduledLink} onClick={() => hapticImpactLight()} aria-label={`Start ${scheduled.workout_title}`}
              className="w-11 h-11 rounded-full primary-gradient flex items-center justify-center shrink-0 active:scale-95 transition-transform">
              <Play className="w-4 h-4 text-primary-foreground fill-current" />
            </Link>
          )}
          <div className="relative shrink-0">
            <button data-tour="checkin" onClick={() => { void hapticImpactLight(); setManualCheckin(true) }}
              className="flex items-center gap-2 rounded-full border border-transparent px-2.5 py-1.5 text-sm text-muted-foreground transition-colors duration-200 hover:border-primary/30 hover:bg-secondary/40 hover:text-accent-ink min-h-[44px]">
              <ClipboardCheck className={`w-5 h-5 ${checkinDoneToday ? 'text-green-500' : ''}`} aria-hidden="true" /> <span className={checkinDoneToday ? 'text-green-500 font-semibold' : ''}>Check-in</span>
            </button>
          </div>
        </section>
      )
    }

    if (type === 'this_week') {
      return commonWrap(
        <section className={`${cardCls} p-5`}>
          <div className="flex items-baseline justify-between mb-5">
            <h2 className="font-semibold">This week</h2>
            {streak > 0 && <span className="text-sm text-muted-foreground">{streak} day streak</span>}
          </div>
          {logsError && <p role="alert" className="mb-3 text-xs text-destructive">Couldn&rsquo;t load workouts right now. Check your connection and try again later.</p>}
          <div className="grid grid-cols-3 divide-x divide-border/50">
            {[
              ['Workouts', weekWorkouts, goalWorkouts],
              ['Minutes', weekMinutes, goalMinutes],
              ['Cal burned', weekCalories, null],
            ].map(([label, val, goal], i) => (
              <div key={label} className={i === 0 ? 'pr-4' : 'px-4'}>
                <p className="text-2xl sm:text-3xl font-bold tabular-nums leading-none">{fmt(val)}</p>
                <p className="whitespace-nowrap text-[13px] sm:text-sm text-muted-foreground mt-2">{label}</p>
                <div className="h-1.5 rounded-full bg-secondary mt-3 overflow-hidden">
                  {goal ? (
                    <div className="h-full rounded-full bg-primary transition-all duration-700" style={{ width: `${Math.min(100, (val / goal) * 100)}%` }} />
                  ) : null}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{goal ? `of ${fmt(goal)}` : 'this week'}</p>
              </div>
            ))}
          </div>
        </section>
      )
    }

    if (type === 'coach') {
      return commonWrap(
        <DailyCoachCard
          logs={logs}
          userData={userDoc}
          recommended={recommended}
          scheduled={scheduled}
          todayLogged={todayLogged}
          userId={user?.uid}
          logsUnavailable={logsError}
        />
      )
    }

    if (type === 'start_workout') {
      if (visibleStartCustom.length === 0 && !visibleRecommended) {
        return commonWrap(
          <section className={`${cardCls} p-5`}>
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-semibold">Start a workout</h2>
              <Link to="/workouts" onClick={() => hapticImpactLight()} className="text-accent-ink inline-flex min-h-[44px] items-center gap-1 rounded-xl px-2 text-sm font-semibold transition-colors hover:bg-secondary/50">All <ChevronRight className="w-4 h-4" /></Link>
            </div>
            <p className="text-sm text-muted-foreground">No workouts to show. Browse all workouts or add one.</p>
          </section>
        )
      }
      return commonWrap(
        <section data-tour="start" className={`${cardCls} overflow-hidden`}>
          <div className="flex items-center justify-between px-5 pt-4 pb-1">
            <h2 className="font-semibold">Start a workout</h2>
            <Link to="/workouts" onClick={() => hapticImpactLight()} className="text-accent-ink inline-flex min-h-[44px] items-center gap-1 rounded-xl px-2 text-sm font-semibold transition-colors hover:bg-secondary/50">All <ChevronRight className="w-4 h-4" /></Link>
          </div>
          <ul className="space-y-2 px-3 pb-3 pt-1">
            {visibleRecommended && (
              <li className="relative rounded-2xl">
                <StartWorkoutRow
                  workout={visibleRecommended}
                  suggested
                  meta={`Suggested · ${workoutTypeLabel(visibleRecommended)} · ${durationOf(visibleRecommended)} min`}
                  warning={equipmentCardNote(recommendedWarning?.missingLabels || [])}
                />
              </li>
            )}
            {visibleStartCustom.map(({ workout: w, status }) => (
              <LongPressWorkoutRow key={w.id} onLongPress={() => setWorkoutAction({ workout: w })}>
                <StartWorkoutRow
                  workout={w}
                  meta={`Mine · ${durationOf(w)} min · ${w.exercises?.length || 0} exercises`}
                  warning={equipmentCardNote(status.missingLabels)}
                  onShare={handleShare}
                  sharing={sharingId === w.id}
                />
              </LongPressWorkoutRow>
            ))}
          </ul>
        </section>
      )
    }

    if (type === 'quick_links') {
      return commonWrap(
        <div className="grid grid-cols-3 gap-3">
          <Link to="/plan" onClick={() => hapticImpactLight()} className={`text-accent-ink ${cardCls} px-3 min-h-[56px] flex items-center justify-center gap-2 transition-all duration-200 hover:border-primary/30 hover:bg-secondary/40 active:scale-[0.98]`}>
            <CalendarDays className="w-4 h-4" /><span className="text-sm font-medium">Plan</span>
          </Link>
          <button type="button" onClick={() => { void hapticImpactLight(); openAI() }} className={`text-accent-ink ${cardCls} px-3 min-h-[56px] flex items-center justify-center gap-2 transition-all duration-200 hover:border-foreground/20 hover:bg-secondary/40 active:scale-[0.98]`}>
            <Sparkles className="w-4 h-4" /><span className="text-sm font-medium">Ask AI</span>
          </button>
          <Link to="/run" onClick={() => hapticImpactLight()} className={`text-accent-ink ${cardCls} px-3 min-h-[56px] flex items-center justify-center gap-2 transition-all duration-200 hover:border-primary/30 hover:bg-secondary/40 active:scale-[0.98]`}>
            <Zap className="w-4 h-4" /><span className="text-sm font-medium">Run</span>
          </Link>
        </div>
      )
    }

    if (type === 'streak') {
      return commonWrap(
        <section className={`${cardCls} p-4 min-h-[112px] flex flex-col justify-between`}>
          <div className="flex items-center gap-2 text-muted-foreground"><Flame className="h-4 w-4 text-orange-400" /><span className="text-xs font-medium">Streak</span></div>
          <div><p className="text-3xl font-bold tabular-nums">{streak}</p><p className="text-xs text-muted-foreground mt-1">day streak</p></div>
        </section>
      )
    }

    if (type === 'weekly_minutes') {
      return commonWrap(
        <section className={`${cardCls} p-4 min-h-[112px] flex flex-col justify-between`}>
          <div className="flex items-center gap-2 text-muted-foreground"><Clock className="h-4 w-4 text-accent-ink" /><span className="text-xs font-medium">Weekly minutes</span></div>
          <div><p className="text-3xl font-bold tabular-nums">{fmt(weekMinutes)}</p><p className="text-xs text-muted-foreground mt-1">of {fmt(goalMinutes)} min</p></div>
        </section>
      )
    }

    const metric = metricValue(type)
    if (metric) {
      const Icon = metric.icon
      return commonWrap(
        <section className={`${cardCls} p-4 min-h-[112px] flex flex-col justify-between`}>
          <div className="flex items-center gap-2 text-muted-foreground"><Icon className={`h-4 w-4 ${metric.color}`} /><span className="text-xs font-medium">{metric.label}</span></div>
          <div><p className="text-2xl font-bold tabular-nums">{metric.value}{metric.suffix ? <span className="ml-1 text-sm font-medium text-muted-foreground">{metric.suffix}</span> : null}</p><p className="text-xs text-muted-foreground mt-1">Today</p></div>
        </section>
      )
    }

    return null
  }

  return (
    <div className="relative z-10 max-w-2xl mx-auto px-4 pb-2 md:pb-8">
      <TermsModal userId={user?.uid} onDismiss={() => advancePopup('terms')} />
      <DailyCheckIn userId={user?.uid} guided={!tourCompleted()} open={manualCheckin || currentPopup === 'checkin'} onDismiss={handleCheckinDismiss} onComplete={() => setCheckinDoneToday(true)} />
      {currentPopup === null && !showOnboarding && (
        <GuidedTour onClose={() => setCurrentPopup(computeNextPopup('checkin', user?.uid))} />
      )}
      <WeeklyRecap logs={logs} userData={userDoc} />
      <NotificationSetup userId={user?.uid} open={currentPopup === 'notifications'} onDismiss={() => advancePopup('notifications')} />

      {/* Greeting + quote. The quote sits under the name so the right side of
          the header stays a single, predictable target on every screen width. */}
      {/* Static on purpose: any transform or motion wrapper on the greeting
          leaves a composited layer on iOS Safari and softens the top text. */}
      <header className="pt-3 pb-5 flex items-start justify-between gap-4 md:pt-8">
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-sm">{getGreeting()}</p>
          <h1 className="text-3xl font-extrabold tracking-tight truncate">{firstName}</h1>
          <figure className="mt-1.5 block w-fit max-w-full rounded-2xl bg-card px-2.5 py-1 ring-1 ring-border/60">
            <blockquote className="text-[11px] italic leading-snug text-muted-foreground">“{quote}”</blockquote>
          </figure>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <div className="flex items-center gap-2">
            <GoalsTrackerButton logs={logs} />
            <ProfileAvatarLink />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleEditMode}
              aria-label={editMode ? 'Done editing widgets' : 'Edit widgets'}
              aria-pressed={editMode}
              title={editMode ? 'Done' : 'Edit widgets'}
              className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${editMode ? 'border-primary/40 bg-primary/15 text-accent-ink' : 'border-border/60 bg-secondary/40 text-muted-foreground hover:bg-secondary/70 hover:text-foreground'}`}
            >
              <LayoutGrid className="h-5 w-5" />
            </button>
            <NotificationsButton />
          </div>
        </div>
      </header>

      <div className="space-y-3">
        {editMode && (
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-muted-foreground">Tap <span className="font-semibold text-red-500">−</span> to remove, or tap a card to replace.</p>
            <button
              type="button"
              onClick={() => { void hapticImpactLight(); setReplacingWidgetId('ADD') }}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-border/60 bg-card/80 px-3 text-xs font-semibold text-foreground hover:bg-secondary/60"
            >
              <Plus className="h-3.5 w-3.5" /> Add widget
            </button>
          </div>
        )}

        {editMode && <style>{`@keyframes wiggle{0%,100%{transform:rotate(-0.35deg)}25%{transform:rotate(0.35deg) translateY(-0.5px)}50%{transform:rotate(-0.35deg)}75%{transform:rotate(0.35deg) translateY(0.5px)}}`}</style>}
        <div
          className="grid grid-cols-2 gap-3"
          onClickCapture={(e) => {
            if (suppressWidgetClickRef.current) {
              e.preventDefault()
              e.stopPropagation()
            }
          }}
        >
          {homeWidgets.map((widget) => renderWidget(widget))}
        </div>
      </div>

      {workoutAction && (() => {
        const w = workoutAction.workout
        const title = w?.title || w?.name || 'Workout'
        return (
          <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
            <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close" onClick={() => setWorkoutAction(null)} />
            <div className="relative w-full max-w-sm glass rounded-3xl p-5" role="dialog" aria-modal="true" aria-label="Workout options">
              <div className="flex items-center justify-between mb-4">
                <div className="min-w-0 pr-2">
                  <h3 className="text-lg font-bold truncate">{title}</h3>
                  <p className="text-xs text-muted-foreground">Choose an action for this workout.</p>
                </div>
                <button type="button" onClick={() => setWorkoutAction(null)} className="w-10 h-10 shrink-0 flex items-center justify-center rounded-full text-muted-foreground hover:bg-secondary/60"><X className="w-5 h-5" /></button>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => { setWorkoutAction(null); hideWorkoutFromHome(w.id) }}
                  className="w-full min-h-[48px] rounded-2xl border border-border/60 bg-card/80 px-4 text-sm font-semibold text-foreground hover:bg-secondary/60"
                >
                  Clear from Home
                </button>
                <button
                  type="button"
                  onClick={() => { setWorkoutAction(null); void deleteWorkoutFromHome(w) }}
                  className="w-full min-h-[48px] rounded-2xl border border-red-500/25 bg-red-500/10 px-4 text-sm font-semibold text-red-500 hover:bg-red-500/15"
                >
                  Delete workout
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {editingWidgetId && (() => {
        const w = homeWidgets.find((x) => x.id === editingWidgetId)
        if (!w) return null
        const def = widgetDef(w.type)
        const required = isRequiredWidget(w, homeWidgets)
        return (
          <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
            <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close" onClick={() => setEditingWidgetId(null)} />
            <div className="relative w-full max-w-sm glass rounded-3xl p-5" role="dialog" aria-modal="true" aria-label="Edit widget">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-bold">{def.label}</h3>
                  <p className="text-xs text-muted-foreground">{required ? 'This widget stays on your Home screen.' : 'Choose an action for this widget.'}</p>
                </div>
                <button type="button" onClick={() => setEditingWidgetId(null)} className="w-10 h-10 flex items-center justify-center rounded-full text-muted-foreground hover:bg-secondary/60"><X className="w-5 h-5" /></button>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => { void hapticImpactLight(); setReplacingWidgetId(editingWidgetId); setEditingWidgetId(null) }}
                  className="w-full min-h-[48px] rounded-2xl border border-border/60 bg-card/80 px-4 text-sm font-semibold text-foreground hover:bg-secondary/60"
                >
                  Replace widget
                </button>
                {!required && (
                  <button
                    type="button"
                    onClick={() => { void hapticImpactLight(); removeWidget(editingWidgetId) }}
                    className="w-full min-h-[48px] rounded-2xl border border-red-500/25 bg-red-500/10 px-4 text-sm font-semibold text-red-500 hover:bg-red-500/15"
                  >
                    Remove widget
                  </button>
                )}
              </div>
            </div>
          </div>
        )
      })()}

      {replacingWidgetId && (() => {
        const currentType = replacingWidgetId === 'ADD' ? null : (homeWidgets.find((w) => w.id === replacingWidgetId)?.type || null)
        const options = WIDGET_CATALOG
        return (
          <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
            <button type="button" className="absolute inset-0 bg-black/60" aria-label="Close" onClick={() => setReplacingWidgetId(null)} />
            <div className="relative w-full max-w-md glass rounded-3xl p-5 max-h-[88dvh] overflow-y-auto" role="dialog" aria-modal="true" aria-label="Choose widget">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-lg font-bold">{replacingWidgetId === 'ADD' ? 'Add widget' : 'Replace widget'}</h3>
                  <p className="text-xs text-muted-foreground">Swipe to browse, then tap a widget.</p>
                </div>
                <button type="button" onClick={() => setReplacingWidgetId(null)} className="w-10 h-10 flex items-center justify-center rounded-full text-muted-foreground hover:bg-secondary/60"><X className="w-5 h-5" /></button>
              </div>

              <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-1 px-1 scrollbar-none" style={{ WebkitOverflowScrolling: 'touch' }}>
                {options.map((opt) => {
                  const selected = currentType === opt.type
                  return (
                    <button
                      key={opt.type}
                      type="button"
                      onClick={() => {
                        void hapticImpactLight()
                        if (replacingWidgetId === 'ADD') addWidget(opt.type)
                        else replaceWidget(replacingWidgetId, opt.type)
                      }}
                      className={`snap-center shrink-0 w-[220px] text-left rounded-3xl border p-2 transition-all ${selected ? 'border-primary ring-1 ring-primary bg-primary/5' : 'border-border/60 bg-card/40 hover:bg-secondary/40'}`}
                    >
                      <div className="h-[150px] overflow-hidden rounded-2xl pointer-events-none">
                        <div className="origin-top-left scale-[0.92]" style={{ width: '108%' }}>
                          <WidgetPreview type={opt.type} />
                        </div>
                      </div>
                      <div className="px-1 pt-2 pb-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold">{opt.label}</p>
                          <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{opt.size}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{opt.desc}</p>
                      </div>
                    </button>
                  )
                })}
              </div>
              <p className="mt-3 text-center text-[11px] text-muted-foreground">Swipe sideways to see more widgets</p>
            </div>
          </div>
        )
      })()}
    </div>
  )
}