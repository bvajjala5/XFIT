// AI helper — talks to the Uttar Fitness AI proxy (see /worker). The Gemini API key lives on
// the proxy, never in this app. Requests are authenticated with the user's Firebase ID token.
import { auth } from './firebase';
import { track } from './usageAnalytics';

const PROXY_URL = import.meta.env.VITE_AI_PROXY_URL;

const EXERCISE_LIBRARY = {
  biceps: [
    { name: "Dumbbell Biceps Curl", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 45, notes: "Control the descent" },
    { name: "Dumbbell Hammer Curl", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 45, notes: "Keep palms facing each other" },
    { name: "Dumbbell Concentration Curl", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 45, notes: "Squeeze at the top" },
    { name: "Dumbbell Incline Curl", sets: 3, reps: "10", duration_seconds: null, rest_seconds: 60, notes: "Full stretch at bottom" },
  ],
  triceps: [
    { name: "Triceps Dip", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 45, notes: "Keep elbows tucked" },
    { name: "Dumbbell Skull Crusher", sets: 3, reps: "10", duration_seconds: null, rest_seconds: 60, notes: "Lower with control" },
    { name: "Cable Pushdown", sets: 3, reps: "15", duration_seconds: null, rest_seconds: 45, notes: "Lock out at the bottom" },
    { name: "Dumbbell Standing Triceps Extension", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 45, notes: "Stay upright" },
  ],
  chest: [
    { name: "Close-Grip Push-Up", sets: 3, reps: "15", duration_seconds: null, rest_seconds: 60, notes: "Chest to floor" },
    { name: "Barbell Bench Press", sets: 3, reps: "10", duration_seconds: null, rest_seconds: 90, notes: "Drive through heels" },
    { name: "Dumbbell Incline Bench Press", sets: 3, reps: "10", duration_seconds: null, rest_seconds: 60, notes: "Target upper chest" },
    { name: "Dumbbell Fly", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 60, notes: "Squeeze at the center" },
  ],
  back: [
    { name: "Pull-Up", sets: 3, reps: "max", duration_seconds: null, rest_seconds: 90, notes: "Chest to bar" },
    { name: "Dumbbell Bent Over Row", sets: 3, reps: "10", duration_seconds: null, rest_seconds: 60, notes: "Pull to hip" },
    { name: "Cable Close-Grip Lat Pulldown", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 60, notes: "Pull with elbows" },
    { name: "Cable Seated Row", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 60, notes: "Squeeze shoulder blades" },
  ],
  shoulders: [
    { name: "Dumbbell Standing Overhead Press", sets: 3, reps: "10", duration_seconds: null, rest_seconds: 60, notes: "Core tight" },
    { name: "Dumbbell One-Arm Lateral Raise", sets: 3, reps: "15", duration_seconds: null, rest_seconds: 45, notes: "Lead with elbows" },
    { name: "Dumbbell Front Raise", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 45, notes: "Don't swing" },
    { name: "Kneeling Cable Rear Delt Row With Rope", sets: 3, reps: "15", duration_seconds: null, rest_seconds: 45, notes: "Pull to upper chest" },
  ],
  quads: [
    { name: "Barbell Full Squat", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 90, notes: "Depth is key" },
    { name: "Lever Leg Extension", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 60, notes: "Squeeze at top" },
    { name: "Dumbbell Goblet Squat", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 60, notes: "Keep chest up" },
    { name: "Forward Lunge", sets: 3, reps: "10 per leg", duration_seconds: null, rest_seconds: 60, notes: "Drive through heel" },
  ],
  hamstrings: [
    { name: "Lever Lying Leg Curl", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 60, notes: "Squeeze hamstrings" },
    { name: "Dumbbell Romanian Deadlift", sets: 3, reps: "10", duration_seconds: null, rest_seconds: 90, notes: "Hinge at hips" },
    { name: "Barbell Straight Leg Deadlift", sets: 3, reps: "10", duration_seconds: null, rest_seconds: 90, notes: "Back flat" },
  ],
  glutes: [
    { name: "Glute Bridge With Feet On Bench", sets: 4, reps: "12", duration_seconds: null, rest_seconds: 60, notes: "Squeeze at the top" },
    { name: "Feet-Elevated Glute Bridge", sets: 3, reps: "15", duration_seconds: null, rest_seconds: 45, notes: "Drive through heels" },
    { name: "Dumbbell Single Leg Split Squat", sets: 3, reps: "10 per leg", duration_seconds: null, rest_seconds: 60, notes: "Stay balanced" },
    { name: "Dumbbell Standing Kickback", sets: 3, reps: "12 per leg", duration_seconds: null, rest_seconds: 45, notes: "Controlled movement" },
  ],
  core: [
    { name: "Side Plank", sets: 3, reps: "1", duration_seconds: 45, rest_seconds: 30, notes: "Keep body straight" },
    { name: "Lying Oblique Crunch", sets: 3, reps: "20", duration_seconds: null, rest_seconds: 30, notes: "Rotate from waist" },
    { name: "Lying Leg Raise On Bench", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 30, notes: "Lower slowly" },
    { name: "Lying Reverse Crunch", sets: 3, reps: "15", duration_seconds: null, rest_seconds: 30, notes: "Control the movement" },
  ],
  stretches: [
    { name: "Dynamic Chest Stretch", sets: 1, reps: "1", duration_seconds: 30, rest_seconds: 0, notes: "Breathe deeply" },
    { name: "Standing Lateral Neck Stretch", sets: 1, reps: "30s per side", duration_seconds: 30, rest_seconds: 0, notes: "Gentle stretch" },
    { name: "Triceps Stretch", sets: 1, reps: "30s per side", duration_seconds: 30, rest_seconds: 0, notes: "Keep elbow up" },
    { name: "Kneeling Quadriceps Stretch", sets: 1, reps: "30s per leg", duration_seconds: 30, rest_seconds: 0, notes: "Hold balance" },
    { name: "Rear Deltoid Stretch", sets: 1, reps: "30s per side", duration_seconds: 30, rest_seconds: 0, notes: "Relax shoulders" },
    { name: "Standing Lateral Stretch", sets: 1, reps: "30s per side", duration_seconds: 30, rest_seconds: 0, notes: "Breathe into the stretch" },
  ],
  fullbody: [
    { name: "Dumbbell Goblet Squat", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 60, notes: "Chest up" },
    { name: "Close-Grip Push-Up", sets: 3, reps: "12", duration_seconds: null, rest_seconds: 60, notes: "Full range of motion" },
    { name: "Half-Squat Jump", sets: 3, reps: "10", duration_seconds: null, rest_seconds: 45, notes: "Land softly" },
    { name: "Dumbbell Bent Over Row", sets: 3, reps: "10", duration_seconds: null, rest_seconds: 60, notes: "Controlled reps" },
  ]
};

