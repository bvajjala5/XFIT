import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CELEBRATE_EVENT,
  celebrate,
  celebrateBadge,
  celebrateGoal,
  celebrateMilestone,
  celebratePR,
} from './celebrations.js'

class FakeCustomEvent {
  constructor(type, init = {}) {
    this.type = type
    this.detail = init.detail
  }
}

function withFakeWindow(run) {
  const previous = { window: globalThis.window, CustomEvent: globalThis.CustomEvent }
  const events = []
  globalThis.CustomEvent = FakeCustomEvent
  globalThis.window = {
    dispatchEvent: (event) => { events.push(event); return true },
  }
  try {
    run(events)
  } finally {
    if (previous.window === undefined) delete globalThis.window
    else globalThis.window = previous.window
    if (previous.CustomEvent === undefined) delete globalThis.CustomEvent
    else globalThis.CustomEvent = previous.CustomEvent
  }
}

test('celebrate ignores payloads without a title', () => {
  withFakeWindow((events) => {
    assert.equal(celebrate(), null)
    assert.equal(celebrate({ subtitle: 'no title' }), null)
    assert.equal(events.length, 0)
  })
})

test('celebrate dispatches a unique queueable payload', () => {
  withFakeWindow((events) => {
    const first = celebrate({ kind: 'pr', title: 'New PR' })
    const second = celebrate({ title: 'Second win' })
    assert.equal(events.length, 2)
    assert.equal(events[0].type, CELEBRATE_EVENT)
    assert.equal(events[0].detail, first)
    assert.equal(first.kind, 'pr')
    assert.equal(second.kind, 'achievement')
    assert.notEqual(first.id, second.id)
  })
})

test('badge, goal, PR and milestone helpers fill celebratory copy', () => {
  withFakeWindow((events) => {
    celebrateBadge({ id: 'first_workout', label: 'First Step', desc: 'Complete your first workout', icon: 'Dumbbell' })
    celebrateGoal('Log your first meal')
    celebratePR({ exercise: 'Bench press', value: 80, unit: 'kg', notes: 'Clean reps' })
    celebrateMilestone({ title: 'Workout complete!', subtitle: 'Upper body', kind: 'workout', icon: 'Trophy' })

    assert.equal(events.length, 4)
    assert.equal(events[0].detail.kind, 'badge')
    assert.equal(events[0].detail.badgeId, 'first_workout')
    assert.equal(events[0].detail.icon, 'Dumbbell')
    assert.match(events[0].detail.title, /Badge unlocked/)

    assert.equal(events[1].detail.kind, 'goal')
    assert.equal(events[1].detail.subtitle, 'Log your first meal')
    assert.equal(events[1].detail.icon, 'Target')

    assert.equal(events[2].detail.kind, 'pr')
    assert.match(events[2].detail.subtitle, /Bench press · 80 kg/)
    assert.equal(events[2].detail.description, 'Clean reps')

    assert.equal(events[3].detail.kind, 'workout')
    assert.equal(events[3].detail.icon, 'Trophy')
  })
})

test('helpers return null when required identifying data is missing', () => {
  withFakeWindow(() => {
    assert.equal(celebrateBadge(null), null)
    assert.equal(celebratePR({}), null)
  })
})
