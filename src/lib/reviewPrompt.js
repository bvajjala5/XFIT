// In-app review prompt (Play In-App Review on Android, SKStoreReview on
// iOS) fired at a proven-happy moment: right after a workout is
// completed. Ratings are the strongest early ranking lever for a new
// app, but nagging early burns goodwill — so: only from the second
// completed workout onward, and at most once every 45 days. Native
// only; the web build has no in-app review surface.
//
// The storage seam is injectable so the decision logic is unit-tested
// in Node (no Capacitor runtime there).
import { registerPlugin } from '@capacitor/core';
import { isNativeApp } from './platform.js';

const InAppReview = registerPlugin('InAppReview');

export const REVIEW_COUNT_KEY = 'xfit_review_workout_count';
export const REVIEW_LAST_PROMPT_KEY = 'xfit_review_last_prompt_ms';
export const REVIEW_MIN_COMPLETIONS = 2;
export const REVIEW_COOLDOWN_MS = 45 * 24 * 60 * 60 * 1000;

const defaultStorage = {
  get: (key) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private mode etc.: prompting logic just stays conservative.
    }
  },
};

/** Pure decision: enough completions and outside the cooldown window. */
export function shouldPromptReview({ count = 0, lastPromptMs = null, nowMs = Date.now() } = {}) {
  if (!Number.isFinite(count) || count < REVIEW_MIN_COMPLETIONS) return false;
  if (lastPromptMs == null || !Number.isFinite(lastPromptMs)) return true;
  return nowMs - lastPromptMs >= REVIEW_COOLDOWN_MS;
}

/**
 * Records one completed workout and, when due, asks the platform for a
 * review. Never throws. Returns { count, shouldPrompt, launched }.
 */
export async function maybePromptForReview({ storage = defaultStorage, nowMs = Date.now() } = {}) {
  const previous = Number(storage.get(REVIEW_COUNT_KEY) || 0);
  const count = (Number.isFinite(previous) ? previous : 0) + 1;
  storage.set(REVIEW_COUNT_KEY, String(count));

  const lastPromptMsRaw = Number(storage.get(REVIEW_LAST_PROMPT_KEY) || 0);
  const lastPromptMs = Number.isFinite(lastPromptMsRaw) && lastPromptMsRaw > 0 ? lastPromptMsRaw : null;
  if (!shouldPromptReview({ count, lastPromptMs, nowMs })) {
    return { count, shouldPrompt: false, launched: false };
  }

  storage.set(REVIEW_LAST_PROMPT_KEY, String(nowMs));
  if (!isNativeApp()) return { count, shouldPrompt: true, launched: false };
  try {
    await InAppReview.requestReview();
    return { count, shouldPrompt: true, launched: true };
  } catch {
    return { count, shouldPrompt: true, launched: false };
  }
}
