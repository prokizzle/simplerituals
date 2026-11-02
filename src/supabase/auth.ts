import { supabase } from './config';

// Port of ensureAuthenticated (src/firebase/config.ts:47-75): resolve the
// existing anon session or sign in once, with an in-flight promise so concurrent
// callers (e.g. store.initialize + RevenueCat) don't mint two anon users.
let inflight: Promise<string> | null = null;

async function resolveUid(): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.user) return session.user.id;
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) throw error ?? new Error('Anonymous sign-in failed');
  return data.user.id;
}

export function ensureSupabaseAuth(): Promise<string> {
  // The slot is claimed BEFORE the session lookup, not after it. Checking
  // `inflight` only after awaiting getSession() left a window where two callers
  // both saw "no session", the first signed in and cleared the slot, and the
  // slower session read then started a SECOND anonymous sign-in — splitting the
  // user's data across two anon accounts. Covering the lookup and the sign-in
  // with one promise makes that impossible.
  if (inflight) return inflight;
  inflight = resolveUid().finally(() => {
    // Cleared on failure too, so a transient error doesn't cache a rejection
    // and lock the app out of ever authenticating again.
    inflight = null;
  });
  return inflight;
}

/**
 * End this device's session only (goodparts-mal). `local`, not the SDK's default `global`:
 * signing out on one phone must not revoke the account's sessions on the user's other devices.
 */
export async function signOutSupabase(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}
