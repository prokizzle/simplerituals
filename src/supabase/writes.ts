import { supabase } from './config';
import type { Ritual, TimeOfDay } from '../data/rituals';
import { ritualToRow } from './mappers';
import { applyChange, type CompletionChange } from '../data/completionOp';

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

/**
 * Renumber a window: set only `position`, 0..n-1 (SIM-238). Mirrors writeRitualPositionsFirebase:
 * an update never inserts a row, so a ritual deleted elsewhere is not brought back, and the
 * `time_of_day` filter leaves one another device moved out of `window` alone (#1064). Best effort
 * by contract, so one update per row is acceptable here.
 */
export async function writeRitualPositionsSupabase(ids: string[], window: TimeOfDay, uid: string): Promise<void> {
  const results = await Promise.all(ids.map((id, position) => (
    supabase.from('rituals').update({ position }).eq('user_id', uid).eq('id', id).eq('time_of_day', window)
  )));
  const failed = results.find((result) => result.error);
  if (failed) throw failed.error;
}

/** Attempts before a contended completion write gives up and is retried as a failed tap. */
const CHANGE_ATTEMPTS = 5;

type CompletionRow = { completed_ids: string[] | null; updated_at: string };

/**
 * Apply one completion tap to its window row (SIM-238), as a compare-and-swap on `updated_at`: the
 * write lands only if the row is still the one read, otherwise it reads again. Every write moves
 * `updated_at` forward, so two devices cannot both pass the check. Only this change is applied, and
 * an emptied window deletes its row, as writeCompletionSupabase does.
 */
export async function applyCompletionChangeSupabase(change: CompletionChange): Promise<void> {
  const { uid, dayId, window } = change;
  const table = () => supabase.from('completions');
  for (let attempt = 0; attempt < CHANGE_ATTEMPTS; attempt += 1) {
    const read = await table().select('completed_ids,updated_at')
      .eq('user_id', uid).eq('date_id', dayId).eq('time_of_day', window).maybeSingle();
    if (read.error) throw read.error;
    const row = read.data as CompletionRow | null;
    const current = row?.completed_ids ?? [];
    const next = applyChange(current, change);
    if (next.length === current.length && next.every((id) => current.includes(id))) return;
    if (!row) {
      const { error } = await table().insert({
        user_id: uid, date_id: dayId, time_of_day: window, completed_ids: next, updated_at: new Date().toISOString(),
      });
      if (!error) return;
      if (error.code === '23505') continue;
      throw error;
    }
    const swapped = next.length === 0
      ? await table().delete()
        .eq('user_id', uid).eq('date_id', dayId).eq('time_of_day', window).eq('updated_at', row.updated_at)
        .select('date_id')
      : await table().update({ completed_ids: next, updated_at: laterThan(row.updated_at) })
        .eq('user_id', uid).eq('date_id', dayId).eq('time_of_day', window).eq('updated_at', row.updated_at)
        .select('date_id');
    if (swapped.error) throw swapped.error;
    if ((swapped.data ?? []).length > 0) return;
  }
  throw new Error('Completion write kept conflicting');
}

function laterThan(previous: string): string {
  return new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString();
}
