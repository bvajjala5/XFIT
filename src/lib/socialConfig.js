import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore/lite';
import { db } from './firestore';

// Kill switch for the social layer (docs/IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md).
// Missing doc, read error, or a signed-out user all mean OFF (fail-closed).
// The lite SDK has no listeners, so this reads on mount, on foreground,
// and once a minute — matching the plan ("reads on launch and on foreground").
// Test accounts can be allowlisted in config/social.allowlistUids before the
// public flag is flipped.
export function useSocialEnabled(uid) {
  const [state, setState] = useState({ uid: null, enabled: false });

  useEffect(() => {
    if (!uid) return undefined;
    let cancelled = false;
    const fetchFlag = () => {
      getDoc(doc(db, 'config', 'social'))
        .then((snap) => {
          if (cancelled) return;
          const cfg = snap.exists() ? snap.data() : null;
          const on =
            !!cfg &&
            (cfg.enabled === true ||
              (Array.isArray(cfg.allowlistUids) && cfg.allowlistUids.includes(uid)));
          setState({ uid, enabled: on });
        })
        .catch(() => {
          if (!cancelled) setState({ uid, enabled: false });
        });
    };
    fetchFlag();
    const onVisible = () => {
      if (document.visibilityState === 'visible') fetchFlag();
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(fetchFlag, 60_000);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [uid]);

  return state.uid === uid ? state.enabled : false;
}
