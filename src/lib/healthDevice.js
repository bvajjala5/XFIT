// Health Connect grants are per device. The account-level fields
// (`health_connected_at`, `health_metrics`) sync through Firestore, so a user
// who connected on their phone would otherwise see "Connected" on a new tablet
// where the app has never been granted access. This tiny local marker records
// which account connected on *this* device, and is cleared on disconnect.
const STORAGE_KEY = 'xfit_health_device_connected_v1';

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function markHealthDeviceConnected(uid) {
  const store = storage();
  if (!store || !uid) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify({ uid, at: new Date().toISOString() }));
  } catch {
    /* quota/private mode: the account state still works, this is a hint */
  }
}

export function readHealthDeviceConnection() {
  const store = storage();
  if (!store) return null;
  try {
    const parsed = JSON.parse(store.getItem(STORAGE_KEY) || 'null');
    return parsed && typeof parsed === 'object' && typeof parsed.uid === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

export function isHealthDeviceConnected(uid) {
  if (!uid) return false;
  const connection = readHealthDeviceConnection();
  return Boolean(connection && connection.uid === uid);
}

export function clearHealthDeviceConnected() {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