async function getMockResponse(prompt = '') {
  await new Promise(resolve => setTimeout(resolve, 1500));
  const p = prompt.toLowerCase();

  if (p.includes('plan') || p.includes('weekly') || p.includes('schedule')) {
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const plan = {};

    days.forEach(day => {
      if (Math.random() < 0.3) {
        plan[day] = { type: 'rest', label: 'Rest Day' };
      } else {
        const themes = ['legs', 'upper', 'core', 'fullbody'];
        const theme = themes[Math.floor(Math.random() * themes.length)];
        const targetCat = theme === 'upper' ? 'chest' : theme;

        const lib = EXERCISE_LIBRARY[targetCat] || EXERCISE_LIBRARY.fullbody;
        const count = 3 + Math.floor(Math.random() * 3);
        const shuffled = [...lib].sort(() => 0.5 - Math.random());

        const dayExercises = shuffled.slice(0, count).map((ex, i) => ({
          ...ex, id: `ex-${day}-${i}-${Date.now()}`
        }));

        plan[day] = {
          type: 'workout',
          workout_title: `${theme.charAt(0).toUpperCase() + theme.slice(1)} Focus`,
          workout_duration: 30 + Math.floor(Math.random() * 20),
          exercises: dayExercises
        };
      }
    });

    return JSON.stringify({ type: 'plan', plan });
  }

  const targets = [];
  if (p.includes('bicep') || p.includes('arm')) targets.push('biceps');
  if (p.includes('tricep')) targets.push('triceps');
  if (p.includes('chest') || p.includes('push')) targets.push('chest');
  if (p.includes('back') || p.includes('pull')) targets.push('back');
  if (p.includes('shoulder')) targets.push('shoulders');
  if (p.includes('leg') || p.includes('quad')) targets.push('quads');
  if (p.includes('hamstring')) targets.push('hamstrings');
  if (p.includes('glute')) targets.push('glutes');
  if (p.includes('core') || p.includes('ab')) targets.push('core');

  if (targets.length === 0 || p.includes('full body') || p.includes('fullbody')) {
    targets.push('fullbody');
  }

  const exercises = [];
  targets.forEach(cat => {
    const lib = EXERCISE_LIBRARY[cat];
    const count = Math.min(lib.length, 2 + Math.floor(Math.random() * 2));
    const shuffled = [...lib].sort(() => 0.5 - Math.random());
    shuffled.slice(0, count).forEach((ex, i) => {
      exercises.push({ ...ex, id: `ex-${cat}-${i}-${Date.now()}` });
    });
  });

  // Add cool-down stretches only if requested
  if (p.includes('stretch') || p.includes('cool down') || p.includes('flexibility')) {
    const stretchLib = EXERCISE_LIBRARY.stretches;
    const stretchCount = 1 + Math.floor(Math.random() * 2);
    const shuffledStretches = [...stretchLib].sort(() => 0.5 - Math.random());
    shuffledStretches.slice(0, stretchCount).forEach((ex, i) => {
      exercises.push({ ...ex, id: `stretch-${i}-${Date.now()}` });
    });
  }

  const finalExercises = exercises.sort(() => 0.5 - Math.random());

  const workout = {
    name: p.includes('bicep') ? "Bicep Blast" : p.includes('glute') ? "Glute Growth" : "Custom AI Workout",
    estimated_duration: 20 + Math.floor(Math.random() * 20),
    estimated_calories: 200 + Math.floor(Math.random() * 200),
    difficulty: "intermediate",
    exercises: finalExercises,
  };

  return JSON.stringify(workout);
}

