// Everything the facades call on the Supabase backend, in one module so that one guarded dynamic
// import reaches it (supabaseBackend.ts). Nothing but loadSupabaseBackend imports this file:
// a static import of it, or of the modules below, puts supabase-js back in the release bundle
// (SIM-210, decision 033).
export { fetchRitualsSupabase, fetchCompletionsSupabase } from '../supabase/reads';
export {
  writeCompletionSupabase,
  applyCompletionChangeSupabase,
  writeRitualSupabase,
  writeRitualOrderSupabase,
  writeRitualPositionsSupabase,
  deleteRitualSupabase,
} from '../supabase/writes';
export { ensureSupabaseAuth, signOutSupabase } from '../supabase/auth';
export { resumePendingAccountMerge, loadPendingMerge } from '../supabase/accountMerge';
export { ensureAppSessionBound } from '../supabase/appSessionBind';
export { linkApple, linkGoogle } from '../supabase/accountLinking';
export { executeSwitchToPackSupabase } from '../supabase/switchPack';
export { deleteAllUserDataSupabase, deleteAccountSupabase } from '../supabase/dataReset';
