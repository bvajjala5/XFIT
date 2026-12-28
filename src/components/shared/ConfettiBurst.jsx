import { motion, useReducedMotion } from 'framer-motion'

const COLORS = ['#f59e0b', '#22c55e', '#3b82f6', '#ec4899', '#a855f7', '#14b8a6']
const PIECES = Array.from({ length: 14 }, (_, i) => {
  const angle = (Math.PI * 2 * i) / 14
  const distance = i % 2 === 0 ? 64 : 46
  return {
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance - 10,
    rotate: (i % 2 === 0 ? 1 : -1) * (120 + i * 24),
    delay: (i % 5) * 0.025,
    color: COLORS[i % COLORS.length],
  }
})

/** A quick one-shot confetti burst around its positioned parent. */
export default function ConfettiBurst({ active = true, className = '' }) {
  const reduceMotion = useReducedMotion()
  if (!active || reduceMotion) return null
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-0 overflow-visible ${className}`}>
      {PIECES.map((piece, i) => (
        <motion.span
          key={i}
          initial={{ opacity: 1, x: 0, y: 0, scale: 0.6, rotate: 0 }}
          animate={{ opacity: 0, x: piece.x, y: piece.y, scale: 1, rotate: piece.rotate }}
          transition={{ duration: 1.1, delay: piece.delay, ease: 'easeOut' }}
          className="absolute left-1/2 top-1/2 h-2 w-1.5 rounded-sm"
          style={{ backgroundColor: piece.color }}
        />
      ))}
    </div>
  )
}
