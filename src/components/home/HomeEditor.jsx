import { useEffect, useRef, useState } from 'react'
import { Reorder, useDragControls, useReducedMotion } from 'framer-motion'
import { ArrowDown, ArrowUp, Check, Menu, Minus, Plus, RotateCcw } from 'lucide-react'
import { homeLayout, moveSection } from '@/lib/homeLayout'
import { haptic } from '@/lib/haptics'

const labels = {
  resume: ['Resume workout', 'When a session is saved'],
  today: ['Today', 'Daily progress and check-in'],
  week: ['This week', 'Activity and achievements'],
  focus: ['Today’s focus', 'Training, nutrition and habits'],
  start: ['Start a workout', 'Suggested and saved workouts'],
  links: ['Quick links', 'Plan, Ask AI and Run'],
}

function SectionRow({ id, hidden, toggle, move, index, total }) {
  const controls = useDragControls()
  const reduced = useReducedMotion()
  const [name, description] = labels[id]
  const dragged = useRef(false)
  const [expanded, setExpanded] = useState(false)

  return (
    <Reorder.Item value={id} dragListener={false} dragControls={controls}
      layout="position" transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 480, damping: 39 }}
      onDragStart={() => { dragged.current = true; haptic('tap') }}
      onDragEnd={() => haptic('set')}
      whileDrag={{ scale: reduced ? 1 : 1.015, boxShadow: '0 8px 26px rgba(0,0,0,0.16)' }}
      className={`relative select-none rounded-2xl border ${hidden ? 'border-dashed border-border bg-background' : 'border-border/60 bg-card'}`}>
      <div className="flex min-h-[64px] items-center gap-1 px-1.5 py-1">
        <button type="button" aria-label={`${hidden ? 'Show' : 'Hide'} ${name}`} onClick={toggle}
          className="grid size-11 shrink-0 place-items-center rounded-full">
          <span className={`grid size-6 place-items-center rounded-full ${hidden ? 'bg-primary/15 text-accent-ink' : 'bg-secondary text-foreground'}`}>
            {hidden ? <Plus size={16} /> : <Minus size={16} />}
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-semibold ${hidden ? 'text-muted-foreground' : ''}`}>{name}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{hidden ? 'Hidden' : description}</p>
        </div>
        <button type="button" aria-label={`Move ${name}`} aria-expanded={expanded}
          aria-keyshortcuts="ArrowUp ArrowDown" title="Drag or tap to move"
          className="grid size-11 shrink-0 touch-none cursor-grab place-items-center rounded-xl text-muted-foreground hover:bg-secondary active:cursor-grabbing"
          onPointerDown={event => {
            dragged.current = false
            if (event.isPrimary && event.button === 0) controls.start(event)
          }}
          onClick={event => {
            if (event.detail && dragged.current) return
            setExpanded(!expanded)
            haptic('tap')
          }}
          onKeyDown={event => {
            if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return
            event.preventDefault()
            move(event.key === 'ArrowUp' ? -1 : 1)
          }}>
          <Menu size={21} />
        </button>
      </div>
      {expanded && (
        <div className="mx-3 flex border-t border-border/60">
          {[-1, 1].map(dir => (
            <button key={dir} type="button" disabled={dir < 0 ? index === 0 : index === total - 1}
              onClick={() => move(dir)} aria-label={`Move ${name} ${dir < 0 ? 'up' : 'down'}`}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 text-sm font-medium text-accent-ink disabled:opacity-30">
              {dir < 0 ? <ArrowUp size={15}/> : <ArrowDown size={15}/>}
              {dir < 0 ? 'Move up' : 'Move down'}
            </button>
          ))}
        </div>
      )}
    </Reorder.Item>
  )
}

export default function HomeEditor({ layout, focusDismissed, onSave, onCancel }) {
  const dialog = useRef(null)
  const [draft, setDraft] = useState(layout)
  const [announcement, announce] = useState('')
  const [error, setError] = useState(false)
  const [restoreFocus, setRestoreFocus] = useState(false)
  const { order, hidden } = draft
  const temporarilyHidden = focusDismissed && !restoreFocus && !hidden.includes('focus')
  const empty = hidden.length + Number(temporarilyHidden) === order.length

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

  function reorder(next) {
    if (next === order) return
    setDraft(prev => ({ ...prev, order: next }))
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
    setDraft({ order, hidden: showing ? hidden.filter(key => key !== id) : [...hidden, id] })
    announce(`${labels[id][0]} ${showing ? 'shown' : 'hidden'}`)
    haptic('tap')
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
        <p id="edit-home-help" className="mb-3 text-center text-[13px] text-muted-foreground">Drag or tap a handle to move a card.</p>
        <Reorder.Group axis="y" values={order} onReorder={reorder} layoutScroll aria-label="Home sections"
          className="-mx-3 min-h-0 space-y-2 overflow-y-auto overscroll-contain px-3 py-1.5">
          {order.map((id, index) => (
            <SectionRow key={id} id={id} index={index} total={order.length} hidden={hidden.includes(id) || (id === 'focus' && temporarilyHidden)}
              move={dir => {
                const next = moveSection(order, id, dir)
                reorder(next)
                announce(`${labels[id][0]}, position ${next.indexOf(id) + 1} of ${order.length}`)
              }}
              toggle={() => toggle(id)} />
          ))}
        </Reorder.Group>
        <span className="sr-only" role="status">{announcement}</span>
        <div className="shrink-0 pt-2 text-center">
          {(empty || error) && <p role="alert" className="text-xs text-destructive">{empty ? 'Show at least one section.' : 'Couldn’t save. Allow site storage and try again.'}</p>}
          <button type="button" className="inline-flex min-h-11 items-center gap-2 px-3 text-sm font-semibold text-accent-ink"
            onClick={() => { setDraft(homeLayout()); setRestoreFocus(true); announce('Default layout restored. Select Done to save.'); haptic('set') }}>
            <RotateCcw size={15} />Reset to default
          </button>
        </div>
      </div>
    </dialog>
  )
}
