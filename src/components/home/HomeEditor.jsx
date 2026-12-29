import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react'
import { homeLayout, moveSection } from '@/lib/homeLayout'
import { haptic } from '@/lib/haptics'

const sections = {
  resume: ['Resume workout', 'Pick up where you left off'],
  today: ['Today', 'Daily checklist and check-in'],
  week: ['This week', 'Activity and achievements'],
  focus: ['Today’s focus', 'Coaching, nutrition and habits'],
  start: ['Start a workout', 'Suggested and saved workouts'],
  links: ['Quick links', 'Plan, Ask AI and Run'],
  quote: ['Daily quote', 'Short line under your name and goal'],
}

function WidgetPreview({ id }) {
  const shell = 'flex h-full flex-col rounded-2xl border border-border/50 bg-card/90 p-3 shadow-sm'

  if (id === 'resume') {
    return (
      <div className={`${shell} justify-center`}>
        <div className="flex items-center gap-3 rounded-2xl border border-border/60 bg-secondary/30 p-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-accent-ink">
            <Play className="h-4 w-4 fill-current" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold">Resume workout</p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">3 of 6 sets saved</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
              <div className="h-full w-1/2 rounded-full bg-primary" />
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (id === 'today') {
    return (
      <div className={shell}>
        <div className="flex items-center gap-3">
          <div className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full text-[10px] font-bold">
            <svg viewBox="0 0 40 40" className="absolute inset-0 -rotate-90 fill-none stroke-[4]" aria-hidden="true">
              <circle cx="20" cy="20" r="17" className="stroke-secondary" />
              <circle cx="20" cy="20" r="17" className="stroke-primary" strokeDasharray="34 100" strokeLinecap="round" pathLength="100" />
            </svg>
            1/3
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold">Today’s checklist</p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">Workout logged.</p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {['Workout', 'Check-in', 'Meal'].map((task, i) => (
            <span key={task} className={`rounded-lg py-1.5 text-center text-[9px] font-semibold ${i === 0 ? 'bg-primary/10 text-accent-ink' : 'bg-secondary/60'}`}>
              {task}
            </span>
          ))}
        </div>
        <div className="mt-3 h-2 w-3/4 rounded bg-secondary" />
        <div className="mt-1.5 h-2 w-1/2 rounded bg-secondary" />
      </div>
    )
  }

  if (id === 'week') {
    return (
      <div className={shell}>
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold">This week</p>
          <span className="text-[9px] text-muted-foreground">4-day streak</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[['2', 'Workouts'], ['45', 'Minutes'], ['310', 'Cal burned']].map(([value, label]) => (
            <div key={label}>
              <p className="text-base font-bold leading-none">{value}</p>
              <p className="mt-0.5 text-[9px] text-muted-foreground">{label}</p>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-secondary">
                <div className="h-full w-1/2 rounded-full bg-primary" />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-auto flex items-center gap-2 border-t border-border/60 pt-2.5">
          <Trophy className="h-4 w-4 text-accent-ink" />
          <span className="text-[10px] font-semibold">Achievements</span>
          <ChevronRight className="ml-auto h-3 w-3 text-muted-foreground" />
        </div>
      </div>
    )
  }

  if (id === 'focus') {
    return (
      <div className={shell}>
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-accent-ink" />
          <p className="text-xs font-semibold">Today’s focus</p>
        </div>
        <p className="mt-2 text-[10px] font-medium">Train with intent today</p>
        <div className="mt-2 space-y-1.5">
          <div className="h-2 w-full rounded bg-secondary" />
          <div className="h-2 w-4/5 rounded bg-secondary" />
        </div>
        <div className="mt-auto grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-primary/10 py-2 text-center text-[9px] font-semibold text-accent-ink">Start workout</div>
          <div className="rounded-xl bg-secondary/50 py-2 text-center text-[9px] font-semibold">Log meal</div>
        </div>
      </div>
    )
  }

  if (id === 'start') {
    return (
      <div className={shell}>
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold">Start a workout</p>
          <span className="text-[9px] font-semibold text-accent-ink">All ›</span>
        </div>
        <div className="mt-2 space-y-1.5">
          {['Suggested · 15 min', 'My workout · 20 min'].map((meta, i) => (
            <div key={meta} className="flex items-center gap-2 rounded-xl border border-border/60 bg-secondary/30 px-2 py-2">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-primary/10 text-accent-ink">
                <Play className="h-2.5 w-2.5 fill-current" />
              </span>
              <div className="min-w-0 flex-1">
                <div className={`h-2 rounded ${i === 0 ? 'w-2/3 bg-foreground/25' : 'w-1/2 bg-foreground/15'}`} />
                <p className="mt-1 truncate text-[9px] text-muted-foreground">{meta}</p>
              </div>
              <span className="rounded-full border border-border/60 px-1.5 py-0.5 text-[8px] font-bold text-accent-ink">Start</span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (id === 'quote') {
    return (
      <div className={shell}>
        <p className="text-[9px] text-muted-foreground">Good morning</p>
        <p className="text-lg font-extrabold leading-tight">Alex</p>
        <span className="mt-1 inline-flex w-fit max-w-full truncate rounded-full border border-border/60 bg-background/60 px-2 py-0.5 text-[8px] font-semibold text-muted-foreground">
          Build muscle · Intermediate
        </span>
        <blockquote className="mt-2 break-words text-pretty text-[10px] italic leading-snug text-muted-foreground">
          “Rest when you need it, then get back to the work.”
        </blockquote>
      </div>
    )
  }

  return (
    <div className={shell}>
      <p className="text-xs font-semibold">Quick links</p>
      <div className="mt-auto grid grid-cols-3 gap-2">
        {[[CalendarDays, 'Plan'], [Sparkles, 'Ask AI'], [Zap, 'Run']].map(([Icon, label]) => (
          <div key={label} className="flex items-center justify-center gap-1 rounded-xl border border-border/60 bg-secondary/30 py-3 text-[9px] font-semibold text-accent-ink">
            <Icon className="h-3 w-3" />{label}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function HomeEditor({ layout, focusDismissed, onSave, onCancel }) {
  const dialog = useRef(null)
  const touchStart = useRef(null)
  const [draft, setDraft] = useState(layout)
  const [index, setIndex] = useState(0)
  const [announcement, announce] = useState('')
  const [error, setError] = useState(false)
  const [restoreFocus, setRestoreFocus] = useState(false)
  const { order, hidden } = draft
  const items = [...order, 'quote']
  const safeIndex = Math.min(index, items.length - 1)
  const activeId = items[safeIndex]
  const quoteActive = activeId === 'quote'
  const [label, description] = sections[activeId]
  const temporarilyHidden = focusDismissed && !restoreFocus && !hidden.includes('focus')
  const isHidden = id => hidden.includes(id) || (id === 'focus' && temporarilyHidden)
  const quoteHidden = hidden.includes('quote')
  const activeHidden = quoteActive ? quoteHidden : isHidden(activeId)
  const visibleCards = order.filter(id => !isHidden(id))
  const previewCards = order.filter(id => !isHidden(id) || id === activeId)
  const empty = visibleCards.length === 0

  useEffect(() => {
    const node = dialog.current
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    node.showModal()
    return () => {
      node.close()
      document.body.style.overflow = overflow
    }
  }, [])

  function goTo(nextIndex) {
    const target = Math.max(0, Math.min(items.length - 1, nextIndex))
    if (target === safeIndex) return
    setIndex(target)
    announce(`${sections[items[target]][0]} widget, ${target + 1} of ${items.length}`)
    haptic('tap')
  }

  function reorderActive(direction) {
    if (quoteActive) return
    const next = moveSection(order, activeId, direction)
    if (next === order) return
    const nextIndex = next.indexOf(activeId)
    setDraft(prev => ({ ...prev, order: next }))
    setIndex(nextIndex)
    announce(`${label}, moved to position ${nextIndex + 1} of ${next.length}`)
    haptic('tap')
  }

  function toggle(id) {
    if (id === 'focus' && temporarilyHidden) {
      setRestoreFocus(true)
      announce('Today’s focus restored')
      haptic('tap')
      return
    }
    const showing = hidden.includes(id)
    if (id === 'focus' && showing) setRestoreFocus(true)
    setDraft(prev => ({
      ...prev,
      hidden: showing ? prev.hidden.filter(key => key !== id) : [...prev.hidden, id],
    }))
    announce(`${sections[id][0]} ${showing ? 'shown' : 'hidden'}`)
    haptic('tap')
  }

  function handleTouchStart(event) {
    touchStart.current = event.changedTouches[0]?.clientX ?? null
  }

  function handleTouchEnd(event) {
    if (touchStart.current == null) return
    const delta = (event.changedTouches[0]?.clientX ?? touchStart.current) - touchStart.current
    touchStart.current = null
    if (Math.abs(delta) < 40) return
    goTo(delta < 0 ? safeIndex + 1 : safeIndex - 1)
  }

  return (
    <dialog ref={dialog} aria-labelledby="edit-home-title" aria-describedby="edit-home-help" data-haptic="off"
      onCancel={event => { event.preventDefault(); onCancel() }}
      className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-200 fixed inset-x-0 bottom-0 top-auto mx-auto mb-0 mt-auto max-h-[94dvh] w-full max-w-lg rounded-t-[2rem] bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-sm sm:inset-y-0 sm:my-auto sm:rounded-[2rem]">
      <div className="flex max-h-[94dvh] flex-col px-4 pb-[max(1rem,var(--safe-bottom))] sm:px-6 sm:pb-5">
        <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center pb-2 pt-4">
          <button type="button" className="min-h-11 justify-self-start px-1 text-sm font-medium text-muted-foreground" onClick={onCancel}>Cancel</button>
          <h2 id="edit-home-title" className="text-lg font-bold tracking-tight">Edit Home</h2>
          <button type="button" disabled={empty} className="inline-flex min-h-11 items-center gap-1 justify-self-end rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-45"
            onClick={() => { if (!onSave(draft, restoreFocus)) setError(true) }}>
            <Check size={15} aria-hidden="true" />Done
          </button>
        </div>
        <p id="edit-home-help" className="mb-2 text-center text-xs text-muted-foreground">
          Swipe or use the arrows. Moves update the Home preview below.
        </p>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain pb-1">
          <div className="flex items-center justify-between gap-2">
            <button type="button" aria-label="Previous widget" disabled={safeIndex === 0} onClick={() => goTo(safeIndex - 1)}
              className="grid size-11 place-items-center rounded-full border border-border/60 bg-secondary/40 text-foreground transition-colors hover:bg-secondary disabled:opacity-30">
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <p className="text-xs font-semibold tabular-nums text-muted-foreground">{safeIndex + 1} of {items.length}</p>
            <button type="button" aria-label="Next widget" disabled={safeIndex === items.length - 1} onClick={() => goTo(safeIndex + 1)}
              className="grid size-11 place-items-center rounded-full border border-border/60 bg-secondary/40 text-foreground transition-colors hover:bg-secondary disabled:opacity-30">
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-2" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
            <article key={activeId} aria-roledescription="slide" aria-label={`${label}, widget ${safeIndex + 1} of ${items.length}`}
              className={`rounded-3xl border p-2.5 transition-colors ${activeHidden ? 'border-dashed border-border bg-background/60' : 'border-border/60 bg-secondary/20'}`}>
              <div className={`h-[150px] overflow-hidden transition-opacity ${activeHidden ? 'opacity-50' : ''}`} aria-hidden="true">
                <WidgetPreview id={activeId} />
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{label}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{activeHidden ? 'Hidden from Home' : description}</p>
                </div>
                <button type="button" onClick={() => toggle(activeId)} aria-pressed={!activeHidden}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-border/60 bg-card px-3 text-xs font-semibold text-accent-ink transition-colors hover:bg-secondary">
                  {activeHidden ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}
                  {activeHidden ? 'Show' : 'Hide'}
                </button>
              </div>
              {quoteActive ? (
                <p className="mt-1.5 border-t border-border/60 pt-2 text-center text-[11px] text-muted-foreground">
                  The quote stays under your name and goal.
                </p>
              ) : (
                <div className="mt-1.5 flex border-t border-border/60">
                  <button type="button" onClick={() => reorderActive(-1)} disabled={safeIndex === 0}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 text-xs font-semibold text-accent-ink disabled:opacity-30">
                    <ArrowUp size={15} aria-hidden="true" />Move up
                  </button>
                  <button type="button" onClick={() => reorderActive(1)} disabled={safeIndex === order.length - 1}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 text-xs font-semibold text-accent-ink disabled:opacity-30">
                    <ArrowDown size={15} aria-hidden="true" />Move down
                  </button>
                </div>
              )}
            </article>
          </div>

          <div className="mt-2 rounded-2xl border border-border/60 bg-card/70 p-2.5" aria-label="Your Home screen placement preview">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold">Your Home screen</p>
              <p className="text-[10px] text-muted-foreground">Live placement</p>
            </div>
            <div className="mt-1.5 space-y-1">
              <div className={`flex items-center gap-2 rounded-lg border px-2 py-1 transition-colors ${quoteActive
                ? (quoteHidden ? 'border-dashed border-primary/60 bg-primary/5 text-accent-ink' : 'border-primary bg-primary/15 text-accent-ink')
                : 'border-border/50 bg-secondary/30 text-muted-foreground'}`}>
                <span className="text-[10px] font-semibold">Header</span>
                <span className="ml-auto text-[9px]">{quoteHidden ? 'Quote hidden' : 'Quote shown'}</span>
                {quoteActive && <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-accent-ink">Here</span>}
              </div>
              {previewCards.map((id, position) => {
                const hiddenCard = isHidden(id)
                return (
                  <div key={id} className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 transition-colors ${id === activeId
                    ? (hiddenCard ? 'border-dashed border-primary/60 bg-primary/5 text-accent-ink' : 'border-primary bg-primary/15 text-accent-ink')
                    : 'border-border/40 bg-secondary/20 text-muted-foreground'}`}>
                    <span className="w-3 text-[9px] font-bold tabular-nums">{position + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-[10px] font-semibold">{sections[id][0]}</span>
                    {id === activeId && (
                      <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-accent-ink">
                        {hiddenCard ? 'Hidden' : 'Here'}
                      </span>
                    )}
                  </div>
                )
              })}
              {!previewCards.length && <p className="px-1 py-0.5 text-[10px] text-muted-foreground">No cards shown on Home.</p>}
            </div>
            {!quoteActive && activeHidden && (
              <p className="mt-1.5 px-1 text-[10px] text-muted-foreground">Hidden now — this is where it will appear when shown.</p>
            )}
          </div>
        </div>

        <span className="sr-only" role="status">{announcement}</span>
        <div className="shrink-0 pt-2 text-center">
          {(empty || error) && <p role="alert" className="text-xs text-destructive">{empty ? 'Show at least one widget.' : 'Couldn’t save. Allow site storage and try again.'}</p>}
          <button type="button" className="inline-flex min-h-11 items-center gap-2 px-3 text-sm font-semibold text-accent-ink"
            onClick={() => {
              setDraft(homeLayout())
              setRestoreFocus(true)
              setIndex(0)
              announce('Default layout restored. Select Done to save.')
              haptic('set')
            }}>
            <RotateCcw size={15} aria-hidden="true" />Reset to default
          </button>
        </div>
      </div>
    </dialog>
  )
}
