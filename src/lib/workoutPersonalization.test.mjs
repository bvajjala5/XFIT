import test from 'node:test';
import assert from 'node:assert/strict';
import { VITAL_DEMOS, vitalDemoForExercise } from './vitalDemos.js';
import { TEMPLATES } from '../data/splits.js';
import {
  allowedVitalDemos,
  applyProfileToExercises,
  classifyWorkouts,
  equipmentCardNote,
  equipmentProfile,
  equipmentWarningText,
  exerciseEquipmentStatus,
  firstAllowedVitalDemo,
  personalizationContextLines,
  personalizePlanDays,
  personalizeWorkout,
  profileEquipmentKey,
  workoutEquipmentLabel,
  workoutEquipmentStatus,
  workoutRequirementIds,
} from './workoutPersonalization.js';
import {
  buildTemplateForProfile,
  buildTemplatesForProfile,
  templateDocId,
} from './planPersonalization.js';

const NONE = { equipment_access: ['none'] };
const DUMBBELLS = { equipment_access: ['dumbbells'] };
const BARBELL_ONLY = { equipment_access: ['barbell'] };
const FULL_GYM = { equipment_access: ['barbell', 'bench', 'dumbbells', 'pull_up_bar'] };

test('equipment profile distinguishes unanswered vs bodyweight-only', () => {
  const unknown = equipmentProfile({});
  assert.equal(unknown.known, false);
  assert.equal(unknown.bodyweightOnly, false);
  assert.equal(profileEquipmentKey({}), 'any');

  const none = equipmentProfile(NONE);
  assert.equal(none.known, true);
  assert.equal(none.bodyweightOnly, true);
  assert.equal(profileEquipmentKey(NONE), 'bw');
  assert.equal(profileEquipmentKey(DUMBBELLS), 'dumbbells');
  assert.equal(profileEquipmentKey({ equipment_access: ['bench', 'dumbbells'] }), 'bench-dumbbells');
});

test('exercise requirements come from the matched packaged demo metadata', () => {
  assert.deepEqual(exerciseEquipmentStatus('Push-Up', NONE).missingIds, []);
  assert.deepEqual(exerciseEquipmentStatus('Dumbbell Biceps Curl', NONE).missingIds, ['dumbbells']);
  assert.deepEqual(exerciseEquipmentStatus('Dumbbell Incline Bench Press', DUMBBELLS).missingIds, ['bench']);
  assert.deepEqual(exerciseEquipmentStatus('Dumbbell Incline Bench Press', { equipment_access: ['dumbbells', 'bench'] }).missingIds, []);

  // An alias resolves to the packaged demo; stale legacy equipment text on it
  // must not re-add gear the demo does not need.
  const rdl = exerciseEquipmentStatus({ name: 'RDL' }, DUMBBELLS);
  assert.equal(rdl.compatible, true);
  assert.deepEqual(rdl.missingIds, []);

  // Unknown custom exercise names still honor explicit equipment text.
  const custom = exerciseEquipmentStatus({ name: 'Custom Sled Push', equipment: 'Sled machine' }, NONE);
  assert.equal(custom.compatible, false);
  assert.ok(custom.missingIds.length > 0);
});

test('workout requirements ignore stale tags once exercises exist', () => {
  const reported = {
    title: 'Full Body',
    equipment: 'Dumbbells, barbell, bodyweight',
    exercises: [
      { name: 'Push-Up', sets: 3, reps: 12 },
      { name: 'Supported Deep Squat', sets: 3, reps: 12 },
    ],
  };
  assert.deepEqual(workoutRequirementIds(reported), []);
  assert.equal(workoutEquipmentLabel(reported), 'Bodyweight');
  const status = workoutEquipmentStatus(reported, NONE);
  assert.equal(status.compatible, true);
  assert.deepEqual(status.missingLabels, []);

  // A legacy workout with no exercise list falls back to its equipment tag.
  const legacy = { title: 'Old Dumbbell Session', equipment: 'Dumbbells' };
  assert.deepEqual(workoutRequirementIds(legacy), ['dumbbells']);
  assert.equal(workoutEquipmentStatus(legacy, NONE).compatible, false);
});

