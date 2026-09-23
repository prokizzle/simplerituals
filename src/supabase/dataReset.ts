import { supabase } from './config';

const TABLES = ['rituals', 'completions', 'profile'];

/**
 * Delete every row this app stores for the user across all three tables. RLS
 * also scopes deletes to the owner, but we filter on user_id explicitly so the
 * intent is local-evidence clear and the op works the same with or without RLS.
 */
export async function deleteAllUserDataSupabase(uid: string): Promise<void> {
  for (const table of TABLES) {
    const { error } = await supabase.from(table).delete().eq('user_id', uid);
    if (error) throw error;
  }
}

/**
 * Delete the user's data then sign out.
 *
 * DIVERGENCE FROM FIREBASE: Firebase's deleteAccount calls deleteUser() to remove
 * the anonymous auth account itself. The Supabase client SDK CANNOT delete the
 * auth user — that requires the service-role `auth.admin.deleteUser`, which is
 * server-only and must never ship in the app. So here we delete the data and
 * sign out, which orphans an empty anon auth.users row (no PII, all data gone).
 * Closing it fully needs a backend RPC/Edge Function (spec §6, flagged in PR).
 */
export async function deleteAccountSupabase(uid: string): Promise<void> {
  await deleteAllUserDataSupabase(uid);
  // Best-effort sign-out (mirrors Firebase's deleteUser try/catch): the data is
  // already gone, so a sign-out failure must NOT surface as "delete failed" and
  // block the caller's local cleanup.
  try {
    await supabase.auth.signOut();
  } catch {
    // ignored — the data wipe already succeeded
  }
}
