import useScreenAwake from '@/hooks/useScreenAwake'
import { useState, useEffect, useRef, useCallback } from 'react';
import { startWorkoutLiveActivity, updateWorkoutLiveActivity, endWorkoutLiveActivity } from '@/lib/workoutLiveActivity'
import { motion } from 'framer-motion'
import { MapContainer, TileLayer, Polyline, Circle, useMap } from 'react-leaflet'
import { Button } from '@/components/ui/button'
import { formatDistance, formatPace, normalizeDistanceUnit, paceLabel, splitLabel, splitMeters, unitConfig } from '@/lib/distanceUnits'
import { Play, Pause, Square, Navigation, Footprints, Flame } from 'lucide-react'
import { track } from '@/lib/usageAnalytics'
import { VITAL_DEMOS } from '@/lib/vitalDemos'
import { activeSeconds, trackFix, paceFromWindow, splitTimes } from '@/lib/runTracking'
import { estimateRunCalories } from '@/lib/workoutCalories'
import { isNativeRunTrackingAvailable, startNativeRunTracking, pauseNativeRunTracking, resumeNativeRunTracking, stopNativeRunTracking, getNativeRunState, addNativeRunStateListener, addNativeRunLocationListener, addNativeRunErrorListener } from '@/lib/nativeRunTracking'
import { profileMetFactor, weightKgFromProfile } from '@/lib/workoutCalories'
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

// Color path by pace (min/km). Keep ranges generous so walking/jogging reads clearly.
function getPaceColor(pace) {
  if (!pace || !Number.isFinite(pace)) return '#94a3b8' // unknown - gray
  if (pace > 9) return '#94a3b8'  // easy/walk - gray
  if (pace > 7) return '#fb923c'  // moderate - orange
  if (pace > 5.5) return '#4ade80' // good - green
  return '#60a5fa'                // fast - blue
}

function compassHeading(event) {
  if (typeof event?.webkitCompassHeading === 'number' && !Number.isNaN(event.webkitCompassHeading)) {
    return ((event.webkitCompassHeading % 360) + 360) % 360
  }
  if (typeof event?.alpha === 'number' && !Number.isNaN(event.alpha)) {
    // absolute orientation: alpha is degrees counter-clockwise from north.
    if (event.absolute === true || event.type === 'deviceorientationabsolute') {
      return ((360 - event.alpha) % 360 + 360) % 360
    }
  }
  return null
}

