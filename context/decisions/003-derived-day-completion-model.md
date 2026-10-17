# Decision: Per-day completion is derived, keyed by a local-time date id, never persisted on the ritual

## Context
A ritual has two very different kinds of state: a durable definition (name, subtitle,
display time, tier, window, position) and a per-day fact (was it done today). Storing
both on one document is tempting and wrong.

`SPEC.md` §C6 makes it a hard constraint — "`done` derives from per-day completion
docs; ⊥ persist `done` on ritual docs" — and V16 restates it as an invariant: "ritual
`done` ∀ → today completion doc only."

Separately, day boundaries drive completion record ids, calendar cells, the heatmap
and the midnight rollover, so they need one agreed representation.

## Decision
**The ritual document holds the definition only.** `RitualDTO` in
`src/utils/ritualUtils.ts` has fields `id, title, subtitle, displayTime, tier,
timeOfDay, position, listId, uid` — and no `done`. The file says so in a header
comment: "The ritual document is the durable definition only. Per-day completion lives
in the completion docs, so `done` is never persisted here." `dtoToRitual` always
hydrates `done: false`, commented "Always hydrate not-done; today's completions are
overlaid separately."

**Overlay happens at exactly one site.** `applyCompletions(rituals, completed)` maps
each window's list through `{ ...r, done: ids.has(r.id) }`. It is called from
`loadRituals` in `src/store/ritualStore.ts`, which runs after `loadCompletions` —
`initialize` awaits them in that order with the comment "Completions first so
loadRituals overlays today's done flags in one pass (no flash of all-unchecked
rituals; no late overlay clobbering a toggle)."

**Every per-day write goes through `recordCompletionChange`** (SIM-238; it was
`syncCompletion`, which wrote the window's whole set). `toggleRitual` flips the flag locally
then records that one tap, commented "`done` is per-day state; persist it only to the
completion doc, never to the durable ritual document." The write applies only that tap
(`arrayUnion`/`arrayRemove`), so the server's set is never replaced from the device's.
`writeRitual` / `writeRitualFirebase` serialise `ritualToDTO(...)`, which cannot carry
`done`.

**Delete-on-empty.** `writeCompletionFirebase` writes
`users/{uid}/completions/{dateId}_{timeOfDay}` when there is something to record and
otherwise `deleteDoc`s it:

```ts
await (completedIds.length > 0
  ? setDoc(ref, { dateId, completedIds, timeOfDay, uid })
  : deleteDoc(ref));
```

`src/supabase/writes.ts` preserves the same semantics on the alternate backend
("Delete (never upsert '{}') so an emptied window reverts to no-record").

**Day identity is one function.** `formatDateId(y, m, d)` in `src/utils/dateUtils.ts`
returns a zero-padded local-time `YYYY-MM-DD` string; `getTodayDateId()` builds it
from `new Date()` via `getFullYear/getMonth/getDate`, and `getTodayId()` in
`ritualUtils` delegates to it "to avoid drift". Because the format is zero-padded and
lexicographically ordered, ordering, range and min checks are plain string
comparisons — `getDayStatus` compares `ds > today`, `firstRecordedDay` reduces with
`k < min`, `keptStats` filters on `id <= todayId`, and `buildHeatmap` tests
`dateId >= first`.

**Day status.** `fetchCompletions` marks a day `'kept'` if any window's
`completedIds.length > 0`, `'missed'` only when a record exists with none, and leaves
it absent (hence `'unknown'`) when no record exists. `nextCompletionState` in
`ritualStore.helpers.ts` mirrors that derivation locally: it deletes the day key, then
re-adds `'kept'` only if some window has ids.

## Rationale
One writer for one fact. Persisting `done` on the ritual document would make
yesterday's flag durable, so any load — or any definition edit — could resurrect or
erase a day's record. Deriving it means the day view, the calendar and the heatmap can
never disagree, which is what §C6/V16 demand.

Delete-on-empty matters because a present-but-empty record reads as an explicit
'missed' in `fetchCompletions`, so undoing your only check-in would permanently accuse
you of failing. Both backend implementations carry a comment naming that failure mode
("never a false 'missed'"), and `src/supabase/writes.ts` adds that it "preserves stats
math (keptStats/buildHeatmap) in statsUtils".

A person's day is their local day. A UTC id would flip mid-evening for large negative
offsets and misfile completions, so both `getTodayDateId` and `shiftDateId` do local
date arithmetic via the `Date(y, m, d)` constructor rather than epoch math.

## Alternatives Considered
- **Store `done` plus a `doneDate` on the ritual and compare on read** — rejected: two
  writers for one fact, and any definition edit could carry a stale day flag.
- **A local-only completion cache reconciled lazily** — rejected: it diverges from the
  record the calendar and stats read.
- **Always write the empty completion record** — rejected: `fetchCompletions` reads a
  present-but-empty record as `'missed'`, producing false missed days.
- **Require all windows complete for a day to count as kept** — rejected: punitive, and
  it contradicts the product's low-guilt framing; a day is kept "if ANY time-window had
  at least one ritual completed."
- **UTC or epoch day keys** — rejected: the boundary would not match the person's day.

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: The day's ritual feed](../intent/feature-daily-ritual-feed.md)
- [Feature: Kept days, gaps, and consistency over time](../intent/feature-day-history-and-consistency.md)
- [Feature: Create, edit, move and delete rituals](../intent/feature-personal-ritual-editor.md)
- [Decision: Optimistic store state with merge-aware rollback, and derived reads through memoized selectors](004-optimistic-store-state-and-derived-reads.md)
- [Decision: Serialize writes per target, deadline every write, and order destructive replaces write-before-delete](005-serialized-writes-and-deadlines.md)
- [Decision: Everything reaches persistence through a thin flag-dispatching facade](006-backend-facade-behind-flag.md)
- [Anti-pattern: Persisting per-day state on the durable record](../knowledge/anti-patterns/persisting-per-day-state-on-the-durable-record.md)
- [Pattern: Derive per-day state by overlaying, never by persisting](../knowledge/patterns/completion-overlay-derivation.md)
- [Pattern: Stamp derived per-day state with its day, and guard at the write choke point](../knowledge/patterns/day-rollover-choke-point.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
