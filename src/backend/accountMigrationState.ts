import { loadMigrationJournal } from '../firebase/accountMigration';
import { resumePendingAccountMigration } from '../firebase/accountMigrationFlow';
import { reportHandledError } from '../utils/reportHandledError';
import { withWriteTimeout } from '../store/writeTimeout';
import { useSupabaseBackend } from './flags';
import { loadSupabaseBackend } from './supabaseBackend';

/**
 * Finish any account switch an earlier launch left half done, then say whether none remains
 * (goodparts-mal). Its journal in AsyncStorage can hold the only copy of the rituals being
 * moved, and sign-out clears AsyncStorage, so sign-out must not run while one is pending.
 * This runs the same replay startup does (backend/auth.ts), bounded by the write deadline.
 * Any failure or timeout answers false: keep the journal and refuse.
 */
export async function settlePendingAccountMigration(uid: string): Promise<boolean> {
  try {
    if (useSupabaseBackend) {
      const sb = await loadSupabaseBackend();
      await withWriteTimeout(sb.resumePendingAccountMerge(uid));
      return (await sb.loadPendingMerge()) === null;
    }
    await withWriteTimeout(resumePendingAccountMigration(uid));
    return (await loadMigrationJournal()) === null;
  } catch (error) {
    reportHandledError('Pending account switch did not settle before sign-out', error);
    return false;
  }
}
