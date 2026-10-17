import { updateCurrentUser, type Auth, type AuthCredential, type User } from 'firebase/auth';
import { AccountLinkError, type LinkFacts, type LinkStage } from '../backend/accountLinkError';
import {
  loadMigrationJournal, readAccountSnapshot, saveMigrationJournal, type MigrationJournal,
} from './accountMigration';
import {
  drainPendingMigrationRefreshes,
  finishAccountMigration,
  refreshPendingMigrationSource,
  restoreMigrationSource,
  resumePendingAccountMigration,
} from './accountMigrationFlow';
import { deleteAllUserData } from './dataReset';
import { signInDetached, type DestinationSession } from './destinationSession';
import { reportHandledError } from '../utils/reportHandledError';

export interface SwitchOutcome {
  status: 'switched';
  uid: string;
}

interface SwitchContext {
  sourceUid: string;
  sourceUser: User;
  primary: Auth;
  providerId: string;
  facts: LinkFacts;
}

type RevertOutcome = 'source-durable' | 'source-volatile' | 'still-destination' | 'unknown';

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
  const { completionStateFor } = await import('../store/ritualStore.helpers');
  // A failed tap from the previous account would keep the retry banner up with nothing to retry.
  const { completionOps } = useRitualStore.getState();
  useRitualStore.setState({ uid, isAuthenticated: true, error: null, ...completionStateFor(completionOps, uid) });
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
  options?: { clearJournal?: boolean },
): Promise<SwitchOutcome> {
  let recovered = false;
  try {
    await finishAccountMigration(destinationUid, journal, options);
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
async function restoreSource(
  error: AccountLinkError,
  journal: MigrationJournal,
  clearJournal = true,
): Promise<never> {
  let journalRefreshFailed = false;
  const restoreFailed = await restoreMigrationSource(journal, { clearJournal }).then(
    () => false,
    (restoreError: unknown) => {
      reportHandledError('Account switch restore failed', restoreError);
      return true;
    },
  );
  if (!restoreFailed && !clearJournal) {
    try {
      await refreshPendingMigrationSource(journal.sourceUid);
    } catch (refreshError) {
      journalRefreshFailed = true;
      reportHandledError('Account switch journal refresh failed after restore', refreshError);
      void refreshPendingMigrationSource(journal.sourceUid).catch((retryError) => {
        reportHandledError('Account switch journal refresh retry failed after restore', retryError);
      });
    }
  }
  if (!restoreFailed) await rebindRitualStore(journal.sourceUid);
  throw error.withFacts({ restoreFailed: restoreFailed || journalRefreshFailed });
}

async function revertAdoptedSession(
  context: SwitchContext,
  destinationUid: string,
): Promise<RevertOutcome> {
  try {
    await updateCurrentUser(context.primary, context.sourceUser);
    return 'source-durable';
  } catch (revertError) {
    reportHandledError('Account switch revert failed after adopt', revertError);
    if (context.primary.currentUser?.uid === context.sourceUid) return 'source-volatile';
    if (context.primary.currentUser?.uid === destinationUid) return 'still-destination';
    return 'unknown';
  }
}

async function recoverFailedAdopt(
  error: AccountLinkError,
  journal: MigrationJournal,
  context: SwitchContext,
): Promise<SwitchOutcome> {
  const destinationUid = journal.destinationUid ?? context.sourceUid;
  switch (await revertAdoptedSession(context, destinationUid)) {
    case 'source-durable': {
      return restoreSource(error, journal);
    }
    case 'source-volatile': {
      // The source library is back for this session, but auth persistence may
      // still come up as the destination on cold start, so keep the journal.
      return restoreSource(error, journal, false);
    }
    case 'still-destination': {
      // Keep the journal here too: the live session is usable as the
      // destination, but auth persistence is still unresolved.
      return recoverAfterSwitch(error, destinationUid, journal, { clearJournal: false });
    }
    default: {
      throw error;
    }
  }
}

// There is one journal key, and after a failed restore it holds the only full
// copy of a library. Settle it the way the next launch would (restore it to this
// source, or finish a merge owed to this account) before a new snapshot is taken
// and saved over it. One this account cannot settle is left alone, and the
// switch does not start.
async function settlePendingJournal(sourceUid: string): Promise<void> {
  await resumePendingAccountMigration(sourceUid);
  await drainPendingMigrationRefreshes();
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
  await step('source-snapshot', context, () => drainPendingMigrationRefreshes());
  await step('source-snapshot', context, () => saveMigrationJournal(journal));
  try {
    await step('source-delete', context, () => deleteAllUserData(sourceUid));
    journal = { ...journal, stage: 'source-deleted' };
    await step('source-delete', context, () => drainPendingMigrationRefreshes());
    await step('source-delete', context, () => saveMigrationJournal(journal));
    await step('adopt-session', context, () => updateCurrentUser(primary, destination.user));
    journal = { ...journal, stage: 'switched' };
    await step('merge', context, () => drainPendingMigrationRefreshes());
    await step('merge', context, () => saveMigrationJournal(journal));
    await step('merge', context, () => finishAccountMigration(destinationUid, journal));
    return { status: 'switched', uid: destinationUid };
  } catch (error) {
    if (!(error instanceof AccountLinkError)) throw error;
    // Read the session, not a flag: updateCurrentUser sets the user before it
    // persists it, so a rejected adopt can still have moved the session.
    if (primary.currentUser?.uid === destinationUid) {
      if (error.stage === 'adopt-session') {
        return recoverFailedAdopt(error, journal, context);
      }
      return recoverAfterSwitch(error, destinationUid, journal);
    }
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
  const sourceUser = primary.currentUser;
  if (!sourceUser) throw new Error('No authenticated user to switch');
  const context: SwitchContext = { sourceUid, sourceUser, primary, providerId: credential.providerId, facts };
  const destination = await step('destination-sign-in', context, () => signInDetached(primary, credential));
  try {
    return await moveLibrary(destination, context);
  } finally {
    await destination.dispose();
  }
}
