// Guard for the @capacitor/health-fitness sync-time hook.
//
// The hook rewrites AndroidManifest.xml on every `cap sync`, and if
// android/healthfitness.config.json is missing or has no `permissions` key it
// falls back to declaring *every* Health Connect permission. That would
// silently contradict the Play health declaration, so this test pins the
// config and the generated manifest to the metric table.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  expectedHealthPermissions,
  syncableMetrics,
} from './healthMetrics.js';

const configUrl = new URL('../../android/healthfitness.config.json', import.meta.url);
const manifestUrl = new URL(
  '../../android/app/src/main/AndroidManifest.xml',
  import.meta.url,
);

function readConfig() {
  return JSON.parse(readFileSync(fileURLToPath(configUrl), 'utf8'));
}

function readManifest() {
  return readFileSync(fileURLToPath(manifestUrl), 'utf8');
}

const EXPECTED_VARIABLES = syncableMetrics().map((metric) => metric.variable);
const EXPECTED_PERMISSIONS = expectedHealthPermissions();

test('healthfitness.config.json exists and lists exactly the synced variables', () => {
  const config = readConfig();
  assert.ok(config.permissions, 'permissions key is required to stop the all-permissions fallback');
  assert.deepEqual(Object.keys(config.permissions).sort(), [...EXPECTED_VARIABLES].sort());
  for (const variable of EXPECTED_VARIABLES) {
    assert.equal(config.permissions[variable], 'Read', `${variable} must be read-only`);
  }
  // Active calories are not declared because the plugin can only read total.
  assert.equal(config.permissions.CALORIES_BURNED, undefined);
});

test('background jobs and read-history stay disabled', () => {
  const config = readConfig();
  assert.equal(config.disableBackgroundJobs, true);
  assert.equal(config.disableReadHealthDataHistory, true);
});

test('the privacy policy URL is a public https link', () => {
  const config = readConfig();
  assert.match(config.privacyPolicyUrl, /^https:\/\//);
});

test('the manifest never falls back to every health permission', () => {
  const manifest = readManifest();
  const declared = [
    ...new Set(
      (manifest.match(/android\.permission\.health\.[A-Z_]+/g) || []).sort(),
    ),
  ];

  // Before the 1.2.0 sync the manifest has no health permissions at all.
  // Once synced, it must be exactly the allowlist - no extras, no omissions.
  for (const permission of declared) {
    assert.ok(
      EXPECTED_PERMISSIONS.includes(permission),
      `unexpected health permission declared: ${permission}`,
    );
  }
  if (declared.length > 0) {
    assert.deepEqual(declared, [...EXPECTED_PERMISSIONS].sort());
  }
});

test('background, history and activity permissions stay out of the manifest', () => {
  const manifest = readManifest();
  // POST_NOTIFICATIONS is intentionally absent from this list: it is declared
  // for the Focus Mode foreground-service notification only (1.5.0), never
  // for health reads. The health-specific permissions below stay forbidden.
  for (const forbidden of [
    'android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND',
    'android.permission.health.READ_HEALTH_DATA_HISTORY',
    'android.permission.ACTIVITY_RECOGNITION',
    'android.permission.FOREGROUND_SERVICE_HEALTH',
    'android.permission.HIGH_SAMPLING_RATE_SENSORS',
    'android.permission.SCHEDULE_EXACT_ALARM',
  ]) {
    assert.ok(
      !manifest.includes(forbidden),
      `${forbidden} must not be requested by the health plugin`,
    );
  }
});
