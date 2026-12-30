import { useLayoutEffect, useRef } from 'react'

// Measure the actual font and available space, including after fonts load.
// Wrap unusually long names once the readable minimum is reached.
export default function FitName({ children, className }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    const fit = () => {
      el.style.fontSize = ''
      el.style.whiteSpace = 'nowrap'
      const base = parseFloat(getComputedStyle(el).fontSize)
      if (el.clientWidth && el.scrollWidth > el.clientWidth) {
        el.style.fontSize = `${Math.max(base * 0.65, Math.floor(base * el.clientWidth / el.scrollWidth))}px`
      }
      el.style.whiteSpace = ''
    }
    fit()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
    observer?.observe(el)
    document.fonts?.addEventListener('loadingdone', fit)
    return () => {
      observer?.disconnect()
      document.fonts?.removeEventListener('loadingdone', fit)
    }
  }, [children])
  return <h1 ref={ref} className={`${className} leading-tight [overflow-wrap:anywhere]`}>{children}</h1>
}
