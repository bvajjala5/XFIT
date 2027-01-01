import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EQUIPMENT_OPTIONS } from './equipment.js';
import { REQUIREMENT_ONLY_EQUIPMENT } from './workoutPersonalization.js';
import { VITAL_DEMO_QUALITY, VITAL_DEMOS, vitalDemoForExercise } from './vitalDemos.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const validEquipment = new Set([
  ...EQUIPMENT_OPTIONS.map((o) => o.id),
  ...REQUIREMENT_ONLY_EQUIPMENT,
]);

test('480p demo pack exposes all exercises with local files', () => {
  assert.equal(VITAL_DEMO_QUALITY, '480');
  assert.equal(VITAL_DEMOS.length, 804);
  assert.equal(new Set(VITAL_DEMOS.map((e) => e.id)).size, 804);
  assert.equal(new Set(VITAL_DEMOS.map((e) => e.slug)).size, VITAL_DEMOS.length);
  for (const entry of VITAL_DEMOS) {
    assert.equal(entry.video, `/vital-demos/480/${entry.id}.mp4`);
    assert.equal(entry.loop, 'forward');
    assert.ok(fs.existsSync(path.join(root, 'public', entry.video)), `missing ${entry.video}`);
    assert.ok(fs.existsSync(path.join(root, 'public', entry.poster)), `missing ${entry.poster}`);
    for (const id of entry.equipmentIds) {
      assert.ok(validEquipment.has(id), `${entry.name} tags unknown equipment ${id}`);
    }
  }
});

test('Vital demo lookup matches names, slugs and punctuation variants', () => {
  assert.equal(vitalDemoForExercise('Lever Lying Leg Curl')?.id, '0028');
  assert.equal(vitalDemoForExercise('barbell clean grip front squat')?.id, '0213');
  assert.equal(vitalDemoForExercise('close grip push up on knees')?.id, '0194');
  assert.equal(vitalDemoForExercise('triceps-dip')?.id, '0262');
  // A plain self-shot name that is not in the Vital pack.
  assert.equal(vitalDemoForExercise('Scapular Push-Up'), null);
});

test('common AI and legacy exercise names resolve to packaged demos', () => {
  const cases = {
    'Barbell Romanian Deadlift (RDL)': 'Barbell Romanian Deadlift',
    'RDL': 'Dumbbell Romanian Deadlift',
    'Reverse Flyes': 'Double Machine Reverse Fly',
    'Plank': 'Forearm Plank Hold',
    'Dead Bug': 'Dead Bug',
    'Hollow Body Hold': 'Hollow Body Hold',
    'Mountain Climbers': 'Mountain Climber',
    'Bicycle Crunches': 'Bicycle Crunch',
    'Glute Bridges': 'Glute Bridge',
    'Bicep Curls': 'Barbell Bicep Curl',
    'Walking Lunges': 'Bodyweight Forward Lunge',
    'Bulgarian Split Squats': 'Dumbbell Bulgarian Split Squat',
    'High Knees': 'High Knees',
    'Jumping Jacks': 'Jumping Jacks',
    'Burpees': 'Half Burpee',
    'Wall Sit': 'Wall Sit Hold',
    'Step Ups': 'Bodyweight Forward Lunge',
    'V-Ups': 'Butterfly Sit-Up',
    'Warm-Up': 'Standing March With Overhead Reach',
    'Arm Circles': 'Standing Chest Opener Stretch',
    'Cat-Cow': 'Quadruped Cat Stretch',
    'Leg Swings': 'Bodyweight Forward Lunge',
    'March': 'Standing High Knee March',
    'Jog': 'Treadmill Running',
    'Box Jumps': 'Jump Squat',
    'Decline Push Ups': 'Push-Up',
    'Jump Squats': 'Jump Squat',
  };
  for (const [query, expected] of Object.entries(cases)) {
    assert.equal(vitalDemoForExercise(query)?.name, expected, `${query} should resolve to ${expected}`);
  }
  // Non-packaged names stay unmatched instead of fuzzy-matching a random demo.
  assert.equal(vitalDemoForExercise('Scapular Push-Up'), null);
});

test('Vital gym circuit workout uses Vital exercises that resolve to demos', () => {
  const source = fs.readFileSync(path.join(root, 'src/lib/seedWorkouts.js'), 'utf8');
  const start = source.indexOf('id:"vital-gym-circuit"');
  assert.ok(start > 0, 'vital-gym-circuit workout missing');
  const end = source.indexOf('\n];', start);
  const workout = source.slice(start, end === -1 ? undefined : end);
  const names = [...workout.matchAll(/name:"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(names.length >= 6);
  for (const name of names) {
    assert.ok(vitalDemoForExercise(name), `workout exercise missing demo: ${name}`);
  }
});
