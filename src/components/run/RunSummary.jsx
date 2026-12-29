import { useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import GlassCard from '@/components/shared/GlassCard'
import { Button } from '@/components/ui/button'
import { Trophy, Navigation, Footprints, Flame, Clock, TrendingUp, RotateCcw } from 'lucide-react'
import { MIN_COMPLETED_SECONDS, isValidCompletedWorkout } from '@/lib/workoutLogs'
import { makeRunId, saveRun as persistRun } from '@/lib/runSave'
import { formatDistance, formatPace, normalizeDistanceUnit, unitConfig } from '@/lib/distanceUnits'
import { toast } from 'sonner'
import { track } from '@/lib/usageAnalytics'
import useWorkoutLogs from '@/hooks/useWorkoutLogs'
import { sessionReward } from '@/lib/progress'
import { celebrateMilestone } from '@/lib/celebrations'
import { noteActivityCompleted } from '@/lib/firstRun'

function formatTime(s) {
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export default function RunSummary({ summary, userId, unit = 'miles', onClose, onSaved }) {
  const { logs: historyLogs, isSuccess: historyReady, isError: historyError } = useWorkoutLogs()
  const [saving, setSaving] = useState(false)
  const runIdRef = useRef(summary?.id || makeRunId())
  const { distance = 0, elapsed = 0, steps = 0, calories = 0, pace = 0, splits = [], distanceUnit: savedUnit } = summary || {}
  const distanceUnit = normalizeDistanceUnit(savedUnit || unit)
  const config = unitConfig(distanceUnit)

  const distText = formatDistance(distance, distanceUnit)
  const paceStr = formatPace(elapsed, distance, distanceUnit)
  const tooShort = !isValidCompletedWorkout({ elapsed })
  const reached5K = distance >= 5000

  // Build split chart data
  const splitData = splits.map((sp, i) => ({
    label: sp.label,
    time: i === 0 ? sp.time : sp.time - splits[i - 1].time,
  }))

  async function saveRun() {
    if (!userId) { toast.error('Not signed in'); return }
    if (tooShort || saving || summary?.saved) return
    setSaving(true)
    try {
      const { queued, id: logId } = await persistRun(userId, {
        distance,
        elapsed,
        steps,
        calories,
        pace,
        splits,
        distanceUnit,
        completedAt: summary.completedAt,
        source: 'gps',
      }, { id: runIdRef.current })
      onSaved?.()
      // Queued runs are not durable completions yet, so they stay out of the
      // completed-run count until the queue flushes successfully.
      if (!queued) track('run_completed', { source: 'gps' })
      noteActivityCompleted(userId, 'run')
      celebrateMilestone({
        logId,
        kind: 'run',
        title: reached5K ? '5K milestone!' : 'Run complete!',
        subtitle: `${distText} ${config.short} · ${formatTime(elapsed)}`,
        description: queued ? 'Saved on this device. Syncs when you’re online.' : historyReady && !historyError ? sessionReward(historyLogs, logId, userId) : 'Saved to history.',
        icon: 'Footprints',
      })
    } catch (err) {
      console.error('Save run error:', err)
      toast.error('Failed to save: ' + (err.message || 'Unknown error'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="p-4 space-y-5 max-w-md mx-auto">
      {/* Hero */}
      <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="text-center py-6">
        <Footprints className="w-14 h-14 mx-auto mb-3 text-accent-ink" strokeWidth={1.5} />
        <h2 className="text-2xl font-black">{tooShort ? 'Run ended' : 'Run complete'}</h2>
        {reached5K && (
          <div className="mt-2 inline-flex items-center gap-1.5 bg-yellow-500/20 text-yellow-800 dark:text-yellow-300 text-xs font-bold px-3 py-1 rounded-full">
            <Trophy className="w-3 h-3" /> {formatDistance(5000, distanceUnit)} {config.short} milestone!
          </div>
        )}
      </motion.div>

      {/* Primary stat */}
      <GlassCard className="text-center py-6">
        <div className="text-5xl font-black text-accent-ink">{distText}</div>
        <div className="text-muted-foreground mt-1">{config.label}</div>
      </GlassCard>

      {/* Stats grid */}
      <div className="grid grid-cols-2 gap-3">
        <GlassCard className="flex items-center gap-3">
          <Clock className="w-8 h-8 text-blue-400 shrink-0" />
          <div>
            <div className="font-bold text-lg">{formatTime(elapsed)}</div>
            <div className="text-xs text-muted-foreground">Duration</div>
          </div>
        </GlassCard>
        <GlassCard className="flex items-center gap-3">
          <TrendingUp className="w-8 h-8 text-green-400 shrink-0" />
          <div>
            <div className="font-bold text-lg">{paceStr}</div>
            <div className="text-xs text-muted-foreground">Avg pace · {config.segmentLabel.toLowerCase()}</div>
          </div>
        </GlassCard>
        <GlassCard className="flex items-center gap-3">
          <Footprints className="w-8 h-8 text-purple-400 shrink-0" />
          <div>
            <div className="font-bold text-lg">{steps.toLocaleString()}</div>
            <div className="text-xs text-muted-foreground">Steps</div>
          </div>
        </GlassCard>
        <GlassCard className="flex items-center gap-3">
          <Flame className="w-8 h-8 text-orange-400 shrink-0" />
          <div>
            <div className="font-bold text-lg">{calories}</div>
            <div className="text-xs text-muted-foreground">Calories</div>
          </div>
        </GlassCard>
      </div>

      {/* Split chart */}
      {splitData.length > 0 && (
        <GlassCard className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Split Times</h3>
          <ResponsiveContainer width="100%" height={120}>
            <AreaChart data={splitData} margin={{ top: 5, right: 5, bottom: 0, left: -20 }}>
              <defs>
                <linearGradient id="splitGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#60a5fa" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#60a5fa" stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 10 }} />
              <YAxis tick={{ fill: '#64748b', fontSize: 10 }} />
              <Tooltip contentStyle={{ background: '#1e293b', border: 'none', borderRadius: 8, fontSize: 12 }} />
              <Area type="monotone" dataKey="time" stroke="#60a5fa" fill="url(#splitGrad)" strokeWidth={2} name="Split (s)" />
            </AreaChart>
          </ResponsiveContainer>
        </GlassCard>
      )}

      {tooShort && (
        <p role="status" className="text-center text-sm text-muted-foreground">
          Runs need at least {MIN_COMPLETED_SECONDS} seconds of active time to save.
        </p>
      )}
      {/* Actions */}
      <div className="flex gap-3 pb-6">
        <Button variant="outline" className="flex-1 rounded-xl h-12 gap-2" onClick={onClose} disabled={saving}>
          <RotateCcw className="w-4 h-4" /> Restart
        </Button>
        <Button className="flex-1 rounded-xl h-12 gap-2" onClick={saveRun} disabled={tooShort || saving || summary?.saved}>
          <Navigation className="w-4 h-4" /> {summary?.saved ? 'Saved' : saving ? 'Saving…' : 'Save Run'}
        </Button>
      </div>
    </div>
  )
}
