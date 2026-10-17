# Pattern: Derive per-day state by overlaying, never by persisting

## Description

The durable record is mapped in without any per-day state — the flag is hard-coded `false` on
hydration — and the per-day truth is applied afterwards in one pass from the day's own record.

The write path goes the other way: collect the ids currently done and persist only those, to the
day's record, deleting that record entirely when the set empties so absence keeps meaning "no
record" rather than "missed".

The persistence shape is a separate DTO with descriptive names, and the two mappers are the only
place the two vocabularies meet.

## When to Use

Whenever a domain object has both a durable definition and a state that is only true for a bounded
period. Use it instead of adding a `flag` + `flagDate` pair to the durable record.

Before writing an empty payload anywhere, check whether the read layer distinguishes "absent" from
"present but empty". Here it does, and the delete-on-empty branch is what preserves that.

## Pattern

1. Omit the per-day field from the persistence DTO entirely, with a comment saying so.
2. Hydrate it to its neutral value in the DTO→domain mapper, and normalise anything untrustworthy
   in stored data there.
3. Provide one `applyX(records, perDayFacts)` overlay and call it from exactly one place in the
   load path, after the per-day facts have loaded.
4. Provide one `collectX(records)` for the write path.
5. Write-when-non-empty, delete-when-empty, with a comment naming the downstream reader that
   depends on it.
6. Route every write through the single mapper so no call site can invent a different shape.

## Example

```typescript
// src/utils/ritualUtils.ts
// The ritual document is the durable definition only. Per-day completion lives
// in the completion docs, so `done` is never persisted here.
export interface RitualDTO {
  id: string;
  title: string;
  subtitle: string;
  displayTime: string;
  tier: Tier;
  timeOfDay: TimeOfDay;
  position: number;
  listId: string;
  uid: string;
}

export function dtoToRitual(dto: RitualDTO): Ritual {
  // Always hydrate not-done; today's completions are overlaid separately.
  return {
    id: dto.id,
    n: dto.title,
    sub: dto.subtitle,
    t: dto.displayTime.includes(':') ? dto.displayTime : '',
    tier: dto.tier,
    done: false,
  };
}

/** Overlay today's completed ids onto loaded rituals to set per-day `done`. */
export function applyCompletions(
  rituals: Record<TimeOfDay, Ritual[]>,
  completed: Record<TimeOfDay, string[]>,
): Record<TimeOfDay, Ritual[]> {
  const result = {} as Record<TimeOfDay, Ritual[]>;
  (Object.keys(rituals) as TimeOfDay[]).forEach((window) => {
    const ids = new Set(completed[window] ?? []);
    result[window] = rituals[window].map((r) => ({ ...r, done: ids.has(r.id) }));
  });
  return result;
}

export function collectCompletedIds(rituals: Ritual[]): string[] {
  return rituals.filter((r) => r.done).map((r) => r.id);
}

// src/store/ritualStore.ts — completions load first, then the single overlay site
  initialize: async () => {
      // Completions first so loadRituals overlays today's done flags in one pass
      // (no flash of all-unchecked rituals; no late overlay clobbering a toggle).
      await get().loadCompletions();
      await get().loadRituals();
  /* … */

  loadRituals: async () => {
      const result = await loadRituals(uid);
      // Overlay today's completions so `done` reflects today only.
      const rituals = applyCompletions(result.rituals, get().todayCompleted);
      set({ rituals, activePackId: result.activePackId, isLoading: false, error: null });

// src/firebase/writes.ts — delete-on-empty keeps absence meaningful
/**
 * The setDoc-or-deleteDoc completion body from ritualStore.syncCompletion.
 * Writes the completion doc when there is something to record, otherwise deletes
 * it so an emptied window reverts to no-record (never a false 'missed').
 */
export async function writeCompletionFirebase(
  uid: string,
  dateId: string,
  timeOfDay: TimeOfDay,
  completedIds: string[],
): Promise<void> {
  const ref = doc(db, 'users', uid, 'completions', `${dateId}_${timeOfDay}`);
  await (completedIds.length > 0
    ? setDoc(ref, { dateId, completedIds, timeOfDay, uid })
    : deleteDoc(ref));
}
```

## Files Using This Pattern

- `src/utils/ritualUtils.ts` — owns `RitualDTO`, both mappers, `applyCompletions` and
  `collectCompletedIds`; the whole vocabulary seam lives here.
- `src/store/ritualStore.ts` — `initialize` orders completions before rituals; `loadRituals` is the
  single overlay site; `recordCompletionChange` writes the completion doc only, one tap at a time.
- `src/store/ritualLoadOperations.ts` — reads ritual documents and maps every one through
  `dtoToRitual`, so nothing can arrive pre-flagged.
- `src/store/completionOperations.ts` — reads the completion documents that feed the overlay.
- `src/firebase/writes.ts` — the write-or-delete completion body, with the reason in the docblock.
- `src/supabase/writes.ts` — the alternate implementation, preserving delete-on-empty.
- `src/supabase/mappers.ts` — the same DTO seam for the alternate backend.
- `src/store/packOperations.ts` — pack rituals are constructed with `done: false` and written
  through `ritualToDTO`, so a replace cannot persist a per-day flag either.

## Related

- [Per-day completion is derived, keyed by a local-time date id, never persisted on the ritual](../../decisions/003-derived-day-completion-model.md)
- [Everything reaches persistence through a thin flag-dispatching facade](../../decisions/006-backend-facade-behind-flag.md)
- [The day's ritual feed](../../intent/feature-daily-ritual-feed.md)
- [Kept days, gaps, and consistency over time](../../intent/feature-day-history-and-consistency.md)
- [Anti-pattern: Persisting per-day state on the durable record](../anti-patterns/persisting-per-day-state-on-the-durable-record.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
