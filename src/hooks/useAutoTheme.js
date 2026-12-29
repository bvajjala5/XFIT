import { useLayoutEffect } from 'react'
import { accountStorage } from '@/lib/accountStorage'
import { applyAccent, getAccent, ACCENT_KEY } from '@/lib/accent'
import { applyResolvedTheme, getThemeMode, msUntilNextThemeChange, THEME_KEY } from '@/lib/theme'
import { getPublicWallpaper } from '@/lib/publicWallpaper'

// Own the document across all routes, including full-screen workouts, direct
// links and logout. Never restore a captured theme from a leaving page.
export default function useAutoTheme(uid, preview) {
  useLayoutEffect(() => {
    if (!uid) {
      applyAccent('neutral')
      applyResolvedTheme(preview ? getPublicWallpaper() : 'alabaster', new Date(), false)
      return
    }
    const store = accountStorage(uid)
    let timer
    function schedule() {
      window.clearTimeout(timer)
      if (getThemeMode(uid) === 'auto') timer = window.setTimeout(() => sync(true), msUntilNextThemeChange())
    }
    function sync(animate = false) {
      applyResolvedTheme(getThemeMode(uid), new Date(), animate)
      applyAccent(getAccent(uid))
      schedule()
    }
    function onStorage(event) {
      if (!event.key || event.key === store.key(THEME_KEY) || event.key === store.key(ACCENT_KEY)) sync()
    }
    function onVisible() { if (!document.hidden) sync() }
    sync()
    window.addEventListener('storage', onStorage)
    window.addEventListener('xfit:theme-change', schedule)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('xfit:theme-change', schedule)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [uid, preview])
}
