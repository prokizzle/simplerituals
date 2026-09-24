import { updateCurrentUser, type Auth, type AuthCredential } from 'firebase/auth';
import { AccountLinkError, type LinkFacts, type LinkStage } from '../backend/accountLinkError';
import {
  loadMigrationJournal, readAccountSnapshot, saveMigrationJournal, type MigrationJournal,
} from './accountMigration';
import { finishAccountMigration, restoreMigrationSource, resumePendingAccountMigration } from './accountMigrationFlow';
import { deleteAllUserData } from './dataReset';
import { signInDetached, type DestinationSession } from './destinationSession';
import { reportHandledError } from '../utils/reportHandledError';

export interface SwitchOutcome {
  status: 'switched';
  uid: string;
}

interface SwitchContext {
  sourceUid: string;
  primary: Auth;
  providerId: string;
  facts: LinkFacts;
}

// Name the stage that failed, keeping nothing of the cause but its code.
async function step<T>(stage: LinkStage, context: SwitchContext, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw new AccountLinkError(stage, context.providerId, error, context.facts);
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

// Auth is already the destination. Restoring the source would write the
// anonymous snapshot under an account the rules reject, so finish the in-memory
// journal if the failure was transient (resumePendingAccountMigration re-reads
// storage, which may lag the switched stage) and rebind the store either way so
// later writes use the signed-in uid instead of the source uid.
async function recoverAfterSwitch(
  error: unknown,
  destinationUid: string,
  journal: MigrationJournal,
): Promise<SwitchOutcome> {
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

// Still the anonymous session: put its library back. A failed restore keeps the
// journal, so the next launch retries it (resumePendingAccountMigration).
async function restoreSource(error: unknown, journal: MigrationJournal): Promise<never> {
  const restoreFailed = await restoreMigrationSource(journal).then(
    () => false,
    (restoreError: unknown) => {
      reportHandledError('Account switch restore failed', restoreError);
      return true;
    },
  );
  throw error instanceof AccountLinkError ? error.withFacts({ restoreFailed }) : error;
}

// There is one journal key, and after a failed restore it holds the only full
// copy of a library. Settle it the way the next launch would (restore it to this
// source, or finish a merge owed to this account) before a new snapshot is taken
// and saved over it. One this account cannot settle is left alone, and the
// switch does not start.
async function settlePendingJournal(sourceUid: string): Promise<void> {
  await resumePendingAccountMigration(sourceUid);
  if (await loadMigrationJournal()) {
    throw Object.assign(new Error('Another account switch is still pending'), { code: 'sr/pending-migration' });
  }
}

async function moveLibrary(destination: DestinationSession, context: SwitchContext): Promise<SwitchOutcome> {
  const { sourceUid, primary } = context;
  const destinationUid = destination.user.uid;
  await step('pending-journal', context, () => settlePendingJournal(sourceUid));
  const snapshot = await step('source-snapshot', context, () => readAccountSnapshot(sourceUid));
  // The destination is recorded before anything is deleted, so a resume can
  // never apply this library to any other account.
  let journal: MigrationJournal = { sourceUid, destinationUid, snapshot, stage: 'snapshotted' };
  await step('source-snapshot', context, () => saveMigrationJournal(journal));
  try {
    await step('source-delete', context, () => deleteAllUserData(sourceUid));
    journal = { ...journal, stage: 'source-deleted' };
    await step('source-delete', context, () => saveMigrationJournal(journal));
    await step('adopt-session', context, () => updateCurrentUser(primary, destination.user));
    journal = { ...journal, stage: 'switched' };
    await step('merge', context, () => saveMigrationJournal(journal));
    await step('merge', context, () => finishAccountMigration(destinationUid, journal));
    return { status: 'switched', uid: destinationUid };
  } catch (error) {
    // Read the session, not a flag: updateCurrentUser sets the user before it
    // persists it, so a rejected adopt can still have moved the session.
    if (primary.currentUser?.uid === destinationUid) return recoverAfterSwitch(error, destinationUid, journal);
    return restoreSource(error, journal);
  }
}

/**
 * Sign in to the existing account a link collided with, and fold the anonymous
 * library into it (ADR 029, SPEC V8).
 *
 * 1. Prove the destination on a detached Auth instance, so nothing is deleted
 *    until its sign-in has succeeded.
 * 2. Settle any journal a failed restore left, so its library is not lost.
 * 3. Snapshot, journal and delete the source while the app is still signed in
 *    as it, so no orphaned copy is left behind.
 * 4. Adopt the destination session.
 * 5. Merge, verify, rebind purchases and clear the journal.
 */
export async function switchToExistingAccount(
  credential: AuthCredential,
  sourceUid: string,
  primary: Auth,
  facts: LinkFacts,
): Promise<SwitchOutcome> {
  const context: SwitchContext = { sourceUid, primary, providerId: credential.providerId, facts };
  const destination = await step('destination-sign-in', context, () => signInDetached(primary, credential));
  try {
    return await moveLibrary(destination, context);
  } finally {
    await destination.dispose();
  }
}
