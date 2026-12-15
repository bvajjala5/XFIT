import { Camera, Dumbbell, Mic, MicOff, Minus, Pause, Play, Plus, Timer, Zap } from 'lucide-react'
import { MODE_REPS, MODE_TIME } from '@/lib/workoutTracking'
import { MOVEMENTS } from '@/lib/poseCounter'
import PoseRepCounter from './PoseRepCounter'
import { hapticImpactLight } from '@/lib/nativeApp'

const formatClock = (seconds) => {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function SegmentedButton({ active, onClick, icon: Icon, disabled = false, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      disabled={disabled}
      className={`flex min-h-[var(--player-control)] flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-[length:var(--player-label)] font-bold transition-colors disabled:pointer-events-none disabled:opacity-50 ${active ? 'bg-primary text-primary-foreground' : 'bg-secondary/50 text-muted-foreground hover:text-foreground'}`}
    >
      <Icon className="h-3.5 w-3.5" /> {children}
    </button>
  )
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
 * tucked into a compact options row. Everything fits without scrolling.
 */
export default function HybridTracker({
  exercise, phase, restLeft, transitionLeft, nextExerciseName, elapsed, actual, weight, paused,
  poseEnabled, movement, setIndex = 0, expanded = false,
  voiceSupported = false, voiceEnabled = false, voiceStatus = 'idle', voiceLastHeard = '', onVoiceToggle,
  onPoseToggle, onAdjust, onWeightChange, onModeChange, onCompleteSet, onSkipRest, onSkipBreak,
  onCameraReps, onRestAdjust, onPauseToggle,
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
  const voiceLabel = !voiceSupported ? 'Voice unavailable'
    : voiceStatus === 'blocked' ? 'Mic blocked'
      : voiceStatus === 'error' ? 'Voice error'
        : voiceEnabled ? 'Listening…' : 'Voice · en-US'
  const voiceMessage = voiceStatus === 'listening'
    ? voiceLastHeard
      ? `Heard “${voiceLastHeard}” — waiting for ${actual + 1}.`
      : 'Say the next rep number. Stops when you pause.'
    : voiceStatus === 'blocked'
      ? 'Microphone blocked. Use + to count.'
      : voiceStatus === 'error'
        ? 'Voice counting unavailable. Use + to count.'
        : voiceEnabled
          ? 'Next number only. +/− always works.'
          : ''

  const actionLabel = isTransition
    ? 'Start next now'
    : isRest
      ? (hasAnotherSet ? 'Next set' : 'Next exercise')
      : (hasAnotherSet ? 'Complete set' : 'Next exercise')

  const handleAction = () => {
    void hapticImpactLight()
    if (isTransition) onSkipBreak()
    else if (isRest) onSkipRest()
    else onCompleteSet()
  }

  const minusLabel = isRest ? 'Subtract fifteen seconds of rest'
    : isReps ? 'Decrease reps' : 'Subtract five seconds'
  const plusLabel = isRest ? 'Add fifteen seconds of rest'
    : isReps ? 'Increase reps' : 'Add five seconds'

  return (
    <div className={`player-tracker mx-auto w-full max-w-sm space-y-[var(--player-gap)] ${expanded ? 'player-tracker--expanded' : ''}`}>
      <div className="flex gap-1.5 rounded-2xl bg-secondary/30 p-1">
        <SegmentedButton active={isReps} disabled={!isWork} onClick={() => onModeChange(MODE_REPS)} icon={Dumbbell}>Reps</SegmentedButton>
        <SegmentedButton active={!isReps} disabled={!isWork} onClick={() => onModeChange(MODE_TIME)} icon={Timer}>Time</SegmentedButton>
      </div>

      {isTransition ? (
        <TimerSurface paused={paused} onPauseToggle={onPauseToggle} tone="transition">
          <span className="block text-[length:var(--player-label)] font-black uppercase tracking-[0.2em] text-accent-ink">Up next</span>
          <span className="mt-1 block text-base font-bold">{nextExerciseName || 'Next exercise'}</span>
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
            {isReps ? 'Reps done' : 'Seconds left'}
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

      {/* Camera counting, voice counting and the optional weight share one compact row. */}
      {isWork && (cameraLabel || isReps) && (
        <>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {cameraLabel && (
              <button
                type="button"
                onClick={onPoseToggle}
                aria-pressed={poseEnabled}
                className={`flex h-[var(--player-chip)] items-center gap-1.5 rounded-full px-2.5 text-[length:var(--player-label)] font-bold transition-colors ${poseEnabled ? 'bg-primary text-primary-foreground' : 'bg-secondary/50 text-muted-foreground hover:text-foreground'}`}
              >
                <Camera className="h-3.5 w-3.5" /> {poseEnabled ? 'Camera on' : `Count ${cameraLabel.toLowerCase()}`}
              </button>
            )}
            {isReps && !cameraLabel && (
              <button
                type="button"
                onClick={onVoiceToggle}
                disabled={!voiceSupported}
                aria-pressed={voiceEnabled}
                aria-label={voiceSupported ? 'Count reps by voice' : 'Voice counting is not supported in this browser'}
                title={voiceSupported
                  ? 'Experimental browser speech recognition. US English only; say just the next rep number. Uttar Fitness does not record or store audio, and +/− always works.'
                  : 'Voice counting is not supported in this browser. Use +/− to count.'}
                className={`flex h-[var(--player-chip)] items-center gap-1.5 rounded-full px-2.5 text-[length:var(--player-label)] font-bold transition-colors disabled:pointer-events-none disabled:opacity-50 ${voiceEnabled ? 'bg-primary text-primary-foreground' : 'bg-secondary/50 text-muted-foreground hover:text-foreground'}`}
              >
                {voiceSupported ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />} {voiceLabel}
              </button>
            )}
            {isReps && (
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
            )}
          </div>
          {isReps && !cameraLabel && voiceMessage && (
            <p aria-live="polite" className="text-center text-[9px] leading-tight text-muted-foreground">{voiceMessage}</p>
          )}
        </>
      )}

      {/* One row: minus, the only action that matters right now, plus. */}
      <div className="flex items-stretch justify-center gap-2">
        {!isTransition && (
          <button
            type="button"
            onClick={isRest ? () => { void hapticImpactLight(); onRestAdjust(-15); } : () => { void hapticImpactLight(); onAdjust(isReps ? -1 : -5); }}
            aria-label={minusLabel}
            title={minusLabel}
            className="icon-button flex h-[var(--player-control)] w-[var(--player-button-width)] shrink-0 items-center justify-center rounded-2xl active:scale-95"
          >
            <Minus className="h-5 w-5" />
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
            onClick={isRest ? () => { void hapticImpactLight(); onRestAdjust(15); } : () => { void hapticImpactLight(); onAdjust(isReps ? 1 : 5); }}
            aria-label={plusLabel}
            title={plusLabel}
            className="flex h-[var(--player-control)] w-[var(--player-button-width)] shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary text-primary-foreground shadow-sm transition-all active:scale-95"
          >
            <Plus className="h-5 w-5" />
          </button>
        )}
      </div>

      {poseEnabled && cameraLabel && (
        <PoseRepCounter
          active={poseEnabled && !paused}
          movement={movement}
          onRep={onCameraReps}
          onClose={onPoseToggle}
        />
      )}
    </div>
  )
}
