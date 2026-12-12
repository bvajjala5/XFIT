import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore/lite';
import { db } from './firestore';

// Kill switch for the social layer (docs/IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md).
// Missing doc, read error, or a signed-out user all mean OFF (fail-closed).
// Test accounts can be allowlisted in config/social.allowlistUids before the
// public flag is flipped.
export function useSocialEnabled(uid) {
  const [state, setState] = useState({ uid: null, enabled: false });

  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(
      doc(db, 'config', 'social'),
      (snap) => {
        const cfg = snap.exists() ? snap.data() : null;
        const on =
          !!cfg &&
          (cfg.enabled === true ||
            (Array.isArray(cfg.allowlistUids) && cfg.allowlistUids.includes(uid)));
        setState({ uid, enabled: on });
      },
      () => setState({ uid, enabled: false }),
    );
  }, [uid]);

  return state.uid === uid ? state.enabled : false;
}
