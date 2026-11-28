import { motion } from 'framer-motion';

/**
 * Procedural, offline Jump Squat coaching loop.
 *
 * The body is drawn as vector line art; the active regions come from the
 * exercise-index muscle map passed in by ExerciseDemo. Nothing here downloads
 * an image or font, so it works in the native app with no connection.
 */

const POSES = {
  stand: {
    head: { x: 112, y: 38 },
    neck: { x: 112, y: 56 },
    shoulder: { x: 112, y: 62 },
    elbow: { x: 130, y: 77 },
    hand: { x: 146, y: 94 },
    hip: { x: 100, y: 101 },
    knee: { x: 116, y: 146 },
    ankle: { x: 108, y: 188 },
    toe: { x: 134, y: 188 },
  },
  squat: {
    head: { x: 100, y: 58 },
    neck: { x: 100, y: 74 },
    shoulder: { x: 100, y: 80 },
    elbow: { x: 122, y: 92 },
    hand: { x: 140, y: 106 },
    hip: { x: 82, y: 119 },
    knee: { x: 128, y: 144 },
    ankle: { x: 108, y: 188 },
    toe: { x: 134, y: 188 },
  },
  jump: {
    head: { x: 112, y: 24 },
    neck: { x: 112, y: 42 },
    shoulder: { x: 112, y: 48 },
    elbow: { x: 130, y: 62 },
    hand: { x: 146, y: 78 },
    hip: { x: 100, y: 88 },
    knee: { x: 120, y: 130 },
    ankle: { x: 114, y: 166 },
    toe: { x: 140, y: 166 },
  },
};

const ORDER = ['stand', 'squat', 'jump', 'stand'];
const TIMES = [0, 0.38, 0.6, 1];
const LOOP = { duration: 2.8, times: TIMES, repeat: Infinity, ease: 'easeInOut' };

const LINE = 'hsl(var(--foreground) / 0.7)';
const FAINT = 'hsl(var(--muted-foreground) / 0.28)';
const PRIMARY = 'hsl(var(--primary))';
const INK = 'hsl(var(--accent-text))';

const frame = (key) => ORDER.map((pose) => POSES[pose][key]);

function lineMotion(from, to, reduced, fromShift = [0, 0], toShift = [0, 0], opacityFrames = null, restingOpacity = 1) {
  const frames = ORDER.map((pose, i) => ({
    x1: POSES[pose][from].x + fromShift[0],
    y1: POSES[pose][from].y + fromShift[1],
    x2: POSES[pose][to].x + toShift[0],
    y2: POSES[pose][to].y + toShift[1],
    ...(opacityFrames ? { opacity: opacityFrames[i] } : {}),
  }));
  if (reduced) {
    return {
      x1: frames[0].x1, y1: frames[0].y1, x2: frames[0].x2, y2: frames[0].y2,
      ...(opacityFrames ? { animate: { opacity: restingOpacity } } : {}),
    };
  }
  return {
    initial: opacityFrames ? { opacity: opacityFrames[0] } : false,
    animate: frames,
    transition: LOOP,
  };
}

function dotMotion(key, reduced, shift = [0, 0], opacityFrames = null, restingOpacity = 1) {
  const frames = frame(key).map((point, i) => ({
    cx: point.x + shift[0],
    cy: point.y + shift[1],
    ...(opacityFrames ? { opacity: opacityFrames[i] } : {}),
  }));
  if (reduced) {
    return {
      cx: frames[0].cx, cy: frames[0].cy,
      ...(opacityFrames ? { animate: { opacity: restingOpacity } } : {}),
    };
  }
  return {
    initial: opacityFrames ? { opacity: opacityFrames[0] } : false,
    animate: frames,
    transition: LOOP,
  };
}