test('classifyWorkouts separates doable sessions and aggregates missing gear', () => {
  const list = [
    { id: 'bw', title: 'Bodyweight', exercises: [{ name: 'Push-Up' }] },
    { id: 'db', title: 'DB', exercises: [{ name: 'Dumbbell Biceps Curl' }] },
    { id: 'bench', title: 'Bench', exercises: [{ name: 'Dumbbell Incline Bench Press' }] },
  ];
  const groups = classifyWorkouts(list, NONE);
  assert.deepEqual(groups.compatible.map((entry) => entry.workout.id), ['bw']);
  assert.deepEqual(groups.incompatible.map((entry) => entry.workout.id), ['db', 'bench']);
  assert.deepEqual(groups.missingLabels, ['Dumbbells', 'Bench']);
  assert.match(groups.warning, /These workouts include equipment you might not have:/);
  assert.match(groups.warning, /Dumbbells/);
  assert.equal(equipmentWarningText([]), '');
  assert.equal(equipmentCardNote([]), '');
  assert.match(equipmentCardNote(['Dumbbells']), /^Includes equipment you might not have: Dumbbells/);
});

test('allowed demos and first default respect equipment answers', () => {
  assert.equal(allowedVitalDemos({}).length, VITAL_DEMOS.length);
  const bw = allowedVitalDemos(NONE);
  assert.ok(bw.length > 20);
  assert.ok(bw.every((demo) => demo.equipmentIds.length === 0));
  const db = allowedVitalDemos(DUMBBELLS);
  assert.ok(db.length > bw.length);
  assert.ok(db.every((demo) => demo.equipmentIds.every((id) => id === 'dumbbells')));
  assert.ok(db.some((demo) => /biceps curl/i.test(demo.name)));
  assert.ok(!db.some((demo) => demo.name === 'Barbell Bench Press'));
  assert.equal(firstAllowedVitalDemo(NONE).equipmentIds.length, 0);
  assert.ok(firstAllowedVitalDemo(DUMBBELLS).equipmentIds.every((id) => id === 'dumbbells'));
});

test('personalization context lines are explicit about bodyweight-only', () => {
  const bw = personalizationContextLines(NONE).join('\n');
  assert.match(bw, /bodyweight only/i);
  assert.match(bw, /never include dumbbells/i);
  const unknown = personalizationContextLines({}).join('\n');
  assert.match(unknown, /not specified/i);

  const rich = personalizationContextLines({
    ...DUMBBELLS,
    fitness_goal: 'build_muscle',
    experience_level: 'intermediate',
    preferred_types: ['strength', 'mobility'],
    session_minutes: 45,
    training_days: 4,
  }).join('\n');
  assert.match(rich, /Equipment available: Dumbbells/);
  assert.match(rich, /Fitness goal: build muscle/);
  assert.match(rich, /Experience level: intermediate/);
  assert.match(rich, /Preferred training: strength, mobility/);
  assert.match(rich, /Preferred session length: 45 minutes/);
  assert.match(rich, /Trains 4 days per week/);
});

test('applyProfileToExercises swaps unowned gear, canonicalizes names, and notices', () => {
  const input = [
    { name: 'Dumbbell Incline Bench Press', sets: 3, reps: '10' },
    { name: 'Push-Up', sets: 3, reps: '12' },
    { name: 'Barbell Romanian Deadlift (RDL)', sets: 3, reps: '10', equipment: 'Barbell' },
  ];
  const bwResult = applyProfileToExercises(input, NONE);
  assert.ok(bwResult.changes.every((change) => change.reason === 'equipment'));
  assert.match(bwResult.notice, /Swapped Dumbbell Incline Bench Press for Push-Up/);
  assert.match(bwResult.notice, /to match your equipment/);
  assert.ok(bwResult.exercises.length >= 1);
  for (const exercise of bwResult.exercises) {
    assert.equal(exerciseRequipmentAllowed(exercise.name), true, `${exercise.name} should be bodyweight-only`);
    assert.equal('equipment' in exercise, false);
  }
  // Input is not mutated.
  assert.equal(input[0].name, 'Dumbbell Incline Bench Press');

  const dbResult = applyProfileToExercises(input, DUMBBELLS);
  assert.deepEqual(
    dbResult.exercises.map((exercise) => exercise.name),
    ['Push-Up', 'Dumbbell Romanian Deadlift'],
  );
  assert.equal(dbResult.changes.length, 2);
  assert.ok(dbResult.changes.every((change) => change.reason === 'equipment'));
  assert.equal('equipment' in dbResult.exercises[1], false);

  // Unknown profile canonicalizes names without equipment swaps.
  const unknown = applyProfileToExercises([
    { name: 'RDL' },
    { name: 'Push Ups' },
    { name: 'Bicep Curls' },
  ], {});
  assert.deepEqual(unknown.exercises.map((exercise) => exercise.name), [
    'Dumbbell Romanian Deadlift',
    'Push-Up',
    'Barbell Bicep Curl',
  ]);
  assert.equal(unknown.changes.length, 0);
  assert.equal(unknown.notice, '');
});

