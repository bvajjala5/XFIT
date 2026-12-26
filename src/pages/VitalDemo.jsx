import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, Dumbbell, Pause, Play, Search } from 'lucide-react';
import { VITAL_DEMOS } from '@/lib/vitalDemos';
import { useAuth } from '@/lib/AuthContext';
import {
  allowedVitalDemos, equipmentWarningText, exerciseEquipmentStatus,
} from '@/lib/workoutPersonalization';

const EMPTY_PROFILE = {};

function pretty(s) {
  return String(s || '').replace(/\b\w/g, (c) => c.toUpperCase());
}

function ExerciseCard({ ex, index, missingLabels = [] }) {
  const [playing, setPlaying] = useState(true);
  const [showInstructions, setShowInstructions] = useState(false);

  return (
    <article className="overflow-hidden rounded-3xl border border-border/50 bg-card shadow-sm">
      <div className="grid gap-0 md:grid-cols-[minmax(0,420px)_1fr]">
        <div className="relative bg-[#F7F7F8]">
          <div className="aspect-square w-full">
            <video
              src={ex.video}
              className="h-full w-full object-contain bg-[#F7F7F8]"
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
          <div className="mt-2 flex items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-0.5 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 px-1.5 text-xs font-bold leading-none text-accent-ink"
            >
              {index + 1}
            </span>
            <h2 className="text-xl font-extrabold tracking-tight text-foreground">
              {ex.name}
            </h2>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {ex.target && (
              <span className="rounded-full bg-primary/15 px-2.5 py-1 text-[10px] font-semibold text-primary">
                {pretty(ex.target)}
              </span>
            )}
            {(ex.secondaryMuscles || []).map((m) => (
              <span key={m} className="rounded-full bg-secondary px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
                {pretty(m)}
              </span>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1 rounded-lg bg-secondary px-2 py-1">
              <Dumbbell className="h-3 w-3" /> {ex.equipmentLabel || pretty(ex.equipment)}
            </span>
            <span className="rounded-lg bg-secondary px-2 py-1">{pretty(ex.difficulty)}</span>
          </div>
          {missingLabels.length > 0 && (
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-amber-600 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Needs equipment you might not have: {missingLabels.join(', ')}</span>
            </p>
          )}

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
  const { userData } = useAuth();
  const profile = userData || EMPTY_PROFILE;
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(24);
  const [showGear, setShowGear] = useState(false);

  const { compatible, gear, gearLabels } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = !q ? VITAL_DEMOS : VITAL_DEMOS.filter((ex) => {
      const hay = [ex.name, ex.bodyPart, ex.target, ex.equipmentLabel, ex.category, ...(ex.secondaryMuscles || [])].join(' ').toLowerCase();
      return hay.includes(q);
    });
    const allowed = new Set(allowedVitalDemos(profile).map((ex) => ex.name));
    const compatibleList = matches.filter((ex) => allowed.has(ex.name));
    const gearList = matches.filter((ex) => !allowed.has(ex.name));
    const labels = [...new Set(gearList.flatMap((ex) => exerciseEquipmentStatus(ex, profile).missingLabels))];
    return { compatible: compatibleList, gear: gearList, gearLabels: labels };
  }, [query, profile]);

  const filtered = showGear ? [...compatible, ...gear] : compatible;
  const shown = filtered.slice(0, visible);

  return (
    <div className="min-h-dvh-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <Link to="/home" className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
              <ChevronLeft className="h-4 w-4" /> Back
            </Link>
            <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Exercise library</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">Exercise demos</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {VITAL_DEMOS.length} exercises with clean demos for form and setup.
            </p>
          </div>
        </div>

        <div className="relative mb-5 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setVisible(24); }}
            placeholder="Search exercises..."
            className="h-11 w-full rounded-2xl border border-border bg-card pl-10 pr-4 text-sm text-foreground outline-none ring-primary/30 focus:ring-2"
          />
        </div>

        {gear.length > 0 && (
          <div role="note" className="mb-5 space-y-2 rounded-2xl border border-amber-400/35 bg-amber-400/10 p-3 text-xs text-amber-700 dark:text-amber-300">
            <p className="flex items-start gap-2 leading-relaxed">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{equipmentWarningText(gearLabels).replace('workouts', 'exercises')}</span>
            </p>
            <button
              type="button"
              onClick={() => { setShowGear((value) => !value); setVisible(24); }}
              aria-expanded={showGear}
              className="soft-button min-h-[36px] border-amber-500/30 bg-amber-500/10 px-3 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/20 dark:text-amber-200"
            >
              {showGear ? 'Hide exercises needing equipment' : `View more exercises (${gear.length})`}
            </button>
          </div>
        )}

        <p className="mb-4 text-xs text-muted-foreground">
          {filtered.length} {filtered.length === 1 ? 'exercise' : 'exercises'}
          {!showGear && gear.length > 0 ? ` matching your equipment · ${gear.length} more need equipment` : ''}
        </p>

        {shown.length === 0 ? (
          <div className="rounded-3xl border border-border/50 bg-card p-8 text-center text-sm text-muted-foreground">
            No exercises match your equipment yet.
          </div>
        ) : (
          <div className="space-y-5">
            {shown.map((ex, i) => (
              <ExerciseCard
                key={ex.id}
                ex={ex}
                index={i}
                missingLabels={exerciseEquipmentStatus(ex, profile).missingLabels}
              />
            ))}
          </div>
        )}

        {visible < filtered.length && (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={() => setVisible((v) => v + 24)}
              className="inline-flex min-h-[44px] items-center rounded-2xl border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary"
            >
              Show more ({filtered.length - visible} left)
            </button>
          </div>
        )}

        <p className="mt-8 text-center text-[11px] text-muted-foreground">
          Exercise animations © <a href="https://vitalanimations.com" target="_blank" rel="noreferrer" className="underline hover:text-foreground">Vital Animations</a>, used under license.
        </p>
      </div>
    </div>
  );
}
