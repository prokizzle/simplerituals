import { useSupabaseBackend } from './flags';
import { fetchRituals } from '../store/ritualLoadOperations';
import { fetchCompletions } from '../store/completionOperations';
import { fetchRitualsSupabase, fetchCompletionsSupabase } from '../supabase/reads';

// Read facade. Selects the Firebase (default) or Supabase implementation per
// flag. With the flag off the store's load path is byte-identical to today.
export const loadRituals = (uid: string) =>
  useSupabaseBackend ? fetchRitualsSupabase(uid) : fetchRituals(uid);

export const loadCompletions = (uid: string) =>
  useSupabaseBackend ? fetchCompletionsSupabase(uid) : fetchCompletions(uid);
