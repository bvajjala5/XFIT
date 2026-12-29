import { useState } from 'react'
import { Vibrate } from 'lucide-react'
import { hapticsEnabled, setHapticsEnabled, supportsHaptics } from '@/lib/haptics'

export default function HapticSetting() {
  const supported = supportsHaptics()
  const [enabled, setEnabled] = useState(hapticsEnabled)
  const active = supported && enabled
  return (
    <button
      type="button" role="switch" aria-checked={active} aria-label="Haptic feedback"
      disabled={!supported} data-haptic="off"
      onClick={() => {
        setHapticsEnabled(!enabled)
        setEnabled(!enabled)
      }}
      className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left enabled:hover:bg-secondary/50 focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-secondary/60 text-accent-ink">
        <Vibrate className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">Haptic feedback</span>
        <span className="block text-xs text-muted-foreground">
          {supported ? 'Taps, timers and achievements on this device.' : 'Vibration is unavailable in this browser.'}
        </span>
      </span>
      <span aria-hidden="true" className={`flex h-6 w-11 shrink-0 items-center rounded-full p-1 ${active ? 'bg-primary' : 'bg-muted-foreground/40'}`}>
        <span className={`h-4 w-4 rounded-full shadow-sm motion-safe:transition-transform ${active ? 'translate-x-5 bg-primary-foreground' : 'bg-background'}`} />
      </span>
    </button>
  )
}
