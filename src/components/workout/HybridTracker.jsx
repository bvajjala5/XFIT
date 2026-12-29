import { Camera, Dumbbell, Mic, Minus, Pause, Play, Plus, Zap, Film } from 'lucide-react'
import WorkoutModeToggle from './WorkoutModeToggle'
import { MODE_REPS } from '@/lib/workoutTracking'
import { MOVEMENTS } from '@/lib/poseCounter'

const formatClock = (seconds) => {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The whole timer is the pause control, with a visible icon in its corner. */
function TimerSurface({ paused, onPauseToggle, tone = 'work', children }) {
  const toneClass = tone === 'rest'
    ? 'border-green-500/30 bg-green-500/5'
    : tone === 'transition'
      ? 'border-primary/30 bg-primary/5'
      : 'border-border/50 bg-card'
  return (
    <button
      type="button"
      onClick={onPauseToggle}
      aria-label={paused ? 'Resume workout' : 'Pause workout'}
      title={paused ? 'Resume workout' : 'Pause workout'}
      className={`player-timer relative block w-full rounded-3xl border px-3 py-[var(--player-pad)] text-center transition-transform active:scale-[0.995] ${toneClass}`}
    >
      <span className="absolute right-2 top-2 flex h-[var(--player-chip)] w-[var(--player-chip)] items-center justify-center rounded-xl border border-border/50 bg-secondary/60 text-muted-foreground">
        {paused ? <Play className="h-4 w-4" fill="currentColor" /> : <Pause className="h-4 w-4" />}
      </span>
      {children}
    </button>
  )
}

/**
 * Presentational core of the active workout screen: one huge primary metric,
 * the single action the user is here to take, and on-device camera counting
 * tucked into a compact options row.
 */
export default function HybridTracker({
  exercise, phase, restLeft, transitionLeft, elapsed, actual, weight, paused,
  poseEnabled, cameraPreferred = false, cameraSupported, movement, setIndex = 0, expanded = false,
  voiceSupported = false, voiceEnabled = false, voiceStatus = 'idle', onVoiceToggle,
  onPoseToggle, onAdjust, onWeightChange, onModeChange, onCompleteSet, onSkipRest, onSkipBreak,
  onRestAdjust, onPauseToggle, isLastExercise,
}) {
  const isReps = exercise?.mode === MODE_REPS
  const isRest = phase === 'rest'
  const isTransition = phase === 'transition'
  const isWork = phase === 'work'
  const target = exercise?.target || 1
  const remaining = Math.max(0, target - elapsed)
  const progress = Math.min(100, Math.round((elapsed / target) * 100))
  const cameraLabel = movement ? MOVEMENTS[movement]?.label : null
  const hasAnotherSet = setIndex + 1 < (exercise?.setCount || 1)
  const voiceLabel = voiceStatus === 'starting' ? 'Starting…'
    : voiceEnabled ? (paused ? 'Voice paused' : 'Listening…') : 'Voice count'
  const voiceMessage = !voiceSupported ? 'Voice counting not supported on this device/browser. Use + to count.'
    : ({
      listening: `Say “${actual + 1}” in English. Tap Listening to stop.`,
      paused: 'Voice paused. Use + to count manually.',
      blocked: 'Allow microphone and speech access in Settings, then retry Voice count.',
      microphone: 'Microphone unavailable. Close other audio apps and retry.',
      network: 'Speech service offline. Check your connection and retry.',
      error: 'Voice could not start. Retry Voice count or use +.',
    })[voiceStatus]

  const actionLabel = isTransition
    ? 'Start next now'
    : isRest
      ? (hasAnotherSet ? 'Next set' : 'Next exercise')
      : hasAnotherSet ? 'Complete set' : isLastExercise ? 'Finish workout' : 'Next exercise'

  const handleAction = () => {
    if (isTransition) onSkipBreak()
    else if (isRest) onSkipRest()
    else onCompleteSet()
  }

  const minusLabel = isRest ? 'Subtract fifteen seconds of rest'
    : isReps ? 'Decrease reps' : 'Subtract five seconds'
  const plusLabel = isRest ? 'Add fifteen seconds of rest'
    : isReps ? 'Increase reps' : 'Add five seconds'

  return (
    // Keep the same demo mounted above the countdown and below the work controls.
    <div className={`player-tracker ${isTransition ? 'order-last' : ''} mx-auto w-full max-w-sm space-y-[var(--player-gap)] ${expanded ? 'player-tracker--expanded' : ''}`}>
      {isWork && <WorkoutModeToggle mode={exercise.mode} onChange={onModeChange} />}

      {isTransition ? (
        <TimerSurface paused={paused} onPauseToggle={onPauseToggle} tone="transition">
          <span aria-live="polite" className="mt-1 block text-[length:var(--player-metric-lg)] font-black leading-none tabular-nums text-accent-ink">{formatClock(transitionLeft)}</span>
        </TimerSurface>
      ) : isRest ? (
        <TimerSurface paused={paused} onPauseToggle={onPauseToggle} tone="rest">
          <span className="block text-[length:var(--player-label)] font-black uppercase tracking-[0.2em] text-green-500">Rest</span>
          <span className="mt-1 block text-[length:var(--player-metric-lg)] font-black leading-none tabular-nums text-green-500">{formatClock(restLeft)}</span>
          <span className="mt-1 block text-[length:var(--player-label)] text-muted-foreground">Next: {exercise?.name}</span>
        </TimerSurface>
      ) : (
        <TimerSurface paused={paused} onPauseToggle={onPauseToggle}>
          {!isReps && (
            <span className="absolute inset-x-0 bottom-0 h-1 overflow-hidden rounded-b-3xl bg-muted">
              <span className="block h-full bg-primary transition-all duration-500" style={{ width: `${progress}%` }} />
            </span>
          )}
          <span className="block text-[length:var(--player-label)] font-black uppercase tracking-[0.25em] text-muted-foreground">
            {isReps ? 'Reps done' : 'Time left'}
          </span>
          <span className="mt-1 flex items-baseline justify-center gap-1">
            <span className="text-[length:var(--player-metric)] font-black leading-none tabular-nums text-foreground">
              {isReps ? actual : formatClock(remaining)}
            </span>
            <span className="text-[length:var(--player-label)] font-bold text-muted-foreground">/ {isReps ? target : formatClock(target)}</span>
          </span>
          {!isReps && exercise?.holdSeconds > 0 && (
            <span className="mt-1 block text-[length:var(--player-label)] font-semibold text-accent-ink">
              Hold {Math.floor(elapsed / exercise.holdSeconds) + 1} of {Math.ceil(target / exercise.holdSeconds)}
            </span>
          )}
        </TimerSurface>
      )}

      {isWork && !isReps && cameraLabel && cameraSupported && (
        <div className="text-center">
          <button type="button" onClick={onPoseToggle} disabled={paused}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-primary/10 px-3 text-xs font-bold text-accent-ink disabled:opacity-50">
            <Camera size={16} /> Count reps with camera
          </button>
          <p className="text-[11px] text-muted-foreground">{paused ? 'Resume to start the camera.' : 'Counting reps pauses this set’s timer.'}</p>
        </div>
      )}
      {isWork && !poseEnabled && (!cameraLabel || !cameraSupported) && (
        <p className="text-center text-xs leading-snug text-muted-foreground">
          {cameraLabel ? 'Camera unavailable here.' : 'No camera counting for this exercise.'}
          {!isReps && (voiceSupported ? ' Choose Count reps for voice or +/−.' : ' Choose Count reps for +/−.')}
        </p>
      )}
      {isWork && cameraPreferred && !poseEnabled && (!cameraLabel || !cameraSupported) && (
        <p className="text-center text-xs leading-snug text-muted-foreground">
          {cameraLabel ? 'Camera unavailable here.' : 'No camera counting for this exercise.'} Camera count stays on for supported exercises.
        </p>
      )}

      {isWork && isReps && (
        <>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {cameraLabel && cameraSupported && (
              <button type="button" onClick={onPoseToggle} disabled={paused && !poseEnabled}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-primary/10 px-3 text-xs font-bold text-accent-ink disabled:opacity-50">
                {poseEnabled ? <Film size={16} /> : <Camera size={16} />}
                {poseEnabled ? 'Switch to animation' : 'Switch to camera'}
              </button>
            )}
            {!poseEnabled && voiceSupported && (
              <button type="button" onClick={onVoiceToggle} disabled={paused}
                aria-pressed={voiceEnabled} aria-label={voiceEnabled ? 'Stop voice counting' : 'Count reps by voice'}
                className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold disabled:opacity-50 ${voiceEnabled ? 'bg-primary text-primary-foreground' : 'bg-secondary/60 text-foreground'}`}>
                <Mic size={15} /> {voiceLabel}
              </button>
            )}
            <label className="flex h-[var(--player-chip)] items-center gap-1.5 rounded-full border border-border/60 bg-secondary/40 px-2.5">
              <Dumbbell className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="text-[length:var(--player-label)] font-bold text-muted-foreground">Weight</span>
              <input
                value={weight}
                onChange={(event) => onWeightChange(event.target.value)}
                placeholder="optional"
                aria-label="Weight used for this set"
                className="w-16 min-w-0 bg-transparent text-right text-[length:var(--player-label)] font-bold outline-none placeholder:font-normal placeholder:text-muted-foreground/60"
              />
            </label>
          </div>
          {voiceMessage && (!poseEnabled || voiceEnabled) && (
            <p role="status" className="text-center text-xs leading-snug text-muted-foreground">{voiceMessage}</p>
          )}
        </>
      )}

      {/* One row: minus, the only action that matters right now, plus. */}
      <div className="flex items-stretch justify-center gap-2">
        {!isTransition && (
          <button
            type="button"
            onClick={isRest ? () => onRestAdjust(-15) : () => onAdjust(isReps ? -1 : -5)}
            disabled={isRest ? restLeft <= 0 : isReps ? actual <= 0 : remaining <= 0}
            aria-label={minusLabel}
            title={minusLabel}
            className="icon-button flex h-[var(--player-control)] w-[var(--player-button-width)] shrink-0 items-center justify-center rounded-2xl active:scale-95 disabled:opacity-40"
          >
            <Minus className={isReps && !isRest ? 'h-5 w-5' : 'h-3.5 w-3.5'} />
            {(isRest || !isReps) && <span className="text-xs font-bold">{isRest ? '15s' : '5s'}</span>}
          </button>
        )}
        <button
          type="button"
          onClick={handleAction}
          disabled={isWork && paused}
          className="flex min-h-[var(--player-control)] flex-1 items-center justify-center gap-2 rounded-2xl primary-gradient px-2 text-[length:var(--player-action)] font-black text-primary-foreground active:scale-[0.98] disabled:opacity-50"
        >
          <Zap className="h-4 w-4" /> {actionLabel}
        </button>
        {!isTransition && (
          <button
            type="button"
            onClick={isRest ? () => onRestAdjust(15) : () => onAdjust(isReps ? 1 : 5)}
            disabled={isRest ? restLeft >= 600 : isReps ? actual >= target : elapsed <= 0}
            aria-label={plusLabel}
            title={plusLabel}
            className="flex h-[var(--player-control)] w-[var(--player-button-width)] shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary text-primary-foreground shadow-sm transition-all active:scale-95 disabled:opacity-40"
          >
            <Plus className={isReps && !isRest ? 'h-5 w-5' : 'h-3.5 w-3.5'} />
            {(isRest || !isReps) && <span className="text-xs font-bold">{isRest ? '15s' : '5s'}</span>}
          </button>
        )}
      </div>

    </div>
  )
}
