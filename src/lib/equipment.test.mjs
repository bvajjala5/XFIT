import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EQUIPMENT_OPTIONS,
  equipmentLabel,
  normalizeEquipmentIds,
} from './equipment.js';
import {
  EXERCISE_VIDEOS,
  videoEntryForExercise,
} from './exerciseVideos.js';

test('equipment taxonomy is the 10-item garage set with unique ids', () => {
  assert.equal(EQUIPMENT_OPTIONS.length, 10);
  assert.equal(new Set(EQUIPMENT_OPTIONS.map((o) => o.id)).size, 10);
  assert.deepEqual(
    EQUIPMENT_OPTIONS.map((o) => o.id),
    ['none', 'power_rack', 'pull_up_bar', 'dip_bars', 'cable_pulley', 'barbell', 'bench', 'dumbbells', 'plyo_box', 'medicine_ball'],
  );
});

test('legacy stored ids normalize onto the new taxonomy', () => {
  assert.deepEqual(normalizeEquipmentIds(['pullup_bar']), ['pull_up_bar']);
  assert.deepEqual(normalizeEquipmentIds(['kettlebell', 'dumbbells']), ['dumbbells']);
  assert.deepEqual(normalizeEquipmentIds(['bands', 'mat']), []);
  assert.deepEqual(normalizeEquipmentIds(['none', 'barbell', 'barbell']), ['none', 'barbell']);
  assert.deepEqual(normalizeEquipmentIds(null), []);
});

test('labels cover canonical and legacy ids', () => {
  assert.equal(equipmentLabel('power_rack'), 'Power Rack / Squat Rack');
  assert.equal(equipmentLabel('pullup_bar'), 'Pull-Up Bar');
  assert.equal(equipmentLabel('kettlebell'), 'Kettlebell');
});

test('exercise video registry covers 50 unique exercises', () => {
  assert.equal(EXERCISE_VIDEOS.length, 50);
  assert.equal(new Set(EXERCISE_VIDEOS.map((e) => e.slug)).size, 50);
  for (const entry of EXERCISE_VIDEOS) {
    if (entry.equipment.length === 0) {
      assert.match(entry.file || '', /\.webp(\?.*)?$/, `${entry.slug} should have a recorded demo`);
    } else {
      assert.equal(entry.file, null, `${entry.slug} unrecorded until its batch is filmed`);
    }
    for (const id of entry.equipment) {
      assert.ok(
        EQUIPMENT_OPTIONS.some((o) => o.id === id),
        `${entry.slug} tags unknown equipment ${id}`,
      );
    }
  }
});

test('loop modes: ballistic forward, others pingpong; scapular is wide', () => {
  assert.equal(videoEntryForExercise('Burpee')?.loop, 'forward');
  assert.equal(videoEntryForExercise('Jump Squat')?.loop, 'forward');
  assert.equal(videoEntryForExercise('Walking Lunge')?.loop, 'forward');
  assert.equal(videoEntryForExercise('Standard Push-Up')?.loop, 'forward');
  assert.equal(videoEntryForExercise('Scapular Push-Up')?.wide, true);
});

test('unilateral entries carry other-side takes', () => {
  assert.match(videoEntryForExercise('Side Plank')?.fileAlt || '', /side-plank-b\.webp(\?.*)?$/);
  assert.match(videoEntryForExercise('Single-Leg Glute Bridge')?.fileAlt || '', /single-leg-glute-bridge-b\.webp(\?.*)?$/);
  assert.equal(videoEntryForExercise('Burpee')?.fileAlt, null);
});

test('lookup resolves names, slugs, and parenthetical variants', () => {
  assert.equal(videoEntryForExercise('Standard Push-Up')?.slug, 'standard-push-up');
  assert.equal(videoEntryForExercise('standard-push-up')?.slug, 'standard-push-up');
  assert.equal(videoEntryForExercise('Barbell Romanian Deadlift (RDL)')?.slug, 'barbell-romanian-deadlift');
  assert.equal(videoEntryForExercise('Chest/Tricep Dip')?.slug, 'chest-dip');
  assert.equal(videoEntryForExercise('Pseudo Planche Push-Up')?.slug, 'pseudo-planche-push-up');
  assert.equal(videoEntryForExercise('Decline Push-Up'), null);
  assert.equal(videoEntryForExercise('Barbell Bench Press')?.slug, 'barbell-bench-press');
  assert.equal(videoEntryForExercise('Dumbbell Incline Press')?.slug, 'dumbbell-incline-press');
  assert.equal(videoEntryForExercise('Barbell Floor Press'), null);
  assert.ok(videoEntryForExercise('Barbell Hip Thrust')?.equipment.includes('bench'));
  assert.ok(!videoEntryForExercise('Dumbbell Bulgarian Split Squat')?.equipment.includes('plyo_box'));
  assert.equal(videoEntryForExercise('Nonexistent Move'), null);
});