export default function RunTracker({ onComplete, onStatusChange, fullScreen = false, unit = 'miles', calorieProfile = null }) {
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
  const [gpsStale, setGpsStale] = useState(false)
  const [currentPace, setCurrentPace] = useState(0) // min/km
  const [heading, setHeading] = useState(null) // degrees from north, clockwise

  const activeMsRef = useRef(0)
  const sinceRef = useRef(null)
  const lastFixAtRef = useRef(0)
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

  // Real-time compass for the pre-run screen. Uses iOS webkitCompassHeading when
  // available, otherwise absolute deviceorientation alpha.
  useEffect(() => {
    if (status !== 'idle') return undefined
    const onOrientation = (event) => {
      const next = compassHeading(event)
      if (next == null) return
      setHeading(next)
    }
    window.addEventListener('deviceorientationabsolute', onOrientation, true)
    window.addEventListener('deviceorientation', onOrientation, true)
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrientation, true)
      window.removeEventListener('deviceorientation', onOrientation, true)
    }
  }, [status])

  const requestCompass = useCallback(async () => {
    try {
      const DOE = typeof DeviceOrientationEvent !== 'undefined' ? DeviceOrientationEvent : null
      if (DOE && typeof DOE.requestPermission === 'function') {
        const permission = await DOE.requestPermission()
        if (permission !== 'granted') return false
      }
      return true
    } catch {
      return false
    }
  }, [])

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

  const calorieProfileRef = useRef(calorieProfile)
  useEffect(() => { calorieProfileRef.current = calorieProfile }, [calorieProfile])
  const runCalories = useCallback(
    (seconds, meters) => estimateRunCalories(meters, seconds, { profile: calorieProfileRef.current }),
    [],
  )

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
    if (status !== 'running') return
    sinceRef.current = Date.now()
    const tick = () => {
      elapsedRef.current = activeSeconds(activeMsRef.current, sinceRef.current, Date.now())
      setElapsed(elapsedRef.current)
      const nextCalories = runCalories(elapsedRef.current, distanceRef.current)
      if (nextCalories !== caloriesRef.current) {
        caloriesRef.current = nextCalories
        setCalories(nextCalories)
      }
      if (Date.now() - positionsRef.current.at(-1)?.timestamp > 20000) setCurrentPace(0)
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => {
      clearInterval(timer)
      if (sinceRef.current != null) activeMsRef.current += Date.now() - sinceRef.current
      sinceRef.current = null
    }
  }, [status, runCalories])

  // Restore native run state if the app was reopened while a run was active.
  useEffect(() => {
    if (!isNativeRunTrackingAvailable()) return
    let cancelled = false
    void (async () => {
      const s = await getNativeRunState()
      if (cancelled || !s) return
      if (s.status === 'running' || s.status === 'paused') {
        distanceRef.current = Number(s.distanceMeters) || 0
        caloriesRef.current = Number(s.calories) || 0
        elapsedRef.current = Number(s.elapsedSeconds) || 0
        setDistance(distanceRef.current)
        setCalories(caloriesRef.current)
        setElapsed(elapsedRef.current)
        setCurrentPace(Number(s.currentPaceMinPerKm) || 0)
        if (s.status === 'paused') {
          setStatus('paused')
        } else {
          lastFixAtRef.current = Date.now()
          setStatus('running')
        }
      }
    })()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    let cancelled = false
    let segmentStart = true

    const applyNativeState = (s) => {
      if (cancelled || !s) return
      const dist = Number(s.distanceMeters) || 0
      const secs = Number(s.elapsedSeconds) || 0
      const cal = Number(s.calories) || 0
      const pace = Number(s.currentPaceMinPerKm) || 0
      distanceRef.current = dist
      elapsedRef.current = secs
      caloriesRef.current = cal
      setDistance(dist)
      setElapsed(secs)
      setCalories(cal)
      setCurrentPace(pace)
      if (s.lastFixEpochMs) lastFixAtRef.current = Number(s.lastFixEpochMs)
      if (s.status === 'running') setGpsStale(!s.lastFixEpochMs || (Date.now() - Number(s.lastFixEpochMs) > 15000))
    }

    const handlePos = (pos) => {
      if (cancelled || sinceRef.current == null) return
      const accuracy = Number(pos?.coords?.accuracy)
      if (Number.isFinite(accuracy)) setGpsAccuracy(accuracy)
      // Skip very inaccurate fixes; they create fake distance jumps.
      if (Number.isFinite(accuracy) && accuracy > 60) {
        segmentStart = true
        setGpsError(`Weak GPS signal (±${Math.round(accuracy)}m). Move to open sky for better tracking.`)
        return
      }
      setGpsError(null)
      const previous = positionsRef.current.at(-1)
      const point = trackFix(previous, pos, segmentStart, activeSeconds(activeMsRef.current, sinceRef.current, Date.now()))
      if (!point) {
        // We got a GPS fix but it was filtered (stationary/duplicate). Treat as fresh signal.
        lastFixAtRef.current = Date.now()
        setGpsStale(false)
        if (segmentStart || distanceRef.current === 0) setCurrentPace(0)
        return
      }
      segmentStart = false
      lastFixAtRef.current = Date.now()
      setGpsStale(false)
      const d = point.meters
      const newDist = distanceRef.current + d
      distanceRef.current = newDist
      const newCalories = runCalories(elapsedRef.current, newDist)
      caloriesRef.current = newCalories
      setDistance(newDist)
      setCalories(newCalories)

      // Splits, measured in the user's preferred distance unit.
      const { times, remaining } = splitTimes(splitDistRef.current, d, splitDist, previous?.elapsed, point.elapsed)
      splitDistRef.current = remaining
      if (times.length) {
        setSplits((sp) => [...sp, ...times.map((time, offset) => {
          const index = sp.length + offset + 1
          return { index, meters: splitDist, label: splitLabel(index, distanceUnit), time }
        })])
      }

      const next = [...positionsRef.current, point]
      positionsRef.current = next
      setPositions(next)
      setCurrentPos(point.pos)
      setCurrentPace(paceFromWindow(next))
    }
    const handleErr = (err) => {
      if (cancelled) return
      setCurrentPace(0)
      setGpsStale(true)
      if (err?.code === 1) {
        const started = positionsRef.current.length > 0
        setGpsError(started
          ? 'Location permission is blocked. Set location to “While Using” (or “Always” for background tracking), then resume.'
          : 'Location is blocked. Allow location in site settings, then try again.')
        if (started) pauseRun()
        else setStatus('idle')
      } else {
        segmentStart = true
        setGpsError('GPS signal lost. Move to open sky. Tracking will retry automatically.')
      }
    }

    if (status === 'running') {
      // Prefer native foreground-service/plugin on Android/iOS for screen-off tracking.
      if (isNativeRunTrackingAvailable()) {
        let stateHandle = null
        let locationHandle = null
        let errorHandle = null
        void (async () => {
          stateHandle = await addNativeRunStateListener((s) => {
            applyNativeState(s)
          })
          locationHandle = await addNativeRunLocationListener((data) => {
            // map marker only; stats come from native stateUpdate
            if (cancelled) return
            const lat = Number(data?.lat); const lng = Number(data?.lng)
            if (Number.isFinite(lat) && Number.isFinite(lng)) setCurrentPos([lat, lng])
            const acc = Number(data?.accuracy)
            if (Number.isFinite(acc)) setGpsAccuracy(acc)
            lastFixAtRef.current = Date.now()
          })
          errorHandle = await addNativeRunErrorListener(() => {
            handleErr({ code: 2 })
          })
          // Pull latest state immediately (covers time spent screen-off).
          const s = await getNativeRunState()
          if (!cancelled && s) applyNativeState(s)
        })()
        return () => {
          cancelled = true
          void stateHandle?.remove?.()
          void locationHandle?.remove?.()
          void errorHandle?.remove?.()
        }
      }

      if (!navigator.geolocation) return
      const watchId = navigator.geolocation.watchPosition(
        handlePos,
        handleErr,
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
      )
      return () => {
        cancelled = true
        navigator.geolocation.clearWatch(watchId)
      }
    }
  }, [status, distanceUnit, splitDist, runCalories])

  useScreenAwake(status === 'running')

  // Mark GPS as stale when no fresh fix arrives while running.
  useEffect(() => {
    if (status !== 'running') return undefined
    const id = window.setInterval(() => {
      const last = lastFixAtRef.current
      const stale = !last || (Date.now() - last) > 15000
      setGpsStale(stale)
      if (stale) setCurrentPace(0)
    }, 3000)
    return () => window.clearInterval(id)
  }, [status])

  // Mirror active run into the OS Live Activity / ongoing notification.
  const liveStartedRef = useRef(false)
  const liveBusyRef = useRef(false)
  const livePendingRef = useRef(null)
  useEffect(() => {
    const active = status === 'running' || status === 'paused'
    if (!active) {
      if (liveStartedRef.current) {
        liveStartedRef.current = false
        livePendingRef.current = null
        void endWorkoutLiveActivity()
      }
      return
    }
    const dist = formatDistance(distance, distanceUnit)
    const pace = distance > 0 && elapsed > 0 ? formatPace(elapsed, distance, distanceUnit) : '—'
    const payload = {
      workoutTitle: 'Run',
      exerciseName: 'Outdoor Run',
      detail: `${dist} · ${pace} ${paceLabel(distanceUnit)}`,
      phase: status === 'paused' ? 'paused' : 'work',
      isPaused: status === 'paused',
      timerMode: 'elapsed',
      timerSeconds: Math.max(0, elapsed),
      timerTotalSeconds: Math.max(1, elapsed),
      exerciseIndex: 0,
      exerciseCount: 1,
      setNumber: 1,
      setCount: 1,
    }
    livePendingRef.current = payload
    if (liveBusyRef.current) return
    liveBusyRef.current = true
    void (async () => {
      try {
        while (livePendingRef.current) {
          const next = livePendingRef.current
          livePendingRef.current = null
          if (liveStartedRef.current) await updateWorkoutLiveActivity(next)
          else { liveStartedRef.current = true; await startWorkoutLiveActivity(next) }
        }
      } finally {
        liveBusyRef.current = false
      }
    })()
  }, [status, elapsed, distance, distanceUnit])

  useEffect(() => () => {
    if (!liveStartedRef.current) return
    liveStartedRef.current = false
    livePendingRef.current = null
    void endWorkoutLiveActivity()
  }, [])

  function startRun() {
    void requestCompass()
    if (!navigator.geolocation && !isNativeRunTrackingAvailable()) {
      setGpsError('Location tracking is unavailable. Open this site in a browser with location access.')
      return
    }
    track('run_started', { source: isNativeRunTrackingAvailable() ? 'native_gps' : 'gps' })
    startTimeRef.current = Date.now()
    positionsRef.current = []
    distanceRef.current = 0
    caloriesRef.current = 0
    activeMsRef.current = 0
    elapsedRef.current = 0
    splitDistRef.current = 0
    stepCountRef.current = 0
    lastFixAtRef.current = Date.now()
    setCurrentPos(null)
    setPositions([])
    setDistance(0)
    setElapsed(0)
    setSteps(0)
    setSplits([])
    setCalories(0)
    setCurrentPace(0)
    setGpsAccuracy(null)
    setGpsError(null)
    setGpsStale(false)
    setStatus('running')
    void startNativeRunTracking({ weightKg: weightKgFromProfile(calorieProfile), profileFactor: profileMetFactor(calorieProfile) })
  }

  function pauseRun() {
    setCurrentPace(0)
    if (!isNativeRunTrackingAvailable()) {
      if (sinceRef.current != null) activeMsRef.current += Date.now() - sinceRef.current
      sinceRef.current = null
      elapsedRef.current = activeSeconds(activeMsRef.current, null, Date.now())
      setElapsed(elapsedRef.current)
    }
    setStatus('paused')
    void pauseNativeRunTracking()
  }

  function resumeRun() {
    lastFixAtRef.current = Date.now()
    setGpsStale(false)
    setStatus('running')
    void resumeNativeRunTracking({ weightKg: weightKgFromProfile(calorieProfile), profileFactor: profileMetFactor(calorieProfile) })
  }

  function finishRun() {
    setStatus('done')
    void stopNativeRunTracking()
    const finalDistance = distanceRef.current
    const finalElapsed = isNativeRunTrackingAvailable()
      ? (elapsedRef.current || 0)
      : activeSeconds(activeMsRef.current, sinceRef.current, Date.now())
    const finalCalories = isNativeRunTrackingAvailable()
      ? (caloriesRef.current || 0)
      : runCalories(finalElapsed, finalDistance)
    caloriesRef.current = finalCalories
    const summary = {
      distance: finalDistance,
      elapsed: finalElapsed,
      steps: stepCountRef.current,
      calories: finalCalories,
      pace: finalDistance > 0 && finalElapsed > 0 ? (finalElapsed / 60) / (finalDistance / 1000) : 0, // stored as min/km
      distanceUnit,
      splits,
      route: positionsRef.current.map((p) => p.pos),
      startTime: startTimeRef.current,
      completedAt: new Date().toISOString(),
      avgPace: finalDistance > 0 && finalElapsed > 0 ? (finalElapsed / 60) / (finalDistance / 1000) : 0,
    }
    if (onComplete) onComplete(summary)
  }

  const pathSegments = positions.reduce((acc, pt, i) => {
    if (i === 0 || pt.segmentStart) return acc
    const prev = positions[i - 1]
    acc.push({ points: [prev.pos, pt.pos], color: getPaceColor(pt.pace) })
    return acc
  }, [])

  if (status === 'idle') {
    const headingLabel = heading == null
      ? 'Compass'
      : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(heading / 45) % 8]
    return (
      <div className="h-full w-full flex flex-col items-center justify-center gap-4 overflow-y-auto overscroll-contain p-4 text-center sm:gap-8 sm:p-6">
        <motion.button
          type="button"
          onClick={() => { void requestCompass() }}
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-primary/20 shadow-xl shadow-primary/10 sm:h-24 sm:w-24"
          aria-label={heading == null ? 'Enable compass' : `Compass heading ${Math.round(heading)} degrees`}
          title={heading == null ? 'Tap to enable compass' : `${headingLabel} ${Math.round(heading)}°`}
        >
          <div className="absolute inset-1 rounded-full border border-primary/20" />
          <span className="absolute top-1.5 text-[9px] font-bold text-accent-ink/80">N</span>
          <span className="absolute bottom-1.5 text-[8px] font-semibold text-muted-foreground/70">S</span>
          <span className="absolute left-2 text-[8px] font-semibold text-muted-foreground/70">W</span>
          <span className="absolute right-2 text-[8px] font-semibold text-muted-foreground/70">E</span>
          <motion.div
            animate={{ rotate: heading == null ? 0 : -heading }}
            transition={{ type: 'spring', stiffness: 120, damping: 20 }}
            className="flex items-center justify-center"
          >
            <Navigation className="h-10 w-10 text-accent-ink sm:h-12 sm:w-12" />
          </motion.div>
        </motion.button>
        <div className="space-y-2">
          <h2 className="text-3xl font-black tracking-tight">Start a Run</h2>
          <p className="text-muted-foreground text-sm max-w-[260px] mx-auto leading-relaxed">
            GPS tracking • live pace • auto {unitConfig(distanceUnit).short} splits
          </p>
          <p className="text-[11px] font-medium text-accent-ink/90">
            {heading == null ? 'Tap compass to enable direction' : `${headingLabel} ${Math.round(heading)}°`}
          </p>
        </div>
        {gpsError && <p role="alert" className="max-w-xs text-sm text-destructive">{gpsError}</p>}
        <Button onClick={startRun} size="lg" className="h-14 w-40 shrink-0 gap-3 rounded-full text-lg font-bold shadow-lg shadow-primary/20 transition-transform active:scale-95 sm:h-16 sm:w-44 sm:text-xl">
          <Play className="w-6 h-6 fill-current" /> {gpsError ? 'Try again' : 'Go'}
        </Button>
        <p className="max-w-[280px] text-[11px] leading-relaxed text-muted-foreground">
          For best accuracy, run outdoors with location on. Weak GPS points are filtered out automatically.
        </p>
        <p className="max-w-[280px] text-[11px] leading-relaxed text-amber-500/90">
          Background tracking may pause if location is set to “While Using”. For screen-off runs, allow “Always” location when prompted.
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
        <div className="absolute left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] top-[calc(6.25rem+var(--safe-top))] z-20 rounded-xl bg-card border border-destructive/50 px-3 py-2 text-sm text-foreground">
          {gpsError}
        </div>
      )}
      {!gpsError && status === 'running' && gpsStale && (
        <div className="absolute left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] top-[calc(6.25rem+var(--safe-top))] z-20 rounded-xl bg-card border border-amber-500/50 px-3 py-2 text-sm text-foreground">
          GPS paused / waiting for signal. Distance and pace won’t update until GPS returns.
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
              <p className="text-sm">
                {status === 'paused'
                  ? 'Run paused'
                  : gpsError
                    ? 'No location yet'
                    : gpsStale
                      ? 'GPS paused / waiting for signal…'
                      : 'Finding your location…'}
              </p>
              {status === 'running' && !gpsError && <p className="mt-1 px-4 text-xs" role="status">{gpsStale ? 'Move to open sky. Distance/pace will resume when GPS returns.' : 'Allow location access. Distance starts at the first GPS fix.'}</p>}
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
            {splits.map((sp, i) => (
              <div key={sp.index} className="flex justify-between text-sm">
                <span className="text-muted-foreground">{sp.label}</span>
                <span className="font-mono font-semibold">{formatTime(sp.time - (splits[i - 1]?.time || 0))}</span>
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
