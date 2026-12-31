import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { haptic } from './haptics.js';

const isAndroid = () => {
  try { return Capacitor.getPlatform() === 'android'; } catch { return false; }
};

export function initNativeBackButton(navigate, getLocation) {
  if (!isAndroid()) return () => {};

  const handler = async () => {
    try {
      // 1) Close top-most dialog/drawer/sheet if open.
      const openDialog = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]'))
        .filter((el) => el instanceof HTMLElement && el.offsetParent !== null)
        .pop();
      if (openDialog) {
        // Radix dialogs close on Escape; our sheets also listen for Escape.
        openDialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return;
      }

      const path = (getLocation?.() || window.location.pathname || '/').replace(/\/+$/, '') || '/';
      const isRoot = path === '/home' || path === '/';
      const isWorkoutPlayer = path.startsWith('/player/');
      const isRun = path === '/run';

      if (!isRoot) {
        if (isWorkoutPlayer || isRun) {
          // Let the screen keep its existing confirmation flow.
          window.dispatchEvent(new CustomEvent('xfit-native-back'));
          return;
        }
        if (window.history.length > 1) {
          navigate(-1);
          return;
        }
        navigate('/home', { replace: true });
        return;
      }

      await App.minimizeApp();
    } catch {
      // no-op
    }
  };

  let remove;
  App.addListener('backButton', handler).then((h) => { remove = h; }).catch(() => {});
  return () => { try { remove?.remove?.(); } catch {} };
}

export const hapticImpactLight = () => haptic('tap');
export const hapticImpactMedium = () => haptic('set');
export const hapticSuccess = () => haptic('success');
