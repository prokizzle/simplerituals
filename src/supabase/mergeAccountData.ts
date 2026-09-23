import type { Ritual, TimeOfDay } from '../data/rituals';
import type { CompletionRow } from './mappers';

// Pure client-side collision merge (Task 5.1 spike decision). When linkIdentity
// reports the identity already belongs to another account, we sign into that
// account and merge the anon user's local data into it — newest-wins, in JS,
// with NO network here. The caller snapshots both sides and upserts the result
// via the Phase 4 write facade.
export interface AccountSnapshot {
  rituals: Record<TimeOfDay, Ritual[]>;
  completions: CompletionRow[];
}

const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

// Rituals = union by id, EXISTING-FIRST in its given order (existing is the
// surviving account), then anon-only rituals appended. upsertMerged re-positions
// by array index, so this order is exactly what lands as `position` in the DB.
// Anon ids are 'x'+random so they never collide with the existing account's; on
// the (theoretical) shared id, existing wins (anon row is skipped).
function unionRituals(anon: Ritual[], existing: Ritual[]): Ritual[] {
  const byId = new Map<string, Ritual>();
  for (const r of existing) byId.set(r.id, r); // existing leads, in order
  for (const r of anon) if (!byId.has(r.id)) byId.set(r.id, r); // append anon-only
  return [...byId.values()];
}

const completionKey = (c: CompletionRow): string => `${c.date_id}_${c.time_of_day}`;

// Newest-wins per (date_id,time_of_day) by updated_at (ISO string lexical
// compare; a missing updated_at sorts oldest so any dated row beats it).
function mergeCompletions(anon: CompletionRow[], existing: CompletionRow[]): CompletionRow[] {
  const byKey = new Map<string, CompletionRow>();
  // Anon iterated first + `>=` ⇒ on an exact updated_at tie the later-iterated
  // existing row overwrites: ties → existing, the surviving account.
  for (const c of [...anon, ...existing]) {
    const key = completionKey(c);
    const current = byKey.get(key);
    if (!current || (c.updated_at ?? '') >= (current.updated_at ?? '')) byKey.set(key, c);
  }
  return [...byKey.values()];
}

export function mergeAccountData(anon: AccountSnapshot, existing: AccountSnapshot): AccountSnapshot {
  const rituals: Record<TimeOfDay, Ritual[]> = { morning: [], afternoon: [], evening: [] };
  for (const w of WINDOWS) rituals[w] = unionRituals(anon.rituals[w], existing.rituals[w]);
  return { rituals, completions: mergeCompletions(anon.completions, existing.completions) };
}
