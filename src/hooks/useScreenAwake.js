import { useEffect } from 'react'

// A screen lock expires when a tab loses visibility. Release pending requests
// too if the user pauses, leaves or closes the camera before permission resolves.
export default function useScreenAwake(active) {
  useEffect(() => {
    if (!active || !navigator.wakeLock?.request) return
    let lock
    let request = 0
    const release = () => {
      request++
      lock?.release().catch(() => {})
      lock = null
    }
    const sync = async () => {
      if (document.hidden) return release()
      if (lock && !lock.released) return
      const current = ++request
      try {
        const next = await navigator.wakeLock.request('screen')
        if (current !== request || document.hidden) await next.release()
        else lock = next
      } catch { /* Power saver, browser policy or OS may decline the request. */ }
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      release()
    }
  }, [active])
}