function exerciseRequipmentAllowed(name) {
  return vitalDemoForExercise(name)?.equipmentIds.length === 0;
}

test('personalizeWorkout and personalizePlanDays adapt AI payloads safely', () => {
  const workout = {
    name: 'AI Full Body',
    estimated_duration: 25,
    exercises: [
      { id: 'ex-1', name: 'Dumbbell Goblet Squat', sets: 3, reps: '12' },
      { id: 'ex-2', name: 'Barbell Romanian Deadlift (RDL)', sets: 3, reps: '10' },
      { id: 'ex-3', name: 'Unknown Made-Up Move', sets: 2, reps: '10' },
    ],
  };
  const result = personalizeWorkout(workout, NONE);
  assert.equal(result.workout.name, 'AI Full Body');
  assert.equal(result.workout.estimated_duration, 7);
  assert.equal(result.workout.exercises[0].id, 'ex-1');
  assert.ok(result.workout.exercises.length > 0);
  assert.ok(result.workout.exercises.every((exercise) => exerciseRequipmentAllowed(exercise.name)));
  assert.ok(result.changes.some((change) => change.from === 'Dumbbell Goblet Squat' && change.reason === 'equipment'));
  assert.ok(result.notice.length > 0);

  const plan = personalizePlanDays([
    { dayKey: 'monday', dayLabel: 'Monday', isRest: false, title: 'Push', exercises: [{ name: 'Dumbbell Incline Bench Press' }] },
    { dayKey: 'tuesday', dayLabel: 'Tuesday', isRest: true, title: 'Rest', exercises: [] },
  ], NONE);
  assert.equal(plan.days[0].isRest, false);
  assert.equal(plan.days[0].minutes, 1);
  assert.ok(plan.days[0].exercises.every((exercise) => exerciseRequipmentAllowed(exercise.name)));
  assert.equal(plan.days[1].isRest, true);
  assert.match(plan.notice, /Swapped Dumbbell Incline Bench Press/);
});

test('split templates use packaged names and adapt to every profile', () => {
  const profiles = [{}, NONE, DUMBBELLS, BARBELL_ONLY, FULL_GYM];
  for (const profile of profiles) {
    const templates = buildTemplatesForProfile(profile);
    for (const key of Object.keys(TEMPLATES)) {
      const template = templates[key];
      assert.ok(template.exercises.length >= 3, `${key} should keep exercises`);
      assert.equal(template.status.compatible, true, `${key} should be compatible for ${JSON.stringify(profile.equipment_access)}`);
      assert.deepEqual(template.status.missingLabels, []);
      for (const exercise of template.exercises) {
        assert.ok(vitalDemoForExercise(exercise.name), `${key} missing demo for ${exercise.name}`);
      }
      if (!profile.equipment_access) {
        assert.equal(template.changes.length, 0, `${key} base template should use packaged names`);
        assert.equal(template.removed.length, 0);
      }
    }
  }
  const bwPush = buildTemplateForProfile('push', NONE);
  assert.match(bwPush.notice, /to match your equipment/);
  assert.ok(bwPush.exercises.every((exercise) => exerciseRequipmentAllowed(exercise.name)));
});

test('template doc ids are keyed by equipment answers so stale copies are not reused', () => {
  assert.equal(templateDocId('push', {}), 'split-push');
  assert.equal(templateDocId('push', NONE), 'split-push-bw');
  assert.equal(templateDocId('push', DUMBBELLS), 'split-push-dumbbells');
  assert.notEqual(templateDocId('push', NONE), templateDocId('push', DUMBBELLS));
  assert.notEqual(templateDocId('push', DUMBBELLS), templateDocId('push', FULL_GYM));
});
