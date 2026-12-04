import { useEffect, useMemo, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import MuscleMapModel from '@/components/workout/MuscleMapModel';
import { aggregateMuscles } from '@/lib/muscleAggregation';

export default function MuscleBodyMap({ logs = [], rangeLabel = 'This week' }) {
  const [exerciseData, setExerciseData] = useState(null);

  useEffect(() => {
    let alive = true;
    import('@/data/exerciseIndex.json')
      .then((module) => {
        if (alive) setExerciseData(module.default || module);
      })
      .catch(() => { /* Leave the map empty if the local index is unavailable. */ });
    return () => { alive = false; };
  }, []);

  const summary = useMemo(
    () => aggregateMuscles(logs, exerciseData),
    [logs, exerciseData],
  );

  if (!logs.length) return null;

  return (
    <div className="bg-card border border-border/60 rounded-3xl p-5 space-y-4">
      <div>
        <h3 className="font-bold text-sm">Muscles trained</h3>
        <p className="text-[11px] text-muted-foreground">Front and back · {rangeLabel}</p>
      </div>

      {summary.groups.length === 0 ? (
        <p className="text-xs text-muted-foreground">Loading muscle data…</p>
      ) : (
        <div className="flex flex-wrap items-center gap-5">
          {summary.primaryDb.length > 0 && (
            <div className="mx-auto w-[240px] max-w-full">
              <MuscleMapModel
                exerciseName="Full body"
                muscles={{ primary: summary.primaryDb, secondary: summary.secondaryDb }}
                showLabel={false}
                scale={0.72}
              />
            </div>
          )}
          <div className="min-w-[180px] flex-1 space-y-2">
            {summary.groups.map(({ label, count }) => (
              <div key={label} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-[11px] font-semibold capitalize">{label}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
                  <span
                    className="block h-full rounded-full"
                    style={{
                      width: `${Math.max(8, (count / Math.max(summary.sessions, 1)) * 100)}%`,
                      backgroundColor: label === 'Other' ? '#94a3b8' : 'hsl(var(--primary))',
                    }}
                  />
                </span>
                <span className="w-5 text-right text-[11px] text-muted-foreground">{count}</span>
              </div>
            ))}
            <p className="pt-1 text-[10px] leading-snug text-muted-foreground">
              Based on muscle metadata in the exercise library. Unmatched movements count as “Other”.
            </p>
          </div>
        </div>
      )}

      {summary.unmatched > 0 && (
        <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <Dumbbell className="h-3 w-3" /> {summary.unmatched} session{summary.unmatched === 1 ? '' : 's'} included movements without muscle data.
        </p>
      )}
    </div>
  );
}
