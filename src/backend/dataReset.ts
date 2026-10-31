import type { User } from 'firebase/auth';
import { useSupabaseBackend } from './flags';
import { loadSupabaseBackend } from './supabaseBackend';
import {
  deleteAllUserData as deleteAllUserDataFirebase,
  deleteAccount as deleteAccountFirebase,
  deleteAuthUser as deleteAuthUserFirebase,
} from '../firebase/dataReset';

// Data-deletion facade. Selects the Firebase (default) or Supabase impl per flag.
// NOTE the auth-user divergence: Firebase's deleteAccount removes the anonymous
// auth account; the Supabase client SDK cannot (admin-only) so it signs out and
// leaves an empty anon auth.users row. See src/supabase/dataReset.ts.
export const deleteAllUserData = (uid: string) =>
  useSupabaseBackend
    ? loadSupabaseBackend().then((sb) => sb.deleteAllUserDataSupabase(uid))
    : deleteAllUserDataFirebase(uid);

export const deleteAccount = (uid: string) =>
  useSupabaseBackend
    ? loadSupabaseBackend().then((sb) => sb.deleteAccountSupabase(uid))
    : deleteAccountFirebase(uid);

export function deleteAuthUser(user: User): Promise<void> {
  if (useSupabaseBackend) {
    return Promise.reject(new Error('Account deletion is unavailable on the Supabase backend'));
  }
  return deleteAuthUserFirebase(user);
}
