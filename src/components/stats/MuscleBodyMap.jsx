import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { aggregateMuscles } from '@/lib/muscleAggregation'
import MuscleMapModel from './MuscleMapModel'

export default function MuscleBodyMap({ logs, rangeLabel }) {
  const hasSets = logs.some(log => Array.isArray(log?.sets) && log.sets.some(set => set?.exercise))
  const index = useQuery({
    queryKey: ['exercise-muscle-index'],
    queryFn: () => import('@/data/exerciseIndex.json').then(m => m.default),
    enabled: hasSets,
    staleTime: Infinity,
  })
  const { primaryDb, secondaryDb, groups } = useMemo(
    () => aggregateMuscles(logs, index.data), [logs, index.data],
  )
  const empty = !hasSets || !(primaryDb.length || secondaryDb.length)
  return (
    <section aria-label="Muscles trained" className="glass space-y-3 rounded-3xl p-5">
      <h3 className="text-sm font-bold">Muscles trained <span className="text-xs font-normal text-muted-foreground">· {rangeLabel}</span></h3>
      {hasSets && index.isError ? (
        <button onClick={() => index.refetch()} className="min-h-11 text-xs text-accent-ink">Muscle data unavailable. Try again</button>
      ) : hasSets && index.isLoading ? <p role="status" className="text-xs">Loading muscle data…</p>
        : empty ? <p className="text-xs text-muted-foreground">No mapped exercises in this range. Log a workout with exercise sets to see the muscles trained.</p>
          : (
            <div className="flex flex-wrap items-center justify-center gap-4">
              <div role="img" aria-label={`Front and back. Primary muscles: ${primaryDb.join(', ') || 'none'}. Secondary muscles: ${secondaryDb.join(', ') || 'none'}.`}>
                <MuscleMapModel primaryDb={primaryDb} secondaryDb={secondaryDb} />
                <p className="flex justify-center gap-3 text-[11px] text-muted-foreground">
                  <span><span className="text-primary">●</span> Primary</span>
                  <span><span className="text-primary/40">●</span> Secondary</span>
                </p>
              </div>
              <div className="min-w-[160px] flex-1 space-y-2">
                <p className="text-[11px] text-muted-foreground">Sessions by muscle group</p>
                {groups.map(({ label, count }) => (
                  <div key={label} className="flex items-center gap-2 text-xs">
                    <span className="w-16 font-medium">{label === 'Other' ? 'Unmapped' : label}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${100 * count / logs.length}%` }} />
                    </span>
                    <span className="w-6 text-right tabular-nums">{count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
    </section>
  )
}
