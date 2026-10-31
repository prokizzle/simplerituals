import { useSupabaseBackend } from './flags';
import { loadSupabaseBackend } from './supabaseBackend';
import { executeSwitchToPack } from '../store/packOperations';
import { Ritual, TimeOfDay } from '../data/rituals';
import { Pack } from '../data/packs';

// Pack-switch facade. Selects the Firebase (default) or Supabase implementation
// per flag. Both preserve the crash-safe ordering (new writes before old
// deletes) and return the same { rituals, activePackId } shape.
export const switchToPack = (
  pack: Pack,
  uid: string,
  currentRituals: Record<TimeOfDay, Ritual[]>,
): Promise<{ rituals: Record<TimeOfDay, Ritual[]>; activePackId: string }> =>
  useSupabaseBackend
    ? loadSupabaseBackend().then((sb) => sb.executeSwitchToPackSupabase(pack, uid, currentRituals))
    : executeSwitchToPack(pack, uid, currentRituals);
