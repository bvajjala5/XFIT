import { Capacitor } from '@capacitor/core'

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
}
