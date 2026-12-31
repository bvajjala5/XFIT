import { navigateBack } from '@/lib/navigateBack'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { collection, doc, getDoc, getDocs } from 'firebase/firestore/lite'
import { ArrowLeft, ChevronRight, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { db } from '@/lib/firestore'
import { useAuth } from '@/lib/AuthContext'
import { useSocialEnabled } from '@/lib/socialConfig'
import useWorkoutLogs from '@/hooks/useWorkoutLogs'
import { streakStats, localDateStr } from '@/lib/utils'
import { weekProgress } from '@/lib/progress'
import { awardWeeklyChallenge } from '@/lib/socialAward'
import { XP_BONUS_XP } from '@/lib/xpPreview'
import { bestRecord, formatRecord } from '@/lib/recordComparison'
import { shareContent } from '@/lib/shareContent'
import { formatDistance, unitConfig } from '@/lib/distanceUnits'
import Badges from '@/components/shared/Badges'
import WeeklyRecap from '@/components/shared/WeeklyRecap'

const card = 'glass rounded-3xl p-4 sm:p-5 space-y-3'
const action = 'inline-flex items-center min-h-11 text-sm font-semibold text-accent-ink gap-1'
const shortDate = date => date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

function Retry({ children, onClick }) {
  return <p role="alert" className="text-sm">{children} <button className={action} onClick={onClick}>Try again</button></p>
}

const EMPTY_SELECTION = []

function WeeklyChallenges({ logs, now }) {
  const { user, userData, updateUserData } = useAuth()
  const uid = user.uid
  const { quests, dates } = weekProgress(logs, now)
  const week = dates[0]
  const saved = userData?.weekly_challenges
  const selected = saved?.week === week && Array.isArray(saved.ids) ? saved.ids : EMPTY_SELECTION
  const [saving, setSaving] = useState(false)
  const meals = useQuery({
    staleTime: 0,
    queryKey: ['quest-meals', uid, dates.at(-1)],
    enabled: selected.includes('meals'),
    queryFn: async () => {
      const counts = await Promise.all(dates.map(async date => {
        const snap = await getDocs(collection(db, 'users', uid, 'foodLogs', date, 'entries'))
        return new Set(snap.docs.map(d => d.data().mealType).filter(Boolean)).size
      }))
      return counts.reduce((a,b) => a+b, 0)
    },
  })
  const checkins = useQuery({
    staleTime: 0,
    queryKey: ['quest-checkins', uid, dates.at(-1)],
    enabled: selected.includes('checkins') && quests.some(q => q.id === 'checkins'),
    queryFn: async () => {
      const days = await Promise.all(dates.map(date => getDoc(doc(db, 'users', uid, 'checkins', date))))
      return days.filter(d => d.exists()).length
    },
  })
  async function toggle(id) {
    if (saving) return
    setSaving(true)
    const ids = selected.includes(id) ? selected.filter(i => i !== id) : [...selected, id]
    try { await updateUserData({ weekly_challenges: { week, ids } }) }
    catch { toast.error('Could not update challenges. Check your connection and try again.') }
    finally { setSaving(false) }
  }
  const unit = userData?.distance_unit || 'kilometers'

  // Weekly challenge XP: when a selected challenge reaches its target, ask the
  // worker to verify the week. It re-counts sessions, meals, run metres,
  // active days, minutes or check-ins from Firestore and awards at most once
  // per week/challenge; the app never sends an amount or a "done" flag.
  const awardedRef = useRef(new Set())
  const socialOptIn = userData?.leaderboard_opt_in === true
  const dateKey = dates.at(-1)
  useEffect(() => {
    if (!uid || !socialOptIn || !dateKey) return
    for (const quest of quests) {
      const { id, target } = quest
      const value = id === 'meals' ? meals.data : id === 'checkins' ? checkins.data : quest.value
      if (!selected.includes(id) || !Number.isFinite(value) || value < target) continue
      const key = `${uid}:${week}:${id}`
      if (awardedRef.current.has(key)) continue
      awardedRef.current.add(key)
      void awardWeeklyChallenge(id, dateKey, uid)
    }
  }, [uid, socialOptIn, week, selected, quests, meals.data, checkins.data, dateKey])

  return <section className={card}>
    <div className="flex items-baseline justify-between gap-2">
      <h2 className="font-bold">Weekly challenges</h2>
      <span className="text-xs font-semibold text-accent-ink">+{XP_BONUS_XP.weeklyChallenge} XP each</span>
    </div>
    <p className="text-xs text-muted-foreground">Pick any or skip them all. Activity since Sunday counts. Each selected challenge you complete earns +{XP_BONUS_XP.weeklyChallenge} XP once that week. A new set starts next Sunday.</p>
    {quests.map(q => {
      const joined = selected.includes(q.id)
      const query = q.id === 'meals' ? meals : q.id === 'checkins' ? checkins : null
      const value = query ? query.data : q.value
      const done = value >= q.target
      const distance = n => formatDistance(n, unit) + ' ' + unitConfig(unit).short.toLowerCase()
      const label = q.id === 'run' ? `Run ${distance(q.target)} total` : q.label
      return <div key={q.id} className="flex items-center gap-3 border-t border-border/50 pt-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{label}</p>
          {q.id === 'meals' && <p className="text-xs text-muted-foreground">Each meal type counts once per day.</p>}
          {joined && (query?.isError ? <Retry onClick={query.refetch}>Progress unavailable.</Retry>
            : value == null ? <p role="status">Checking progress…</p>
            : <div className="mt-1.5 text-xs text-accent-ink" aria-live="polite">
              {done ? '✓ Complete' : q.id === 'run' ? distance(value) : `${value} of ${q.target}`}
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                <div className="h-full bg-primary" style={{ width: Math.min(100, value / q.target * 100) + '%' }} />
              </div>
            </div>)}
        </div>
        <button disabled={saving} onClick={() => toggle(q.id)} aria-pressed={joined}
          aria-label={`${joined ? 'Leave' : 'Join'} ${label}`}
          className={`min-h-11 rounded-2xl px-4 text-xs font-semibold ${joined ? 'text-muted-foreground' : 'bg-primary/10 text-accent-ink'}`}>
          {joined ? 'Leave' : 'Join'}
        </button>
      </div>
    })}
  </section>
}

function Month({ logs, now }) {
  const [offset, setOffset] = useState(0)
  const start = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  const end = new Date(start.getFullYear(), start.getMonth()+1, 0)
  const label = start.toLocaleDateString(undefined, { year: 'numeric', month: 'long' })
  const days = Array(end.getDate()).fill(0)
  let minutes = 0
  for (const log of logs) {
    const date = log.completedDate
    if (!date || date.getMonth() !== start.getMonth() || date.getFullYear() !== start.getFullYear()) continue
    days[date.getDate()-1]++
    minutes += log.duration_seconds / 60
  }
  const total = days.reduce((a,b) => a+b, 0)
  const active = days.filter(Boolean).length
  const summary = `${total} session${total === 1 ? '' : 's'} · ${active} active day${active === 1 ? '' : 's'} · ${Math.round(minutes)} min`
  async function share() {
    const result = await shareContent({ title: 'Uttar Fitness', text: `My ${label} on Uttar Fitness — ${summary}` })
    if (result === 'copied') toast.success('Monthly summary copied')
    if (result === 'failed') toast.error('Sharing unavailable. Try another browser.')
  }
  return <section className={card}>
    <div className="flex items-center justify-between">
      <button className={action + " min-w-11"} aria-label="Previous month" onClick={() => setOffset(offset-1)}><ChevronRight className="rotate-180"/></button>
      <h2 className="font-bold">{label}</h2>
      <button className={action + ' min-w-11 justify-end disabled:opacity-30'} disabled={!offset} aria-label="Next month" onClick={() => setOffset(offset+1)}><ChevronRight/></button>
    </div>
    <div className="grid grid-cols-7 gap-1 text-center text-xs">
      {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => <span className="text-muted-foreground" key={d}>{d}</span>)}
      {days.map((count,i) => <span key={i} style={i ? undefined : { gridColumnStart: start.getDay()+1 }}
        aria-label={`${label} day ${i+1}, ${count} sessions`}
        className={`py-2 rounded-lg ${count ? 'bg-primary/20 text-accent-ink font-bold' : 'text-muted-foreground'} ${!offset && i+1===now.getDate() ? 'ring-1 ring-primary' : ''}`}>{i+1}</span>)}
    </div>
    <p className="text-sm">{total ? summary : 'No sessions logged this month.'}</p>
    {total > 0 && <button className={action} onClick={share}><Share2 className="h-4 w-4"/> Share monthly totals</button>}
  </section>
}

