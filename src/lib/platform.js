import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'

/**
 * True when the app is running inside the native Capacitor WebView. The public
 * website keeps its landing page and popup sign-in; only the packaged app gets
 * the login-first flow and the Firebase redirect handoff.
 */
export const isNativeApp = () => Capacitor.isNativePlatform()

/**
 * Mark the document for native platform CSS. Android 15+ runs the WebView
 * edge-to-edge, but some WebViews report env(safe-area-inset-top) as 0. The
 * class lets CSS enforce a minimum status-bar gutter only inside the app.
 */
export function applyNativePlatformClass() {
  if (typeof document === 'undefined' || !isNativeApp()) return
  const platform = Capacitor.getPlatform()
  document.documentElement.classList.toggle('native-android', platform === 'android')
  document.documentElement.classList.toggle('native-ios', platform === 'ios')
  syncSystemBarStyle()
  // Every theme path (boot script, Profile picker, auto wallpaper, Login)
  // goes through applyResolvedTheme, which sets data-theme on <html>.
  // Watching that attribute keeps the native bar icons in sync no matter
  // which path changed the wallpaper, without a circular import.
  if (!document.documentElement.dataset.systemBarsObserved) {
    document.documentElement.dataset.systemBarsObserved = 'true'
    new MutationObserver(syncSystemBarStyle).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })
  }
}

/**
 * Point the native status/navigation bar icons at the app wallpaper:
 * light icons on the dark cosmic wallpaper, dark icons on light
 * alabaster. Capacitor's DEFAULT style follows the *device* light/dark
 * setting instead, which rendered dark icons on our dark background
 * (the faint ghost text/dashes seen in the emulator status bar).
 */
export function syncSystemBarStyle() {
  if (typeof document === 'undefined' || !isNativeApp()) return
  const wallpaper = document.documentElement.dataset.theme
  const style = wallpaper === 'alabaster' ? SystemBarsStyle.Light : SystemBarsStyle.Dark
  SystemBars.setStyle({ style }).catch(() => {})
}
