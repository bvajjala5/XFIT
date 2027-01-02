import { useEffect, useMemo } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'

const COLORS = ['#ff6b9a', '#ffd166', '#7dd3fc', '#a7f3d0', '#c4b5fd', '#fb7185']
const CONFETTI = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: (i * 37) % 100,
  delay: (i % 9) * 0.08,
  dur: 2.4 + (i % 5) * 0.25,
  size: 7 + (i % 4) * 3,
  color: COLORS[i % COLORS.length],
  rotate: (i % 2 === 0 ? 1 : -1) * (120 + (i % 6) * 40),
}))
const BALLOONS = [
  { left: '8%',  color: '#ff6b9a', delay: 0.1, size: 42 },
  { left: '22%', color: '#7dd3fc', delay: 0.35, size: 36 },
  { left: '76%', color: '#ffd166', delay: 0.2, size: 40 },
  { left: '88%', color: '#a7f3d0', delay: 0.45, size: 34 },
]

export default function BirthdayCelebration({ show, name = 'there', onDone }) {
  const reduceMotion = useReducedMotion()
  const confetti = useMemo(() => CONFETTI, [])

  useEffect(() => {
    if (!show) return undefined
    const t = window.setTimeout(() => { onDone?.() }, reduceMotion ? 2200 : 4200)
    return () => window.clearTimeout(t)
  }, [show, onDone, reduceMotion])

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="pointer-events-none fixed inset-0 z-[120] overflow-hidden"
          aria-hidden="true"
        >
          {!reduceMotion && confetti.map((p) => (
            <motion.span
              key={p.id}
              className="absolute top-[-20px] rounded-[2px]"
              style={{ left: `${p.left}%`, width: p.size, height: p.size * 0.6, backgroundColor: p.color }}
              initial={{ y: -20, opacity: 0, rotate: 0 }}
              animate={{ y: '110vh', opacity: [0, 1, 1, 0], rotate: p.rotate }}
              transition={{ duration: p.dur, delay: p.delay, ease: 'easeIn' }}
            />
          ))}
          {!reduceMotion && BALLOONS.map((b, i) => (
            <motion.div
              key={i}
              className="absolute bottom-[-90px]"
              style={{ left: b.left }}
              initial={{ y: 0, opacity: 0 }}
              animate={{ y: '-115vh', opacity: [0, 1, 1, 0] }}
              transition={{ duration: 4.8, delay: b.delay, ease: 'easeOut' }}
            >
              <div style={{ width: b.size, height: b.size * 1.2, backgroundColor: b.color }} className="relative rounded-full shadow-md">
                <div className="absolute left-[28%] top-[18%] h-[28%] w-[18%] rounded-full bg-white/40" />
                <div className="absolute left-1/2 top-full h-6 w-px -translate-x-1/2 bg-white/50" />
              </div>
            </motion.div>
          ))}
          <motion.div
            initial={{ y: -30, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -20, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 220, damping: 20 }}
            className="absolute left-1/2 top-[calc(var(--safe-top)+5.5rem)] -translate-x-1/2 rounded-full border border-pink-400/30 bg-card/90 px-5 py-2.5 shadow-xl backdrop-blur-md"
          >
            <span className="text-sm font-bold">🎈 Happy birthday, {name}! 🎉</span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
