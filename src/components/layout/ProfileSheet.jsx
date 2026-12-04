import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import useFocusTrap from '@/hooks/useFocusTrap';
import Profile from '@/pages/Profile';

/** Full-screen Profile overlay opened from the avatar. */
export default function ProfileSheet({ onClose }) {
  const sheetRef = useRef(null);
  useFocusTrap(sheetRef, true, onClose);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  return (
    <div ref={sheetRef} role="dialog" aria-modal="true" aria-label="Profile"
      className="fixed inset-0 z-[80] overflow-y-auto overscroll-contain bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-border/40 bg-background/95 px-4 backdrop-blur">
        <button type="button" onClick={onClose} aria-label="Close profile"
          className="icon-button flex h-10 w-10 items-center justify-center rounded-xl">
          <X className="h-5 w-5" />
        </button>
        <span className="text-sm font-bold">Profile</span>
      </div>
      <Profile />
    </div>
  );
}
