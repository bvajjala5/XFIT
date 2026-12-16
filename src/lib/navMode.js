import { Capacitor, registerPlugin } from '@capacitor/core';

// Native bridge (MainActivity registers NavModePlugin) reporting the
// Android system navigation mode: 'buttons' (3-button), 'twoButtons',
// 'gesture', or 'unknown'. Used to decide whether the solid bar strip
// behind the system navigation area should render at all — on gesture
// phones (and iOS) there is no button bar to blend with, so showing a
// solid strip there just wastes space.
const NavMode = registerPlugin('NavMode');

export async function detectThreeButtonNav() {
  if (Capacitor.getPlatform() !== 'android') return false;
  try {
    const res = await NavMode.getNavMode();
    if (res?.mode === 'buttons' || res?.mode === 'twoButtons') return true;
    if (res?.mode === 'gesture') return false;
  } catch {
    // Fall through to the heuristic below.
  }
  // OEMs without the config resource: 3-button bars are ~48dp tall,
  // gesture bars are typically <= 32dp.
  try {
    const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom'));
    return Number.isFinite(v) && v >= 40;
  } catch {
    return false;
  }
}
