# Decision: Optimistic store state with merge-aware rollback, and derived reads through memoized selectors

## Context
Every ritual mutation has to feel instant on a phone, but the durable write can fail
or time out, and the person keeps interacting while it is in flight. `SPEC.md` I.state
frames the requirement as "`src/store/ritualStore.ts` → optimistic ritual/completion
state + durable backend result", and V17 as "completion write success → optimistic
state retained; failure → rollback or explicit retry".

Meanwhile the day view needs several derived values at once — the window's list, its
tier grouping, done and total counts, the next ritual and the one after it — which an
un-memoized selector would recompute and reallocate on every unrelated store change.

## Decision
**Optimistic-then-await, with rollback through the functional `set` form.** Each
mutation sets the new state first, awaits the write, and on failure applies a named
rollback helper via `set((state) => ...)` so it operates on current state rather than
a pre-write snapshot. For example `deleteRitual`:

```ts
set({ rituals: nextRituals, activePackId: null });
try {
  await withWriteTimeout(deleteRitualOp(uid, id));
  if (wasDone) await get().syncCompletion(window);
  return true;
} catch (e) {
  console.error('Delete failed:', e);
  set((state) => rollbackFailedDelete(state, deletedRitual, window, index, activePackId));
  return false;
}
```

**The rollbacks in `src/store/ritualStore.helpers.ts` are defensive.**
`rollbackRitualUpdate` bails out (`return rituals`) if the ritual has moved window
(`currentWindow !== destination`) or been re-edited (`!hasSameDefinition(current,
updated)`), and otherwise restores `{ ...original, done: current.done }`.
`restoreDeletedRitual` refuses to re-insert an id that is already present
(`if (findRitualWindow(rituals, ritual.id)) return rituals;`) and clamps its index
with `Math.min(index, restored.length)`. `rollbackFailedOrder` re-projects the
previous order onto rituals that still exist and appends newcomers:

```ts
[
  ...previous.flatMap((ritual) => current.get(ritual.id) ?? []),
  ...state.rituals[window].filter((ritual) => !previousIds.has(ritual.id)),
]
```

`restoreActivePackId` only restores the previous pack id when nothing else has claimed
it: `state.activePackId === null ? previous : state.activePackId`.

**Actions return a boolean and the UI contract is `!== false`.**
`addRitual`, `updateRitual`, `deleteRitual` and `postponeRitual` all resolve to
`Promise<boolean>` (`src/store/ritualStore.types.ts`). `useRitualEditorActions` closes
on `if (saved !== false) onClose();` and `if (deleted !== false) onClose();`, so a
handler that returns nothing still closes.

**Reads go through pure list functions composed in one memoized selector.**
`src/store/ritualSelectors.ts` holds pure helpers — `groupRitualsByTier`, `countDone`,
`countTotal`, `findNext`, `findAfterNext` — and `src/store/feedSelectors.ts` composes
them inside a single `reselect` `createSelector` keyed on exactly two inputs,
`state.rituals` and `state.timeSegment`, returning `{ list, grouped, doneCount,
totalCount, next, afterNext }`. `useTodayFeed` subscribes with
`useRitualStore(selectTodayFeedData)`.

**Any add, edit or delete clears the active pack id.** All three set
`activePackId: null` alongside the ritual change.

**An empty backend read stays empty.** `fetchRituals` in
`src/store/ritualLoadOperations.ts`: "Empty windows stay empty — no seed fallback. An
empty list is a real, distinct state (new user / cleared window) handled by the UI's
empty state."

**No state machine owns completion.** An unwired xstate machine,
`src/machines/ritualMachine.ts` (`ritualCompletionMachine`, with its own
`completedIds`/`postponedIds` sets), sat in the tree with no production caller until SIM-204
deleted it and dropped `xstate` and `@xstate/react`.

## Rationale
Pessimistic writes are unusable latency on a phone and unusable offline, but a naive
snapshot-restore would discard work the person did while the write was in flight —
recovering from one failure must not create a second class of bug. That is why every
rollback is a merge against current state and why each one has a guard that declines
to act when the world has moved on.

Zustand compares selected values by reference, so memoizing on exactly the two inputs
that matter is what keeps the day view from re-rendering on every store change.

Substituting starter content on an empty read is indistinguishable from a failed read
and silently overrides someone who deliberately cleared a window — hence the explicit
no-seed-fallback comment.

The xstate machine was never wired, and its rationale was never written down beyond
`AGENTS.md`'s "currently unused". Inferred from the implementation: the machine kept
`completedIds` in its own context, which would have created a second
unsynchronised owner of `done` — exactly what the derived-completion model in
Decision 003 exists to prevent.

## Alternatives Considered
- **Snapshot-and-restore the whole store on failure** — rejected: it discards
  concurrent user work; the helper guards exist precisely to avoid that.
- **A generic undo stack** — rejected: over-engineered for four mutation shapes, and it
  would still need the same merge rules to be correct.
- **Throwing on failure instead of returning a boolean** — rejected: it forces
  try/catch at every call site and makes "cancelled" indistinguishable from "failed";
  the `!== false` contract lets a void handler mean "proceed".
- **Storing derived counts in the store** — rejected: duplicated state that drifts from
  `rituals`.
- **Seeding starter rituals when a window is empty** — rejected: it overrides deliberate
  deletion and masks read failures.

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: The day's ritual feed](../intent/feature-daily-ritual-feed.md)
- [Feature: Create, edit, move and delete rituals](../intent/feature-personal-ritual-editor.md)
- [Feature: Recoverable startup and honest save failures](../intent/feature-trustworthy-sync-and-startup.md)
- [Decision: Per-day completion is derived, keyed by a local-time date id, never persisted on the ritual](003-derived-day-completion-model.md)
- [Decision: Serialize writes per target, deadline every write, and order destructive replaces write-before-delete](005-serialized-writes-and-deadlines.md)
- [Decision: A hard 200-line file cap, one component per file, and growth behind hooks](019-eslint-size-limits-and-extraction.md)
- [Decision: A one-useState navigation shell over five explicit startup states](016-local-state-shell-and-startup-states.md)
- [Pattern: Optimistic update, await the write, roll back merge-aware](../knowledge/patterns/optimistic-write-rollback.md)
- [Pattern: Keyed promise-chain write queue with a deadline on every write](../knowledge/patterns/keyed-promise-write-queue.md)
- [Pattern: Stamp derived per-day state with its day, and guard at the write choke point](../knowledge/patterns/day-rollover-choke-point.md)
- [Pattern: Hooks that own screen state, busy state, and effect-following toggles](../knowledge/patterns/async-state-hook.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
