import { accountPrefix } from './accountStorage.js'
import { applyAccent } from './accent.js'
import { resetPublicWallpaper } from './publicWallpaper.js'
import { applyResolvedTheme } from './theme.js'

export async function clearAppCaches() {
  try {
    if (!('caches' in window)) return;
    const keys = await caches.keys();
    await Promise.all(keys.map(key => caches.delete(key)));
  } catch (error) {
    console.warn('Could not clear app cache:', error);
  }
}

// Existing keys use several historical separators. Match exact owners so
// deleting a short UID cannot remove another user's data or device settings.
const userKeys = [
  'xfit_ud_cache_', 'xfit_recent_foods_', 'xfit_daily_coach_dismissed_',
  'xfit_notifications_', 'xfit_uttar_ai_v1_', 'xfit_terms_agreed_',
  'xfit_custom_workouts_cache_v1_', 'xfit_notif_dismissed_',
  'xfit-email-verification-sent-', 'xfit_resume:', 'xfit_quiet:',
  'xfit_install_seen:', 'xfit_checkin_date:', 'xfit_checkin_done_date:',
  'xfit_checkin_shown_date:', 'xfit_health_prompt_pending:',
  'xfit_notif_prompt_pending:', 'xfit_goals_tracker_v1:',
  'xfit_goals_starter_seeded_v1:', 'xfit_unlocked_badges:',
];

function clearAccountKeys(storage, uid) {
  const owned = new Set(userKeys.map(key => key + uid));
  const prefix = accountPrefix(uid);
  const session = `xfit_active_session_v1:[${JSON.stringify(uid)},`;
  for (let i = storage.length - 1; i >= 0; i--) {
    const key = storage.key(i);
    if (owned.has(key) || key?.startsWith(prefix) || key?.startsWith(session)) {
      storage.removeItem(key);
    }
  }
}

export function clearUserLocalData(uid) {
  if (!uid) return;
  try { clearAccountKeys(localStorage, uid); } catch { /* Storage unavailable. */ }
  try { clearAccountKeys(sessionStorage, uid); } catch { /* Storage unavailable. */ }
  try {
    const key = 'xfit_pending_workout_logs_v1';
    const queue = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(queue) && queue.some(entry => entry?.uid === uid)) {
      localStorage.setItem(key, JSON.stringify(queue.filter(entry => entry?.uid !== uid)));
    }
  } catch { /* Leave unreadable shared queues intact. */ }
  try {
    const key = 'xfit_health_device_connected_v1';
    if (JSON.parse(localStorage.getItem(key))?.uid === uid) localStorage.removeItem(key);
  } catch { /* Keep the device marker if ownership is unclear. */ }
  resetPublicWallpaper();
  applyAccent('neutral');
  if (typeof document !== 'undefined') {
    // The landing page follows the light public preview after deletion.
    applyResolvedTheme('alabaster');
  }
}
