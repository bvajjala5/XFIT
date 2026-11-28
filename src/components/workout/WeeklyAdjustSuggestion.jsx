import { useState } from 'react';
import { Sparkles, ArrowRight, Moon } from 'lucide-react';
import { DAYS } from '@/data/splits';
import useGroundedInsight from '@/hooks/useGroundedInsight';

const dayLabel = (key) => DAYS.find(([dayKey]) => dayKey === key)?.[2] || key;

/** Approval-gated plan suggestion. Nothing is saved until Apply is tapped. */
export default function WeeklyAdjustSuggestion({ suggestion, busy = false, onApply }) {
  const [reviewKey, setReviewKey] = useState(null);
  const [dismissedKey, setDismissedKey] = useState(null);

  const { data } = useGroundedInsight({
    kind: 'weekly',
    facts: suggestion?.facts || {},
    fallback: suggestion?.fallback || '',
    enabled: Boolean(suggestion),
  });

  if (!suggestion || !onApply || dismissedKey === suggestion.key) return null;

  const reviewing = reviewKey === suggestion.key;
  const missedLabel = dayLabel(suggestion.missedDayKey);
  const laterLabel = dayLabel(suggestion.moveToDayKey);

  return (
    <section aria-label="Suggested weekly plan adjustment" className="bg-card border border-border/50 rounded-3xl p-4 space-y-3">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-accent-ink">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-sm font-semibold">Adjust this week?</h2>
          <p className="text-sm leading-snug text-muted-foreground">{data || suggestion.fallback}</p>
        </div>
        {!reviewing && (
          <button
            type="button"
            onClick={() => setReviewKey(suggestion.key)}
            className="pill-button min-h-[40px] shrink-0 border-primary/30 bg-primary/10 px-3 text-xs font-semibold text-accent-ink hover:bg-primary/20"
          >
            Review
          </button>
        )}
      </div>

      {reviewing && (
        <div className="space-y-2 rounded-2xl bg-secondary/30 p-3 text-sm">
          <p className="flex items-center gap-2 text-muted-foreground">
            <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span><span className="font-semibold text-foreground">{missedLabel}</span> → Rest</span>
          </p>
          <p className="flex items-center gap-2 text-muted-foreground">
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span><span className="font-semibold text-foreground">{laterLabel}</span> → Same workout entry</span>
          </p>
          <p className="text-xs text-muted-foreground">Only saved if you tap Apply.</p>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => setDismissedKey(suggestion.key)}
              className="flex-1 min-h-[44px] rounded-xl bg-secondary/60 text-sm disabled:opacity-50"
            >
              Dismiss
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onApply}
              className="flex-1 min-h-[44px] rounded-xl primary-gradient text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
