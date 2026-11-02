import { signOut } from 'firebase/auth';
import { auth } from '../firebase/config';
import { useSupabaseBackend } from './flags';
import { loadSupabaseBackend } from './supabaseBackend';

/**
 * Sign-out facade (goodparts-mal). Ends the session on the selected backend and nothing else:
 * the account and its data stay on the server, so signing in again brings them back.
 */
export async function signOutAccount(): Promise<void> {
  if (useSupabaseBackend) {
    const sb = await loadSupabaseBackend();
    await sb.signOutSupabase();
    return;
  }
  if (!auth) throw new Error('Sign-in is not available on this device');
  await signOut(auth);
}
