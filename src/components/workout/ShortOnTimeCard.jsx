import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock, Sparkles, ArrowUpRight } from 'lucide-react';
import { fetchWorkoutLibrary } from '@/lib/workoutCache';
import { pickShorterWorkout } from '@/lib/workoutRecommendation';
import { useAuth } from '@/lib/AuthContext';
import { useUttarAI } from '@/components/ai/UttarAIContext';

/** Read-only shortcut card. It navigates or prefills the coach; it saves nothing. */
export default function ShortOnTimeCard({ workout, durationMinutes }) {
  const openAI = useUttarAI();
  const { userData } = useAuth();
  const { data: library = [] } = useQuery({ queryKey: ['workouts'], queryFn: fetchWorkoutLibrary });
  const shorter = useMemo(
    () => pickShorterWorkout(library, workout, durationMinutes, userData),
    [library, workout, durationMinutes, userData],
  );

  const minutes = Math.max(1, Math.round(Number(durationMinutes) || 0));
  const focus = String(workout?.type || workout?.category || 'training').replace(/_/g, ' ');
  const ask = () => openAI({
    prompt: `I only have ${minutes} minutes today. Suggest a shorter ${focus} workout with the same focus.`,
    mode: 'workout',
  });

  return (
    <section aria-label="Shorter workout option" className="glass rounded-3xl p-4 space-y-3">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-accent-ink">
          <Clock className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Short on time?</h2>
          {shorter ? (
            <p className="mt-1 text-sm leading-snug text-muted-foreground">
              Try <span className="font-semibold text-foreground">{shorter.title}</span> · {shorter.minutes} min
            </p>
          ) : (
            <p className="mt-1 text-sm leading-snug text-muted-foreground">No shorter session that fits your equipment right now — ask AI for one.</p>
          )}
        </div>
        {shorter && (
          <Link
            to={`/workouts/${shorter.id}`}
            aria-label={`Open ${shorter.title}`}
            className="soft-button min-h-[40px] shrink-0 border-primary/30 bg-primary/10 px-3 text-xs font-semibold text-accent-ink hover:bg-primary/20"
          >
            Open
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={ask}
        className="soft-button min-h-[40px] w-full text-xs"
      >
        <Sparkles className="h-3.5 w-3.5 text-accent-ink" aria-hidden="true" />
        Ask Uttar AI
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </section>
  );
}
