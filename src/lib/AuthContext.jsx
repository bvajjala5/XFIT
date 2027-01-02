import { createContext, useState, useContext, useEffect, useRef, useCallback } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { queryClientInstance } from './query-client';
import {
  clearPendingVerification,
  clearSessionHint,
  getSessionUid,
  hasPendingVerification,
  hasSessionHint,
  markPendingVerification,
  markSessionHint,
} from './session';
import { isNativeApp } from './platform';
import { needsEmailVerification, normalizeEmail, reloadCurrentUser } from './emailAuth';
import { clearOtherProPlanCaches, refreshProPlan } from './proPlanRefresh';
import { profileBackfillPatch } from './avatarUrl';

// Load Firestore on demand. Anonymous visitors only need Auth to reach the login
// screen, so the Firestore SDK stays out of the first-paint bundle.
async function getFirestoreApi() {
  const [firestore, sdk] = await Promise.all([
    import('./firestore'),
    import('firebase/firestore/lite'),
  ]);
  return { db: firestore.db, ...sdk };
}

// Load the Auth SDK on demand too. A visitor reading the landing page never
// downloads it, so `firebase/auth` stays off the critical path; it is fetched
// the moment a session is restored, a protected route opens, or sign-in starts.
let authApiPromise = null;
let authApiReady = null;
function getAuthApi() {
  if (!authApiPromise) {
    authApiPromise = Promise.all([
      import('./firebase'),
      import('firebase/auth'),
    ]).then(([firebase, sdk]) => {
      authApiReady = {
        auth: firebase.auth,
        googleProvider: firebase.googleProvider,
        ...sdk,
      };
      return authApiReady;
    });
  }
  return authApiPromise;
}

// Warm the Auth SDK before the visitor taps a sign-in button. Browsers only
// allow a sign-in popup inside the original click gesture, so waiting for a
// dynamic import after the click can lose the gesture and get the popup
// blocked (Safari especially). The landing page still paints first because
// callers warm this after mount or on pointer intent.
export function preloadAuth() {
  return getAuthApi();
}

// Register the native bridge directly from Capacitor core. Importing the
// plugin's JS wrapper would add a lazy chunk that the Android WebView never
// finishes fetching; registerPlugin is already in the main bundle and only
// resolves a method when a native call is actually made.
// Do not wrap the plugin proxy in a Promise: Capacitor's proxy treats every
// property access (including `then`) as a native method call, so awaiting the
// proxy directly would never settle. Call its methods directly instead.
const nativeFirebaseAuthentication = registerPlugin('FirebaseAuthentication');

const AuthContext = createContext();

function withTimeout(promise, ms, stage) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`Timeout: ${stage}`)), ms)),
  ]);
}

// Closing the native account picker is a normal choice, not a failure worth
// retrying on a different Google Sign-In stack or surfacing as an error.
function isSignInCancellation(err) {
  return err?.code === 'auth/popup-closed-by-user'
    || err?.code === 'auth/cancelled-popup-request'
    || /cancel(?:l)?ed/i.test(err?.message || '');
}

function cachedProfile(uid) {
  try {
    const cached = JSON.parse(localStorage.getItem(`xfit_ud_cache_${uid}`));
    if (!cached || (cached.id && cached.id !== uid)) return null;
    return { ...cached, id: uid };
  } catch { return null; }
}

// Offline fallback for a remembered session. Carry the pending-verification
// flag so an unverified email account stays on the verification screen even
// when Firebase cannot answer within the safety timeout.
function offlineSessionUser(uid) {
  return hasPendingVerification()
    ? { uid, isOfflineStub: true, emailVerified: false }
    : { uid, isOfflineStub: true };
}

