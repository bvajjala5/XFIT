import { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion'
import { MapContainer, TileLayer, Polyline, Circle, useMap } from 'react-leaflet'
import { Button } from '@/components/ui/button'
import { formatDistance, formatPace, normalizeDistanceUnit, paceLabel, splitLabel, splitMeters, unitConfig } from '@/lib/distanceUnits'
import { Play, Pause, Square, Navigation, Footprints, Flame } from 'lucide-react'
import { track } from '@/lib/usageAnalytics'
import { VITAL_DEMOS } from '@/lib/vitalDemos'
import 'leaflet/dist/leaflet.css'

const RUN_DEMO = VITAL_DEMOS.find((d) => String(d.name || '').toLowerCase() === 'run') || null

// Map auto-pan to latest position
function MapFollower({ position }) {
  const map = useMap()
  useEffect(() => {
    if (position) map.setView(position, map.getZoom())
  }, [position, map])
  return null
}

// Haversine distance in meters
function haversine(a, b) {
  const R = 6371000
  const dLat = ((b[0] - a[0]) * Math.PI) / 180
  const dLon = ((b[1] - a[1]) * Math.PI) / 180
  const lat1 = (a[0] * Math.PI) / 180
  const lat2 = (b[0] * Math.PI) / 180
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))
}

// Color path by pace (min/km). Keep ranges generous so walking/jogging reads clearly.
function getPaceColor(pace) {
  if (!pace || !Number.isFinite(pace)) return '#94a3b8' // unknown - gray
  if (pace > 9) return '#94a3b8'  // easy/walk - gray
  if (pace > 7) return '#fb923c'  // moderate - orange
  if (pace > 5.5) return '#4ade80' // good - green
  return '#60a5fa'                // fast - blue
}

function paceFromWindow(points, windowMs = 20000) {
  if (!Array.isArray(points) || points.length < 2) return 0
  const end = points[points.length - 1]
  let start = points[0]
  for (let i = points.length - 2; i >= 0; i--) {
    start = points[i]
    if ((end.timestamp - start.timestamp) >= windowMs) break
  }
  const dt = (end.timestamp - start.timestamp) / 1000
  if (dt < 5) return 0
  let meters = 0
  const startIdx = Math.max(0, points.indexOf(start))
  for (let i = startIdx + 1; i < points.length; i++) {
    meters += haversine(points[i - 1].pos, points[i].pos)
  }
  if (meters < 5) return 0
  return (dt / 60) / (meters / 1000) // min/km
}

