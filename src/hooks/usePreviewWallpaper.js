import { useCallback, useEffect, useState } from 'react'
import { applyResolvedTheme, msUntilNextThemeChange } from '@/lib/theme'
import { getPublicWallpaper, setPublicWallpaper, subscribePublicWallpaper } from '@/lib/publicWallpaper'

/**
 * Landing and the no-account demo share one preview wallpaper, so picking a
 * theme from the demo's Profile screen recolours both pages. App handles
 * the transition back to sign-in or the account's own wallpaper.
 */
export default function usePreviewWallpaper() {
  const [mode, setMode] = useState(getPublicWallpaper)

  useEffect(() => subscribePublicWallpaper(setMode), [])

  useEffect(() => {
    if (mode !== 'auto') {
      applyResolvedTheme(mode)
      return undefined
    }
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined

    let timer
    const sync = () => {
      applyResolvedTheme('auto')
      window.clearTimeout(timer)
      timer = window.setTimeout(sync, msUntilNextThemeChange())
    }
    const onVisible = () => {
      if (!document.hidden) sync()
    }
    sync()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [mode])

  const select = useCallback((next) => setPublicWallpaper(next), [])

  return [mode, select]
}
