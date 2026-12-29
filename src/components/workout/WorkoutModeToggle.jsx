import { Dumbbell, Timer } from 'lucide-react'
import { MODE_REPS, MODE_TIME } from '@/lib/workoutTracking'

function SegmentedButton({ active, onClick, icon: Icon, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-colors ${active ? 'bg-primary text-primary-foreground' : 'bg-secondary/50 text-muted-foreground hover:text-foreground'}`}
    >
      <Icon className="h-3.5 w-3.5" /> {children}
    </button>
  )
}

export default function WorkoutModeToggle({ mode, onChange }) {
  return (
    <div role="group" aria-label="Track by" className="flex gap-1.5 rounded-2xl bg-secondary/30 p-1">
      <SegmentedButton active={mode === MODE_TIME} onClick={() => onChange(MODE_TIME)} icon={Timer}>Timer</SegmentedButton>
      <SegmentedButton active={mode === MODE_REPS} onClick={() => onChange(MODE_REPS)} icon={Dumbbell}>Count reps</SegmentedButton>
    </div>
  )
}
