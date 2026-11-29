import { useEffect, useState } from 'react';
import { getWallpaper, resolveTheme, getThemeMode, PHOTO_WALLPAPERS } from '@/lib/theme';

// Static wallpaper layer. The resolved theme and backdrop choice live on <html>
// (set by the boot script or applyResolvedTheme), so this component only mirrors
// that DOM state into classes. No canvas, timers, or motion — the wallpaper is
// styled once in CSS and never animates.

function readState() {
  if (typeof document === 'undefined') {
    return { theme: resolveTheme(getThemeMode()), wallpaper: getWallpaper() };
  }
  const root = document.documentElement;
  const theme = ['cosmic', 'alabaster'].includes(root.dataset.theme)
    ? root.dataset.theme
    : resolveTheme(getThemeMode());
  const wallpaper = root.dataset.wallpaper === 'clean' || PHOTO_WALLPAPERS.includes(root.dataset.wallpaper)
    ? root.dataset.wallpaper
    : getWallpaper();
  return { theme, wallpaper };
}

export default function Wallpaper() {
  const [state, setState] = useState(readState);
  const isPhoto = PHOTO_WALLPAPERS.includes(state.wallpaper);

  useEffect(() => {
    // Recompute on every attribute change: applyResolvedTheme can update the
    // theme class, data-theme, and data-wallpaper in one pass.
    const sync = () => setState(readState());
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'data-wallpaper'],
    });
    const onStorage = (event) => {
      if (!event.key || event.key === 'xfit-theme' || event.key === 'xfit-wallpaper') sync();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      observer.disconnect();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      data-wallpaper={state.wallpaper}
      data-mode={state.theme}
      className={`fixed inset-0 -z-10 pointer-events-none wallpaper wallpaper-${state.theme} wallpaper-${state.wallpaper}${isPhoto ? ' wallpaper-photo' : ''}`}
    >
      <span className="wallpaper-layer wallpaper-layer-base" />
      <span className="wallpaper-layer wallpaper-layer-shape wallpaper-layer-shape-one" />
      <span className="wallpaper-layer wallpaper-layer-shape wallpaper-layer-shape-two" />
      <span className="wallpaper-layer wallpaper-layer-glow" />
      <span className="wallpaper-layer wallpaper-layer-scrim" />
    </div>
  );
}
