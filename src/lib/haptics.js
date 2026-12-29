import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

const key = 'xfit_haptics'
const signals = {
  tap: [9],
  set: [22],
  success: [14, 42, 20],
  finish: [25, 65, 38],
  achievement: [15, 40, 20, 55, 40],
  rest: [55, 75, 55],
}

let sessionPreference
let busyUntil = 0
let lastWasTap = false

export function hapticsEnabled() {
  if (sessionPreference !== undefined) return sessionPreference
  try { return localStorage.getItem(key) !== 'off' } catch { return true }
}

export function supportsHaptics() {
  return Capacitor.isNativePlatform() || typeof globalThis.navigator?.vibrate === 'function'
}

export function setHapticsEnabled(enabled) {
  try {
    localStorage.setItem(key, enabled ? 'on' : 'off')
    sessionPreference = undefined
  } catch { sessionPreference = enabled }
  busyUntil = 0
  if (enabled) haptic('success')
  else if (!Capacitor.isNativePlatform()) {
    try { globalThis.navigator?.vibrate?.(0) } catch { /* unavailable */ }
  }
}

// Keep the platform's own tactile effects in installed apps. On the website
// the browser controls intensity, so distinguish actions by rhythm instead.
export function haptic(kind = 'tap') {
  const signal = signals[kind]
  if (!signal || !supportsHaptics() || !hapticsEnabled() || globalThis.document?.hidden) return
  const now = performance.now()
  // A completion overrides a tap. Incidental clicks never cut a pattern short.
  if (now < busyUntil && (!lastWasTap || kind === 'tap')) return
  lastWasTap = kind === 'tap'
  busyUntil = now + Math.max(75, signal.reduce((a,b) => a+b, 0) + 45)
  try {
    if (!Capacitor.isNativePlatform()) {
      navigator.vibrate(signal)
      return
    }
    const effect = kind === 'success' || kind === 'finish' || kind === 'achievement'
      ? Haptics.notification({ type: NotificationType.Success })
      : Haptics.impact({ style: kind === 'rest' ? ImpactStyle.Heavy : kind === 'set' ? ImpactStyle.Medium : ImpactStyle.Light })
    void effect.catch(() => {})
  } catch { /* Feedback is optional. Never interrupt the action. */ }
}

export function hapticForControl(event) {
  if (!event.isTrusted || event.button !== 0 || !event.detail) return
  const control = event.target?.closest?.('button, a[href], [role="button"], [role="tab"], [role="switch"], input[type="checkbox"], input[type="radio"]')
  if (!control || control.closest(':disabled, [aria-disabled="true"], [inert], [data-haptic="off"]')) return
  haptic('tap')
}
