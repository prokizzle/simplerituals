# Pattern: Optimistic update, await the write, roll back merge-aware

## Description

Every mutating action follows one shape: capture what a rollback needs, apply the new state
immediately, await the durable write, and on failure apply a named rollback helper through the
functional `set` form so it operates on current state.

The rollback helpers are defensive — they decline or adapt when the world has moved on — and the
action returns a boolean the caller uses to decide what to tell the person. The helpers themselves
are pure functions returning exactly the state slice they own.

## When to Use

Every user-initiated mutation that must feel instant but whose persistence can fail.

Use the functional `set` form for the rollback specifically: a snapshot restore would discard
concurrent work that landed while the write was in flight. Extract any transition with a branch
into a pure helper rather than inlining it in the action.

## Pattern

1. Read the pre-change values needed to undo.
2. `set(...)` the optimistic state.
3. `await` the write; treat a missing identity as a failure too.
4. On failure `set((state) => rollbackX(state, ...))`, never `set(snapshot)`.
5. `return` a boolean and let the calling hook or component raise the message.

Rollback helpers: re-locate the item and return state unchanged if it is not where expected;
compare durable fields and bail if someone else edited it; merge rather than replace so
concurrently-changed per-day fields survive; guard re-insertion on the id being absent; clamp
restore indices; restore a nulled field only if it is still null.

Type helper inputs as the narrowest `Pick<State, ...>` they read and return `Pick<State, ...>` of
what they write.

## Example

```typescript
// src/store/ritualStore.ts
  addRitual: async (ritual, window) => {
    const { rituals, timeSegment, uid, activePackId } = get();
    const targetWindow = window ?? timeSegment;
    const newRitual: Ritual = {
      ...ritual,
      id: 'x' + Math.random().toString(36).slice(2, 7),
    };
    set({
      rituals: {
        ...rituals,
        [targetWindow]: [...rituals[targetWindow], newRitual],
      },
      activePackId: null,
    });
    const saved = !!uid && await get().syncRitual(newRitual, targetWindow);
    if (saved) return true;
    set((state) => rollbackFailedAdd(state, newRitual.id, targetWindow, activePackId));
    return false;
  },

// src/store/ritualStore.helpers.ts — a rollback that refuses to clobber
export function rollbackRitualUpdate(
  rituals: Record<TimeOfDay, Ritual[]>,
  original: Ritual,
  updated: Ritual,
  sourceWindow: TimeOfDay,
  destination: TimeOfDay,
  sourceIndex: number,
): Record<TimeOfDay, Ritual[]> {
  const currentWindow = findRitualWindow(rituals, original.id);
  if (currentWindow !== destination) return rituals;
  const current = rituals[currentWindow].find((ritual) => ritual.id === original.id)!;
  if (!hasSameDefinition(current, updated)) return rituals;
  const restored = { ...original, done: current.done };
  if (sourceWindow === destination) {
    return {
      ...rituals,
      [sourceWindow]: rituals[sourceWindow].map((ritual) =>
        ritual.id === original.id ? restored : ritual),
    };
  }
  const source = [...rituals[sourceWindow]];
  source.splice(Math.min(sourceIndex, source.length), 0, restored);
  return {
    ...rituals,
    [destination]: rituals[destination].filter((ritual) => ritual.id !== original.id),
    [sourceWindow]: source,
  };
}

// NOTE (pattern doc): re-projects the previous order onto rituals that still
// exist, keeping newcomers. This annotation is not in
// `src/store/ritualStore.helpers.ts`.
export function rollbackFailedOrder(
  state: RollbackState,
  window: TimeOfDay,
  previous: Ritual[],
): Pick<RitualState, 'rituals'> {
  const current = new Map(state.rituals[window].map((ritual) => [ritual.id, ritual]));
  const previousIds = new Set(previous.map((ritual) => ritual.id));
  return {
    rituals: {
      ...state.rituals,
      [window]: [
        ...previous.flatMap((ritual) => current.get(ritual.id) ?? []),
        ...state.rituals[window].filter((ritual) => !previousIds.has(ritual.id)),
      ],
    },
  };
}

export function restoreDeletedRitual(
  rituals: Record<TimeOfDay, Ritual[]>,
  ritual: Ritual,
  window: TimeOfDay,
  index: number,
): Record<TimeOfDay, Ritual[]> {
  if (findRitualWindow(rituals, ritual.id)) return rituals;
  const restored = [...rituals[window]];
  restored.splice(Math.min(index, restored.length), 0, ritual);
  return { ...rituals, [window]: restored };
}

// A pure transition returning exactly its own slice
export function nextCompletionState(
  state: Pick<RitualState, 'todayCompleted' | 'completions'>,
  timeKey: TimeOfDay,
  completedIds: string[],
  today: string,
): Pick<RitualState, 'todayCompleted' | 'completions'> { /* … */ }

// src/hooks/useTodayFeed.ts — the caller surfaces the boolean
  const handleSkip = useCallback(async () => {
    if (next && !await postponeRitual(next.id)) {
      Alert.alert('Could not postpone ritual', 'Please check your connection and try again.');
    }
  }, [next, postponeRitual]);
```

## Files Using This Pattern

- `src/store/ritualStore.ts` — `addRitual`, `updateRitual`, `deleteRitual`, `postponeRitual` and
  `syncCompletion` all follow the shape; every rollback uses the functional `set` form.
- `src/store/ritualStore.helpers.ts` — every rollback and pure transition helper, each typed to the
  narrowest slice it reads and writes.
- `src/store/ritualStore.types.ts` — the mutating actions declare `Promise<boolean>` returns.
- `src/store/ritualStore.test.ts` — covers rollback-after-failure and the concurrent-edit declines.
- `src/hooks/useTodayFeed.ts` — turns a `false` from `postponeRitual` into a user-facing alert.
- `src/hooks/useRitualEditorActions.ts` — treats a `false` result as "keep the sheet open".
- `src/utils/ritualUtils.ts` — `moveRitualToEnd` and `flipRitualDone` return the same array
  identity when nothing changed, which the reorder path uses as a no-op signal.

## Related

- [Optimistic store state with merge-aware rollback, and derived reads through memoized selectors](../../decisions/004-optimistic-store-state-and-derived-reads.md)
- [Serialize writes per target, deadline every write, and order destructive replaces write-before-delete](../../decisions/005-serialized-writes-and-deadlines.md)
- [Create, edit, move and delete rituals](../../intent/feature-personal-ritual-editor.md)
- [The day's ritual feed](../../intent/feature-daily-ritual-feed.md)
- [Recoverable startup and honest save failures](../../intent/feature-trustworthy-sync-and-startup.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them. The `// src/...` path headers and
  any line prefixed `// NOTE (pattern doc):` are editorial annotations added here — they are
  not source comments and must not be pasted back into `src/`.
