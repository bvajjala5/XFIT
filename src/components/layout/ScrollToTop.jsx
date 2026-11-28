import { useLayoutEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Every tab/page navigation starts at the top. React Router gives each visit a
 * fresh location key, including tapping the tab that is already open, so this
 * also handles that case. Hash deep links keep their normal scroll behaviour.
 */
export default function ScrollToTop() {
  const { key, hash } = useLocation()

  useLayoutEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'
  }, [])

  useLayoutEffect(() => {
    if (hash) return
    window.scrollTo(0, 0)
  }, [key, hash])

  return null
}