export default function Achievements() {
  const navigate = useNavigate()
  const goBack = () => navigateBack(navigate, '/home')
  const { user, userData } = useAuth()
  const social = useSocialEnabled(user.uid) && userData?.leaderboard_opt_in === true
  const { logs, isLoading, isError, refetch } = useWorkoutLogs()
  const [now, setNow] = useState(() => new Date())
  const [recap, setRecap] = useState(false)
  useEffect(() => {
    const next = new Date(now)
    next.setHours(24,0,0,0)
    const timer = setTimeout(() => setNow(new Date()), Math.max(0, next - Date.now()) + 200)
    return () => clearTimeout(timer)
  }, [now])
  const records = useQuery({
    queryKey: ['personal-records', user.uid],
    queryFn: async () => {
      const snap = await getDoc(doc(db, 'users', user.uid, 'personalRecords', 'records'))
      return snap.exists() ? snap.data() : {}
    },
  })
  const bests = Object.entries(records.data || {}).filter(([,rows]) => Array.isArray(rows))
    .map(([name, rows]) => ({ name, best: bestRecord(name, rows) })).filter(r => r.best)
    .sort((a,b) => new Date(b.best.date) - new Date(a.best.date))
  const stats = streakStats(logs, now)
  const wins = bests.map(({name,best}) => ({ date: new Date(best.date), title: `${name} · ${formatRecord(name, best)}` }))
  const chronological = [...logs].reverse()
  for (const count of [1, 5, 10, 25, 50, 100, 250, 500, 1000]) {
    const log = chronological[count-1]
    if (log) wins.push({ date: log.completedDate, title: count === 1 ? 'First session' : `${count} sessions completed` })
  }
  const run = chronological.find(l => l.type === 'run' || l.workout_type === 'run')
  if (run) wins.push({ date: run.completedDate, title: 'First run' })
  const recent = wins.filter(w => w.date && Number.isFinite(+w.date)).sort((a,b) => b.date-a.date).slice(0,5)
  const xp = Number(userData?.xpTotal) || 0
  const level = 1 + Math.floor(Math.sqrt(xp/100))
  return <div className="mx-auto max-w-2xl space-y-4 px-4 py-5 pb-28">
    <div className="relative flex min-h-11 items-center justify-center px-12">
      <button type="button" aria-label="Back" onClick={goBack}
        className="icon-button absolute left-0 flex h-11 w-11 shrink-0 items-center justify-center rounded-full">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      </button>
      <h1 className="text-xl font-black tracking-tight">Achievements</h1>
    </div>
    {isLoading ? <p role="status">Loading your progress…</p>
      : isError ? <Retry onClick={refetch}>Couldn’t refresh progress. Check your connection.</Retry>
      : <>
        <section className={card}>
          <div className="grid grid-cols-3 gap-2">
            {[[stats.current,'Day streak'],[stats.best,'Best streak'],[logs.length,'Sessions']].map(([n,label]) =>
              <div key={label}><strong className="block text-2xl">{n}</strong><span className="text-xs text-muted-foreground">{label}</span></div>)}
          </div>
          {social && <Link to="/ranks" className={action + ' flex-wrap'}>Level {level} · {xp} XP · {level*level*100-xp} XP to next level <ChevronRight size={16}/></Link>}
          <div className="flex items-center justify-between gap-3 border-t border-border/50">
            <button className={action} onClick={() => setRecap(true)}>Last week’s recap</button>
            {social && <Link className={action} to="/ranks">Friends <ChevronRight size={16}/></Link>}
          </div>
        </section>
        {recap && <WeeklyRecap open logs={logs} userData={userData} onDismiss={() => setRecap(false)} />}
        <WeeklyChallenges key={user.uid + localDateStr(now)} logs={logs} now={now}/>
        <Badges logs={logs} streak={stats.current}/>
      </>}
    <section className={card}>
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Personal records</h2><Link className={action} to="/records">Manage <ChevronRight size={16}/></Link>
      </div>
      {records.isLoading ? <p role="status">Loading records…</p> : records.isError ? <Retry onClick={records.refetch}>Couldn’t load records.</Retry>
        : !bests.length ? <p className="text-sm text-muted-foreground">Add your first result to start tracking personal bests.</p>
        : bests.slice(0,4).map(({name,best}) => <p key={name} className="flex justify-between gap-3 text-sm"><span className="break-words min-w-0">{name}</span><strong className="shrink-0">{formatRecord(name, best)}</strong></p>)}
    </section>
    {!isLoading && !isError && <>
      <section className={card}>
        <h2 className="font-bold">Recent milestones</h2>
        {!recent.length && <p className="text-sm text-muted-foreground">Your first session or record will appear here.</p>}
        {recent.map(({title,date},i) => <p key={i} className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0 break-words">{title}</span><span className="shrink-0 text-xs text-muted-foreground">{shortDate(date)}</span></p>)}
      </section>
      <Month logs={logs} now={now}/>
    </>}
  </div>
}
