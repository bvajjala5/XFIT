import test from 'node:test'
import assert from 'node:assert/strict'
import {
  START_COUNTDOWN_FROM,
  COUNTDOWN_OVERLAY_KIND,
  initialCountdown,
  bootstrapCountdown,
  advanceCountdown,
  resolveCountdown,
} from './workoutCountdown.js'

test('fresh session starts the full-screen countdown at 3', () => {
  const boot = bootstrapCountdown({ sessionKey: null, nextSessionKey: 'uid:workout', resuming: false })
  assert.deepEqual(boot, { changed: true, isStarting: true, countdownValue: START_COUNTDOWN_FROM })
  assert.equal(START_COUNTDOWN_FROM, 3)

  const view = resolveCountdown({
    hasSession: true,
    resumed: false,
    isStarting: boot.isStarting,
    countdownValue: boot.countdownValue,
    phase: 'work',
  })
  assert.equal(view.showOverlay, true)
  assert.equal(view.overlayKind, COUNTDOWN_OVERLAY_KIND)
  assert.equal(view.tick, 3)
  assert.equal(view.phase, 'work')

  // Restarting a workout also asks for the fresh countdown from 3.
  assert.deepEqual(initialCountdown({ resuming: false }), { isStarting: true, countdownValue: 3 })
})

test('resumed session never shows the countdown', () => {
  assert.deepEqual(initialCountdown({ resuming: true }), { isStarting: false, countdownValue: null })
  const boot = bootstrapCountdown({ sessionKey: null, nextSessionKey: 'uid:workout', resuming: true })
  assert.deepEqual(boot, { changed: true, isStarting: false, countdownValue: null })

  const fromBoot = resolveCountdown({
    hasSession: true,
    resumed: true,
    isStarting: boot.isStarting,
    countdownValue: boot.countdownValue,
    phase: 'work',
  })
  assert.equal(fromBoot.showOverlay, false)
  assert.equal(fromBoot.overlayKind, null)
  assert.equal(fromBoot.tick, null)

  // Even a stale isStarting/countdown pair must not flash the overlay for a
  // resumed session.
  const stale = resolveCountdown({ hasSession: true, resumed: true, isStarting: true, countdownValue: 3, phase: 'work' })
  assert.equal(stale.showOverlay, false)
  assert.equal(stale.overlayKind, null)
  assert.equal(stale.tick, null)

  // A session that has not been created yet (loading/preparing) hides it too.
  assert.equal(resolveCountdown({ hasSession: false, resumed: false, isStarting: true, countdownValue: 3 }).showOverlay, false)
})

test('overlay stays mounted with the same kind while 3 -> 2 -> 1 counts', () => {
  let state = initialCountdown({ resuming: false })
  const seen = []
  for (let i = 0; i < 3; i += 1) {
    const view = resolveCountdown({
      hasSession: true,
      resumed: false,
      isStarting: state.isStarting,
      countdownValue: state.countdownValue,
      phase: 'work',
    })
    seen.push(view)
    state = advanceCountdown(state.countdownValue)
  }

  assert.deepEqual(seen.map((v) => v.tick), [3, 2, 1])
  assert.deepEqual(seen.map((v) => v.showOverlay), [true, true, true])
  // Same overlay kind on every tick: the layer is not unmounted or swapped
  // mid-count, so nothing else can paint over it for a frame.
  assert.deepEqual(seen.map((v) => v.overlayKind), [COUNTDOWN_OVERLAY_KIND, COUNTDOWN_OVERLAY_KIND, COUNTDOWN_OVERLAY_KIND])

  // After the 1 the countdown ends and the overlay is removed.
  assert.deepEqual(state, { isStarting: false, countdownValue: null, done: true })
  const after = resolveCountdown({ hasSession: true, resumed: false, isStarting: state.isStarting, countdownValue: state.countdownValue, phase: 'work' })
  assert.equal(after.showOverlay, false)
  assert.equal(after.tick, null)
})

test('tick never leaves isStarting set without a countdown value', () => {
  const steps = [3, 2, 1].map((value) => advanceCountdown(value))
  assert.deepEqual(steps, [
    { isStarting: true, countdownValue: 2, done: false },
    { isStarting: true, countdownValue: 1, done: false },
    { isStarting: false, countdownValue: null, done: true },
  ])
  for (const step of steps) {
    if (step.isStarting) assert.ok(step.countdownValue >= 1)
    else assert.equal(step.countdownValue, null)
  }
  assert.deepEqual(advanceCountdown(null), { isStarting: false, countdownValue: null, done: true })
  assert.deepEqual(advanceCountdown(0), { isStarting: false, countdownValue: null, done: true })
  assert.deepEqual(advanceCountdown('nope'), { isStarting: false, countdownValue: null, done: true })
})

test('StrictMode-style double initialization neither restarts nor skips the countdown', () => {
  // React StrictMode invokes the render body twice with the same state before
  // committing, so the bootstrap helper must return the same result both times.
  const input = { sessionKey: null, nextSessionKey: 'uid:workout', resuming: false }
  const first = bootstrapCountdown(input)
  const second = bootstrapCountdown(input)
  assert.deepEqual(first, { changed: true, isStarting: true, countdownValue: 3 })
  assert.deepEqual(second, first)
  assert.equal(second.countdownValue, 3) // not 2 (restarted) and not null (skipped)

  // The same is true for the overlay decision.
  const viewInput = { hasSession: true, resumed: false, isStarting: true, countdownValue: 3, phase: 'work' }
  assert.deepEqual(resolveCountdown(viewInput), resolveCountdown(viewInput))

  // Once the key is recorded, re-running the bootstrap (a later StrictMode
  // effect replay or an unrelated re-render) keeps the current tick instead of
  // resetting it to 3 or clearing it.
  const midCount = bootstrapCountdown({
    sessionKey: 'uid:workout',
    nextSessionKey: 'uid:workout',
    resuming: false,
    isStarting: true,
    countdownValue: 2,
  })
  assert.deepEqual(midCount, { changed: false, isStarting: true, countdownValue: 2 })
})

test('countdown is only shown for the work phase with a valid tick', () => {
  assert.equal(resolveCountdown({ hasSession: true, resumed: false, isStarting: true, countdownValue: 2, phase: 'rest' }).showOverlay, false)
  assert.equal(resolveCountdown({ hasSession: true, resumed: false, isStarting: true, countdownValue: 2, phase: 'transition' }).showOverlay, false)
  assert.equal(resolveCountdown({ hasSession: true, resumed: false, isStarting: false, countdownValue: 2, phase: 'work' }).showOverlay, false)
  assert.equal(resolveCountdown({ hasSession: true, resumed: false, isStarting: true, countdownValue: null, phase: 'work' }).showOverlay, false)
  assert.equal(resolveCountdown().showOverlay, false)
})
