import { useMemo, useState } from 'react';
import { Sparkles, ChevronDown, ChevronUp } from 'lucide-react';
import useGroundedInsight from '@/hooks/useGroundedInsight';

const norm = (value) => String(value || '').trim().toLowerCase();

function logTime(log) {
  return new Date(log?.completedAt?.toDate?.() || log?.completedAt || 0).getTime() || 0;
}

function minutesFor(log) {
  return Math.max(0, Math.round(Number(log?.duration_seconds || 0) / 60));
}

function exercisesFor(log) {
  const direct = Number(log?.exercises_completed);
  if (Number.isFinite(direct)) return Math.max(0, Math.round(direct));
  return Array.isArray(log?.sets) ? log.sets.length : 0;
}

function gapBucket(days) {
  if (days <= 0) return 'same_day';
  if (days <= 3) return 'one_to_three_days';
  if (days <= 7) return 'four_to_seven_days';
  return 'over_a_week';
}

const GAP_LABEL = {
  same_day: 'the same day',
  one_to_three_days: 'a few days earlier',
  four_to_seven_days: 'about a week earlier',
  over_a_week: 'more than a week earlier',
};

function findPriorSession(log, logs) {
  const currentTime = logTime(log);
  if (!currentTime) return null;
  const type = norm(log?.workout_type);
  const category = norm(log?.workout_category);
  const earlier = (Array.isArray(logs) ? logs : []).filter((other) => {
    const time = logTime(other);
    return other?.id !== log?.id && time > 0 && time < currentTime;
  });
  const similar = earlier.filter((other) => {
    const otherType = norm(other?.workout_type);
    const otherCategory = norm(other?.workout_category);
    return Boolean((type && otherType === type) || (category && otherCategory === category));
  });
  return similar.sort((a, b) => logTime(b) - logTime(a))[0] || null;
}

/** Inline, read-only comparison. Counts and buckets only — no dates or health data. */
export default function CompareSessionRow({ log, logs = [] }) {
  const [open, setOpen] = useState(false);
  const prior = useMemo(() => findPriorSession(log, logs), [log, logs]);

  const facts = useMemo(() => {
    if (!prior) return {};
    const days = Math.floor((logTime(log) - logTime(prior)) / 86400000);
    return {
      minutesCurrent: minutesFor(log),
      minutesPrior: minutesFor(prior),
      exercisesCurrent: exercisesFor(log),
      exercisesPrior: exercisesFor(prior),
      dateGapBucket: gapBucket(days),
    };
  }, [log, prior]);

  const gap = facts.dateGapBucket;
  const fallback = prior
    ? `Last time you trained this way, you logged ${facts.minutesPrior} minutes and ${facts.exercisesPrior} exercises ${GAP_LABEL[gap] || 'earlier'}.`
    : 'No earlier session of this type to compare yet.';

  const { data } = useGroundedInsight({
    kind: 'compare',
    facts,
    fallback,
    enabled: open && Boolean(prior),
  });

  return (
    <div className="mt-2 border-t border-border/30 pt-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label="Compare with a similar session"
        className="flex min-h-[36px] w-full items-center gap-2 rounded-lg px-1 text-xs text-muted-foreground transition-colors hover:text-accent-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
      >
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
        <span className="flex-1 text-left">Compare with a similar session</span>
        {open ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
      {open && (
        <p className="mt-1.5 rounded-xl bg-secondary/30 p-2.5 text-xs leading-snug text-muted-foreground" aria-live="polite">
          {data || fallback}
        </p>
      )}
    </div>
  );
}
