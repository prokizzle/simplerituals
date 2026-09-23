import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './config';
import type { Ritual, TimeOfDay } from '../data/rituals';
import { writeRitual, writeCompletion } from '../backend/writes';
import { rowToRitual, type RitualRow, type CompletionRow } from './mappers';
import { mergeAccountData, type AccountSnapshot } from './mergeAccountData';
import { reportHandledError } from '../utils/reportHandledError';

// The read/merge/write half of the Supabase "switched" account link, plus the
// durable journal that keeps it from being lost.
//
// Once signInWithIdToken has run, the session IS the existing account and the
// anonymous user's rows are stranded under a uid nothing reads any more. The
// merge that rescues them is the only thing standing between the user and
// losing every pre-sign-in ritual and completion, so it cannot be a one-shot
// best effort: the anon snapshot is journalled to AsyncStorage BEFORE the
// attempt and cleared only once the merge has landed. `ensureAuth` replays the
// journal on the next launch. This is the Supabase analogue of the Firebase
// MigrationJournal (src/firebase/accountMigration.ts).

const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];
const PENDING_MERGE_KEY = 'simplerituals.pendingAccountMerge';

export interface PendingMerge {
  destinationUid: string;
  anon: AccountSnapshot;
}

export function emptySnapshot(): AccountSnapshot {
  return { rituals: { morning: [], afternoon: [], evening: [] }, completions: [] };
}

/** Read every ritual+completion row for a uid into a mergeable snapshot. */
export async function snapshot(uid: string): Promise<AccountSnapshot> {
  const rituals: Record<TimeOfDay, Ritual[]> = { morning: [], afternoon: [], evening: [] };
  // Check `error` like every read in reads.ts/writes.ts. A swallowed error on
  // the EXISTING-account read would yield an empty snapshot and OVERWRITE that
  // account with only anon data — so any snapshot failure must abort the merge.
  const { data: ritualRows, error: ritualErr } = await supabase.from('rituals').select('*').eq('user_id', uid);
  if (ritualErr) throw ritualErr;
  // Sort each window by position asc BEFORE mapping (rowToRitual drops position),
  // mirroring reads.ts:27 — keeps ritual order stable through the index-based
  // re-position in upsertMerged.
  ((ritualRows ?? []) as RitualRow[])
    .slice()
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .forEach((row) => {
      if (rituals[row.time_of_day]) rituals[row.time_of_day].push(rowToRitual(row));
    });
  const { data: completionRows, error: completionErr } = await supabase
    .from('completions')
    .select('*')
    .eq('user_id', uid);
  if (completionErr) throw completionErr;
  return { rituals, completions: (completionRows ?? []) as CompletionRow[] };
}

/** Upsert the merged snapshot as `uid` via the Phase 4 write facade (RLS = that user). */
async function upsertMerged(merged: AccountSnapshot, uid: string): Promise<void> {
  for (const window of WINDOWS) {
    await Promise.all(
      merged.rituals[window].map((ritual, position) => writeRitual(ritual, window, position, uid)),
    );
  }
  await Promise.all(
    merged.completions.map((c) =>
      writeCompletion(uid, String(c.date_id).slice(0, 10), c.time_of_day, c.completed_ids ?? []),
    ),
  );
}

/**
 * Read the destination account, merge the journalled anon side into it, write
 * the result, and only then drop the journal. Every step throws on failure, so
 * a half-applied merge keeps its journal and is retried on the next launch.
 */
export async function applyPendingMerge(anon: AccountSnapshot, destinationUid: string): Promise<void> {
  const existing = await snapshot(destinationUid);
  await upsertMerged(mergeAccountData(anon, existing), destinationUid);
  await clearPendingMerge();
}

/**
 * Persist the pending merge. Returns whether it is now durable, so the caller
 * can say in its error report whether the merge will be retried or is lost.
 * A storage failure must not fail the link — the user IS signed in by then.
 */
export async function journalPendingMerge(pending: PendingMerge): Promise<boolean> {
  try {
    await AsyncStorage.setItem(PENDING_MERGE_KEY, JSON.stringify(pending));
    return true;
  } catch (error) {
    reportHandledError('Could not journal the pending account merge', error);
    return false;
  }
}

function isPendingMerge(value: unknown): value is PendingMerge {
  if (!value || typeof value !== 'object') return false;
  const pending = value as Partial<PendingMerge>;
  const rituals = pending.anon?.rituals as Partial<Record<TimeOfDay, unknown>> | undefined;
  return typeof pending.destinationUid === 'string'
    && Array.isArray(pending.anon?.completions)
    && !!rituals
    && WINDOWS.every((window) => Array.isArray(rituals[window]));
}

/** Load the journal, discarding anything this build can no longer replay. */
export async function loadPendingMerge(): Promise<PendingMerge | null> {
  const raw = await AsyncStorage.getItem(PENDING_MERGE_KEY);
  if (!raw) return null;
  try {
    const pending: unknown = JSON.parse(raw);
    if (isPendingMerge(pending)) return pending;
  } catch {
    // Unparseable journals are dropped below so startup can recover.
  }
  await clearPendingMerge();
  return null;
}

export async function clearPendingMerge(): Promise<void> {
  await AsyncStorage.removeItem(PENDING_MERGE_KEY);
}

/**
 * Replay a merge that did not finish. Called from the auth facade before the
 * store loads, so the rituals the user expects are already in place.
 */
export async function resumePendingAccountMerge(uid: string): Promise<void> {
  const pending = await loadPendingMerge();
  if (!pending) return;
  // Only the account the merge was journalled FOR may apply it. A different uid
  // here means a second switch or a fresh anonymous session, and writing one
  // user's rituals into another's account is worse than waiting.
  if (pending.destinationUid !== uid) return;
  await applyPendingMerge(pending.anon, uid);
}
