/**
 * Device timezone offset in minutes east of UTC (India UTC+5:30 → 330).
 * Sent with the habits/challenge awards so the worker files a stored
 * `completedAt` on the same local day the app shows. Pure so it can be tested
 * in plain Node; `Date#getTimezoneOffset()` returns the opposite sign.
 */
export function localTzOffsetMinutes(now = new Date()) {
  const offset = Number(now?.getTimezoneOffset?.());
  if (!Number.isFinite(offset)) return 0;
  const east = -Math.trunc(offset);
  return east === 0 ? 0 : east; // avoid -0
}
