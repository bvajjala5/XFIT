import test from 'node:test';
import assert from 'node:assert/strict';
import { runImportInsightFacts, runImportFallback } from './runImportFacts.js';

const rows = [
  { distance: 1, elapsed: 600 },
  { distance: 2, elapsed: 700 },
  { distance: 3, elapsed: 800 },
  { distance: 100, elapsed: 60 },
];

test('import facts are counts and buckets only', () => {
  const facts = runImportInsightFacts({
    rows,
    formats: ['csv'],
    skipped: 2,
    errors: ['Duplicate activity in file 1', 'Invalid date on row 4', 'Import limit reached'],
  });
  assert.equal(facts.rowCount, 4);
  assert.equal(facts.skippedCount, 2);
  assert.deepEqual(facts.errorBuckets, { duplicates: 1, limits: 1, invalid: 1, other: 0 });
  assert.equal(facts.unusualDistanceRows, 1);
  assert.equal(facts.unusuallyShortRows, 1);
  assert.ok(!JSON.stringify(facts).includes('100'));
});

test('fallback stays useful without AI', () => {
  assert.match(runImportFallback(runImportInsightFacts({ rows, errors: [] })), /looks unusual/);
  assert.match(runImportFallback(runImportInsightFacts({ rows: [{ distance: 3, elapsed: 700 }] })), /1 run ready/);
  assert.match(runImportFallback(runImportInsightFacts({})), /No runs were parsed/);
});
