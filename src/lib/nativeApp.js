import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';

const isNative = () => {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
};

const isAndroid = () => {
  try { return Capacitor.getPlatform() === 'android'; } catch { return false; }
};

function resolvedThemeIsDark() {
  if (typeof document === 'undefined') return true;
  const root = document.documentElement;
  if (root.classList.contains('dark')) return true;
  if (root.classList.contains('theme-alabaster') || root.dataset.theme === 'alabaster') return false;
  return root.dataset.theme !== 'alabaster';
}

async function syncStatusBar() {
  if (!isNative()) return;
  try {
    const dark = resolvedThemeIsDark();
    // Match the app's real background so the top bar doesn't look mismatched.
    // Keep overlay on: the web layout already handles safe-area insets.
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
    if (isAndroid()) {
      await StatusBar.setBackgroundColor({ color: dark ? '#141414' : '#FFFFFF' });
      await StatusBar.setOverlaysWebView({ overlay: true });
    }
  } catch {
    // Web/unsupported plugin context.
  }
}

export async function initNativeApp() {
  if (!isNative()) return;
  await syncStatusBar();

  // Keep the status bar aligned when the user switches theme.
  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    const root = document.documentElement;
    const obs = new MutationObserver(() => { void syncStatusBar(); });
    obs.observe(root, { attributes: true, attributeFilter: ['class', 'data-theme'] });
  }
}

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

async function safeHaptic(run) {
  if (!isNative()) return;
  try { await run(); } catch { /* unsupported / web */ }
}

export function hapticImpactLight() {
  return safeHaptic(() => Haptics.impact({ style: ImpactStyle.Light }));
}

export function hapticImpactMedium() {
  return safeHaptic(() => Haptics.impact({ style: ImpactStyle.Medium }));
}

export function hapticSuccess() {
  return safeHaptic(() => Haptics.notification({ type: NotificationType.Success }));
}
