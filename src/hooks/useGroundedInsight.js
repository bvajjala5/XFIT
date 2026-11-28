import { useQuery } from '@tanstack/react-query';
import { requestInsight } from '@/lib/aiInsights';

/**
 * Cached Uttar AI snippet. Facts must be counts/aggregates only. The fallback
 * renders immediately while the request is in flight or unavailable.
 */
export default function useGroundedInsight({ kind, facts, fallback, enabled = true }) {
  const signature = JSON.stringify(facts || {});
  return useQuery({
    queryKey: ['ai-insight', kind, signature],
    queryFn: () => requestInsight({ kind, facts, fallback }),
    enabled: Boolean(enabled && fallback),
    staleTime: 1000 * 60 * 60,
    gcTime: 1000 * 60 * 60 * 6,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}
