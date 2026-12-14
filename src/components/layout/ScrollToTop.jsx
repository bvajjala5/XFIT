import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Every tab/page navigation starts at the top. React Router gives each visit a
 * fresh location key, including tapping the tab that is already open, so this
 * also handles that case. Hash deep links keep their normal scroll behaviour.
 */
export default function ScrollToTop() {
  const { key, hash } = useLocation()

  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'
  }, [])

  useEffect(() => {
    if (hash) return
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [key, hash])

  return null
}
