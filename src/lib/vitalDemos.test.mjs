import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EQUIPMENT_OPTIONS } from './equipment.js';
import { VITAL_DEMO_QUALITY, VITAL_DEMOS, vitalDemoForExercise } from './vitalDemos.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const validEquipment = new Set(EQUIPMENT_OPTIONS.map((o) => o.id));

test('Vital free pack exposes all nine 480p clips with local files', () => {
  assert.equal(VITAL_DEMO_QUALITY, '480');
  assert.equal(VITAL_DEMOS.length, 9);
  assert.equal(new Set(VITAL_DEMOS.map((e) => e.id)).size, 9);
  assert.equal(new Set(VITAL_DEMOS.map((e) => e.slug)).size, 9);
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
  assert.equal(vitalDemoForExercise('Standard Push-Up'), null);
});

test('Vital gym circuit workout uses all nine Vital exercises', () => {
  const source = fs.readFileSync(path.join(root, 'src/lib/seedWorkouts.js'), 'utf8');
  const start = source.indexOf("id:'vital-gym-circuit'");
  assert.ok(start > 0, 'vital-gym-circuit workout missing');
  const end = source.indexOf('\n];', start);
  const workout = source.slice(start, end === -1 ? undefined : end);
  for (const demo of VITAL_DEMOS) {
    assert.ok(workout.includes(`name:'${demo.name}'`), `workout missing ${demo.name}`);
  }
});
