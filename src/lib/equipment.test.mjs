import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EQUIPMENT_OPTIONS,
  equipmentLabel,
  normalizeEquipmentIds,
} from './equipment.js';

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

