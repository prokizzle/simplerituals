import {
  OAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  signInWithCredential,
  type AuthCredential,
  type AuthError,
} from 'firebase/auth';
import {
  readAccountSnapshot,
  saveMigrationJournal,
  type MigrationJournal,
} from './accountMigration';
import { finishAccountMigration, restoreMigrationSource } from './accountMigrationFlow';
import { auth } from './config';
import { deleteAllUserData } from './dataReset';
import { reportHandledError } from '../utils/reportHandledError';

export type LinkOutcome =
  | { status: 'linked'; uid: string } // anonymous account upgraded in place
  | { status: 'switched'; uid: string }; // credential belonged to an existing account

/** Build a Firebase credential from an Apple identity token + raw nonce. */
export function appleCredential(identityToken: string, rawNonce: string): AuthCredential {
  return new OAuthProvider('apple.com').credential({ idToken: identityToken, rawNonce });
}

/** Build a Firebase credential from a Google ID token. */
export function googleCredential(idToken: string): AuthCredential {
  return GoogleAuthProvider.credential(idToken);
}

// Only retry sign-in for the SAME credential. 'email-already-in-use' can mean a
// different provider owns that email, where signInWithCredential would throw
// account-exists-with-different-credential — let it propagate to the caller.
const ALREADY_IN_USE = new Set(['auth/credential-already-in-use']);

async function switchToExistingAccount(
  credential: AuthCredential,
  sourceUid: string,
): Promise<LinkOutcome> {
  const snapshot = await readAccountSnapshot(sourceUid);
  let journal: MigrationJournal = { sourceUid, snapshot, stage: 'snapshotted' };
  await saveMigrationJournal(journal);
  let switched = false;
  try {
    await deleteAllUserData(sourceUid);
    journal = { ...journal, stage: 'source-deleted' };
    await saveMigrationJournal(journal);
    const activeAuth = auth;
    if (!activeAuth) throw new Error('Auth is not available');
    const { user } = await signInWithCredential(activeAuth, credential);
    switched = true;
    journal = { ...journal, stage: 'switched', destinationUid: user.uid };
    await saveMigrationJournal(journal);
    await finishAccountMigration(user.uid, journal);
    return { status: 'switched', uid: user.uid };
  } catch (error) {
    if (!switched) {
      await restoreMigrationSource(journal);
      throw error;
    }
    // Auth is already the destination user. Restoring the source would write
    // the anonymous snapshot under an account the rules will reject. Finish the
    // journal if the failure was transient, and rebind the store either way so
    // later writes use the signed-in uid instead of the source uid.
    const destinationUid = journal.destinationUid ?? auth?.currentUser?.uid;
    if (!destinationUid) throw error;
    // Retry the in-memory journal. resumePendingAccountMigration re-reads
    // storage, which may not have the switched stage yet, and would look done.
    let recovered = false;
    try {
      await finishAccountMigration(destinationUid, journal);
      recovered = true;
    } catch (resumeError) {
      reportHandledError('Account migration still pending after switch', resumeError);
    }
    await rebindRitualStore(destinationUid);
    if (recovered) return { status: 'switched', uid: destinationUid };
    throw error;
  }
}

async function rebindRitualStore(uid: string): Promise<void> {
  const { useRitualStore } = await import('../store/ritualStore');
  useRitualStore.setState({ uid, isAuthenticated: true, error: null });
  try {
    await useRitualStore.getState().loadCompletions();
    await useRitualStore.getState().loadRituals();
  } catch (loadError) {
    reportHandledError('Account rebind failed after switch', loadError);
  }
}

/**
 * Upgrade the current anonymous user to a recoverable account by linking an
 * OAuth credential. If that credential already belongs to another account,
 * sign into it instead ('switched') — the caller decides whether/how to migrate
 * the anonymous user's data. Other errors propagate.
 */
export async function linkAccount(credential: AuthCredential): Promise<LinkOutcome> {
  const current = auth?.currentUser;
  if (!current) throw new Error('No authenticated user to link');
  try {
    const { user } = await linkWithCredential(current, credential);
    return { status: 'linked', uid: user.uid };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code && ALREADY_IN_USE.has(code)) {
      // Prefer the credential carried on the error — the original token may have
      // been consumed by the failed link attempt. Fall back to the original.
      const fresh =
        OAuthProvider.credentialFromError(e as AuthError) ??
        GoogleAuthProvider.credentialFromError(e as AuthError) ??
        credential;
      return switchToExistingAccount(fresh, current.uid);
    }
    throw e;
  }
}
