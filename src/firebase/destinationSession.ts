import { deleteApp, initializeApp } from 'firebase/app';
import {
  inMemoryPersistence,
  initializeAuth,
  signInWithCredential,
  type Auth,
  type AuthCredential,
  type User,
} from 'firebase/auth';
import { reportHandledError } from '../utils/reportHandledError';

export interface DestinationSession {
  user: User;
  /** Deletes the detached app. Never rejects: a teardown failure is reported. */
  dispose: () => Promise<void>;
}

/**
 * Sign in to the account a link collided with on a throwaway Auth instance that
 * keeps its session in memory, so the app's own session stays the anonymous
 * source (ADR 029). Owner-only rules let only that session delete the source's
 * data, so the source is deleted only after this sign-in has succeeded; then the
 * caller moves the destination onto the app's Auth with updateCurrentUser (same
 * project, so the SDK copies the user across) and disposes this one.
 */
export async function signInDetached(
  primary: Auth,
  credential: AuthCredential,
): Promise<DestinationSession> {
  const name = `account-switch-${Math.random().toString(36).slice(2, 10)}`;
  const app = initializeApp(primary.app.options, name);
  const dispose = () => deleteApp(app).catch((e) => reportHandledError('Detached auth teardown failed', e));
  try {
    const auth = initializeAuth(app, { persistence: inMemoryPersistence });
    const { user } = await signInWithCredential(auth, credential);
    return { user, dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}
