import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Dumbbell, Pause, Play, ChevronLeft } from 'lucide-react';

function pretty(s) {
  return String(s || '').replace(/\b\w/g, (c) => c.toUpperCase());
}

function ExerciseCard({ ex, index, quality }) {
  const [playing, setPlaying] = useState(true);
  const [showInstructions, setShowInstructions] = useState(false);
  const videoSrc = `/vital-demos/${quality}/${ex.exerciseId}.mp4`;

  return (
    <article className="overflow-hidden rounded-3xl border border-white/10 bg-[#1E1E1E] shadow-[0_12px_40px_-24px_rgba(0,0,0,0.8)]">
      <div className="grid gap-0 md:grid-cols-[minmax(0,420px)_1fr]">
        <div className="relative bg-[#141414]">
          <div className="aspect-square w-full">
            <video
              src={videoSrc}
              className="h-full w-full object-contain bg-[#141414]"
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              ref={(el) => {
                if (!el) return;
                if (playing) el.play().catch(() => {});
                else el.pause();
              }}
            />
          </div>
          <div className="absolute left-3 top-3 flex items-center gap-2">
            <span className="rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-bold text-white/90 backdrop-blur-sm">
              {index + 1} / 9
            </span>
            <span className="rounded-full bg-primary/20 px-2.5 py-1 text-[10px] font-bold text-primary backdrop-blur-sm">
              {quality}p
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="absolute bottom-3 right-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-black/60 px-3 text-[11px] font-semibold text-white backdrop-blur-sm transition-colors hover:bg-black/75"
            aria-pressed={playing}
            aria-label={playing ? 'Pause animation' : 'Play animation'}
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playing ? 'Pause' : 'Play'}
          </button>
        </div>

        <div className="flex min-w-0 flex-col p-4 md:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            {pretty(ex.bodyPart)} · {pretty(ex.category)}
          </p>
          <h2 className="mt-2 text-xl font-extrabold tracking-tight text-foreground">
            {pretty(ex.name)}
          </h2>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="rounded-full bg-primary/15 px-2.5 py-1 text-[10px] font-semibold text-primary">
              {pretty(ex.target)}
            </span>
            {(ex.secondaryMuscles || []).map((m) => (
              <span key={m} className="rounded-full bg-white/8 px-2.5 py-1 text-[10px] font-semibold text-muted-foreground ring-1 ring-white/10">
                {pretty(m)}
              </span>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 ring-1 ring-white/10">
              <Dumbbell className="h-3 w-3" /> {pretty(ex.equipment)}
            </span>
            <span className="rounded-lg bg-white/5 px-2 py-1 ring-1 ring-white/10">{pretty(ex.difficulty)}</span>
          </div>

          {ex.description?.[0] && (
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{ex.description[0]}</p>
          )}

          <div className="mt-4">
            <button
              type="button"
              onClick={() => setShowInstructions((v) => !v)}
              className="text-sm font-semibold text-accent-ink hover:underline"
            >
              {showInstructions ? 'Hide instructions' : 'Show instructions'}
            </button>
            {showInstructions && (
              <ol className="mt-2 space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground list-decimal">
                {(ex.instructions || []).map((step, i) => <li key={i}>{step}</li>)}
              </ol>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export default function VitalDemo() {
  const [exercises, setExercises] = useState([]);
  const [error, setError] = useState('');
  const [quality, setQuality] = useState('480');

  useEffect(() => {
    let alive = true;
    fetch('/vital-demos/sample.json')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => { if (alive) setExercises(Array.isArray(data) ? data : []); })
      .catch((e) => { if (alive) setError(e.message || 'Failed to load demo'); });
    return () => { alive = false; };
  }, []);

  const count = exercises.length;

  return (
    <div className="min-h-dvh-screen bg-[#141414] text-foreground">
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <Link to="/home" className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
              <ChevronLeft className="h-4 w-4" /> Back
            </Link>
            <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Vital animations preview</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">{quality}p exercise demo pack</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              Previewing {count || '…'} free-pack Vital animations at {quality}p. 480p is the default used by the app's demo player; switch to 1080p to compare quality vs file size.
            </p>
            <div className="mt-4 inline-flex rounded-2xl border border-white/10 bg-white/5 p-1">
              {['480', '1080'].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuality(q)}
                  className={`min-h-[40px] rounded-xl px-4 text-sm font-semibold transition-colors ${quality === q ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                  aria-pressed={quality === q}
                >
                  {q}p
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && <p className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">{error}</p>}

        <div className="space-y-5">
          {exercises.map((ex, i) => (
            <ExerciseCard key={`${quality}-${ex.exerciseId || ex.name}`} ex={ex} index={i} quality={quality} />
          ))}
        </div>

        {!error && exercises.length === 0 && (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-72 animate-pulse rounded-3xl bg-white/5" />
            ))}
          </div>
        )}

        <p className="mt-8 pb-4 text-center text-[11px] text-muted-foreground">
          Preview page for the Vital Animations free pack ({quality}p). 480p = {`1.8MB`} total, 1080p = {`6.9MB`} total (9 clips).
        </p>
      </div>
    </div>
  );
}