export default function RunTracker({ onComplete, onStatusChange, fullScreen = false, unit = 'miles' }) {
  const distanceUnit = normalizeDistanceUnit(unit)
  const splitDist = splitMeters(distanceUnit)

  const [status, setStatus] = useState('idle') // idle | running | paused | done
  const [positions, setPositions] = useState([]) // [{lat, lng, timestamp, pace}]
  const [currentPos, setCurrentPos] = useState(null)
  const [elapsed, setElapsed] = useState(0) // seconds
  const [distance, setDistance] = useState(0) // meters
  const [steps, setSteps] = useState(0)
  const [splits, setSplits] = useState([]) // [{index, meters, label, time}]
  const [calories, setCalories] = useState(0)
  const [gpsError, setGpsError] = useState(null)
  const [gpsAccuracy, setGpsAccuracy] = useState(null)
  const [currentPace, setCurrentPace] = useState(0) // min/km

  const watchIdRef = useRef(null)
  const timerRef = useRef(null)
  const stepCountRef = useRef(0)
  const lastStepTimeRef = useRef(0)
  const splitDistRef = useRef(0)
  const startTimeRef = useRef(null)
  const positionsRef = useRef([])
  const distanceRef = useRef(0)
  const caloriesRef = useRef(0)
  const elapsedRef = useRef(0)

  // Keep the page header in sync with the tracker: it is only shown while idle.
  useEffect(() => {
    if (onStatusChange) onStatusChange(status)
  }, [status, onStatusChange])

  // Format elapsed time
  const formatTime = (s) => {
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const sec = s % 60
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  }

  const distText = formatDistance(distance, distanceUnit)
  const paceStr = formatPace(elapsed, distance, distanceUnit)
  const livePaceStr = currentPace > 0 ? formatPace(currentPace * 60, 1000, distanceUnit) : '—'

  // Step detection via DeviceMotion
  const handleMotion = useCallback((e) => {
    if (status !== 'running') return
    const acc = e.accelerationIncludingGravity
    if (!acc) return
    const mag = Math.sqrt(acc.x ** 2 + acc.y ** 2 + acc.z ** 2)
    const now = Date.now()
    if (mag > 12 && now - lastStepTimeRef.current > 300) {
      lastStepTimeRef.current = now
      stepCountRef.current += 1
      setSteps(stepCountRef.current)
    }
  }, [status, setSteps])

  useEffect(() => {
    window.addEventListener('devicemotion', handleMotion)
    return () => window.removeEventListener('devicemotion', handleMotion)
  }, [handleMotion])

  // Timer
  useEffect(() => {
    if (status === 'running') {
      timerRef.current = setInterval(() => {
        elapsedRef.current += 1
        setElapsed(elapsedRef.current)
      }, 1000)
    } else {
      clearInterval(timerRef.current)
    }
    return () => clearInterval(timerRef.current)
  }, [status])

  // GPS tracking
  useEffect(() => {
    if (status === 'running') {
      if (!navigator.geolocation) return
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const accuracy = Number(pos?.coords?.accuracy)
          if (Number.isFinite(accuracy)) setGpsAccuracy(accuracy)
          // Skip very inaccurate fixes; they create fake distance jumps.
          if (Number.isFinite(accuracy) && accuracy > 60) {
            setGpsError(`Weak GPS signal (±${Math.round(accuracy)}m). Move to open sky for better tracking.`)
            return
          }
          setGpsError(null)
          const newPt = [pos.coords.latitude, pos.coords.longitude]
          const previous = positionsRef.current[positionsRef.current.length - 1]

          if (!previous) {
            const firstPoint = { pos: newPt, pace: 0, timestamp: pos.timestamp }
            positionsRef.current = [firstPoint]
            setPositions(positionsRef.current)
            setCurrentPos(newPt)
            return
          }

          const d = haversine(previous.pos, newPt)
          const dtSec = Math.max(0.5, (pos.timestamp - (previous.timestamp || pos.timestamp)) / 1000)
          if (d < 2) return // ignore tiny jitter
          const speedMps = d / dtSec
          // Ignore impossible jumps from GPS glitches.
          if (d > 80 && speedMps > 12) return
          if (speedMps > 18) return

          const newDist = distanceRef.current + d
          distanceRef.current = newDist
          const newCalories = Math.round((newDist / 1000) * 62) // rough running estimate
          caloriesRef.current = newCalories
          setDistance(newDist)
          setCalories(newCalories)

          // Splits, measured in the user's preferred distance unit.
          const totalSplitDistance = splitDistRef.current + d
          if (totalSplitDistance >= splitDist) {
            splitDistRef.current = totalSplitDistance - splitDist
            setSplits((sp) => {
              const index = sp.length + 1
              return [...sp, { index, meters: splitDist, label: splitLabel(index, distanceUnit), time: elapsedRef.current }]
            })
          } else {
            splitDistRef.current = totalSplitDistance
          }

          const segPace = (dtSec / 60) / (d / 1000) // min/km
          const point = { pos: newPt, pace: Number.isFinite(segPace) ? segPace : 0, timestamp: pos.timestamp }
          const next = [...positionsRef.current, point]
          positionsRef.current = next
          setPositions(next)
          setCurrentPos(newPt)
          setCurrentPace(paceFromWindow(next))
        },
        (err) => {
          console.warn('GPS error', err)
          setGpsError(err?.code === 1
            ? 'Location permission denied — enable location access to track distance.'
            : 'Waiting for a GPS signal — distance may be inaccurate.')
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
      )
    } else {
      if (watchIdRef.current) {
        navigator.geolocation.clearWatch(watchIdRef.current)
        watchIdRef.current = null
      }
    }
    return () => {
      if (watchIdRef.current) navigator.geolocation.clearWatch(watchIdRef.current)
    }
  }, [status, distanceUnit, splitDist])

  // Wake Lock
  useEffect(() => {
    let lock = null
    if (status === 'running' && 'wakeLock' in navigator) {
      navigator.wakeLock.request('screen').then((l) => { lock = l }).catch(() => {})
    }
    return () => { if (lock) lock.release() }
  }, [status])

  function startRun() {
    track('run_started', { source: 'gps' })
    startTimeRef.current = Date.now()
    positionsRef.current = []
    distanceRef.current = 0
    caloriesRef.current = 0
    elapsedRef.current = 0
    splitDistRef.current = 0
    stepCountRef.current = 0
    setPositions([])
    setDistance(0)
    setElapsed(0)
    setSteps(0)
    setSplits([])
    setCalories(0)
    setCurrentPace(0)
    setGpsAccuracy(null)
    if (!navigator.geolocation) {
      setGpsError('GPS is not available on this device.')
      setStatus('running')
      return
    }
    setGpsError(null)
    setStatus('running')
  }

  function pauseRun() {
    setStatus('paused')
  }

  function resumeRun() {
    setStatus('running')
  }

  function finishRun() {
    setStatus('done')
    const finalDistance = distanceRef.current
    const finalElapsed = elapsedRef.current
    const summary = {
      distance: finalDistance,
      elapsed: finalElapsed,
      steps: stepCountRef.current,
      calories: caloriesRef.current,
      pace: finalDistance > 0 && finalElapsed > 0 ? (finalElapsed / 60) / (finalDistance / 1000) : 0, // stored as min/km
      distanceUnit,
      splits,
      route: positionsRef.current.map((p) => p.pos),
      startTime: startTimeRef.current,
      avgPace: finalDistance > 0 && finalElapsed > 0 ? (finalElapsed / 60) / (finalDistance / 1000) : 0,
    }
    if (onComplete) onComplete(summary)
  }

  const pathSegments = positions.reduce((acc, pt, i) => {
    if (i === 0) return acc
    const prev = positions[i - 1]
    acc.push({ points: [prev.pos, pt.pos], color: getPaceColor(pt.pace) })
    return acc
  }, [])

  if (status === 'idle') {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center gap-4 overflow-y-auto overscroll-contain p-4 text-center sm:gap-8 sm:p-6">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="h-16 w-16 shrink-0 rounded-full bg-primary/20 flex items-center justify-center shadow-xl shadow-primary/10 sm:h-24 sm:w-24"
        >
          <Navigation className="w-12 h-12 text-accent-ink" />
        </motion.div>
        <div className="space-y-2">
          <h2 className="text-3xl font-black tracking-tight">Start a Run</h2>
          <p className="text-muted-foreground text-sm max-w-[260px] mx-auto leading-relaxed">
            GPS tracking • live pace • auto {unitConfig(distanceUnit).short} splits
          </p>
        </div>
        <Button onClick={startRun} size="lg" className="h-14 w-40 shrink-0 gap-3 rounded-full text-lg font-bold shadow-lg shadow-primary/20 transition-transform active:scale-95 sm:h-16 sm:w-44 sm:text-xl">
          <Play className="w-6 h-6 fill-current" /> Go
        </Button>
        <p className="max-w-[280px] text-[11px] leading-relaxed text-muted-foreground">
          For best accuracy, run outdoors with location on. Weak GPS points are filtered out automatically.
        </p>
      </div>
    )
  }

  return (
    <div className={`relative flex flex-col ${fullScreen ? 'h-full w-full' : 'h-auto'}`}>
      {RUN_DEMO && (
        <div className="absolute left-[max(0.75rem,env(safe-area-inset-left))] top-[calc(0.75rem+var(--safe-top))] z-20 overflow-hidden rounded-2xl bg-[#F7F7F8] shadow-lg ring-1 ring-black/10">
          <video
            src={RUN_DEMO.video}
            poster={RUN_DEMO.poster}
            className="h-20 w-20 object-contain bg-[#F7F7F8] sm:h-24 sm:w-24"
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-label="Running animation"
          />
        </div>
      )}
      {gpsError && (
        <div className="absolute left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] top-[calc(6.25rem+var(--safe-top))] z-20 rounded-xl bg-red-500/15 border border-red-400/30 px-3 py-2 text-xs text-red-200">
          {gpsError}
        </div>
      )}
      {/* Map */}
      <div className={`${fullScreen ? 'absolute inset-0 z-0' : 'h-[400px] rounded-2xl overflow-hidden relative z-0'}`}>
        {currentPos ? (
          <MapContainer center={currentPos} zoom={17} style={{ height: '100%', width: '100%' }} zoomControl={false} scrollWheelZoom={false}>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapFollower position={currentPos} />
            {pathSegments.map((seg, i) => (
              <Polyline key={i} positions={seg.points} color={seg.color} weight={4} opacity={0.9} />
            ))}
            <Circle center={currentPos} radius={5} color="#60a5fa" fillColor="#60a5fa" fillOpacity={1} />
          </MapContainer>
        ) : (
          <div className="h-full w-full bg-secondary/30 flex items-center justify-center">
            <div className="text-center text-muted-foreground">
              <Navigation className="w-8 h-8 mx-auto mb-2 animate-pulse" />
              <p className="text-sm">Acquiring GPS...</p>
            </div>
          </div>
        )}
      </div>

      {/* Stats overlay */}
      <div className={`${fullScreen ? 'absolute bottom-0 left-0 right-0 z-10 max-h-[72dvh] overflow-y-auto overscroll-contain pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:max-h-[80dvh]' : 'relative z-10 space-y-4 p-4'} space-y-4 bg-gradient-to-t from-background via-background/80 to-transparent`}>
        {/* Primary stats */}
        <div className="grid grid-cols-3 gap-3">
          <div className="glass rounded-2xl p-3 text-center">
            <div className="text-2xl font-black">{distText}</div>
            <div className="text-[10px] text-muted-foreground">{unitConfig(distanceUnit).short}</div>
          </div>
          <div className="glass rounded-2xl p-3 text-center">
            <div className="text-2xl font-black">{formatTime(elapsed)}</div>
            <div className="text-[10px] text-muted-foreground">TIME</div>
          </div>
          <div className="glass rounded-2xl p-3 text-center">
            <div className="text-2xl font-black">{paceStr}</div>
            <div className="text-[10px] text-muted-foreground">AVG {paceLabel(distanceUnit)}</div>
          </div>
        </div>

        {/* Secondary stats */}
        <div className="grid grid-cols-3 gap-3">
          <div className="glass rounded-2xl p-3 text-center">
            <div className="text-lg font-black">{livePaceStr}</div>
            <div className="text-[10px] text-muted-foreground">CURRENT PACE</div>
          </div>
          <div className="glass rounded-2xl p-3 flex items-center gap-2">
            <Footprints className="w-4 h-4 text-green-400 shrink-0" />
            <div><div className="font-bold">{steps.toLocaleString()}</div><div className="text-[10px] text-muted-foreground">Steps</div></div>
          </div>
          <div className="glass rounded-2xl p-3 flex items-center gap-2">
            <Flame className="w-4 h-4 text-orange-400 shrink-0" />
            <div><div className="font-bold">{calories}</div><div className="text-[10px] text-muted-foreground">Calories</div></div>
          </div>
        </div>

        {gpsAccuracy != null && (
          <p className="px-1 text-[10px] text-muted-foreground">
            GPS accuracy: ±{Math.round(gpsAccuracy)}m{gpsAccuracy <= 15 ? ' · good' : gpsAccuracy <= 35 ? ' · ok' : ' · weak'}
          </p>
        )}

        {/* Splits */}
        {splits.length > 0 && (
          <div className="glass rounded-2xl p-3 space-y-1 max-h-32 overflow-y-auto">
            <p className="text-xs text-muted-foreground uppercase tracking-wider mb-2">Splits</p>
            {splits.map((sp) => (
              <div key={sp.index} className="flex justify-between text-sm">
                <span className="text-muted-foreground">{sp.label}</span>
                <span className="font-mono font-semibold">{formatTime(sp.time)}</span>
              </div>
            ))}
          </div>
        )}

        {/* Controls */}
        <div className="flex gap-3">
          {status === 'running' ? (
            <Button variant="outline" className="flex-1 rounded-xl h-14 gap-2" onClick={pauseRun}>
              <Pause className="w-5 h-5" /> Pause
            </Button>
          ) : (
            <Button className="flex-1 rounded-xl h-14 gap-2" onClick={resumeRun}>
              <Play className="w-5 h-5 fill-current" /> Resume
            </Button>
          )}
          <Button variant="destructive" className="rounded-xl h-14 px-6 gap-2" onClick={finishRun}>
            <Square className="w-4 h-4 fill-current" /> Finish
          </Button>
        </div>
      </div>
    </div>
  )
}
