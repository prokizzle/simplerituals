import { supabase } from './config';
import { Ritual, TimeOfDay } from '../data/rituals';
import { PACK_RITUALS, Pack } from '../data/packs';
import { inferTimeOfDay } from '../utils/ritualUtils';
import { ritualToRow } from './mappers';
import { reportHandledError } from '../utils/reportHandledError';

const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

// Supabase port of executeSwitchToPack (src/store/packOperations.ts). Preserves
// the crash-safe ordering: write ALL new rituals FIRST, then the profile's
// active pack, then delete the old rituals not in the new id set — so if a new
// write fails the old data is still intact (never half-deleted).
//
// Every step is awaited and its error thrown. A swallowed failure here is worse
// than a thrown one: the caller rolls back its local state on a throw, but a
// silent profile or delete failure leaves the device claiming the new pack
// while the remote still serves old rows mixed in with the new ones.

/**
 * Remove the rows this attempt inserted, in one scoped statement.
 *
 * Reported, never thrown: the caller is already about to surface the failure
 * that triggered the rollback, and replacing that cause with a cleanup error
 * would hide what actually went wrong. A rollback that itself fails leaves the
 * duplicate rows a retry's own cleanup can still remove.
 */
async function rollbackInsertedRituals(uid: string, newIds: string[]): Promise<void> {
  const { error } = await supabase.from('rituals').delete().eq('user_id', uid).in('id', newIds);
  if (error) reportHandledError('Pack switch rollback left new rituals behind', error);
}

export async function executeSwitchToPackSupabase(
  pack: Pack,
  uid: string,
  currentRituals: Record<TimeOfDay, Ritual[]>,
): Promise<{ rituals: Record<TimeOfDay, Ritual[]>; activePackId: string }> {
  const packRituals = PACK_RITUALS[pack.id] ?? [];
  if (packRituals.length === 0) throw new Error(`No rituals for pack ${pack.id}`);

  // Build the whole new pack in memory first (no writes yet), so the rows can
  // go out as one statement rather than one-at-a-time.
  const placed = packRituals.map((pr) => ({
    ritual: {
      id: 'x' + Math.random().toString(36).slice(2, 9),
      n: pr.n,
      sub: pr.sub,
      t: pr.t,
      tier: pr.tier,
      done: false,
    } satisfies Ritual,
    timeOfDay: inferTimeOfDay(pr.t, pack.tone),
  }));

  const newRituals = placed.reduce<Record<TimeOfDay, Ritual[]>>(
    (acc, { ritual, timeOfDay }) => ({ ...acc, [timeOfDay]: [...acc[timeOfDay], ritual] }),
    { morning: [], afternoon: [], evening: [] },
  );
  const newIds = placed.map(({ ritual }) => ritual.id);

  // ONE bulk upsert, not one per ritual. Per-ritual upserts commit as they go,
  // so a failure midway through left the old pack sitting alongside a partial
  // new one, and each retry minted fresh ids and piled on more duplicates.
  const rows = WINDOWS.flatMap((timeOfDay) =>
    newRituals[timeOfDay].map((ritual, position) => ritualToRow(ritual, timeOfDay, position, uid)),
  );
  const { error: ritualsError } = await supabase
    .from('rituals')
    .upsert(rows, { onConflict: 'user_id,id' });
  if (ritualsError) throw ritualsError;

  const { error: profileError } = await supabase
    .from('profile')
    .upsert(
      { user_id: uid, active_pack_id: pack.id, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
  if (profileError) {
    // The bulk upsert above has already committed. Throwing straight from here
    // left those rows in place while the profile still named the old pack, so
    // the next read mixed both packs together — and because every attempt mints
    // fresh random ids, each retry piled on another full copy. Undo the insert
    // before surfacing the failure, the same guarantee `undoNewRituals` gives
    // the Firebase twin: a failed switch means nothing changed.
    await rollbackInsertedRituals(uid, newIds);
    throw profileError;
  }

  // Finally drop the old rituals not in the new set, in one statement so the
  // cleanup cannot half-apply. A failure here is surfaced rather than ignored:
  // leaving old rows behind means the next read mixes two packs together.
  const staleIds = WINDOWS.flatMap((timeKey) =>
    currentRituals[timeKey].filter((r) => !newIds.includes(r.id)).map((r) => r.id),
  );
  if (staleIds.length > 0) {
    const { error: deleteError } = await supabase
      .from('rituals')
      .delete()
      .eq('user_id', uid)
      .in('id', staleIds);
    if (deleteError) throw deleteError;
  }

  return { rituals: newRituals, activePackId: pack.id };
}
