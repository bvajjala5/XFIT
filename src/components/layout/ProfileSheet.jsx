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

  // Header is a fixed flex row (solid background, owns the safe-area inset);
  // only the content below scrolls. The old layout put the safe-area padding
  // on the scroll container under a sticky translucent/blurred header, so on
  // Android WebView scrolled content bled through the strip above/behind
  // the bar and the bar deformed while scrolling.
  return (
    <div ref={sheetRef} role="dialog" aria-modal="true" aria-label="Profile"
      className="fixed inset-0 z-[80] flex flex-col bg-background">
      <div className="shrink-0 border-b border-border/40 bg-background" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex h-14 items-center gap-3 px-4">
          <button type="button" onClick={onClose} aria-label="Close profile"
            className="icon-button flex h-10 w-10 items-center justify-center rounded-xl">
            <X className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold">Profile</span>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <Profile />
      </div>
    </div>
  );
}
