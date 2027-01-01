import useScreenAwake from '@/hooks/useScreenAwake'
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Camera, CameraOff, Loader2, RotateCcw, ShieldCheck, Sparkles, X } from 'lucide-react'
import { analyzeForm } from '@/lib/formCheck'
import { track } from '@/lib/usageAnalytics'

// A short gap stops accidental double captures from hitting the AI proxy.
const MIN_GAP_MS = 6_000

/**
 * Full-screen camera sheet for explicit, one-off form reviews. The preview is
 * live, but Uttar AI only receives a still when the person taps Capture. It is
 * an overlay, never a route, so closing returns the user to the workout.
 * Nothing is recorded or stored by Uttar Fitness.
 */
export default function FormCheck({ open, onClose, exerciseName }) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const busyRef = useRef(false)
  const lastCheckRef = useRef(0)
  const sessionRef = useRef(0)
  const countdownTimerRef = useRef(null)

  const [phase, setPhase] = useState('starting') // starting | ready | error
  useScreenAwake(open && phase === 'ready')
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [cueError, setCueError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [countdown, setCountdown] = useState(null)

  const clearCountdown = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current)
      countdownTimerRef.current = null
    }
    setCountdown(null)
  }, [])

  const stopCamera = useCallback(() => {
    const stream = streamRef.current
    if (stream) stream.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    const video = videoRef.current
    if (video) video.srcObject = null
  }, [])

  useEffect(() => {
    if (!open) return undefined
    let cancelled = false
    sessionRef.current += 1
    busyRef.current = false
    lastCheckRef.current = 0
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current)
      countdownTimerRef.current = null
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const start = async () => {
      setPhase('starting')
      setFeedback('')
      setBusy(false)
      setError('')
      setCueError('')
      setCountdown(null)
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported')
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'user' },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (video) {
          video.srcObject = stream
          await video.play()
        }
        if (!cancelled) setPhase('ready')
      } catch (err) {
        if (cancelled) return
        stopCamera()
        const denied = ['NotAllowedError', 'SecurityError', 'PermissionDeniedError'].includes(err?.name)
        setError(denied
          ? 'Camera access is blocked. Allow camera access for this site in your browser settings, then try again.'
          : 'Could not start the camera. Close other camera apps and try again.')
        setPhase('error')
      }
    }

    start()

    return () => {
      cancelled = true
      // Ignore responses from a check that was still in flight when the sheet closed.
      sessionRef.current += 1
      clearCountdown()
      stopCamera()
      document.body.style.overflow = previousOverflow
    }
  }, [open, attempt, stopCamera, clearCountdown])

  /** Grab a small JPEG frame without interrupting the live preview. */
  const grabFrame = useCallback(() => {
    const video = videoRef.current
    if (!video?.videoWidth || !video?.videoHeight) return null

    const maxEdge = 720
    const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.75)
  }, [])

  const capture = useCallback(async () => {
    if (busyRef.current || countdownTimerRef.current || phase !== 'ready' || document.visibilityState !== 'visible') return

    const now = Date.now()
    if (now - lastCheckRef.current < MIN_GAP_MS) {
      setCueError('Wait a moment before capturing another frame.')
      return
    }

    const dataUrl = grabFrame()
    if (!dataUrl) {
      setCueError('Could not read the camera preview. Wait a moment and try again.')
      return
    }

    const session = sessionRef.current
    lastCheckRef.current = now
    busyRef.current = true
    setBusy(true)
    setCueError('')
    try {
      const text = await analyzeForm(exerciseName, dataUrl)
      if (session !== sessionRef.current) return
      setFeedback(text)
      track('form_check_capture')
    } catch (err) {
      if (session !== sessionRef.current) return
      setCueError(err?.message || 'Uttar AI could not review that frame. Try again with better light.')
    } finally {
      if (session === sessionRef.current) {
        busyRef.current = false
        setBusy(false)
      }
    }
  }, [exerciseName, grabFrame, phase])

  const captureRef = useRef(capture)
  useEffect(() => { captureRef.current = capture }, [capture])

  const startCountdown = useCallback(() => {
    if (busyRef.current || phase !== 'ready' || countdownTimerRef.current) return
    const now = Date.now()
    if (now - lastCheckRef.current < MIN_GAP_MS) {
      setCueError('Wait a moment before capturing another frame.')
      return
    }
    setCueError('')
    setCountdown(3)
    countdownTimerRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev === null) return null
        if (prev <= 1) {
          clearInterval(countdownTimerRef.current)
          countdownTimerRef.current = null
          // Capture on next tick so state is clean.
          setTimeout(() => { void captureRef.current?.() }, 0)
          return null
        }
        return prev - 1
      })
    }, 1000)
  }, [phase])

  const retry = () => setAttempt((n) => n + 1)
  const close = () => {
    clearCountdown()
    stopCamera()
    onClose()
  }

  if (!open) return null

  const showFrame = phase === 'ready'

  return createPortal(
    <AnimatePresence>
      <motion.div
        key="form-check"
        role="dialog"
        aria-modal="true"
        aria-labelledby="form-check-title"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[96] flex flex-col bg-black text-white"
      >
        <video
          ref={videoRef}
          className={`absolute inset-0 h-full w-full object-contain -scale-x-100 transition-opacity duration-300 ${phase === 'error' ? 'opacity-20' : 'opacity-100'}`}
          playsInline
          muted
          autoPlay
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/90" />

        <div className="safe-p-sm relative z-10 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/60">Form check</p>
            <h2 id="form-check-title" className="truncate font-bold">{exerciseName || 'Your exercise'}</h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Back to workout"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 backdrop-blur-md transition-colors hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-2">
          {phase === 'starting' && (
            <div className="flex flex-col items-center gap-3 text-white/80">
              <Loader2 className="h-7 w-7 animate-spin" />
              <p className="text-sm">Starting camera…</p>
            </div>
          )}

          {phase === 'error' && (
            <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-3xl bg-black/75 px-6 py-6 text-center backdrop-blur-md">
              <CameraOff className="h-8 w-8 text-white/70" />
              <p className="text-sm text-white/85">{error}</p>
              <button
                type="button"
                onClick={retry}
                className="mt-1 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black"
              >
                <RotateCcw className="h-4 w-4" /> Try again
              </button>
            </div>
          )}

          {showFrame && countdown !== null && (
            <div className="pointer-events-none flex flex-col items-center gap-2">
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-black/55 text-5xl font-black tabular-nums text-white ring-4 ring-white/60 backdrop-blur-md">
                {countdown}
              </div>
              <p className="rounded-full bg-black/55 px-4 py-1.5 text-sm font-semibold text-white backdrop-blur-md">Get into position…</p>
            </div>
          )}
        </div>

        {showFrame && (
          <div className="relative z-10 mx-auto w-full max-w-md space-y-3 rounded-t-3xl bg-black/80 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur-md">
            <div className="max-h-[28dvh] space-y-2 overflow-y-auto" role="status">
              <p className="flex items-center gap-2 text-sm font-bold"><Sparkles size={16} /> Uttar AI form review</p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-white/90">
                {feedback || 'Set your phone down in good light with your whole body in view.'}
              </p>
              {feedback && <p className="text-xs text-white/70">Guidance from one still. Motion and effort can’t be assessed.</p>}
              {cueError && <p className="text-xs text-amber-200">{cueError}</p>}
            </div>
            <p className="flex items-start gap-2 text-xs text-white/70">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Capture sends one image to Gemini for review. Uttar Fitness doesn’t store it.
            </p>
              <div className="mx-auto flex w-full max-w-sm flex-col gap-2">
                <button
                  type="button"
                  onClick={countdown !== null ? clearCountdown : startCountdown}
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-3 py-3.5 text-sm font-bold text-primary-foreground transition-transform active:scale-[0.98] disabled:opacity-60"
                >
                  {countdown !== null ? `Cancel timer (${countdown})` : busy ? 'Reviewing…' : '3s timer & review'}
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => { clearCountdown(); capture(); }}
                    disabled={busy || countdown !== null}
                    className="flex flex-[1.2] items-center justify-center gap-2 rounded-full bg-white px-3 py-3 text-sm font-semibold text-black transition-transform active:scale-[0.98] disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                    {busy ? 'Reviewing…' : 'Capture now'}
                  </button>
                  <button
                    type="button"
                    onClick={close}
                    className="flex-1 rounded-full bg-white/12 px-3 py-3 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20"
                  >
                    Done
                  </button>
                </div>
              </div>
          </div>
        )}
      </motion.div>
    </AnimatePresence>,
    document.body
  )
}
