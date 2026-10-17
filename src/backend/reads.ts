import { useSupabaseBackend } from './flags';
import { fetchRituals } from '../store/ritualLoadOperations';
import { fetchCompletions, type CompletionReadOptions } from '../store/completionOperations';
import { fetchRitualsSupabase, fetchCompletionsSupabase } from '../supabase/reads';

// Read facade. Selects the Firebase (default) or Supabase implementation per
// flag. With the flag off the store's load path is byte-identical to today.
export const loadRituals = (uid: string) =>
  useSupabaseBackend ? fetchRitualsSupabase(uid) : fetchRituals(uid);

// Supabase has no offline cache: its read always goes to the server, so `fromServer` holds there.
export const loadCompletions = (uid: string, options?: CompletionReadOptions) =>
  useSupabaseBackend ? fetchCompletionsSupabase(uid) : fetchCompletions(uid, options);