export default function JumpSquatDemo({ primary = [], secondary = [], compact = false, reduced = false }) {
  const worksQuads = primary.includes('quadriceps');
  const worksCalves = secondary.includes('calves');
  const worksGlutes = secondary.includes('glutes') || secondary.includes('hamstrings');

  return (
    <div
      role="img"
      aria-label="Looping line-art jump squat with the worked muscles highlighted"
      className={`relative mx-auto w-full ${compact ? 'aspect-[10/11] max-h-[190px]' : 'aspect-[10/11] max-w-[240px]'}`}
    >
      <svg viewBox="0 0 200 220" className="h-full w-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="jump-squat-floor" x1="0" x2="1">
            <stop offset="0%" stopColor={FAINT} stopOpacity="0" />
            <stop offset="50%" stopColor={FAINT} stopOpacity="1" />
            <stop offset="100%" stopColor={FAINT} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Floor and range-of-motion trails. */}
        <line x1="42" y1="196" x2="158" y2="196" stroke="url(#jump-squat-floor)" strokeWidth="1.5" />
        {!reduced && (
          <>
            <motion.path
              d="M 80 108 C 66 134 78 168 108 186"
              fill="none" stroke={PRIMARY} strokeWidth="1.4" strokeDasharray="3 7" strokeLinecap="round"
              initial={{ opacity: 0, pathLength: 0 }}
              animate={{ opacity: [0, 0.32, 0.12, 0], pathLength: [0, 1, 1, 0] }}
              transition={LOOP}
            />
            <motion.path
              d="M 108 176 C 108 148 112 122 112 96"
              fill="none" stroke={INK} strokeWidth="1.2" strokeDasharray="2 8" strokeLinecap="round"
              initial={{ opacity: 0, pathLength: 0 }}
              animate={{ opacity: [0, 0, 0.24, 0], pathLength: [0, 0, 1, 0] }}
              transition={LOOP}
            />
          </>
        )}

        {/* Far leg sits lower in the hierarchy so the working leg reads first. */}
        <motion.line {...lineMotion('hip', 'knee', reduced, [-13, 2], [-11, 2])} stroke={LINE} strokeOpacity="0.38" strokeWidth="4" strokeLinecap="round" />
        <motion.line {...lineMotion('knee', 'ankle', reduced, [-11, 2], [-8, 2])} stroke={LINE} strokeOpacity="0.38" strokeWidth="4" strokeLinecap="round" />

        {/* Head, torso and arms. */}
        <motion.circle {...dotMotion('head', reduced)} r="12" fill="hsl(var(--card))" stroke={LINE} strokeWidth="3" />
        <motion.line {...lineMotion('neck', 'shoulder', reduced)} stroke={LINE} strokeWidth="4" strokeLinecap="round" />
        <motion.line {...lineMotion('shoulder', 'hip', reduced)} stroke={LINE} strokeWidth="5" strokeLinecap="round" />
        <motion.line {...lineMotion('shoulder', 'elbow', reduced)} stroke={LINE} strokeWidth="3.5" strokeLinecap="round" />
        <motion.line {...lineMotion('elbow', 'hand', reduced)} stroke={LINE} strokeWidth="3.5" strokeLinecap="round" />

        {/* Near leg. */}
        <motion.line {...lineMotion('hip', 'knee', reduced)} stroke={LINE} strokeWidth="5" strokeLinecap="round" />
        <motion.line {...lineMotion('knee', 'ankle', reduced)} stroke={LINE} strokeWidth="5" strokeLinecap="round" />
        <motion.line {...lineMotion('ankle', 'toe', reduced)} stroke={LINE} strokeWidth="5" strokeLinecap="round" />

        {/* Active muscles and joints from the existing muscle map. */}
        {worksQuads && (
          <motion.line
            {...lineMotion('hip', 'knee', reduced, [2, 0], [2, 0], [0.25, 0.9, 0.55, 0.25], 0.55)}
            stroke={PRIMARY} strokeWidth="6" strokeLinecap="round"
          />
        )}
        {worksGlutes && (
          <motion.circle
            {...dotMotion('hip', reduced, [2, 0], [0.2, 0.75, 0.4, 0.2], 0.5)}
            r="6" fill={PRIMARY}
          />
        )}
        {worksCalves && (
          <motion.line
            {...lineMotion('knee', 'ankle', reduced, [2, 0], [2, 0], [0.18, 0.65, 0.4, 0.18], 0.45)}
            stroke={INK} strokeWidth="5" strokeLinecap="round"
          />
        )}
        {worksQuads && <motion.circle {...dotMotion('knee', reduced, [2, 0])} r="3" fill={PRIMARY} />}
        <motion.circle {...dotMotion('ankle', reduced)} r="2.5" fill="hsl(var(--muted-foreground))" />
      </svg>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center">
        {reduced ? (
          <span className="rounded-full bg-background/80 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
            Ready
          </span>
        ) : (
          <span className="grid place-items-center text-[9px] font-bold uppercase tracking-[0.16em] text-accent-ink">
            <motion.span
              className="col-start-1 row-start-1"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 1, 0, 0] }}
              transition={LOOP}
            >
              Hips back
            </motion.span>
            <motion.span
              className="col-start-1 row-start-1"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0, 1, 0] }}
              transition={LOOP}
            >
              Drive up
            </motion.span>
          </span>
        )}
      </div>
    </div>
  );
}
