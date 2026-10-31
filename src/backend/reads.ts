import { useSupabaseBackend } from './flags';
import { loadSupabaseBackend } from './supabaseBackend';
import { fetchRituals } from '../store/ritualLoadOperations';
import { fetchCompletions, type CompletionReadOptions } from '../store/completionOperations';

// Read facade. Selects the Firebase (default) or Supabase implementation per
// flag. With the flag off the store's load path is byte-identical to today.
export const loadRituals = (uid: string) =>
  useSupabaseBackend ? loadSupabaseBackend().then((sb) => sb.fetchRitualsSupabase(uid)) : fetchRituals(uid);

// Supabase has no offline cache: its read always goes to the server, so `fromServer` holds there.
export const loadCompletions = (uid: string, options?: CompletionReadOptions) =>
  useSupabaseBackend
    ? loadSupabaseBackend().then((sb) => sb.fetchCompletionsSupabase(uid))
    : fetchCompletions(uid, options);
