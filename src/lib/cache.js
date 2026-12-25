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

function isAppLocalKey(key) {
  return key.startsWith('xfit_')
    || key.startsWith('xfit-')
    || key === 'theme'
    || key === 'accent'
    || key === 'background';
}

function clearAppKeys(storage) {
  if (!storage) return;
  const keys = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key) keys.push(key);
  }
  keys.forEach((key) => {
    // Remove every app/user key; leave unrelated third-party keys alone.
    if (isAppLocalKey(key)) storage.removeItem(key);
  });
}

// Clear device-local user preferences/data on account deletion.
// Deletes saved preferences, session preview, and any applied accent/theme
// styling so the public landing page returns to its neutral default.
export function clearUserLocalData() {
  try {
    clearAppKeys(typeof localStorage !== 'undefined' ? localStorage : null);
  } catch (error) {
    console.warn('Could not clear local user data:', error);
  }
  try {
    clearAppKeys(typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  } catch (error) {
    console.warn('Could not clear session user data:', error);
  }
  resetPublicWallpaper();
  applyAccent('neutral');
  if (typeof document !== 'undefined') {
    // The landing page follows the light public preview after deletion.
    applyResolvedTheme('alabaster');
  }
}
