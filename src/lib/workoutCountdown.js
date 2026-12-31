/**
 * Pure state helpers for the 3-2-1 start countdown in WorkoutPlayer.
 *
 * The player renders the countdown as a single full-screen layer above every
 * branch (loading, not found, preparing, complete, active) so another screen
 * can never paint for a frame while 3 -> 2 -> 1 counts. Keeping the decision
 * here makes the edge cases (fresh vs resumed, StrictMode double init, ticks)
 * testable without a browser.
 */

export const START_COUNTDOWN_FROM = 3
export const COUNTDOWN_OVERLAY_KIND = 'start-countdown'

function toTick(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  const tick = Math.trunc(n)
  return tick >= 1 ? tick : null
}

/**
 * Countdown state for a session that is being initialised (or restarted).
 * A fresh session counts 3-2-1; a resumed one skips the countdown entirely.
 *
 * @param {{ resuming?: boolean }} [options]
 * @returns {{ isStarting: boolean, countdownValue: number|null }}
 */
export function initialCountdown({ resuming = false } = {}) {
  return resuming
    ? { isStarting: false, countdownValue: null }
    : { isStarting: true, countdownValue: START_COUNTDOWN_FROM }
}

/**
 * Render-phase session bootstrap decision. The player only calls this when the
 * session key changes, and the result depends purely on its inputs, so React
 * StrictMode's double render returns the exact same countdown state both times:
 * the countdown is neither restarted (decremented/reset mid-count) nor skipped.
 *
 * @param {{
 *   sessionKey?: string|null,
 *   nextSessionKey?: string|null,
 *   resuming?: boolean,
 *   isStarting?: boolean,
 *   countdownValue?: number|null,
 * }} [options]
 * @returns {{ changed: boolean, isStarting: boolean, countdownValue: number|null }}
 */
export function bootstrapCountdown({
  sessionKey = null,
  nextSessionKey = null,
  resuming = false,
  isStarting = false,
  countdownValue = null,
} = {}) {
  if (!nextSessionKey || nextSessionKey === sessionKey) {
    return { changed: false, isStarting, countdownValue }
  }
  return { changed: true, ...initialCountdown({ resuming }) }
}

/**
 * One one-second tick of the countdown. Returns the next state; `done` is true
 * on the tick that ends the countdown (after 1) or when nothing is counting.
 *
 * @param {number|null|undefined} countdownValue
 * @returns {{ isStarting: boolean, countdownValue: number|null, done: boolean }}
 */
export function advanceCountdown(countdownValue) {
  const tick = toTick(countdownValue)
  if (tick === null) return { isStarting: false, countdownValue: null, done: true }
  if (tick > 1) return { isStarting: true, countdownValue: tick - 1, done: false }
  return { isStarting: false, countdownValue: null, done: true }
}

/**
 * Single source of truth for the countdown layer rendered by WorkoutPlayer.
 *
 * - fresh session: `showOverlay` is true with `tick` 3, 2, then 1
 * - resumed session: never shown, even if `isStarting` were left set
 * - the overlay kind is constant for every tick, so the layer stays mounted
 *   (no flicker / remount) while the number changes
 *
 * @param {{
 *   hasSession?: boolean,
 *   resumed?: boolean,
 *   isStarting?: boolean,
 *   countdownValue?: number|null,
 *   phase?: string,
 * }} [options]
 * @returns {{ showOverlay: boolean, overlayKind: string|null, tick: number|null, phase: string }}
 */
export function resolveCountdown({
  hasSession = false,
  resumed = false,
  isStarting = false,
  countdownValue = null,
  phase = 'work',
} = {}) {
  const tick = toTick(countdownValue)
  const showOverlay = Boolean(hasSession && !resumed && isStarting && tick !== null && phase === 'work')
  return {
    showOverlay,
    overlayKind: showOverlay ? COUNTDOWN_OVERLAY_KIND : null,
    tick: showOverlay ? tick : null,
    phase,
  }
}
