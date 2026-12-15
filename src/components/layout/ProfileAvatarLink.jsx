import { Link, useLocation } from 'react-router-dom';
import { Crown } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { avatarImageUrl } from '@/lib/avatarUrl';
import useProPlan from '@/hooks/useProPlan';

/** Avatar that opens Profile as a full-screen sheet over the current tab. */
export default function ProfileAvatarLink({ className = '' }) {
  const { user, userDoc } = useAuth();
  const location = useLocation();
  const plan = useProPlan();
  const isPro = plan?.plan === 'pro';
  const picture = avatarImageUrl(userDoc?.profile_picture || user?.photoURL || '');
  const initial = ((userDoc?.full_name || user?.displayName || 'U').trim().charAt(0) || 'U').toUpperCase();

  return (
    <span className="relative inline-flex shrink-0">
      <Link to="/profile" state={{ backgroundLocation: location }} aria-label={isPro ? 'Open profile (Uttar Pro)' : 'Open profile'}
        className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border/60 bg-primary/15 text-sm font-bold text-accent-ink transition-colors hover:bg-primary/25 ${className}`}>
        {picture
          ? <img src={picture} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
          : <span>{initial}</span>}
      </Link>
      {isPro && (
        <span aria-hidden="true" title="Uttar Pro"
          className="pointer-events-none absolute -right-1 -top-1 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-amber-400 text-amber-950 shadow ring-2 ring-background">
          <Crown className="h-3 w-3" fill="currentColor" strokeWidth={1.5} />
        </span>
      )}
    </span>
  );
}
