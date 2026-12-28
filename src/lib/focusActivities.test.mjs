// Run: node --test src/lib/focusActivities.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVEMENTS } from './poseCounter.js';
import {
  eligibleFocusApps, eligibleFocusSelection, selectVisibleApps,
  FOCUS_ACTIVITIES,
  FOCUS_REP_OPTIONS,
  DEFAULT_FOCUS_ACTIVITY,
  getFocusActivity,
  normalizeFocusActivity,
  normalizeFocusReps,
} from './focusActivities.js';

test('every eligible activity has a unique key and a sensible default', () => {
  const keys = new Set();
  for (const activity of FOCUS_ACTIVITIES) {
    assert.ok(activity.key);
    assert.ok(activity.label);
    assert.ok(!keys.has(activity.key), `duplicate key ${activity.key}`);
    keys.add(activity.key);
    assert.ok(FOCUS_REP_OPTIONS.includes(activity.defaultReps), `${activity.key} default must be an option`);
  }
});

test('every eligible activity is one the camera can actually count', () => {
  for (const activity of FOCUS_ACTIVITIES) {
    assert.ok(MOVEMENTS[activity.poseMovement], `${activity.key} needs a real pose movement`);
  }
});

test('getFocusActivity returns the matching activity or null', () => {
  assert.equal(getFocusActivity('pushups')?.label, 'Push-ups');
  assert.equal(getFocusActivity('not-a-real-exercise'), null);
});

test('normalizeFocusActivity falls back instead of accepting free text', () => {
  assert.equal(normalizeFocusActivity('pushups'), 'pushups');
  assert.equal(normalizeFocusActivity('Push-ups'), DEFAULT_FOCUS_ACTIVITY.key);
  assert.equal(normalizeFocusActivity(''), DEFAULT_FOCUS_ACTIVITY.key);
  assert.equal(normalizeFocusActivity(undefined), DEFAULT_FOCUS_ACTIVITY.key);
});

test('normalizeFocusReps snaps to an offered rep count', () => {
  assert.equal(normalizeFocusReps(12), 10);
  assert.equal(normalizeFocusReps(13), 15);
  assert.equal(normalizeFocusReps(999), 50);
  assert.equal(normalizeFocusReps(-3, 'pushups'), 10);
  assert.equal(normalizeFocusReps('nope', 'squats'), 15);
});

test('saved app selection is intersected with the current picker before locking', () => {
  const apps = ['allowed', 'com.uttar.fitness', 'com.android.settings', 'com.android.dialer',
    'com.google.android.dialer', 'com.android.emergency', 'com.android.launcher3'].map(packageName => ({ packageName }))
  const saved = ['previous.launcher', 'old.app', 'allowed', ...apps.map(app => app.packageName)]
  assert.deepEqual(eligibleFocusApps(apps), [apps[0]])
  assert.deepEqual(eligibleFocusSelection(saved, apps), ['allowed'])
  assert.deepEqual(eligibleFocusSelection(saved, []), [])
})

test('bulk selection affects only visible apps and preserves hidden selections', () => {
  const visible = [{ packageName: 'a' }, { packageName: 'b' }]
  const selected = selectVisibleApps(['hidden', 'a'], visible, true)
  assert.deepEqual(selected, ['hidden', 'a', 'b'])
  assert.deepEqual(selectVisibleApps(selected, visible, false), ['hidden'])
  assert.deepEqual(selectVisibleApps(selected, [], false), selected)
})
