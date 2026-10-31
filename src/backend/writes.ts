import { useSupabaseBackend } from './flags';
import { loadSupabaseBackend } from './supabaseBackend';
import {
  writeCompletionFirebase,
  applyCompletionChangeFirebase,
  writeRitualFirebase,
  writeRitualOrderFirebase,
  writeRitualPositionsFirebase,
  deleteRitualFirebase,
} from '../firebase/writes';
import type { CompletionChange } from '../data/completionOp';
import type { Ritual, TimeOfDay } from '../data/rituals';

// Write facade. Selects the Firebase (default) or Supabase implementation per
// flag. With the flag off the store's write path is byte-identical to today.
export const writeCompletion = (
  uid: string,
  dateId: string,
  timeOfDay: TimeOfDay,
  completedIds: string[],
) =>
  useSupabaseBackend
    ? loadSupabaseBackend().then((sb) => sb.writeCompletionSupabase(uid, dateId, timeOfDay, completedIds))
    : writeCompletionFirebase(uid, dateId, timeOfDay, completedIds);

export const writeRitual = (ritual: Ritual, timeOfDay: TimeOfDay, position: number, uid: string) =>
  useSupabaseBackend
    ? loadSupabaseBackend().then((sb) => sb.writeRitualSupabase(ritual, timeOfDay, position, uid))
    : writeRitualFirebase(ritual, timeOfDay, position, uid);

export const deleteRitual = (uid: string, id: string) =>
  useSupabaseBackend
    ? loadSupabaseBackend().then((sb) => sb.deleteRitualSupabase(uid, id))
    : deleteRitualFirebase(uid, id);

// Both sides write the whole order in one operation (a Firestore batch, a
// single bulk upsert). Fanning the Supabase side out into one upsert per ritual
// broke that: one failure left the remote partially reordered while the store
// reported failure and rolled the local order back.
export const writeRitualOrder = (rituals: Ritual[], timeOfDay: TimeOfDay, uid: string) =>
  useSupabaseBackend
    ? loadSupabaseBackend().then((sb) => sb.writeRitualOrderSupabase(rituals, timeOfDay, uid))
    : writeRitualOrderFirebase(rituals, timeOfDay, uid);

/** Renumber a window's saved positions without rewriting any other field (SIM-238). */
export const writeRitualPositions = (ids: string[], window: TimeOfDay, uid: string) =>
  useSupabaseBackend
    ? loadSupabaseBackend().then((sb) => sb.writeRitualPositionsSupabase(ids, window, uid))
    : writeRitualPositionsFirebase(ids, window, uid);

/** Apply one completion tap to the server's set for its day and window (SIM-238). */
export const applyCompletionChange = (change: CompletionChange) =>
  useSupabaseBackend
    ? loadSupabaseBackend().then((sb) => sb.applyCompletionChangeSupabase(change))
    : applyCompletionChangeFirebase(change);
