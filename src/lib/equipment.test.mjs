import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EQUIPMENT_OPTIONS,
  equipmentLabel,
  normalizeEquipmentIds,
} from './equipment.js';

test('equipment taxonomy reflects Vital Animations equipment with unique ids', () => {
  assert.equal(new Set(EQUIPMENT_OPTIONS.map((o) => o.id)).size, EQUIPMENT_OPTIONS.length);
  assert.deepEqual(
    EQUIPMENT_OPTIONS.map((o) => o.id),
    ['none', 'dumbbells', 'barbell', 'bench', 'pull_up_bar', 'dip_bars', 'cable_pulley', 'leverage_machine', 'smith_machine', 'kettlebell', 'band', 'stability_ball', 'sled_machine', 'ez_barbell', 'weight_plate', 'foam_roller', 'suspension_trainer', 'treadmill', 'stationary_bike', 'elliptical'],
  );
});

test('legacy stored ids normalize onto the new taxonomy', () => {
  assert.deepEqual(normalizeEquipmentIds(['pullup_bar']), ['pull_up_bar']);
  assert.deepEqual(normalizeEquipmentIds(['kettlebell', 'dumbbells']), ['kettlebell', 'dumbbells']);
  assert.deepEqual(normalizeEquipmentIds(['bands', 'mat']), ['band']);
  assert.deepEqual(normalizeEquipmentIds(['power_rack', 'barbell']), ['barbell']);
  assert.deepEqual(normalizeEquipmentIds(['none', 'barbell', 'barbell']), ['none', 'barbell']);
  assert.deepEqual(normalizeEquipmentIds(null), []);
});

test('labels cover canonical and legacy ids', () => {
  assert.equal(equipmentLabel('power_rack'), 'Power Rack / Squat Rack');
  assert.equal(equipmentLabel('pullup_bar'), 'Pull-Up Bar');
  assert.equal(equipmentLabel('kettlebell'), 'Kettlebell');
  assert.equal(equipmentLabel('sled_machine'), 'Sled / Leg Press Machine');
});

