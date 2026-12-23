# Self-shot exercise videos — plan

Replace stock demo animations with real clips shot by Bhanu, website
first, then the Android app (videos are served remotely from the
website, never bundled into the APK — 50 clips would bloat it).
Registry: `src/lib/exerciseVideos.js` (50 entries, `file: null` until
each clip lands). Processing: background removal (person + the
equipment in use are kept, room is stripped), ping-pong loop for
seamless replay, transparent animated WebP at 420px for web demos.

## Filming specs (every clip)

- Portrait 1080×1920, phone on tripod, **static** — no panning
- Whole body in frame with headroom; show the equipment being used
- 3–5 clean reps, 3–6 seconds total
- Same spot/lighting per setup (black mat for bodyweight consistency)
- File name = slug exactly (e.g. `standard-push-up.mp4`)
- Deliver by dropping files into `~/Desktop/xfit/media/incoming/`
  on this Mac (or a Drive link) — not into git directly

## Batches (10 at a time)

Processing + integration is ~3–4 min per clip on my side, and filming
10 clips is about an hour with setup changes between equipment
groups. Ten per batch keeps each review cycle tight.

**Batch 1 — bodyweight essentials (10):**
standard-push-up, bodyweight-squat, reverse-lunge, glute-bridge,
forearm-plank, dead-bug, standing-calf-raise, burpee,
mountain-climbers, bicycle-crunch

**Batch 2 — remaining bodyweight (15):**
wide-push-up, diamond-push-up, pike-push-up, archer-push-up,
pseudo-planche-push-up, scapular-push-up, jump-squat, walking-lunge,
side-lunge, curtsy-lunge, single-leg-glute-bridge, wall-sit,
side-plank, hollow-body-hold, leg-raises

**Batch 3 — barbell + bench + rack (12):**
barbell-back-squat, barbell-romanian-deadlift, barbell-bent-over-row,
barbell-overhead-press, barbell-hip-thrust, barbell-bench-press,
dumbbell-incline-press, pull-up, chin-up, hanging-knee-raise,
hanging-leg-raise, chest-dip

**Batch 4 — cable / dumbbell / plyo (13):**
cable-lat-pulldown, cable-tricep-pushdown, cable-face-pull,
cable-bicep-curl, cable-woodchopper, dumbbell-goblet-squat,
dumbbell-lateral-raise, dumbbell-hammer-curl, dumbbell-single-arm-row,
dumbbell-bulgarian-split-squat, box-jump, step-up, medicine-ball-slam

## Equipment filter rule (implemented in workoutRecommendation.js)

Suggestions score by exercise-level subset: a workout whose every
exercise's equipment tags are ⊆ what the user owns ranks highest;
workouts missing exactly one piece on 1–2 exercises (the swap zone,
e.g. bench → plyo box for hip thrusts) rank next; the rest sink.
Bodyweight (`none`) is always satisfiable. Registry tags in
`src/lib/exerciseVideos.js` are the per-exercise source of truth.

## Equipment taxonomy (1.6.10)

`none` Bodyweight/None (always available) · `power_rack` ·
`pull_up_bar` · `dip_bars` · `cable_pulley` · `barbell` · `bench` ·
`dumbbells` · `plyo_box` · `medicine_ball`. Stored legacy ids (`pullup_bar`,
`kettlebell`, `bands`, `mat`) normalize in `src/lib/equipment.js`.
