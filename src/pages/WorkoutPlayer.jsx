import { accountStorage } from '@/lib/accountStorage'
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { db } from '@/lib/firestore';
import { maybePromptForReview } from '@/lib/reviewPrompt';
import { doc, getDoc } from 'firebase/firestore/lite';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Progress } from '@/components/ui/progress';
import { Trophy, X, ArrowRight, Star, Share2, Loader2, ChevronRight, AlertTriangle, Settings2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import GlassCard from '@/components/shared/GlassCard';
import NotFound from '@/components/shared/NotFound';
import useFocusTrap from '@/hooks/useFocusTrap';
import useVoiceCounter from '@/hooks/useVoiceCounter';
import { vitalDemoForExercise } from '@/lib/vitalDemos';
import WorkoutDemo from '@/components/workout/WorkoutDemo';
import FormCheck from '@/components/workout/FormCheck';
import PostWorkoutDebrief from '@/components/workout/PostWorkoutDebrief';
import AdaptiveCoachCue from '@/components/workout/AdaptiveCoachCue';
import { toast } from 'sonner';
import {
  normalizeDurationOverrides, sessionTargetSeconds,
} from '@/lib/exerciseTiming';
import { normalizePrepMode, parsePrepJson, prepareWorkoutExercises } from '@/lib/workoutPrep';
import { estimateWorkoutCalories } from '@/lib/workoutCalories';
import { expectedWorkoutSeconds, isWorkoutTooFast, MIN_WORKOUT_DURATION_RATIO } from '@/lib/workoutValidation';
import { savePR } from '@/lib/personalRecords';
import { findBuiltinWorkout } from '@/lib/workoutLibrary';
import { cacheWorkout, findCachedWorkout } from '@/lib/workoutCache';
import { saveWorkoutLog } from '@/lib/workoutLogQueue';
import HybridTracker from '@/components/workout/HybridTracker';
import PlayerSettingsMenu from '@/components/workout/PlayerSettingsMenu';
import BrandLoader from '@/components/brand/BrandLoader';
import PoseRepCounter from '@/components/workout/PoseRepCounter';
import { movementFromExercise } from '@/lib/poseCounter';
import { shareContent, dataUrlToFile } from '@/lib/shareContent';
import { track, flushAnalytics } from '@/lib/usageAnalytics';
import { haptic } from '@/lib/haptics';
import useWorkoutLogs from '@/hooks/useWorkoutLogs'
import { sessionReward } from '@/lib/progress'
import { celebrateMilestone } from '@/lib/celebrations';
import { noteActivityCompleted } from '@/lib/firstRun';
import ConfettiBurst from '@/components/shared/ConfettiBurst';
import {
  MODE_REPS, MODE_TIME, createSession, restoreSession, persistSession, workoutSessionKey,
  previousSet, recordSet, nextPosition, setExerciseMode, adjust, sessionProgress, flattenSets,
  signatureFor, firstIncomplete, setRestSeconds, completedExerciseCount,
  DEFAULT_TRANSITION_SECONDS, transitionSeconds,
} from '@/lib/workoutTracking';

function makeCompletionId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `workout-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

// ── Voice: one natural-sounding US English coach, no voice picker ──
const GOOD_US_VOICES = [
  /Microsoft (Aria|Jenny|Guy|Davis|Sonia|Ryan|Libby).*Online/i, // Edge/Windows neural voices
  /Google US English/i,
  /Ava|Zoe|Allison|Evan|Nicky/i,                                // Apple premium voices
  /Samantha|Daniel|Karen|Moira|Tessa|Serena/i,
];
function voiceScore(v) {
  if (!/^en[-_]US$/i.test(v.lang)) return -1;
  let score = 20;
  if (/premium|enhanced|natural|neural|online/i.test(v.name)) score += 60;
  const i = GOOD_US_VOICES.findIndex(r => r.test(v.name));
  if (i >= 0) score += 40 - i * 4;
  if (/compact|novelty|whisper|bad|bells|boing|organ|zarvox|trinoids|cellos|albert|fred|junior|ralph|kathy|bubbles|jester|hysterical/i.test(v.name)) score -= 100;
  if (v.localService === false) score += 5;
  return score;
}
function usEnglishVoices() {
  const all = window.speechSynthesis?.getVoices?.() || [];
  return all.map(v => ({ v, s: voiceScore(v) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).map(x => x.v);
}
function pickVoice() {
  return usEnglishVoices()[0] || null;
}

function playBeep(freq = 440, duration = 0.1) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (e) { console.warn('Audio failed', e); }
}

function cleanForSpeech(text) {
  return text
    .replace(/\bSpO2\b/gi, 'blood oxygen').replace(/(\d+)\s*x\s*(\d+)/gi, '$1 by $2')
    .replace(/\blbs\b/gi, 'pounds').replace(/\breps\b/gi, 'reps').replace(/\bmin\b/gi, 'minutes').replace(/\bsec\b/gi, 'seconds')
    .replace(/\bHIIT\b/g, 'hit').replace(/\bAMRAP\b/g, 'as many reps as possible')
    .replace(/[—–]/g, ',').replace(/\s+/g, ' ').trim();
}

let voicesReady = null;
let speechToken = 0;
function whenVoicesReady() {
  if (!voicesReady) voicesReady = new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (synth.getVoices().length) return resolve();
    const done = () => { synth.removeEventListener?.('voiceschanged', done); resolve(); };
    synth.addEventListener?.('voiceschanged', done);
    setTimeout(resolve, 1500);
  });
  return voicesReady;
}

function speakText(text, enabled = true, opts = {}) {
  if (!enabled || typeof window === 'undefined' || !window.speechSynthesis) return;
  const synth = window.speechSynthesis;
  // Cancel straight away and again once voices are ready. The token stops an
  // older scheduled line from playing after a newer one has replaced it.
  const token = ++speechToken;
  try { synth.cancel(); } catch { /* speech may already be idle */ }
  whenVoicesReady().then(() => {
    if (token !== speechToken) return;
    try { synth.cancel(); } catch { /* speech may already be idle */ }
    const u = new SpeechSynthesisUtterance(cleanForSpeech(text));
    const v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
    u.rate = opts.rate ?? 0.97; u.pitch = opts.pitch ?? 1.0; u.volume = 1.0;
    synth.speak(u);
  });
}

// iOS/Safari only allow speech after a tap: unlock it on the first touch anywhere on the page.
function unlockSpeech() {
  try { window.speechSynthesis?.speak(Object.assign(new SpeechSynthesisUtterance(' '), { volume: 0 })); } catch {}
}

const PRAISE = ['Nice work.', 'Strong.', 'Good job.', 'That’s it.', 'Keep it up.', 'Well done.'];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const motivations = ["You're crushing it.","Push through the burn.","Almost there, don't give up.","You're stronger than yesterday.","Feel the power.","Every rep counts.","Let's go."];

// Read the live accent token so exported cards match the user's chosen colour.
function shareCardAccent() {
  const raw = typeof document === 'undefined'
    ? ''
    : getComputedStyle(document.documentElement).getPropertyValue('--accent-solid').trim();
  const match = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/.exec(raw);
  if (!match) {
    return { main: '#6366f1', light: '#a855f7', faint: 'rgba(99,102,241,0.07)', glow: 'rgba(99,102,241,0.18)', watermark: 'rgba(99,102,241,0.5)' };
  }
  const [, h, s, l] = match;
  const base = `${h} ${s}% ${l}%`;
  const alpha = (value) => `hsl(${base} / ${value})`;
  return {
    main: `hsl(${base})`,
    light: `hsl(${h} ${s}% ${Math.min(88, Number(l) + 16)}%)`,
    faint: alpha(0.07),
    glow: alpha(0.18),
    watermark: alpha(0.5),
  };
}

function generateShareCard({ workoutTitle, duration, calories, rating, difficulty }) {
  const accent = shareCardAccent();
  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Background
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#07071a'); bg.addColorStop(1, '#120824');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size);

  // Subtle grid pattern
  ctx.strokeStyle = accent.faint; ctx.lineWidth = 1;
  for (let x = 0; x < size; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke(); }
  for (let y = 0; y < size; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke(); }

  // Glow
  const glow = ctx.createRadialGradient(200, 200, 0, 200, 200, 500);
  glow.addColorStop(0, accent.glow); glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, size, size);

  // Logo bar
  const accentGrad = ctx.createLinearGradient(80, 0, 500, 0);
  accentGrad.addColorStop(0, accent.main); accentGrad.addColorStop(1, accent.light);
  ctx.fillStyle = accentGrad;
  ctx.beginPath(); ctx.roundRect(80, 80, 300, 56, 16); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 36px system-ui, sans-serif';
  ctx.fillText('Uttar Fitness', 105, 118);

  // Accent line
  ctx.fillStyle = accentGrad;
  ctx.fillRect(80, 176, 460, 5);

  // Workout title
  ctx.fillStyle = '#f0f0ff'; ctx.font = 'bold 72px system-ui, sans-serif';
  const title = workoutTitle.length > 18 ? workoutTitle.slice(0, 17) + '…' : workoutTitle;
  ctx.fillText(title, 80, 290);

  // Stats
  const drawStat = (label, val, y) => {
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath(); ctx.roundRect(80, y, 420, 86, 20); ctx.fill();
    ctx.font = 'bold 40px system-ui, sans-serif'; ctx.fillStyle = '#c7d2fe'; ctx.fillText(val, 110, y + 55);
    ctx.font = '28px system-ui, sans-serif'; ctx.fillStyle = accent.main; ctx.fillText(label, 110, y + 80);
  };
  drawStat('Duration', duration, 330);
  drawStat('Calories burned', `${calories} cal`, 440);

  // Stars
  if (rating > 0) {
    ctx.font = '52px system-ui, sans-serif';
    // U+FE0E keeps these as text glyphs, so the accent fillStyle is used
    // instead of a platform colour emoji.
    ctx.fillText('★\uFE0E'.repeat(rating) + '☆\uFE0E'.repeat(5 - rating), 80, 600);
  }

  // Difficulty badge
  if (difficulty) {
    const diffColor = difficulty === 'Hard' ? '#f87171' : difficulty === 'Medium' ? '#fbbf24' : '#4ade80';
    ctx.fillStyle = diffColor + '30';
    ctx.beginPath(); ctx.roundRect(80, 625, 200, 52, 14); ctx.fill();
    ctx.fillStyle = diffColor; ctx.font = 'bold 32px system-ui, sans-serif';
    ctx.fillText(difficulty, 110, 660);
  }

  // Date
  ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.font = '32px system-ui, sans-serif';
  ctx.fillText(new Date().toLocaleDateString('en', { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' }), 80, 740);

  // Watermark
  ctx.fillStyle = accent.watermark; ctx.font = '26px system-ui, sans-serif';
  ctx.fillText('xfit-bpe.pages.dev', 80, size - 60);

  return canvas.toDataURL('image/png');
}

export default function WorkoutPlayer({ isCustom: isCustomRoute = false }) {
  const { logs: historyLogs, isSuccess: historyReady, isError: historyError } = useWorkoutLogs()
  const { id } = useParams();
  // /player/custom/:id passes isCustom as a prop (the id has no 'custom/' prefix there).
  const isCustom = isCustomRoute || id?.startsWith('custom/');
  const workoutId = isCustom ? id.replace('custom/','') : id;
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const prefs = useMemo(() => accountStorage(user?.uid), [user?.uid]);
  const storageKey = workoutSessionKey(user?.uid, workoutId, isCustom);
  const queryClient = useQueryClient();
  const customDurationsParam = searchParams.get('durations');
  const customDurations = useMemo(() => {
    if (customDurationsParam) {
      try {
        const fromUrl = normalizeDurationOverrides(JSON.parse(customDurationsParam))
        if (fromUrl) return fromUrl
      } catch { /* fall through to the locally saved values */ }
    }
    // Detail saves slider values locally. Home/plan starts now open the detail
    // page first, but older links still honor those saved values.
    try {
      return normalizeDurationOverrides(JSON.parse(prefs.getItem(`xfit_durations_${workoutId}`) || 'null'))
    } catch {
      return null
    }
  }, [customDurationsParam, workoutId, prefs]);

  // Reps/time prep comes from the pre-workout page. A URL value wins; otherwise
  // use the last saved choice so old deep links still behave consistently.
  const prepModeParam = searchParams.get('mode');
  const prepRepsParam = searchParams.get('reps');
  const prepMode = useMemo(() => {
    const fromUrl = normalizePrepMode(prepModeParam);
    if (fromUrl) return fromUrl;
    try { return normalizePrepMode(prefs.getItem(`xfit_prep_mode_${workoutId}`)); }
    catch { return null; }
  }, [prepModeParam, workoutId, prefs]);
  const customReps = useMemo(() => {
    if (prepRepsParam) return parsePrepJson(prepRepsParam);
    try { return parsePrepJson(prefs.getItem(`xfit_reps_${workoutId}`)); }
    catch { return null; }
  }, [prepRepsParam, workoutId, prefs]);
  const customSets = useMemo(() => {
    const param = searchParams.get('sets');
    if (param) return parsePrepJson(param);
    try { return parsePrepJson(prefs.getItem(`xfit_sets_${workoutId}`)); }
    catch { return null; }
  }, [searchParams, workoutId, prefs]);
  const customRests = useMemo(() => {
    const param = searchParams.get('rests');
    if (param) return parsePrepJson(param);
    try { return parsePrepJson(prefs.getItem(`xfit_rests_${workoutId}`)); }
    catch { return null; }
  }, [searchParams, workoutId, prefs]);

  // Hybrid tracking state. `session` holds one record per completed set; the
  // remaining values describe the set currently on screen.
  const [session, setSession] = useState(null);
  const [exIndex, setExIndex] = useState(0);
  const [setIndex, setSetIndex] = useState(0);
  const [phase, setPhase] = useState('work'); // work | rest | transition
  const [restLeft, setRestLeft] = useState(0);
  // Dedicated countdown so rest adjustments can never alter the transition gap.
  const [transitionLeft, setTransitionLeft] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [actual, setActual] = useState(0);
  const [weight, setWeight] = useState('');
  const [manualRevision, setManualRevision] = useState(0);
  const [poseEnabled, setPoseEnabled] = useState(false);
  const [cameraPreferred, setCameraPreferred] = useState(false);
  const cameraPreferredRef = useRef(false);
  const [tempoEnabled, setTempoEnabled] = useState(false);
  const cameraRepsRef = useRef(0);
  const lastCueRef = useRef(-1);
  const [isPaused, setIsPaused] = useState(false);
  // Fresh workouts get a short visual 3–2–1 before the timer or voice starts.
  // Resumed sessions skip it so you pick up exactly where you left off.
  const [isStarting, setIsStarting] = useState(false);
  const [startCountdown, setStartCountdown] = useState(null);
  // The animated exercise demo is opt-out: hiding it gives a quieter screen
  // and skips loading the demo clip entirely. Remember the choice.
  const [showMedia, setShowMedia] = useState(() => {
    try { return prefs.getItem('xfit_show_exercise_media') !== 'false'; }
    catch { return true; }
  });
  const toggleMedia = () => {
    if (poseEnabled) {
      cameraPreferredRef.current = false;
      setCameraPreferred(false);
      setPoseEnabled(false);
    }
    const visible = showMedia && !poseEnabled;
    try { prefs.setItem('xfit_show_exercise_media', String(!visible)); }
    catch { /* private mode: the choice just won't persist */ }
    setShowMedia(!visible);
  };
  const [isComplete, setIsComplete] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [pageHidden, setPageHidden] = useState(() => document.hidden);
  useEffect(() => {
    const update = () => setPageHidden(document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exitConfirming, setExitConfirming] = useState(false);
  const formWasPausedRef = useRef(false);
  const [totalTime, setTotalTime] = useState(0);
  const [motivation, setMotivation] = useState('');
  const [voiceEnabled, setVoiceEnabled] = useState(() => prefs.getItem('xfit_voice_enabled') !== 'false');
  const announcedRef = useRef({ exIndex:-1, countdown:false });

  const [showLogModal, setShowLogModal] = useState(false);
  const [rating, setRating] = useState(0);
  const [logDifficulty, setLogDifficulty] = useState('');
  const [workoutNotes, setWorkoutNotes] = useState('');
  const [sharing, setSharing] = useState(false);

  // PR State
  const [showPRModal, setShowPRModal] = useState(false);
  const [recentPR, setRecentPR] = useState(null);
  const [prExercise, setPrExercise] = useState(null);
  const [prValue, setPrValue] = useState('');
  const [prUnit, setPrUnit] = useState('lbs');
  const [prNotes, setPrNotes] = useState('');
  const [savingPR, setSavingPR] = useState(false);

  // Refs keep the one-second interval stable while set values change.
  const timerRef = useRef(null);
  const sessionRef = useRef(null);
  const exIndexRef = useRef(0);
  const setIndexRef = useRef(0);
  const phaseRef = useRef('work');
  const elapsedRef = useRef(0);
  const restLeftRef = useRef(0);
  const transitionLeftRef = useRef(0);
  const pendingNextRef = useRef(null);
  // Mirrored in state so the between-exercise preview can render the upcoming
  // exercise; the ref keeps restart/skip handlers synchronous.
  const [pendingNext, setPendingNext] = useState(null);
  const actualRef = useRef(0);
  const weightRef = useRef('');
  const logModalRef = useRef(null);
  const prModalRef = useRef(null);
  const [flash, setFlash] = useState(false);
  const triggerFlash = () => {
    setFlash(true);
    setTimeout(() => setFlash(false), 500);
  };

  // Count-only session guards: one start/resume and at most one drop-off per run.
  const trackedSessionKeyRef = useRef(null);
  const dropOffTrackedRef = useRef(false);
  const dropOffReadyRef = useRef(false);
  const completedRef = useRef(false);
  const finishedRef = useRef(false);
  const completionIdRef = useRef(null);
  const loggingRef = useRef(false);
  const [logging, setLogging] = useState(false);


  useEffect(() => {
    const on = () => { unlockSpeech(); window.removeEventListener('pointerdown', on); };
    window.addEventListener('pointerdown', on);
    return () => { window.removeEventListener('pointerdown', on); window.speechSynthesis?.cancel(); };
  }, []);

  const toggleVoice = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    prefs.setItem('xfit_voice_enabled', String(next));
  };

  const { data: workout, isLoading, error } = useQuery({
    queryKey: ['workout-player', workoutId, isCustom, user?.uid],
    queryFn: async () => {
      try {
        if (isCustom && user) {
          const snap = await getDoc(doc(db, 'users', user.uid, 'customWorkouts', workoutId));
          if (snap.exists()) {
            const custom = { id: snap.id, ...snap.data(), isCustom: true };
            cacheWorkout(custom, user.uid);
            return custom;
          }
        }
        // Check if it's a custom workout but the route was /player/:id instead of /player/custom/:id
        if (user) {
          const customSnap = await getDoc(doc(db, 'users', user.uid, 'customWorkouts', workoutId));
          if (customSnap.exists()) {
            const custom = { id: customSnap.id, ...customSnap.data(), isCustom: true };
            cacheWorkout(custom, user.uid);
            return custom;
          }
        }
        const snap = await getDoc(doc(db, 'workouts', workoutId));
        if (snap.exists()) {
          const remote = { id: snap.id, ...snap.data(), isCustom: false };
          cacheWorkout(remote, user?.uid);
          return remote;
        }
        return findBuiltinWorkout(workoutId) || findCachedWorkout(workoutId, user?.uid);
      } catch (error) {
        console.warn('Workout player is offline; using the cached copy.', error);
        return findCachedWorkout(workoutId, user?.uid) || findBuiltinWorkout(workoutId);
      }
    },
    enabled: !!workoutId
  });

  // Build the live list from the same prep settings the person chose on the
  // pre-workout page. Mode is decided before defaults are added so timed
  // intervals with reps+duration do not accidentally become strength sets.
  const exercises = useMemo(() => prepareWorkoutExercises(workout?.exercises || [], {
    mode: prepMode,
    reps: customReps,
    durations: customDurations,
    sets: customSets,
    rests: customRests,
  }), [workout, prepMode, customReps, customDurations, customSets, customRests]);

  // How long this workout should take. Reps-first sessions use the count-based
  // estimate; timed sessions keep using the detail-page duration sliders.
  const expectedSeconds = useMemo(() => {
    const selectedSeconds = session ? sessionTargetSeconds(session.exercises) : 0;
    return expectedWorkoutSeconds(workout, selectedSeconds);
  }, [workout, session]);

  // Calories scale from the workout's catalog duration and the time actually
  // spent. Using `expectedSeconds` here was the bug: after shortening the plan
  // with the sliders, finishing the short plan still awarded the full estimate.
  const caloriesFor = (seconds) => estimateWorkoutCalories(workout, seconds);

  // Build (or restore) the session as soon as the workout's exercise list
  // arrives. Adjusting state during render avoids a frame with no active set;
  // this is the same pattern the old timer bootstrap used.
  const [sessionKey, setSessionKey] = useState(null);
  const [sessionOrigin, setSessionOrigin] = useState(null);
  const nextSessionKey = exercises.length ? storageKey + signatureFor(exercises) : null;
  if (nextSessionKey && nextSessionKey !== sessionKey) {
    setSessionKey(nextSessionKey);
    const saved = restoreSession(exercises, storageKey);
    const resume = saved ? firstIncomplete(saved) : null;
    const resuming = Boolean(resume && !resume.done);
    const next = resuming ? saved : createSession(exercises);
    const start = resuming ? resume : { exIndex: 0, setIndex: 0 };
    setTotalTime(resuming && Number.isFinite(saved.activeSeconds) ? saved.activeSeconds : 0);
    setSessionOrigin(resuming ? 'resumed' : 'started');
    setIsStarting(!resuming);
    setStartCountdown(resuming ? null : 3);
    persistSession(next, storageKey);
    setSession(next);
    setExIndex(start.exIndex);
    setSetIndex(start.setIndex);
    setPhase('work');
    setElapsed(0);
    setRestLeft(0);
    setTransitionLeft(0);
    setPendingNext(null);
    setActual(0);
    setWeight(next.exercises[start.exIndex]?.weight || '');
    setCameraPreferred(false);
    setPoseEnabled(false);
  }

  // Checkpoint completed sets and active time without counting time away.
  const secondsRef = useRef(0);
  useEffect(() => { secondsRef.current = totalTime; }, [totalTime]);
  const saveForLater = useCallback(() => {
    if (!session || !user?.uid || !sessionProgress(session).done) return false;
    const snapshot = { ...session, activeSeconds: secondsRef.current, savedAt: Date.now() };
    if (!persistSession(snapshot, storageKey)) return false;
    try {
      const title = workout?.title || workout?.name || 'Workout';
      localStorage.setItem('xfit_resume:' + user.uid, JSON.stringify({ key: storageKey, title, search: location.search }));
      return true;
    } catch { return false; }
  }, [session, user, storageKey, workout, location.search]);

  useEffect(() => {
    if (!session || isComplete) return;
    saveForLater();
    window.addEventListener('pagehide', saveForLater);
    return () => window.removeEventListener('pagehide', saveForLater);
  }, [session, isComplete, saveForLater]);

  // Ref-only resets for a freshly loaded workout (safe outside render).
  useEffect(() => {
    if (!sessionKey) return;
    cameraRepsRef.current = 0;
    lastCueRef.current = -1;
    phaseRef.current = 'work';
    elapsedRef.current = 0;
    restLeftRef.current = 0;
    transitionLeftRef.current = 0;
    pendingNextRef.current = null;
    actualRef.current = 0;
    announcedRef.current = { exIndex: -1, countdown: false };
    cameraPreferredRef.current = false;
  }, [sessionKey]);

  // One tick per second, then release the timer. Keeping this separate from the
  // main interval means the countdown cannot consume workout time.
  useEffect(() => {
    if (!isStarting || startCountdown === null) return undefined;
    const timer = window.setTimeout(() => {
      if (startCountdown > 1) setStartCountdown(startCountdown - 1);
      else {
        setStartCountdown(null);
        setIsStarting(false);
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isStarting, startCountdown]);

  // A restored session counts as resumed; a fresh one as started. The ref guard
  // keeps StrictMode double-renders/effects from double-counting.
  useEffect(() => {
    if (!sessionKey || trackedSessionKeyRef.current === sessionKey) return;
    trackedSessionKeyRef.current = sessionKey;
    dropOffTrackedRef.current = false;
    completedRef.current = false;
    finishedRef.current = false;
    completionIdRef.current = null;
    setRecentPR(null);
    track(
      sessionOrigin === 'resumed' ? 'workout_resumed' : 'workout_started',
      { workoutType: isCustom ? 'custom' : 'builtin' },
    );
  }, [sessionKey, sessionOrigin, isCustom]);

  // Announce the exercise whenever it changes.
  useEffect(() => {
    if (!session?.exercises?.length || isComplete || isStarting) return;
    const ex = session.exercises[exIndex];
    if (!ex) return;

    announcedRef.current.countdown = false;
    if (announcedRef.current.exIndex !== exIndex) {
      announcedRef.current.exIndex = exIndex;
      const isLast = exIndex === session.exercises.length - 1;
      const amount = ex.mode === MODE_REPS ? `${ex.target} reps` : `${ex.target} seconds`;
      if (exIndex === 0) speakText(`Let’s go. First up, ${ex.name}. ${amount}.`, voiceEnabled);
      else if (isLast) speakText(`${pick(PRAISE)} Last one. ${ex.name}. ${amount}. Give it everything.`, voiceEnabled);
      else speakText(`${pick(PRAISE)} Next, ${ex.name}. ${amount}.`, voiceEnabled);
    }
  }, [exIndex, isComplete, isStarting, session, voiceEnabled]);

  useEffect(() => { sessionRef.current = session; }, [session]);
  useEffect(() => { exIndexRef.current = exIndex; }, [exIndex]);
  useEffect(() => { setIndexRef.current = setIndex; }, [setIndex]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { elapsedRef.current = elapsed; }, [elapsed]);
  useEffect(() => { restLeftRef.current = restLeft; }, [restLeft]);
  useEffect(() => { actualRef.current = actual; }, [actual]);
  useEffect(() => { weightRef.current = weight; }, [weight]);

  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const trackCompleted = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    track('workout_completed', { workoutType: isCustom ? 'custom' : 'builtin' });
  }, [isCustom]);

  const trackDropOff = useCallback((reason) => {
    if (dropOffTrackedRef.current) return;
    dropOffTrackedRef.current = true;
    track('workout_drop_off', { reason });
  }, []);

  // Leaving an unfinished run counts once. pagehide needs an explicit flush:
  // the analytics module's own pagehide listener registers before this one.
  useEffect(() => {
    // Ignore StrictMode's synchronous mount/unmount rehearsal in development.
    const readyTimer = window.setTimeout(() => { dropOffReadyRef.current = true; }, 0);
    const onPageHide = () => {
      if (!sessionRef.current || finishedRef.current || completedRef.current) return;
      trackDropOff('pagehide');
      void flushAnalytics();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearTimeout(readyTimer);
      window.removeEventListener('pagehide', onPageHide);
      if (dropOffReadyRef.current && sessionRef.current && !finishedRef.current && !completedRef.current) trackDropOff('unmount');
      dropOffReadyRef.current = false;
    };
  }, [trackDropOff]);

  // Commit the next position. Kept separate from transition handling so the
  // timer, the primary button and the skip button all land on exactly the same
  // set, even if two of them fire in the same tick.
  const commitNext = useCallback((nextSession, pos) => {
    if (!nextSession?.exercises?.[pos.exIndex]) return;
    pendingNextRef.current = null;
    setPendingNext(null);
    setExIndex(pos.exIndex); exIndexRef.current = pos.exIndex;
    setSetIndex(pos.setIndex); setIndexRef.current = pos.setIndex;
    setPhase('work'); phaseRef.current = 'work';
    setElapsed(0); elapsedRef.current = 0;
    setRestLeft(0); restLeftRef.current = 0;
    setTransitionLeft(0); transitionLeftRef.current = 0;
    setActual(0); actualRef.current = 0;
    setWeight(nextSession.exercises[pos.exIndex]?.weight || '');
    weightRef.current = nextSession.exercises[pos.exIndex]?.weight || '';
    cameraRepsRef.current = 0;
    lastCueRef.current = -1;
    // The transition line already introduced this exercise. Mark it announced
    // before the exIndex effect runs so it cannot repeat an old exercise name.
    announcedRef.current = { exIndex: pos.exIndex, countdown: false };
    setPoseEnabled(cameraPreferredRef.current);
  }, [setPendingNext, setExIndex, setSetIndex, setPhase, setElapsed, setRestLeft,
    setTransitionLeft, setActual, setWeight, setPoseEnabled]);

  // End the between-exercise break early. The pending position was saved when
  // the break started, so skipping never skips an extra exercise.
  const skipBreak = useCallback(() => {
    if (phaseRef.current !== 'transition' || !sessionRef.current || !pendingNextRef.current) return;
    const pos = pendingNextRef.current;
    playBeep(880, 0.2);
    commitNext(sessionRef.current, pos);
  }, [commitNext]);

  // Move to the next set (or exercise) after the current set has been recorded.
  const goNext = useCallback((nextSession, fromEx, fromSet) => {
    const pos = nextPosition(nextSession, fromEx, fromSet);
    persistSession(nextSession, storageKey);
    if (pos.done) {
      pendingNextRef.current = null;
      setPendingNext(null);
      setTransitionLeft(0); transitionLeftRef.current = 0;
      finishedRef.current = true;
      if (!completionIdRef.current) {
        completionIdRef.current = makeCompletionId();
        // Rating ask at the happiest moment (workout just finished);
        // the prompt module enforces count + cooldown and delays are
        // handled by the platform sheet itself.
        window.setTimeout(() => { void maybePromptForReview(); }, 2500);
      }
      speakText('Workout complete. You crushed it today.', voiceEnabled);
      haptic('finish');
      cameraPreferredRef.current = false;
      setCameraPreferred(false);
      setIsComplete(true);
      setPoseEnabled(false);
      return;
    }
    if (pos.exIndex !== fromEx) {
      triggerFlash();
      setMotivation(motivations[Math.floor(Math.random() * motivations.length)]);
      setTimeout(() => setMotivation(''), 3000);
      const seconds = transitionSeconds(DEFAULT_TRANSITION_SECONDS);
      const nextName = nextSession.exercises[pos.exIndex]?.name;
      pendingNextRef.current = pos;
      setPendingNext(pos);
      // Keep the camera preference across the transition; the next set restores it.
      setPoseEnabled(cameraPreferredRef.current);
      setPhase('transition'); phaseRef.current = 'transition';
      setRestLeft(0); restLeftRef.current = 0;
      setTransitionLeft(seconds); transitionLeftRef.current = seconds;
      // Mark the *current* exercise as announced: `setSession` above re-runs the
      // announcement effect while exIndex is still old, and without this it
      // says “Next, plank” after plank is already finished. commitNext marks
      // the new exercise once the break ends.
      announcedRef.current = { exIndex: fromEx, countdown: false };
      speakText(`Nice work. Up next, ${nextName}. Take a ${seconds} second transition.`, voiceEnabled);
      return;
    }
    commitNext(nextSession, pos);
    speakText(`Set ${pos.setIndex + 1}`, voiceEnabled);
  }, [voiceEnabled, commitNext, storageKey]);

  const finishSet = useCallback((source = 'manual') => {
    const current = sessionRef.current;
    const ex = current?.exercises[exIndexRef.current];
    if (!ex || phaseRef.current !== 'work') return;
    playBeep(440, 0.2);
    const finalSource = ex.mode === MODE_REPS && (source === 'camera' || cameraRepsRef.current > 0) ? 'camera' : 'manual';
    const record = ex.mode === MODE_REPS
      ? { actual: actualRef.current, seconds: 0, weight: weightRef.current, source: finalSource }
      : { actual: 0, seconds: Math.min(elapsedRef.current, ex.target), weight: weightRef.current, source: finalSource };
    const next = recordSet(current, exIndexRef.current, setIndexRef.current, record);
    setSession(next);
    sessionRef.current = next;
    // Persist before resting too: a reload mid-rest must not lose this set.
    persistSession(next, storageKey);
    const pos = nextPosition(next, exIndexRef.current, setIndexRef.current);
    if (!pos.done) haptic('set');
    if (!pos.done && pos.exIndex === exIndexRef.current) {
      const rest = Math.max(0, Number(ex.restSeconds ?? 30) || 0);
      if (rest <= 0) {
        goNext(next, exIndexRef.current, setIndexRef.current);
        return;
      }
      setPhase('rest'); phaseRef.current = 'rest';
      setRestLeft(rest); restLeftRef.current = rest;
      speakText(`Rest for ${rest} seconds`, voiceEnabled);
    } else {
      goNext(next, exIndexRef.current, setIndexRef.current);
    }
  }, [goNext, voiceEnabled, storageKey, setSession, setPhase, setRestLeft]);

  const skipRest = useCallback(() => {
    if (phaseRef.current !== 'rest' || !sessionRef.current) return;
    playBeep(880, 0.2);
    goNext(sessionRef.current, exIndexRef.current, setIndexRef.current);
  }, [goNext]);

  useEffect(() => {
    if (isPaused || exitConfirming || isStarting || isComplete || !session) return undefined;
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      if (!mountedRef.current) return;
      setTotalTime(t => t + 1);

      if (phaseRef.current === 'transition') {
        const next = transitionLeftRef.current - 1;
        transitionLeftRef.current = next;
        setTransitionLeft(next);
        if (next <= 0) {
          // skipBreak owns the completion beep so a click on the same tick
          // cannot produce two sounds.
          haptic('rest');
          skipBreak();
        }
        return;
      }

      if (phaseRef.current === 'rest') {
        const next = restLeftRef.current - 1;
        restLeftRef.current = next;
        setRestLeft(next);
        if (next <= 0) {
          haptic('rest');
          skipRest();
        }
        return;
      }

      const ex = sessionRef.current?.exercises[exIndexRef.current];
      if (!ex || ex.mode !== MODE_TIME) return; // rep sets advance manually

      const next = Math.min(ex.target, elapsedRef.current + 1);
      elapsedRef.current = next;
      setElapsed(next);
      if (ex.target - next === 4 && !announcedRef.current.countdown) {
        announcedRef.current.countdown = true;
        speakText('3, 2, 1', voiceEnabled, { rate: 1.0 });
      }
      if (tempoEnabled && ex.intervalSeconds > 0 && next % ex.intervalSeconds === 0) {
        playBeep(660, 0.08);
        if (next < ex.target) haptic('tap');
      }
      if (next >= ex.target) {
        triggerFlash();
        finishSet('manual');
      }
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [isPaused, exitConfirming, isStarting, isComplete, session, tempoEnabled, voiceEnabled, finishSet, skipRest, skipBreak]);

  // +/- controls nudge the underlying elapsed time or rep count. There is no
  // typed time box on the active screen: one fewer row keeps every control in
  // reach without scrolling.
  const setPrimaryValue = (value) => {
    const ex = session?.exercises[exIndex];
    if (!ex) return;
    const next = adjust(value, 0, 0, ex.target);
    if (ex.mode === MODE_REPS) {
      actualRef.current = next;
      setActual(next);
    } else {
      elapsedRef.current = next;
      setElapsed(next);
    }
    if (next >= ex.target && phaseRef.current === 'work' && !isPaused) {
      triggerFlash();
      finishSet('manual');
    }
  };

  const handleAdjust = (delta) => {
    const ex = session?.exercises[exIndex];
    if (!ex) return;
    if (ex.mode === MODE_REPS) setManualRevision(n => n + 1);
    // Timer buttons adjust time remaining, while the log records elapsed time.
    setPrimaryValue(ex.mode === MODE_REPS ? actualRef.current + delta : elapsedRef.current - delta);
  };
  const handleWeight = (value) => { weightRef.current = value; setWeight(value); };
  const handleModeChange = (mode) => {
    if (!session || phaseRef.current !== 'work' || session.exercises[exIndex]?.mode === mode) return;
    const next = setExerciseMode(session, exIndex, mode);
    setSession(next);
    sessionRef.current = next;
    persistSession(next, storageKey);
    // Keep camera/voice count preference; camera view follows support/mode automatically.
    announcedRef.current.countdown = false;
  };
  const handleDetectedRep = (camera) => {
    // Ignore late events from a completed set, an old view or a paused session.
    if (!countingActive || suspended || camera !== cameraView || document.hidden ||
        exIndex !== exIndexRef.current || setIndex !== setIndexRef.current ||
        phaseRef.current !== 'work' || finishedRef.current || actualRef.current >= exState.target) return;
    if (camera) cameraRepsRef.current++;
    setPrimaryValue(actualRef.current + 1);
    playBeep(camera ? 720 : 780, 0.06);
    haptic('tap');
  };

  const applyRestSeconds = (seconds) => {
    if (phaseRef.current !== 'rest') return;
    const value = adjust(seconds, 0, 0, 600);
    restLeftRef.current = value;
    setRestLeft(value);
    const updated = setRestSeconds(sessionRef.current, exIndexRef.current, value);
    sessionRef.current = updated;
    setSession(updated);
    persistSession(updated, storageKey);
  };
  const handleRestAdjust = (delta) => applyRestSeconds(restLeftRef.current + delta);

  // Re-entering a workout resumes its saved session. This is the explicit way
  // back to set one: clear the saved progress and rebuild every timer/ref so a
  // restarted run cannot inherit a stale rest countdown or completed set.
  const restartWorkout = useCallback(() => {
    if (!exercises.length) return;
    const fresh = createSession(exercises);
    const firstWeight = fresh.exercises[0]?.weight || '';
    persistSession(fresh, storageKey);
    sessionRef.current = fresh;
    setSession(fresh);
    setExIndex(0); exIndexRef.current = 0;
    setSetIndex(0); setIndexRef.current = 0;
    setPhase('work'); phaseRef.current = 'work';
    setElapsed(0); elapsedRef.current = 0;
    setRestLeft(0); restLeftRef.current = 0;
    setTransitionLeft(0); transitionLeftRef.current = 0;
    pendingNextRef.current = null;
    setPendingNext(null);
    setActual(0); actualRef.current = 0;
    setWeight(firstWeight); weightRef.current = firstWeight;
    setTotalTime(0);
    setIsPaused(false);
    setIsStarting(true);
    setStartCountdown(3);
    setIsComplete(false);
    setMotivation('');
    // Keep counting preferences within the same workout session.
    setPoseEnabled(cameraPreferredRef.current);
    cameraRepsRef.current = 0;
    lastCueRef.current = -1;
    announcedRef.current = { exIndex: -1, countdown: false };
    dropOffTrackedRef.current = false;
    completedRef.current = false;
    finishedRef.current = false;
    completionIdRef.current = null;
    setRecentPR(null);
    toast.success('Workout restarted from the first set.');
  }, [exercises, storageKey, setSession, setExIndex, setSetIndex, setPhase, setElapsed,
    setRestLeft, setTransitionLeft, setPendingNext, setActual, setWeight, setTotalTime,
    setIsPaused, setIsStarting, setStartCountdown, setIsComplete, setMotivation, setPoseEnabled,
    setRecentPR]);

  const handleLogWorkout = async () => {
    if (!user) { navigate('/home'); return; }
    if (loggingRef.current) return;
    if (isWorkoutTooFast(totalTime, expectedSeconds)) {
      toast.error(`This workout was completed too quickly to count. Finish at least ${formatTime(minimumSeconds)} of the ${Math.round(expectedSeconds / 60)}-minute session before logging it.`);
      return;
    }
    loggingRef.current = true;
    setLogging(true);
    try {
      if (!completionIdRef.current) completionIdRef.current = makeCompletionId();
      const { queued, id: logId } = await saveWorkoutLog(user.uid, {
        id: completionIdRef.current,
        workout_id: workoutId,
        is_custom: isCustom,
        workout_title: workout?.title||workout?.name||'',
        workout_type: workout?.type||'',
        workout_category: workout?.category||'',
        completedAt: new Date().toISOString(),
        duration_seconds: totalTime,
        // Server XP validation inputs (1.4.0): target is re-sanitized and
        // capped server-side; never trust these without the engine checks.
        target_seconds: Math.round(expectedSeconds),
        planned_sets: sessionProgress(session).total,
        calories_burned: caloriesFor(totalTime),
        exercises_completed: completedExerciseCount(session),
        sets: flattenSets(session),
        rating: rating || null,
        difficulty: logDifficulty || null,
        notes: workoutNotes.trim() || null,
      });
      // Today-counts-as-trained now: drop today's pending workout reminder.
      void import('@/lib/localReminders').then((m) => m.refreshReminderSchedule(user.uid)).catch(() => {});
      const workoutType = isCustom ? 'custom' : 'builtin';
      track('workout_logged', { workoutType, queued });
      trackCompleted();
      noteActivityCompleted(user.uid, 'workout');
      celebrateMilestone({
        logId,
        kind: 'workout',
        title: 'Workout complete!',
        subtitle: workout?.title || workout?.name || 'Session logged',
        description: queued ? 'Saved on this device. Syncs when you’re online.' : historyReady && !historyError ? sessionReward(historyLogs, logId, user.uid) : 'Saved to history.',
        icon: 'Trophy',
      });
      queryClient.invalidateQueries({ queryKey: ['workout-logs', user.uid] });
    } catch(e) {
      console.error('handleLogWorkout error:', e);
      toast.error('Could not save this workout. Please try again.');
      return;
    } finally {
      loggingRef.current = false;
      setLogging(false);
    }
    persistSession(null, storageKey);
    navigate('/home');
  };

  const handleSavePR = async () => {
    if (!prExercise || !(Number(prValue) > 0)) { toast.error('Enter a positive number.'); return; }
    setSavingPR(true);
    try {
      const savedExercise = prExercise;
      const savedValue = prValue;
      const savedUnit = prUnit;
      const savedNotes = prNotes.trim();
      const improved = await savePR(user.uid, savedExercise, savedValue, savedUnit, savedNotes);
      queryClient.invalidateQueries({ queryKey: ['personal-records', user.uid] });
      setRecentPR(improved ? { exercise: savedExercise, value: savedValue, unit: savedUnit, notes: savedNotes } : null);
      if (improved) haptic('achievement');
      else toast.success('Result saved. Your best is unchanged.');
      setShowPRModal(false);
      setPrExercise(null);
      setPrValue('');
      setPrNotes('');
    } catch (e) {
      console.error(e);
      toast.error('Failed to save PR');
    } finally {
      setSavingPR(false);
    }
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      const calories = caloriesFor(totalTime);
      const title = workout?.title || workout?.name || 'Workout';
      const duration = formatTime(totalTime);
      const dataUrl = generateShareCard({
        workoutTitle: title,
        duration,
        calories,
        rating,
        difficulty: logDifficulty,
      });
      const result = await shareContent({
        title: 'Uttar Fitness Workout Complete!',
        text: `Just finished ${title} on Uttar Fitness — ${duration}, ${calories} calories.${rating ? ` ${rating}/5 stars.` : ''}`,
        url: `${window.location.origin}/`,
        files: [dataUrlToFile(dataUrl)].filter(Boolean),
        downloadDataUrl: dataUrl,
        downloadName: 'uttar-workout.png',
      });
      if (result === 'copied') toast.success('Workout details copied — paste to share');
      else if (result === 'failed') toast.error('Could not share');
    } catch {
      toast.error('Could not share');
    } finally {
      setSharing(false);
    }
  };

  const currentExercise = exercises[exIndex] || exercises[0] || {};
  // During the between-exercise break, show the exercise we are about to do.
  // Without this the demo and title keep showing the one just finished.
  const transitionIndex = phase === 'transition' && pendingNext
    ? pendingNext.exIndex
    : null;
  const visibleIndex = transitionIndex ?? exIndex;
  const visibleExercise = exercises[visibleIndex] || currentExercise;
  const exState = session?.exercises?.[exIndex];
  const visibleMode = session?.exercises?.[visibleIndex]?.mode;
  const visibleSet = transitionIndex === null ? setIndex + 1 : 1;
  const lastSet = useMemo(() => previousSet(historyLogs, visibleExercise?.name, visibleMode, visibleSet),
    [historyLogs, visibleExercise?.name, visibleMode, visibleSet]);
  const movement = movementFromExercise(exState?.name || currentExercise?.name || '');
  const countingActive = phase === 'work' && exState?.mode === MODE_REPS && !isStarting && !isComplete;
  const suspended = isPaused || exitConfirming || formOpen || pageHidden;
  const cameraSupported = typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof WebAssembly !== 'undefined';
  const cameraView = countingActive && !!movement && cameraSupported && poseEnabled;
  const setKey = `${sessionKey || 'local'}:${exIndex}:${setIndex}`;
  const voiceCounter = useVoiceCounter({
    active: countingActive,
    suspended: suspended || cameraView,
    exerciseKey: setKey,
    resetKey: isComplete ? '__complete__' : (sessionKey || '__none__'),
    expectedRep: actual + 1,
    onCount: () => handleDetectedRep(false),
  });
  const toggleCounting = () => {
    if (!voiceCounter.enabled) {
      // A queued set announcement (or Safari's silent unlock utterance)
      // can hold the audio session or be heard as the next number.
      speechToken++;
      try { window.speechSynthesis?.cancel(); } catch { /* no active coach */ }
    }
    voiceCounter.toggle();
  };
  const togglePause = () => {
    setIsPaused(!isPaused);
    // Corrections while paused should complete the set only on resume.
    const value = exState.mode === MODE_REPS ? actualRef.current : elapsedRef.current;
    if (isPaused && phase === 'work' && value >= exState.target) finishSet('manual');
  };
  const toggleCamera = () => {
    if (!cameraView && exState.mode === MODE_TIME) handleModeChange(MODE_REPS);
    if (cameraView && !showMedia) setShowMedia(true);
    const next = !cameraView;
    cameraPreferredRef.current = next;
    setCameraPreferred(next);
    setPoseEnabled(next);
  };

  const closeLogModal = () => setShowLogModal(false);
  const closePRModal = () => setShowPRModal(false);
  useFocusTrap(logModalRef, isComplete && showLogModal, closeLogModal);
  useFocusTrap(prModalRef, isComplete && showPRModal, closePRModal);

  // Android hardware back: App.jsx dispatches this for /player/* routes.
  useEffect(() => {
    const onNativeBack = () => setExitConfirming(true);
    window.addEventListener('xfit-native-back', onNativeBack);
    return () => window.removeEventListener('xfit-native-back', onNativeBack);
  }, []);


  if (isLoading) return <div className="flex items-center justify-center min-h-dvh-screen"><BrandLoader size="lg" /></div>;
  if (error || !workout) return <NotFound
    title="Workout not found"
    message="This workout doesn’t exist, was removed, or you don’t have access to it."
    actionTo="/workouts"
    actionLabel="Browse workouts"
  />;

  // Checking form pauses the session so the timer resumes exactly where it
  // stopped when the camera sheet closes.
  const openFormCheck = () => {
    setSettingsOpen(false);
    formWasPausedRef.current = isPaused;
    setIsPaused(true);
    // Form Check needs the camera too; release the rep-counter stream first so
    // phones with a single camera don't get two competing getUserMedia calls.
    setPoseEnabled(false);
    setFormOpen(true);
  };
  const closeFormCheck = () => {
    setFormOpen(false);
    if (cameraPreferredRef.current) setPoseEnabled(true);
    if (!formWasPausedRef.current) setIsPaused(false);
  };
  const restartFromSettings = () => {
    setSettingsOpen(false);
    if (window.confirm('Restart this workout from the first set? Your saved progress will be cleared.')) restartWorkout();
  };

  // Leaving from the X must be deliberate: the saved session is cleared so the
  // next open starts fresh instead of silently resuming old progress.
  const requestExit = () => setExitConfirming(true);
  const leaveWorkout = () => {
    setExitConfirming(false);
    if (sessionRef.current) trackDropOff('back');
    persistSession(null, storageKey);
    if (location.key && location.key !== 'default') navigate(-1);
    else navigate('/home', { replace: true });
  };

  const tooFast = isWorkoutTooFast(totalTime, expectedSeconds);
  const minimumSeconds = Math.round(expectedSeconds * MIN_WORKOUT_DURATION_RATIO);
  const { done: savedSets, percent: overallProgress } = sessionProgress(session);
  const formatTime = s => `${Math.floor(s/60)}:${(s%60).toString().padStart(2,'0')}`;
  const calories = caloriesFor(totalTime);

  if (isComplete) {
    return (
      <div className="min-h-dvh-screen safe-p-lg flex items-center justify-center">
        <motion.div initial={{scale:0.8,opacity:0}} animate={{scale:1,opacity:1}} className="w-full max-w-md text-center space-y-6">
          <div className="relative mx-auto w-20">
            <div className="w-20 h-20 rounded-full bg-primary/20 flex items-center justify-center">
              <Trophy className="w-10 h-10 text-accent-ink" />
            </div>
            <ConfettiBurst className="scale-125" />
          </div>
          <div><h1 className="text-3xl font-bold">Workout complete</h1></div>
          <AnimatePresence>
            {recentPR && (
              <motion.div
                initial={{ opacity: 0, scale: 0.92, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ type: 'spring', damping: 16, stiffness: 260 }}
                role="status"
                className="relative mx-auto flex w-full max-w-sm items-center gap-3 overflow-visible rounded-2xl border border-yellow-400/40 bg-yellow-400/10 px-4 py-3 text-left"
              >
                <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-yellow-400/20 text-yellow-500">
                  <Trophy className="h-5 w-5" aria-hidden="true" />
                  <ConfettiBurst className="scale-[1.8]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-extrabold">New personal record!</span>
                  <span className="mt-0.5 block text-xs font-semibold text-yellow-600 dark:text-yellow-400">
                    {recentPR.exercise} · {recentPR.value} {recentPR.unit}
                  </span>
                  {recentPR.notes && <span className="mt-0.5 block text-[11px] text-muted-foreground">{recentPR.notes}</span>}
                </span>
              </motion.div>
            )}
          </AnimatePresence>
          <PostWorkoutDebrief
            workout={workout}
            totalTime={totalTime}
            calories={calories}
            session={session}
            tooFast={tooFast}
          />
          <div className="grid grid-cols-3 gap-2">
            <GlassCard className="px-2 py-3 text-center sm:px-4"><div className="text-lg font-bold sm:text-xl">{formatTime(totalTime)}</div><div className="text-[10px] text-muted-foreground">Duration</div></GlassCard>
            <GlassCard className="px-2 py-3 text-center sm:px-4"><div className="text-lg font-bold sm:text-xl">{calories}</div><div className="text-[10px] text-muted-foreground">Calories</div></GlassCard>
            <GlassCard className="px-2 py-3 text-center sm:px-4"><div className="text-lg font-bold sm:text-xl">{exercises.length}</div><div className="text-[10px] text-muted-foreground">Exercises</div></GlassCard>
          </div>
          {tooFast && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-left">
              <p className="flex items-center gap-2 text-xs font-semibold text-amber-500">
                <AlertTriangle className="w-4 h-4 shrink-0" /> Workout too short to count
              </p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                You finished in {formatTime(totalTime)}, but this session is set for about {Math.round(expectedSeconds / 60)} min.
                Complete at least {formatTime(minimumSeconds)} to log it.
              </p>
            </div>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
            <Button className="h-12 min-w-0 rounded-2xl px-2 text-xs font-bold disabled:opacity-50 sm:h-14 sm:px-4 sm:text-base" onClick={() => setShowLogModal(true)} disabled={tooFast}>
              {tooFast ? <>Too short<span className="hidden sm:inline"> to log</span></> : <>Log<span className="hidden sm:inline"> Workout</span> <ArrowRight className="ml-1 h-4 w-4 sm:ml-2 sm:h-5 sm:w-5" /></>}
            </Button>
            <Button variant="secondary" className="h-12 min-w-0 rounded-2xl px-2 text-xs font-bold sm:h-14 sm:px-4 sm:text-base" onClick={() => setShowPRModal(true)}>
              <Trophy className="mr-1 h-4 w-4 sm:mr-2 sm:h-5 sm:w-5" /> New PR
            </Button>
            <Button variant="secondary" size="icon" className="h-12 w-12 shrink-0 rounded-2xl sm:h-14 sm:w-14" onClick={handleShare} disabled={sharing}>
              {sharing ? <Loader2 className="h-4 w-4 animate-spin sm:h-5 sm:w-5" /> : <Share2 className="h-4 w-4 sm:h-5 sm:w-5" />}
            </Button>
          </div>
          <Button variant="ghost" className="w-full" onClick={() => { trackDropOff('skip'); persistSession(null, storageKey); navigate('/home') }}>Skip</Button>
        </motion.div>

        {/* ── LOG MODAL ── */}
        <AnimatePresence>
          {showLogModal && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center overflow-y-auto overscroll-contain bg-black/80 backdrop-blur-sm p-4"
              onClick={closeLogModal}>
              <motion.div ref={logModalRef} role="dialog" aria-modal="true" aria-labelledby="log-workout-title"
                initial={{ y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 50, opacity: 0 }}
                transition={{ type: 'spring', damping: 24, stiffness: 280 }}
                className="my-auto max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto overscroll-contain rounded-3xl border border-border/50 bg-card p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl space-y-4 focus:outline-none sm:p-6 sm:pb-6 sm:space-y-6"
                tabIndex={-1}
                onClick={event => event.stopPropagation()}>
                <div className="text-center">
                  <h2 id="log-workout-title" className="text-xl font-black">How was it?</h2>
                  <p className="text-sm text-muted-foreground mt-1">Rate your workout before logging</p>
                </div>

                {/* Star rating */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest text-center">Rating</p>
                  <div className="flex items-center justify-center gap-2">
                    {[1,2,3,4,5].map(s => (
                      <button key={s} onClick={() => setRating(s)} className="transition-transform active:scale-90">
                        <Star className={`w-9 h-9 transition-colors ${s <= rating ? 'text-yellow-400 fill-yellow-400' : 'text-muted-foreground/40'}`} />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Difficulty */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest text-center">Difficulty</p>
                  <div className="flex gap-2">
                    {['Easy','Medium','Hard'].map(d => (
                      <button key={d} onClick={() => setLogDifficulty(d)}
                        className={`flex-1 h-10 rounded-xl text-sm font-bold transition-all border ${
                          logDifficulty === d
                            ? d === 'Easy' ? 'bg-green-500/20 text-green-400 border-green-500/40'
                              : d === 'Medium' ? 'bg-yellow-500/20 text-yellow-400 border-yellow-500/40'
                              : 'bg-red-500/20 text-red-400 border-red-500/40'
                            : 'bg-secondary/40 text-muted-foreground border-transparent hover:bg-secondary'
                        }`}>
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Notes */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest">Notes (optional)</p>
                  <textarea
                    value={workoutNotes}
                    onChange={e => setWorkoutNotes(e.target.value)}
                    placeholder="How did it feel? Any PRs?"
                    rows={3}
                    maxLength={500}
                    className="w-full bg-secondary/40 border border-border/50 rounded-2xl px-3 py-2.5 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-primary/50 placeholder:text-muted-foreground/50"
                  />
                </div>

                <div className="flex gap-2">
                  <button onClick={() => setShowLogModal(false)}
                    className="flex-1 h-11 rounded-2xl bg-secondary/50 text-sm font-semibold hover:bg-secondary transition-colors">
                    Back
                  </button>
                  <button onClick={handleLogWorkout} disabled={logging}
                    className="flex-1 h-11 rounded-2xl primary-gradient text-primary-foreground text-sm font-bold active:scale-[0.98] transition-transform disabled:opacity-50">
                    {logging ? 'Saving…' : 'Save and log'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── PR MODAL ── */}
        <AnimatePresence>
          {showPRModal && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-end sm:items-center justify-center overflow-y-auto overscroll-contain bg-black/80 backdrop-blur-sm p-4"
              onClick={closePRModal}>
              <motion.div ref={prModalRef} role="dialog" aria-modal="true" aria-labelledby="pr-workout-title"
                initial={{ y: 50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 50, opacity: 0 }}
                transition={{ type: 'spring', damping: 24, stiffness: 280 }}
                className="my-auto max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto overscroll-contain rounded-3xl border border-border/50 bg-card p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl space-y-4 focus:outline-none sm:p-6 sm:pb-6 sm:space-y-6"
                tabIndex={-1}
                onClick={event => event.stopPropagation()}>
                <div className="text-center">
                  <div className="w-12 h-12 rounded-full bg-yellow-500/20 flex items-center justify-center mx-auto mb-3">
                    <Trophy className="w-6 h-6 text-yellow-500" />
                  </div>
                  <h2 id="pr-workout-title" className="text-xl font-black">New Personal Record!</h2>
                  <p className="text-sm text-muted-foreground mt-1">Celebrate your growth</p>
                </div>

                {!prExercise ? (
                  <div className="space-y-3 max-h-64 overflow-y-auto pr-2 scrollbar-none">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest text-center mb-2">Select Exercise</p>
                    {exercises.map((ex, i) => (
                      <button key={i} onClick={() => setPrExercise(ex.name)}
                        className="w-full p-3 text-left bg-secondary/40 hover:bg-primary/20 rounded-xl transition-colors flex items-center justify-between group">
                        <span className="text-sm font-medium">{ex.name}</span>
                        <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-accent-ink" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="text-center">
                      <p className="text-sm font-bold text-accent-ink">{prExercise}</p>
                    </div>
                    <div className="flex gap-2">
                      <input type="number" placeholder="Value" value={prValue}
                        onChange={e => setPrValue(e.target.value)}
                        className="flex-1 bg-background border border-border/40 rounded-xl px-3 py-2 text-sm outline-none focus:border-primary/50" />
                      <select value={prUnit} onChange={e => setPrUnit(e.target.value)}
                        className="bg-background border border-border/40 rounded-xl px-3 py-2 text-sm outline-none">
                        <option>lbs</option><option>kg</option><option>reps</option><option>sec</option><option>min</option>
                      </select>
                    </div>
                    <input placeholder="Notes (optional)" value={prNotes}
                      onChange={e => setPrNotes(e.target.value)}
                      className="w-full bg-background border border-border/40 rounded-xl px-3 py-2 text-sm outline-none focus:border-primary/50" />
                    <div className="flex gap-2">
                      <button onClick={() => setPrExercise(null)}
                        className="flex-1 h-11 rounded-2xl bg-secondary/50 text-sm font-semibold hover:bg-secondary transition-colors">
                        Back
                      </button>
                      <button onClick={handleSavePR} disabled={savingPR}
                        className="flex-1 h-11 rounded-2xl primary-gradient text-primary-foreground text-sm font-bold active:scale-[0.98] transition-transform disabled:opacity-50">
                        {savingPR ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Save Record'}
                      </button>
                    </div>
                  </div>
                )}
                <Button variant="ghost" className="w-full" onClick={() => { setShowPRModal(false); setPrExercise(null); }}>Cancel</Button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // ── ACTIVE WORKOUT ───────────────────────────────────────────────────────
  return (
    <div className={`player-surface h-dvh-screen flex flex-col overflow-hidden bg-background pt-[var(--safe-top)] pb-[var(--safe-bottom)] pl-[var(--safe-left)] pr-[var(--safe-right)] ${showMedia || cameraView ? '' : 'player--no-media'}`}>
      <AnimatePresence>
        {flash && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 0.3 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-primary pointer-events-none" />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {isStarting && (
          <motion.div
            key="start-countdown"
            role="status"
            aria-live="assertive"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-background px-6 text-center"
          >
            <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-muted-foreground">Get ready</p>
            <AnimatePresence mode="wait">
              <motion.div
                key={startCountdown}
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 1.35, opacity: 0 }}
                transition={{ duration: 0.35 }}
                className="mt-3 text-8xl font-black leading-none tabular-nums text-accent-ink sm:text-9xl"
              >
                {startCountdown}
              </motion.div>
            </AnimatePresence>
            <p className="mt-5 max-w-xs text-sm font-semibold text-foreground">{currentExercise?.name}</p>
            <p className="mt-1 text-xs text-muted-foreground">Your first set starts when the count ends.</p>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="relative z-30 flex items-center justify-center px-4 py-1">
        <button
          onClick={requestExit}
          className="glass absolute left-[max(1rem,env(safe-area-inset-left))] flex h-11 w-11 items-center justify-center rounded-full"
          aria-label="Back"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 flex-col items-center px-12 text-center">
          <div className="w-full truncate text-[13px] font-semibold text-foreground">
            {transitionIndex !== null ? 'Coming up' : exState ? `Set ${setIndex + 1} of ${exState.setCount}` : 'Preparing workout'}
          </div>
          <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {visibleIndex + 1} / {exercises.length} exercises
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen((open) => !open)}
          className="glass absolute right-[max(1rem,env(safe-area-inset-right))] flex h-11 w-11 items-center justify-center rounded-full"
          aria-label="Workout settings"
          title="Workout settings"
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
        >
          <Settings2 className="h-5 w-5 text-accent-ink" />
        </button>
        <PlayerSettingsMenu
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          onFormCheck={openFormCheck}
          showMedia={showMedia && !cameraView}
          onToggleMedia={toggleMedia}
          voiceEnabled={voiceEnabled}
          onToggleVoice={toggleVoice}
          tempoEnabled={tempoEnabled}
          onToggleTempo={() => setTempoEnabled((value) => !value)}
          tempoIntervalSeconds={Number(exState?.intervalSeconds) || 0}
          onRestart={restartFromSettings}
        />
      </div>
      <div className="px-4 pb-1">
        <div className="flex items-center justify-between text-[10px] text-muted-foreground mb-1.5">
          <span>Workout progress</span>
          <span className="tabular-nums">{overallProgress}%</span>
        </div>
        <Progress value={overallProgress} className="h-1.5 rounded-full" />
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-2">
        <div className="mx-auto flex min-h-full w-full max-w-md flex-col">
          <div className="space-y-1 text-center">
            <AnimatePresence>
              {motivation && (
                <motion.div initial={{opacity:0,scale:0.9}} animate={{opacity:1,scale:1}} exit={{opacity:0}} className="text-xs font-semibold text-accent-ink">
                  {motivation}
                </motion.div>
              )}
            </AnimatePresence>
            <AdaptiveCoachCue
              session={session}
              exState={exState}
              phase={phase}
              isPaused={isPaused}
              isComplete={isComplete}
              setIndex={setIndex}
              elapsed={elapsed}
              actual={actual}
              restLeft={restLeft}
            />
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={visibleIndex} initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-8}} className="mb-2 text-center">
              {transitionIndex !== null && <span className="block text-[10px] font-black uppercase tracking-[0.2em] text-accent-ink">Up next</span>}
              <h2 className={`font-black leading-tight ${showMedia ? 'text-lg sm:text-2xl' : 'text-xl sm:text-3xl'}`}>{visibleExercise?.name}</h2>
              {lastSet && <p className="text-xs text-accent-ink">Last time · {lastSet}</p>}
              {visibleExercise?.instructions && <p className="mx-auto mt-0.5 max-w-md text-[10px] leading-snug text-muted-foreground line-clamp-1">{visibleExercise.instructions}</p>}
            </motion.div>
          </AnimatePresence>

          {transitionIndex !== null && !showMedia && vitalDemoForExercise(visibleExercise?.name) && (
            <Button variant="outline" className="mx-auto mb-2 min-h-11 rounded-xl" onClick={toggleMedia}>
              Show animation
            </Button>
          )}

          {exState ? (
            <HybridTracker
              exercise={exState}
              phase={phase}
              restLeft={restLeft}
              transitionLeft={transitionLeft}
              elapsed={elapsed}
              actual={actual}
              weight={weight}
              paused={isPaused}
              poseEnabled={cameraView}
              cameraPreferred={cameraPreferred}
              cameraSupported={cameraSupported}
              movement={movement}
              voiceSupported={voiceCounter.supported}
              voiceEnabled={voiceCounter.enabled}
              voiceStatus={voiceCounter.status}
              onVoiceToggle={toggleCounting}
              expanded={!showMedia && !cameraView}
              setIndex={setIndex}
              isLastExercise={exIndex === exercises.length - 1}
              onPoseToggle={toggleCamera}
              onAdjust={handleAdjust}
              onWeightChange={handleWeight}
              onModeChange={handleModeChange}
              onCompleteSet={() => finishSet('manual')}
              onSkipRest={skipRest}
              onSkipBreak={skipBreak}
              onRestAdjust={handleRestAdjust}
              onPauseToggle={togglePause}
            />
          ) : (
            <div className="flex justify-center py-12"><BrandLoader size="md" /></div>
          )}

          {cameraView ? (
            <div className="mx-auto w-full max-w-sm py-[var(--player-gap)]">
              {suspended ? (
                <p className="text-center text-sm text-muted-foreground">Camera paused</p>
              ) : (
                <PoseRepCounter key={setKey} active movement={movement} total={actual} resetToken={manualRevision}
                  onRep={() => handleDetectedRep(true)} />
              )}
            </div>
          ) : showMedia && !formOpen && (
            <div className={`flex shrink-0 items-start justify-center py-[var(--player-gap)] ${transitionIndex !== null ? '[--player-demo:clamp(140px,32dvh,300px)]' : ''}`}>
              <WorkoutDemo compact paused={isPaused} exerciseName={visibleExercise?.name} />
            </div>
          )}
        </div>
      </div>

      <FormCheck open={formOpen} exerciseName={visibleExercise?.name} onClose={closeFormCheck} />

      <AlertDialog open={exitConfirming} onOpenChange={setExitConfirming}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Leave this workout?</AlertDialogTitle>
            <AlertDialogDescription>
              {savedSets > 0 ? 'Save completed sets on this device or discard this session. An unfinished set will restart.' : 'No completed sets yet. Leaving will reset this session.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="sm:flex-wrap">
            <AlertDialogCancel className="rounded-xl">Keep going</AlertDialogCancel>
            {savedSets > 0 && <AlertDialogAction className="rounded-xl" onClick={() => {
              if (saveForLater()) navigate('/home', { replace: true });
              else toast.error('Couldn’t save on this device. Keep this tab open.');
            }}>Save for later</AlertDialogAction>}
            <AlertDialogAction className="rounded-xl" onClick={leaveWorkout}>Discard session</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
