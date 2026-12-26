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
  assert.equal(VITAL_DEMOS.length, 300);
  assert.equal(new Set(VITAL_DEMOS.map((e) => e.id)).size, 300);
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
  assert.equal(vitalDemoForExercise('barbell clean grip front squat')?.id, '0085');
  assert.equal(vitalDemoForExercise('close grip push up on knees')?.id, '0194');
  assert.equal(vitalDemoForExercise('triceps-dip')?.id, '0262');
  // A plain self-shot name that is not in the Vital pack.
  assert.equal(vitalDemoForExercise('Scapular Push-Up'), null);
});

test('common AI and legacy exercise names resolve to packaged demos', () => {
  const cases = {
    'Barbell Romanian Deadlift (RDL)': 'Dumbbell Romanian Deadlift',
    'RDL': 'Dumbbell Romanian Deadlift',
    'Reverse Flyes': 'Dumbbell Rotating Reverse Fly',
    'Plank': 'Side Plank',
    'Dead Bug': 'Lying Knee Raise',
    'Hollow Body Hold': 'Lying Knee Raise',
    'Mountain Climbers': 'Prone Alternating Leg Raise',
    'Bicycle Crunches': 'Lying Bicycle Crunch',
    'Glute Bridges': 'Feet-Elevated Glute Bridge',
    'Bicep Curls': 'Dumbbell Biceps Curl',
    'Walking Lunges': 'Forward Lunge',
    'Bulgarian Split Squats': 'Dumbbell Single Leg Split Squat',
    'High Knees': 'Run',
    'Jumping Jacks': 'Half-Squat Jump',
    'Burpees': 'Half-Squat Jump',
    'Wall Sit': 'Supported Deep Squat',
    'Step Ups': 'Forward Lunge',
    'V-Ups': 'Sit-Up',
    'Warm-Up': 'Step-Back Overhead Reach',
    'Arm Circles': 'Standing Horizontal Chest Swing',
    'Cat-Cow': 'Spine Twist',
    'Leg Swings': 'Forward Lunge',
    'March': 'Run',
    'Jog': 'Run',
    'Box Jumps': 'Half-Squat Jump',
    'Decline Push Ups': 'Push-Up',
    'Jump Squats': 'Half-Squat Jump',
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
