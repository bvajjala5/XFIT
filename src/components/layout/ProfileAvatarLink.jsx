import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { avatarImageUrl } from '@/lib/avatarUrl';

/** Avatar that opens Profile as a full-screen sheet over the current tab. */
export default function ProfileAvatarLink({ className = '' }) {
  const { user, userDoc } = useAuth();
  const location = useLocation();
  const picture = avatarImageUrl(userDoc?.profile_picture || user?.photoURL || '');
  const initial = ((userDoc?.full_name || user?.displayName || 'U').trim().charAt(0) || 'U').toUpperCase();

  return (
    <Link to="/profile" state={{ backgroundLocation: location }} aria-label="Open profile"
      className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border/60 bg-primary/15 text-sm font-bold text-accent-ink transition-colors hover:bg-primary/25 ${className}`}>
      {picture
        ? <img src={picture} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
        : <span>{initial}</span>}
    </Link>
  );
}