// Analytics is loaded on demand: an anonymous visitor should not fetch
// Firestore/Auth SDKs just to count an app open.
function trackEvent(name, props) {
  void import('./usageAnalytics')
    .then(({ track }) => track(name, props))
    .catch(() => {});
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [userData, setUserData] = useState(null);
  // Only block the first render on a session restore when this device may
  // actually have a session. Anonymous visitors get `loading: false` right
  // away, so the public landing page paints without waiting on Firebase.
  const [loading, setLoading] = useState(() => hasSessionHint());
  const [authError, setAuthError] = useState('');

  const unsubRef = useRef(null);
  const startedRef = useRef(false);
  const cancelledRef = useRef(false);
  // Auth can report the same session more than once; count each restore/sign-in
  // only once (and reset on sign-out so a later sign-in is counted again).
  const trackedSignInRef = useRef(null);

  // One listener for the whole app, including screens without the Home bell.
  useEffect(() => {
    const uid = user?.uid;
    clearOtherProPlanCaches(queryClientInstance, uid);
    if (!uid) return;
    const refresh = () => { void refreshProPlan(queryClientInstance, uid); };
    refresh();
    window.addEventListener('focus', refresh);
    let disposed = false;
    const handle = isNativeApp() && import('@capacitor/app').then(({ App }) =>
      App.addListener('resume', () => {
        if (disposed) return;
        refresh();
        window.dispatchEvent(new Event('xfit-native-resume'));
      })).catch(() => null);
    return () => {
      disposed = true;
      window.removeEventListener('focus', refresh);
      if (handle) void handle.then(listener => listener?.remove()).catch(() => {});
    };
  }, [user?.uid]);

  const fetchUserData = useCallback(async (uid, firebaseUser = null) => {
    try {
      const { db, doc, getDoc, runTransaction } = await getFirestoreApi();
      const ref = doc(db, 'users', uid);
      // Firestore lite fetches can hang on flaky/offline networks; don't block app open.
      const snap = await withTimeout(getDoc(ref), 6000, 'fetchUserData');
      if (authApiReady?.auth.currentUser?.uid !== uid) return;
      if (snap.exists()) {
        let data = snap.data();
        // Backfill a missing name or photo from the Google/Firebase profile.
        // Only missing fields are written: a custom photo (or an edited name)
        // is never overwritten, and the patch runs even when the name exists
        // but the photo does not.
        const backfill = profileBackfillPatch(data, firebaseUser);
        if (backfill) {
          // Another device may have saved a custom photo since the initial
          // read. Check missing fields again inside the transaction.
          const save = runTransaction(db, async transaction => {
            const latest = await transaction.get(ref);
            if (!latest.exists() || authApiReady?.auth.currentUser?.uid !== uid) return null;
            const current = latest.data();
            const patch = profileBackfillPatch(current, firebaseUser);
            if (patch) transaction.set(ref, patch, { merge: true });
            return { ...current, ...patch };
          });
          data = await withTimeout(save, 5000, 'profileBackfill').catch(() => null)
            ?? { ...data, ...backfill };
        }
        if (authApiReady?.auth.currentUser?.uid !== uid) return;
        setUserData({ ...data, id: uid });
        return data;
      }
    } catch (err) {
      console.error('fetchUserData error:', err);
      if (authApiReady?.auth.currentUser?.uid === uid) {
        setUserData(prev => prev?.id === uid ? prev : cachedProfile(uid));
      }
    }
  }, []);

  // Shared by web popup sign-in, the native Credential Manager handoff, and
  // email/password sign-in. Creating the profile is idempotent: returning users
  // keep their document.
  const ensureUserDocument = useCallback(async (u, overrides = {}) => {
    if (authApiReady?.auth.currentUser?.uid !== u.uid) return;
    markSessionHint(u.uid);
    const displayName = overrides.displayName ?? u?.displayName ?? '';
    const photoURL = overrides.photoURL ?? u?.photoURL ?? '';
    const { db, doc, getDoc, setDoc, serverTimestamp } = await getFirestoreApi();
    const ref = doc(db, 'users', u.uid);
    const snap = await getDoc(ref);
    if (authApiReady?.auth.currentUser?.uid !== u.uid) return;
    if (!snap.exists()) {
      await setDoc(ref, {
        email: u.email,
        full_name: displayName,
        profile_picture: photoURL,
        fitness_goal: '',
        experience_level: '',
        preferred_types: [],
        distance_unit: 'miles',
        goals: {},
        journal_entries: [],
        onboarding_complete: false,
        leaderboard_opt_in: false,
        createdAt: serverTimestamp(),
      });
      trackEvent('signup_completed');
    }
    await fetchUserData(u.uid, { displayName, photoURL });
  }, [fetchUserData]);

  // Attach the Firebase auth listener. Idempotent, and deliberately lazy:
  // returning visitors (a session hint exists) restore immediately, while
  // anonymous visitors only pay for the Auth SDK's network round trips when
  // they sign in or open a protected route. This keeps the auth iframe and
  // getProjectConfig calls off the landing page's critical path.
  const ensureAuth = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    setLoading(true);
    // A browser session hint alone cannot identify the person at the keyboard.
    // Firebase restores its persisted user offline too. Only use a web profile
    // once the SDK has supplied an owner, even on timeout or initialization error.
    const finishRestore = () => {
      if (cancelledRef.current) return;
      const current = authApiReady?.auth.currentUser;
      const uid = current?.uid || (isNativeApp() ? getSessionUid() : null);
      if (uid) {
        setUser(prev => prev || current || offlineSessionUser(uid));
        if (!hasPendingVerification() && !needsEmailVerification(current)) {
          setUserData(prev => prev || cachedProfile(uid));
        }
      }
      setLoading(false);
    };
    const safety = setTimeout(finishRestore, 8000);
    getAuthApi()
      .then(({ auth, onAuthStateChanged }) => {
        if (cancelledRef.current || unsubRef.current) return;
        unsubRef.current = onAuthStateChanged(auth, async (firebaseUser) => {
          try {
            if (firebaseUser) {
              const wasPending = hasPendingVerification() && getSessionUid() === firebaseUser.uid;
              markSessionHint(firebaseUser.uid);
              setUserData(prev => prev?.id === firebaseUser.uid ? prev : null);
              setUser(firebaseUser);
              if (needsEmailVerification(firebaseUser)) {
                markPendingVerification();
                setUserData(null);
              } else {
                clearPendingVerification();
                if (trackedSignInRef.current !== firebaseUser.uid) {
                  trackedSignInRef.current = firebaseUser.uid;
                  trackEvent('sign_in_completed');
                }
                // The email link may have been opened while the app was closed.
                if (wasPending) {
                  try { await ensureUserDocument(firebaseUser); }
                  catch { await fetchUserData(firebaseUser.uid, firebaseUser); }
                } else {
                  await fetchUserData(firebaseUser.uid, firebaseUser);
                }
              }
            } else {
              clearSessionHint();
              trackedSignInRef.current = null;
              setUser(null);
              setUserData(null);
            }
          } finally {
            clearTimeout(safety);
            if (!cancelledRef.current) setLoading(false);
          }
        });
      })
      .catch((err) => {
        console.error('auth init error:', err);
        clearTimeout(safety);
        finishRestore();
      });
  }, [ensureUserDocument, fetchUserData]);

  useEffect(() => {
    cancelledRef.current = false;
    // Native has no session hint on a fresh install, but it still needs the
    // listener so a restored IndexedDB session is picked up.
    if (hasSessionHint() || isNativeApp()) ensureAuth();
    // Warm the auth chunks after first paint so the first Google tap happens
    // inside a real user gesture instead of waiting on a dynamic import.
    const warm = setTimeout(() => { preloadAuth().catch(() => {}); }, 0);
    return () => {
      clearTimeout(warm);
      cancelledRef.current = true;
      unsubRef.current?.();
      unsubRef.current = null;
      startedRef.current = false;
    };
  }, [ensureAuth]);

  const signInWithGoogle = async () => {
    // Use the already-warmed SDK synchronously when possible so signInWithPopup
    // runs inside the click's user gesture (pop-up blockers reject awaits).
    const api = authApiReady || await getAuthApi();
    // Start tracking auth before the handoff so the resolved session lands in
    // context (and localStorage gets the hint) even on a first-time visit.
    ensureAuth();
    setAuthError('');

    if (isNativeApp()) {
      // The Android wrapper uses the system Google account picker instead of
      // a WebView popup. Feed the returned Google ID token to the Firebase JS
      // SDK so the rest of the app keeps using one auth state.
      // The system account picker can require password/consent screens, so
      // allow enough time for a person to finish the Google flow.
      //
      // Let the JS SDK own the Firebase sign-in (`skipNativeAuth: true`) so a
      // native Firebase Auth hiccup cannot block a valid Google credential.
      // Credential Manager is the modern path, but it fails on some devices
      // (older Play services, OEM quirks, first-run provider setup); retry with
      // the legacy Google Sign-In picker before showing an error.
      const nativeSignIn = (options, stage) => withTimeout(
        nativeFirebaseAuthentication.signInWithGoogle(options),
        180000,
        stage,
      );
      let result;
      try {
        result = await nativeSignIn({ useCredentialManager: true, skipNativeAuth: true }, 'native-signin');
      } catch (err) {
        // The legacy picker fallback is Android-only; on iOS a retry would
        // just repeat the same GoogleSignIn prompt.
        if (isSignInCancellation(err) || Capacitor.getPlatform() !== 'android') throw err;
        console.warn('Credential Manager sign-in failed, retrying with legacy Google Sign-In:', err?.code || err?.message || err);
        result = await nativeSignIn({ useCredentialManager: false, skipNativeAuth: true }, 'native-signin-legacy');
      }
      const idToken = result?.credential?.idToken;
      if (!idToken) throw new Error('Google sign-in did not return an ID token');
      const credential = api.GoogleAuthProvider.credential(
        idToken,
        result.credential.accessToken || undefined,
      );
      const u = (await api.signInWithCredential(api.auth, credential)).user;
      try { await ensureUserDocument(u); } catch (err) { console.warn('profile setup after sign-in failed:', err); }
      return u;
    }

    const result = await api.signInWithPopup(api.auth, api.googleProvider);
    const u = result.user;
    try { await ensureUserDocument(u); } catch (err) { console.warn('profile setup after sign-in failed:', err); }
    return u;
  };

  // Email/password fallback for people whose Android device only has a
  // Samsung account (or no Google account at all). Everything runs through the
  // Firebase JS SDK, the same session the rest of the app already uses.
  const signInWithEmail = async (email, password) => {
    const api = await getAuthApi();
    ensureAuth();
    setAuthError('');
    const u = (await api.signInWithEmailAndPassword(api.auth, normalizeEmail(email), password)).user;
    if (needsEmailVerification(u)) {
      markPendingVerification();
      return u;
    }
    clearPendingVerification();
    try { await ensureUserDocument(u); } catch (err) { console.warn('profile setup after sign-in failed:', err); }
    return u;
  };

  const signUpWithEmail = async (email, password, displayName = '') => {
    const api = await getAuthApi();
    ensureAuth();
    setAuthError('');
    const { user: u } = await api.createUserWithEmailAndPassword(api.auth, normalizeEmail(email), password);
    markPendingVerification();
    const name = String(displayName || '').trim().slice(0, 80);
    if (name) {
      try {
        await api.updateProfile(u, { displayName: name });
      } catch (err) {
        console.warn('profile name update after sign-up failed:', err);
      }
    }
    // The profile document and onboarding wait until the inbox link proves
    // this address belongs to the person creating the account. Once verified,
    // refreshEmailVerification() creates the document with the name above.
    return u;
  };

  const sendVerificationEmail = async () => {
    const api = await getAuthApi();
    const current = api.auth.currentUser;
    if (!current) {
      const err = new Error('Not signed in');
      err.code = 'auth/no-current-user';
      throw err;
    }
    if (!needsEmailVerification(current)) return current;
    await api.sendEmailVerification(current);
    return current;
  };

  const refreshEmailVerification = async () => {
    const api = await getAuthApi();
    const fresh = await reloadCurrentUser(api);
    if (!fresh) return false;
    const verified = !needsEmailVerification(fresh);
    // reload() mutates the Firebase User in place; clone so React/router sees
    // the emailVerified change and route guards can leave /verify-email.
    const nextUser = verified
      ? Object.assign(Object.create(Object.getPrototypeOf(fresh)), fresh)
      : fresh;
    setUser(nextUser);
    if (!verified) {
      markPendingVerification();
      return false;
    }
    clearPendingVerification();
    // Refresh the ID token so email_verified is true in any rules/worker
    // checks made right after verification.
    try { await api.getIdToken(fresh, true); } catch (err) { console.warn('token refresh after verification failed:', err); }
    if (api.auth.currentUser !== fresh) return false;
    try { await ensureUserDocument(nextUser); } catch (err) { console.warn('profile setup after verification failed:', err); }
    if (api.auth.currentUser !== fresh) return false;
    if (trackedSignInRef.current !== fresh.uid) {
      trackedSignInRef.current = fresh.uid;
      trackEvent('sign_in_completed');
    }
    return true;
  };

  const sendPasswordReset = async (email) => {
    const api = await getAuthApi();
    setAuthError('');
    await api.sendPasswordResetEmail(api.auth, normalizeEmail(email));
  };

  const clearAuthError = () => setAuthError('');

  const logout = async () => {
    if (isNativeApp()) {
      try {
        await nativeFirebaseAuthentication.signOut();
      } catch (err) {
        console.warn('native auth sign-out failed:', err);
      }
    }
    const { auth, signOut } = await getAuthApi();
    queryClientInstance.clear();
    await signOut(auth);
    if (!auth.currentUser) clearSessionHint();
  };

  const updateUserData = async (updates) => {
    if (!user) return;
    const safeUpdates = Object.fromEntries(Object.entries(updates || {}).filter(([, v]) => v !== undefined));
    const { db, doc, setDoc } = await getFirestoreApi();
    const ref = doc(db, 'users', user.uid);
    await setDoc(ref, safeUpdates, { merge: true });
    if (authApiReady?.auth.currentUser?.uid === user.uid) {
      setUserData(prev => ({ ...(prev?.id === user.uid ? prev : {}), ...safeUpdates, id: user.uid }));
    }
  };

  const refreshUserData = async () => {
    if (!user) return;
    await fetchUserData(user.uid, user);
  };

  // A cached profile or a delayed response must never cross an auth boundary.
  const profile = user?.uid && userData?.id === user.uid ? userData : null;
  useEffect(() => {
    if (!profile) return;
    try { localStorage.setItem(`xfit_ud_cache_${profile.id}`, JSON.stringify(profile)); } catch {}
  }, [profile]);

  return (
    <AuthContext.Provider value={{ user, userData: profile, loading, authError, clearAuthError, ensureAuth, signInWithGoogle, signInWithEmail, signUpWithEmail, sendVerificationEmail, refreshEmailVerification, sendPasswordReset, logout, updateUserData, refreshUserData,
      // Aliases used by pages
      userDoc: profile, updateUserDoc: updateUserData, refreshUserDoc: refreshUserData,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
