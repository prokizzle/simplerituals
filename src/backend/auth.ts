import { useSupabaseBackend } from './flags';
import { ensureAuthenticated } from '../firebase/config';
import { resumePendingAccountMigration } from '../firebase/accountMigrationFlow';
import { ensureSupabaseAuth } from '../supabase/auth';
import { resumePendingAccountMerge } from '../supabase/accountMerge';

// Auth facade. Resolves the (anonymous) uid from the selected backend: Firebase
// onAuthStateChanged/signInAnonymously by default, or Supabase anon sign-in when
// the flag is on. The store binds its `uid` from this, so RevenueCat (which
// watches the store uid) follows whichever backend is active.
//
// Either backend then replays an unfinished account switch before the store
// loads: Firebase its MigrationJournal, Supabase its pending merge. Both run
// here rather than in the store because a merge that lands after loadRituals
// shows the user a library missing the rituals it is about to restore, and both
// propagate their failure for the same reason — a switched session whose data
// has not been merged is not a session the store should quietly carry on with.
export async function ensureAuth(): Promise<string> {
  if (useSupabaseBackend) {
    const uid = await ensureSupabaseAuth();
    await resumePendingAccountMerge(uid);
    return uid;
  }
  const uid = await ensureAuthenticated();
  await resumePendingAccountMigration(uid);
  return uid;
}
