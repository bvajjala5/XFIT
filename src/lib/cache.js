export async function clearAppCaches() {
  try {
    if (!('caches' in window)) return;
    const keys = await caches.keys();
    await Promise.all(keys.map(key => caches.delete(key)));
  } catch (error) {
    console.warn('Could not clear app cache:', error);
  }
}

// Clear device-local user preferences/data on account deletion.
// Keeps this best-effort and local-only (no secrets, no network).
export function clearUserLocalData() {
  try {
    const keep = new Set();
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) keys.push(k);
    }
    keys.forEach((k) => {
      if (keep.has(k)) return;
      // Remove app/user keys; leave unrelated third-party keys alone.
      if (k.startsWith('xfit_') || k.startsWith('xfit-') || k === 'theme' || k === 'accent' || k === 'background') {
        localStorage.removeItem(k);
      }
    });
  } catch (error) {
    console.warn('Could not clear local user data:', error);
  }
}
