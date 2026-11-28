// Count-only facts for the run-import explanation. File names, dates, row
// contents, and raw distance/time values never leave the browser.

const BUCKET_PATTERNS = [
  ['duplicates', /duplicate/i],
  ['limits', /limit|maximum|cap|up to|200/i],
  ['invalid', /invalid|missing|must|date|distance|duration|could not parse|unsupported/i],
];

export function runImportInsightFacts(result = {}) {
  const rows = Array.isArray(result.rows) ? result.rows : [];
  const errors = Array.isArray(result.errors) ? result.errors : [];
  const errorBuckets = { duplicates: 0, limits: 0, invalid: 0, other: 0 };
  for (const error of errors) {
    const text = String(error || '');
    const match = BUCKET_PATTERNS.find(([, pattern]) => pattern.test(text));
    errorBuckets[match ? match[0] : 'other'] += 1;
  }

  const distances = rows.map((row) => Number(row?.distance)).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  let unusualDistanceRows = 0;
  if (distances.length >= 4) {
    const median = distances[Math.floor(distances.length / 2)];
    if (median > 0) unusualDistanceRows = distances.filter((n) => n > median * 3 || n < median / 4).length;
  }

  const durations = rows.map((row) => Number(row?.elapsed)).filter((n) => Number.isFinite(n) && n > 0);
  let unusuallyShortRows = 0;
  if (durations.length >= 4) {
    const mean = durations.reduce((sum, n) => sum + n, 0) / durations.length;
    unusuallyShortRows = durations.filter((n) => n < mean * 0.25).length;
  }

  return {
    rowCount: rows.length,
    skippedCount: Math.max(0, Number(result.skipped) || 0),
    formatCount: Array.isArray(result.formats) ? result.formats.length : 0,
    errorBuckets,
    unusualDistanceRows,
    unusuallyShortRows,
  };
}

export function runImportFallback(facts = {}) {
  const rows = facts.rowCount || 0;
  if (!rows) return 'No runs were parsed, so there is nothing to check yet.';
  const skipped = facts.skippedCount || 0;
  const unusual = (facts.unusualDistanceRows || 0) + (facts.unusuallyShortRows || 0) + (facts.errorBuckets?.invalid || 0);
  const plural = (n) => (n === 1 ? '' : 's');
  if (unusual) return `${rows} run${plural(rows)} ready, but ${unusual} row${plural(unusual)} looks unusual. Review the preview before importing.`;
  return `${rows} run${plural(rows)} ready${skipped ? `, with ${skipped} skipped` : ''}. The parsed rows look consistent; your file contents stay on this device.`;
}
