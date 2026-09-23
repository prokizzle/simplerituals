import { initializeApp, getApps, getApp } from 'firebase/app';
import AsyncStorage from '@react-native-async-storage/async-storage';
// getReactNativePersistence ships in Firebase's React Native build (resolved by
// Metro at runtime) but is absent from the default firebase@12 type entry, so
// tsc cannot see it. Suppress the type-only error on this import.
// @ts-expect-error — present in the firebase/auth RN build, missing from default types
import { initializeAuth, getAuth, getReactNativePersistence, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { reportHandledError } from '../utils/reportHandledError';

// Defaults are the prod web config (a Firebase web config is public, not a
// secret — security lives in Firestore rules). Set EXPO_PUBLIC_FB_* in a dev/
// staging build to point at a separate project. Static member access is required
// so Expo/Metro inlines the values at build time (dynamic keys are NOT inlined).
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FB_API_KEY ?? 'AIzaSyCE2T_97YDyLUhrpgGND_b9898EGy8EzHc',
  authDomain: process.env.EXPO_PUBLIC_FB_AUTH_DOMAIN ?? 'goodparts-prod.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FB_PROJECT_ID ?? 'goodparts-prod',
  storageBucket: process.env.EXPO_PUBLIC_FB_STORAGE_BUCKET ?? 'goodparts-prod.firebasestorage.app',
  messagingSenderId: process.env.EXPO_PUBLIC_FB_SENDER_ID ?? '775330661162',
  appId: process.env.EXPO_PUBLIC_FB_APP_ID ?? '1:775330661162:web:066ba642ad1cf7e5211453',
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Persist the (anonymous) auth session in AsyncStorage so the uid survives cold
// starts — without this the JS SDK keeps the session in memory only on RN and a
// restart can mint a new uid, orphaning all of the user's data. initializeAuth
// throws if auth was already initialized (e.g. Fast Refresh), so fall back to
// getAuth in that case.
export class AuthPersistenceError extends Error {
  constructor(cause?: unknown) {
    super('Firebase auth persistence failed');
    this.name = 'AuthPersistenceError';
    if (cause !== undefined) this.cause = cause;
  }
}

// Set when initializeAuth fails for a reason other than Fast Refresh. A later
// getAuth() would install in-memory persistence and the next anonymous sign-in
// would mint a new uid, so startup must stop instead of continuing.
let persistenceError: AuthPersistenceError | null = null;

function resolveAuth() {
  try {
    return initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
  } catch (e) {
    // Expected on Fast Refresh: auth was already initialized with persistence.
    if ((e as { code?: string }).code === 'auth/already-initialized') {
      return getAuth(app);
    }
    persistenceError = new AuthPersistenceError(e);
    reportHandledError('initializeAuth failed; refusing in-memory auth', e);
    return null;
  }
}

export const auth = resolveAuth();
export const db = getFirestore(app);

let inflightAuth: Promise<string> | null = null;

function listenForUid(): Promise<string> {
  const current = auth;
  if (!current) return Promise.reject(persistenceError ?? new AuthPersistenceError());
  return new Promise((resolve, reject) => {
    let settled = false;
    const unsubscribe = onAuthStateChanged(current, (user) => {
      if (settled) return;
      if (user) {
        settled = true;
        unsubscribe();
        resolve(user.uid);
        return;
      }
      signInAnonymously(current)
        .then((cred) => {
          if (settled) return;
          settled = true;
          unsubscribe();
          resolve(cred.user.uid);
        })
        .catch((e) => {
          if (settled) return;
          settled = true;
          unsubscribe();
          reject(e);
        });
    });
  });
}

export function ensureAuthenticated(): Promise<string> {
  if (persistenceError || !auth) {
    return Promise.reject(persistenceError ?? new AuthPersistenceError());
  }
  // App.initialize and onboarding can both call this while the first anonymous
  // sign-in is still in flight. A second signInAnonymously would mint another uid.
  if (inflightAuth) return inflightAuth;
  inflightAuth = listenForUid().finally(() => {
    inflightAuth = null;
  });
  return inflightAuth;
}
