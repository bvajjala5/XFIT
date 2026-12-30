import { useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, Eye, EyeOff, RotateCcw, ScanFace, Sparkles, Vibrate, Volume2, VolumeX, X } from 'lucide-react';
import HapticSetting from '@/components/shared/HapticSetting';
import useFocusTrap from '@/hooks/useFocusTrap';

function SettingRow({ icon: Icon, title, detail, onClick, pressed, disabled = false, trailing }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      disabled={disabled}
      className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${disabled ? 'cursor-not-allowed opacity-60' : 'hover:bg-secondary/60'}`}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary/60 text-accent-ink">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{title}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{detail}</span>
      </span>
      {trailing}
    </button>
  );
}

function StatePill({ active }) {
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${active ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'}`}>
      {active ? 'On' : 'Off'}
    </span>
  );
}

/** Compact gear menu for the guided player. Every top-bar control lives here. */
export default function PlayerSettingsMenu({
  open,
  onClose,
  onFormCheck,
  showMedia,
  onToggleMedia,
  feedbackEnabled,
  onToggleFeedback,
  voiceEnabled,
  onToggleVoice,
  tempoEnabled,
  onToggleTempo,
  tempoIntervalSeconds = 0,
  onRestart,
}) {
  const contentRef = useRef(null);
  useFocusTrap(contentRef, open, onClose);

  return (
    <AnimatePresence>
      {open && [
        <motion.div
            key="player-settings-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40"
            onClick={onClose}
            aria-hidden="true"
          />,
          <motion.div
            key="player-settings-menu"
            ref={contentRef}
            role="dialog"
            aria-modal="true"
            aria-label="Workout settings"
            tabIndex={-1}
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="glass-strong absolute right-[max(1rem,env(safe-area-inset-right))] top-[calc(100%+6px)] z-50 max-h-[calc(100dvh-5rem-var(--safe-top)-env(safe-area-inset-bottom))] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain rounded-2xl p-2 shadow-2xl focus:outline-none"
          >
            <div className="flex items-center justify-between px-2.5 pb-1.5 pt-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Workout settings</p>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close workout settings"
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <SettingRow
              icon={ScanFace}
              title="Check form"
              detail="Open the camera review"
              onClick={() => { onClose(); onFormCheck(); }}
              trailing={<ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
            />
            <SettingRow
              icon={showMedia ? Eye : EyeOff}
              title="Exercise demo"
              detail={showMedia ? 'Exercise demo visible' : 'Exercise demo hidden'}
              onClick={onToggleMedia}
              pressed={showMedia}
              trailing={<StatePill active={showMedia} />}
            />
            <SettingRow
              icon={Sparkles}
              title="AI feedback"
              detail="Coaching tips above the exercise"
              onClick={onToggleFeedback}
              pressed={feedbackEnabled}
              trailing={<StatePill active={feedbackEnabled} />}
            />
            <SettingRow
              icon={voiceEnabled ? Volume2 : VolumeX}
              title="Voice cues"
              detail={voiceEnabled ? 'US English coach is speaking' : 'Coach is muted'}
              onClick={onToggleVoice}
              pressed={voiceEnabled}
              trailing={<StatePill active={voiceEnabled} />}
            />
            <HapticSetting />
            <SettingRow
              icon={Vibrate}
              title="Tempo cues"
              detail={tempoIntervalSeconds > 0
                ? (tempoEnabled ? `Tempo beep every ${tempoIntervalSeconds}s` : `Off (interval: ${tempoIntervalSeconds}s)`)
                : 'Not available for this exercise'}
              onClick={onToggleTempo}
              pressed={tempoEnabled}
              disabled={tempoIntervalSeconds <= 0}
              trailing={<StatePill active={tempoEnabled} />}
            />

            <div className="my-1.5 border-t border-border/60" />
            <SettingRow
              icon={RotateCcw}
              title="Restart workout"
              detail="Start again from the first set"
              onClick={onRestart}
              trailing={<ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
            />
          </motion.div>,
      ]}
    </AnimatePresence>
  );
}