function aiError(message, status = 0, code = '') {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

async function idToken() {
  const user = auth.currentUser;
  if (!user) throw aiError('Please sign in to use AI features.', 401);
  return user.getIdToken();
}

export function isAIProxyConfigured() {
  return Boolean(PROXY_URL && !PROXY_URL.includes('your-proxy-url'));
}

// The coach must never pretend a failed request was answered, so real screens
// pass allowMock:false. A client timeout keeps a slow model from holding the UI
// open indefinitely while the worker tries multiple models.
export async function callAI({
  system,
  messages,
  maxTokens = 1000,
  allowMock = false,
  image = null,
  mode = 'chat',
  timeoutMs = 20000,
}) {
  const userPrompt = messages?.find((m) => m.role === 'user')?.content || '';

  if (!isAIProxyConfigured()) {
    if (allowMock) return await getMockResponse(userPrompt);
    throw aiError('The AI coach is not configured. Add VITE_AI_PROXY_URL.', 503);
  }

  track('ai_request', { mode });
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), Math.max(5000, timeoutMs)) : null;

  try {
    const token = await idToken();
    const res = await fetch(PROXY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ system, messages, maxTokens, mode, ...(image ? { image } : {}) }),
      ...(controller ? { signal: controller.signal } : {}),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      const code = data?.code || '';
      if (res.status === 429) track('ai_rate_limited', {});
      else track('ai_request_failure', { mode });
      throw aiError(data?.error || `AI error ${res.status}`, res.status, code);
    }
    if (!data.text) {
      track('ai_request_failure', { mode });
      throw aiError('No response from AI', 502);
    }

    track('ai_request_success', { mode });
    return data.text;
  } catch (err) {
    if (err.code) throw err;
    track('ai_request_failure', { mode });
    if (err.name === 'AbortError') {
      const timeout = aiError('The AI coach took too long. Try that again.', 504, 'AI_TIMEOUT');
      if (!allowMock) throw timeout;
      console.warn('AI request timed out, falling back to mock:', err);
      return await getMockResponse(userPrompt);
    }
    if (err.message?.includes('sign in')) throw err;
    if (!allowMock) throw err;
    console.warn('AI request failed, falling back to mock:', err);
    return await getMockResponse(userPrompt);
  } finally {
    if (timer) clearTimeout(timer);
  }
}