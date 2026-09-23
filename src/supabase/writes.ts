import { supabase } from './config';
import type { Ritual, TimeOfDay } from '../data/rituals';
import { ritualToRow } from './mappers';

// Supabase write ops. These mirror the inline Firestore writes that lived in
// ritualStore.ts. The completion write preserves the critical delete-on-empty
// semantics: an emptied window DELETES its row (never upserts '{}'), so the day
// reverts to no-record instead of a false 'missed' that would break stats math.

export async function writeCompletionSupabase(
  uid: string,
  dateId: string,
  timeOfDay: TimeOfDay,
  completedIds: string[],
): Promise<void> {
  if (completedIds.length > 0) {
    const { error } = await supabase.from('completions').upsert(
      {
        user_id: uid,
        date_id: dateId,
        time_of_day: timeOfDay,
        completed_ids: completedIds,
        // Set client-side intentionally: the `default now()` only fires on
        // INSERT, so an upsert that UPDATEs an existing row would otherwise keep
        // a stale timestamp. (Currently unread; kept honest for future use.)
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,date_id,time_of_day' },
    );
    if (error) throw error;
  } else {
    // Delete (never upsert '{}') so an emptied window reverts to no-record,
    // never a false 'missed' — preserves stats math (keptStats/buildHeatmap) in statsUtils.
    const { error } = await supabase
      .from('completions')
      .delete()
      .eq('user_id', uid)
      .eq('date_id', dateId)
      .eq('time_of_day', timeOfDay);
    if (error) throw error;
  }
}

/** Upsert the durable ritual row (keyed user_id,id). Mirrors writeRitualFirebase. */
export async function writeRitualSupabase(
  ritual: Ritual,
  timeOfDay: TimeOfDay,
  position: number,
  uid: string,
): Promise<void> {
  const { error } = await supabase
    .from('rituals')
    .upsert(ritualToRow(ritual, timeOfDay, position, uid), { onConflict: 'user_id,id' });
  if (error) throw error;
}

/** Delete one ritual row by composite key. Mirrors deleteRitualFirebase. */
export async function deleteRitualSupabase(uid: string, id: string): Promise<void> {
  const { error } = await supabase.from('rituals').delete().eq('user_id', uid).eq('id', id);
  if (error) throw error;
}

/**
 * Persist a complete window order in ONE upsert. The shared `writeRitualOrder`
 * contract (see writeRitualOrderFirebase, which uses a Firestore batch) is that
 * the reorder lands whole or not at all: the store rolls its local order back
 * on failure, so a per-ritual fan-out that half-succeeded would leave the remote
 * holding a reordering the device has already discarded.
 */
export async function writeRitualOrderSupabase(
  rituals: Ritual[],
  timeOfDay: TimeOfDay,
  uid: string,
): Promise<void> {
  // Nothing to reorder: skip the round trip rather than post an empty body.
  if (rituals.length === 0) return;
  const rows = rituals.map((ritual, position) => ritualToRow(ritual, timeOfDay, position, uid));
  const { error } = await supabase.from('rituals').upsert(rows, { onConflict: 'user_id,id' });
  if (error) throw error;
}
