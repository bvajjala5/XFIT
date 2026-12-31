import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CameraOff, Loader2, ShieldCheck, Sparkles } from 'lucide-react'
import {
  MOVEMENTS, confidenceLabel, initialCounter, updateRepCounter,
} from '@/lib/poseCounter'

// Loaded only while the camera is on. Keeping these out of the main bundle
// means a normal workout never downloads the pose model or the WASM runtime.
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm'
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
const FRAME_MS = 50 // ~20fps is plenty for joint-angle reps and saves battery

const CONFIDENCE_COLOR = {
  good: 'bg-green-500',
  fair: 'bg-amber-500',
  low: 'bg-red-500',
}

/**
 * Compact, opt-in camera panel. All inference happens on the device; no video
 * or landmark data is uploaded. The stream, landmarker and animation frame are
 * torn down as soon as the panel closes or the component unmounts.
 */
export default function PoseRepCounter({ active, movement = 'squat', onRep, onClose, resetToken = 0, showCount = true }) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const landmarkerRef = useRef(null)
  const frameRef = useRef(0)
  const counterRef = useRef(initialCounter())
  const lastRepRef = useRef(0)
  const lastFrameRef = useRef(0)
  const onRepRef = useRef(onRep)
  const cfg = MOVEMENTS[movement] || MOVEMENTS.squat

  const [status, setStatus] = useState('idle') // idle | loading | ready | error
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [counter, setCounter] = useState(initialCounter)

  useLayoutEffect(() => {
    onRepRef.current = onRep
    return () => { onRepRef.current = null }
  }, [onRep])

  // Restart the set without reacquiring the camera or reloading the model.
  useLayoutEffect(() => {
    counterRef.current = initialCounter()
    lastRepRef.current = 0
    queueMicrotask(() => setCounter(initialCounter()))
  }, [resetToken])

  const stopAll = useCallback(() => {
    cancelAnimationFrame(frameRef.current)
    frameRef.current = 0
    const stream = streamRef.current
    if (stream) stream.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    const landmarker = landmarkerRef.current
    landmarkerRef.current = null
    if (landmarker?.close) {
      try { landmarker.close() } catch { /* already closed */ }
    }
  }, [])

  useEffect(() => {
    if (!active) {
      stopAll()
      counterRef.current = initialCounter()
      lastRepRef.current = 0
      queueMicrotask(() => {
        setCounter(initialCounter())
        setStatus('idle')
        setError('')
      })
      return undefined
    }

    let cancelled = false
    let videoTime = -1
    const resetTracking = () => {
      if (cancelled || !counterRef.current.reliable) return
      const held = updateRepCounter(counterRef.current, null, movement)
      counterRef.current = held
      setCounter(held)
      const canvas = canvasRef.current
      canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
    }
    document.addEventListener('visibilitychange', resetTracking)

    const fail = message => {
      if (cancelled) return
      cancelled = true
      clearTimeout(loadTimer)
      stopAll()
      setError(message)
      setStatus('error')
    }
    const loadTimer = setTimeout(() => fail('Camera startup timed out. Check permissions and your connection, then retry.'), 30000)
    let modelReady = false
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported')

        const vision = await import('@mediapipe/tasks-vision')
        if (cancelled) return
        const fileset = await vision.FilesetResolver.forVisionTasks(WASM_URL)
        if (cancelled) return

        const options = {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        }
        let landmarker
        try {
          landmarker = await vision.PoseLandmarker.createFromOptions(fileset, options)
        } catch {
          if (cancelled) return
          // Some older devices have no usable WebGL context.
          landmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
            ...options,
            baseOptions: { ...options.baseOptions, delegate: 'CPU' },
          })
        }
        if (cancelled) {
          landmarker?.close?.()
          return
        }
        landmarkerRef.current = landmarker
        modelReady = true

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'user', frameRate: { ideal: 24 }, width: { ideal: 640 }, height: { ideal: 480 } },
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        stream.getVideoTracks()[0]?.addEventListener('ended', () => {
          fail('Camera disconnected. Check camera access and retry.')
        }, { once: true })
        const video = videoRef.current
        if (!video) throw new Error('no video element')
        video.srcObject = stream
        await video.play()
        if (cancelled) return
        clearTimeout(loadTimer)
        lastFrameRef.current = performance.now()
        setStatus('ready')

        const draw = (landmarks) => {
          const canvas = canvasRef.current
          if (!canvas || !video.videoWidth) return
          const w = video.videoWidth, h = video.videoHeight
          if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
          const ctx = canvas.getContext('2d')
          if (!ctx) return
          ctx.clearRect(0, 0, w, h)
          if (!landmarks) return
          ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)'
          ctx.lineWidth = Math.max(2, w / 220)
          ctx.beginPath()
          for (const { start, end } of vision.PoseLandmarker.POSE_CONNECTIONS) {
            const a = landmarks[start]
            const b = landmarks[end]
            if (!a || !b || a.visibility < 0.45 || b.visibility < 0.45) continue
            ctx.moveTo(a.x * w, a.y * h)
            ctx.lineTo(b.x * w, b.y * h)
          }
          ctx.stroke()
        }

        let failures = 0
        let frameGap = FRAME_MS
        let lastDisplay = 0
        const tick = (now) => {
          if (cancelled) return
          frameRef.current = requestAnimationFrame(tick)
          if (now - lastFrameRef.current < frameGap) return
          if (video.readyState < 2 || !video.videoHeight || document.hidden || video.currentTime === videoTime) {
            if (!document.hidden && now - lastFrameRef.current > 5000) {
              return fail('Camera feed paused. Check your camera and retry.')
            }
            if (now - lastFrameRef.current > 300) resetTracking()
            return
          }
          videoTime = video.currentTime
          lastFrameRef.current = now

          let landmarks = null
          try {
            const started = performance.now()
            const result = landmarker.detectForVideo(video, now)
            // Leave room for painting and taps on slower devices.
            const cost = performance.now() - started
            frameGap = Math.min(120, Math.max(FRAME_MS, cost * 2))
            landmarks = result?.landmarks?.[0] || null
            failures = 0
          } catch {
            if (++failures >= 10) return fail('Camera tracking stopped. Retry or count with +.')
          }
          const next = updateRepCounter(counterRef.current, landmarks, movement, { now, aspectRatio: video.videoWidth / video.videoHeight })
          draw(next.reliable ? landmarks : null)
          counterRef.current = next
          // Keep inference and the skeleton live. Only the status panel
          // needs React renders, and reps should appear immediately.
          if (next.count > lastRepRef.current || now - lastDisplay >= 200) {
            setCounter(next)
            lastDisplay = now
          }
          if (next.count > lastRepRef.current) {
            const delta = next.count - lastRepRef.current
            lastRepRef.current = next.count
            onRepRef.current?.(delta, {
              now, reliable: next.reliable, confidence: next.confidence, count: next.count,
              nextMove: cfg.cueStart,
            })
          }
        }
        frameRef.current = requestAnimationFrame(tick)
      } catch (err) {
        if (cancelled) return
        if (!modelReady) return fail('Pose model unavailable. Check your connection and retry.')
        const denied = ['NotAllowedError', 'SecurityError', 'PermissionDeniedError'].includes(err?.name)
        fail(denied
          ? 'Camera blocked. Allow camera access in Settings, then retry.'
          : err?.name === 'NotFoundError'
            ? 'No camera found. Connect a camera or use manual counting.'
            : 'Camera unavailable. Close other camera apps and retry.')
      }
    }

    queueMicrotask(() => {
      if (cancelled) return
      setStatus('loading')
      setError('')
      counterRef.current = initialCounter()
      lastRepRef.current = 0
      setCounter(initialCounter())
      start()
    })
    return () => {
      cancelled = true
      clearTimeout(loadTimer)
      document.removeEventListener('visibilitychange', resetTracking)
      stopAll()
    }
  }, [active, movement, cfg.cueStart, stopAll, attempt])

  if (!active) return null

  const label = confidenceLabel(counter.confidence)

  return (
    <div className="w-full rounded-2xl border border-border/60 bg-card/80 p-2.5 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent-ink" />
          <span className="truncate text-[11px] font-bold">Camera rep counter</span>
        </div>
        {onClose && <button type="button" onClick={onClose} className="rounded-full p-1.5 text-muted-foreground hover:bg-foreground/5" aria-label="Turn off camera counter">
          <CameraOff className="h-4 w-4" />
        </button>}
      </div>

      {status === 'error' ? (
        <div className="mt-1 flex items-center gap-2">
          <p role="alert" className="flex-1 text-xs leading-snug">{error}</p>
          <button type="button" className="min-h-11 rounded-xl bg-secondary px-3 text-xs font-semibold"
            onClick={() => { setStatus('loading'); setAttempt(n => n + 1) }}>Retry camera</button>
        </div>
      ) : (
        <>
          <div className="relative mt-2 aspect-[4/3] max-h-[clamp(150px,calc(100dvh-640px),30dvh)] w-full overflow-hidden rounded-xl bg-black/70">
            <video ref={videoRef} playsInline muted className="h-full w-full object-contain" style={{ transform: 'scaleX(-1)' }} />
            <canvas ref={canvasRef} className="absolute inset-0 h-full w-full object-contain" style={{ transform: 'scaleX(-1)' }} />
            {status !== 'ready' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="text-[11px]">Loading pose model…</span>
              </div>
            )}
            {showCount && status === 'ready' && (
              <div className="absolute left-2 top-2 rounded-lg bg-black/60 px-2 py-1 text-center">
                <div className="text-xl font-black tabular-nums text-white">{counter.count}</div>
                <div className="text-[9px] font-semibold uppercase tracking-wide text-white/70">estimated reps</div>
              </div>
            )}
          </div>

          {status === 'ready' && (
            <>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Tracking</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${CONFIDENCE_COLOR[label]}`}
                    style={{ width: `${Math.round(counter.confidence * 100)}%` }}
                  />
                </div>
                <span className={`w-10 text-right text-[10px] font-bold capitalize ${label === 'good' ? 'text-green-500' : label === 'fair' ? 'text-amber-500' : 'text-red-500'}`}>{label}</span>
              </div>
              <p className="mt-1 text-[11px] font-semibold leading-snug text-foreground">
                {counter.reliable && <span className="block text-muted-foreground">{cfg.hint}</span>}
                {counter.reason === 'unstable' ? 'Movement interrupted tracking. Steady the phone.'
                  : !counter.reliable ? cfg.hint
                    : cfg.requireDescent && !counter.top ? 'Start at the top with arms extended.'
                      : counter.phase === 'armed' ? cfg.cueEnd : cfg.cueStart}
              </p>
              <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
                Rep estimates can miss movements. Tracking reflects visibility, not form.
              </p>
            </>
          )}
        </>
      )}
      <p className="mt-1.5 flex items-center gap-1 text-[9px] text-muted-foreground">
        <ShieldCheck className="h-3 w-3 shrink-0" /> On-device only — no video leaves your phone.
      </p>
    </div>
  )
}
