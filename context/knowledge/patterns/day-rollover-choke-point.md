# Pattern: Stamp derived per-day state with its day, and guard at the write choke point

## Description

The store records which day the loaded overlay describes. A single guard compares that stamp to the
current day and, when stale, clears the overlay and restamps.

That guard is called at the top of the one function every per-day write funnels through, so a newly
added writer inherits it for free rather than needing its own call.

Day identity itself is a zero-padded local-time string, which makes chronological comparison plain
string comparison.

## When to Use

Any time in-memory state is only valid for a bounded window — a calendar day, a billing period, a
session — and the app can stay open across the boundary, especially when several code paths write
it.

Also the reference for anywhere a calendar day is the unit of record: use `formatDateId` rather
than a second date-formatting implementation.

## Pattern

1. Add a nullable `<thing>Day` field recording which period the loaded state describes. `null`
   means "never loaded, do not clear".
2. Write one guard that returns early on `null` or match, and otherwise applies a pure
   cleared-period slice, returning a boolean.
3. Call it at the single funnel all writes pass through — not at each call site.
4. Build day ids with one `formatDateId` using `padStart(2, '0')`; have any other "today" accessor
   delegate to it explicitly to avoid drift.
5. Compare with `<`, `>`, `>=` directly and find the earliest with `reduce`; do day arithmetic by
   constructing a local `Date` with an out-of-range day component and re-formatting.

## Example

```typescript
// src/store/ritualStore.types.ts
  /** Day id the loaded completion overlay describes; null until first load. */
  completionsDay: string | null;
  /* … */
  /** Drop a stale per-day overlay when local midnight has passed. */
  rolloverIfNewDay: () => boolean;

// src/store/ritualStore.ts
  // `done` is per-day state derived from today's completion doc. When the app
  // sits open across local midnight, that overlay is stale: every ritual still
  // carries yesterday's flag. Drop them before anything reads or writes today's
  // doc, otherwise yesterday's completed set gets recorded as today's.
  rolloverIfNewDay: () => {
    const { completionsDay, rituals } = get();
    const today = getTodayId();
    if (!completionsDay || completionsDay === today) return false;
    set(clearedDayState(rituals, today));
    return true;
  },

  syncCompletion: async (timeKey) => {
    if (!get().uid) return;
    // Every per-day write funnels through here — toggleRitual, deleteRitual's
    // wasDone branch, updateRitual's cross-window move, and the sync-error
    // Retry banner. Guard at this choke point so none of them can carry a stale
    // overlay across local midnight into today's completion doc.
    get().rolloverIfNewDay();

// src/store/ritualStore.helpers.ts — the pure cleared-period slice
/**
 * State for a day the store has not seen yet: every per-day `done` flag cleared
 * and today's completed set emptied, stamped with the new day id. The durable
 * ritual definitions are untouched — only the overlay resets.
 */
export function clearedDayState(
  rituals: Record<TimeOfDay, Ritual[]>,
  today: string,
): Pick<RitualState, 'rituals' | 'todayCompleted' | 'completionsDay'> {
  const cleared = WINDOWS.reduce((acc, window) => {
    acc[window] = rituals[window].map((ritual) => (ritual.done ? { ...ritual, done: false } : ritual));
    return acc;
  }, {} as Record<TimeOfDay, Ritual[]>);
  return { rituals: cleared, todayCompleted: NO_COMPLETIONS(), completionsDay: today };
}

// src/utils/dateUtils.ts — fixed-width ids make comparison free
export function formatDateId(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function getDayStatus(
  y: number,
  m: number,
  d: number,
  completionData: Record<string, CompletionStatus> = {},
): DayStatus {
  const ds = formatDateId(y, m, d);
  const today = getTodayDateId();
  if (ds === today) return 'today';
  if (ds > today) return 'future';
  return completionData[ds] ?? 'unknown';
}

// src/utils/ritualUtils.ts — one delegating accessor, no second implementation
/** Single source for today's id (delegates to dateUtils to avoid drift). */
export function getTodayId(): string {
  return getTodayDateId();
}

// src/utils/statsUtils.ts — lexicographic min, and local-time day arithmetic
/** Add (or subtract) whole days to a YYYY-MM-DD id using local-time arithmetic. */
export function shiftDateId(dateId: string, deltaDays: number): string {
  const [y, m, d] = dateId.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return formatDateId(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

/** Earliest dated record (lexicographic min works for zero-padded YYYY-MM-DD). */
function firstRecordedDay(byDate: CompletionMap): string | null {
  const keys = Object.keys(byDate);
  if (keys.length === 0) return null;
  return keys.reduce((min, k) => (k < min ? k : min));
}
```

## Files Using This Pattern

- `src/store/ritualStore.ts` — declares `rolloverIfNewDay` and calls it in `toggleRitual`;
  `loadCompletions` sets the stamp. `src/store/completionOps.ts` calls it at the top of
  `recordCompletionChange`, the write choke point (it was `syncCompletion` before SIM-238).
- `src/store/ritualStore.helpers.ts` — `clearedDayState`, the pure cleared-period slice.
- `src/store/ritualStore.types.ts` — declares `completionsDay` and the guard's boolean return.
- `src/utils/dateUtils.ts` — `formatDateId`, `getTodayDateId`, `getDayStatus`; string comparison
  stands in for date comparison.
- `src/utils/ritualUtils.ts` — `getTodayId` delegates rather than reimplementing.
- `src/utils/statsUtils.ts` — `shiftDateId` day arithmetic, lexicographic earliest-day reduce, and
  `<=` filtering for kept days.
- `src/store/completionOperations.ts` — reads completion documents keyed by the same day id.
- `src/components/CalendarGrid.tsx` — renders each cell's status through `getDayStatus`.
- `src/components/StatsView.tsx` — builds the heatmap and kept-rate from the same day ids.

## Related

- [Per-day completion is derived, keyed by a local-time date id, never persisted on the ritual](../../decisions/003-derived-day-completion-model.md)
- [Optimistic store state with merge-aware rollback, and derived reads through memoized selectors](../../decisions/004-optimistic-store-state-and-derived-reads.md)
- [The day's ritual feed](../../intent/feature-daily-ritual-feed.md)
- [Kept days, gaps, and consistency over time](../../intent/feature-day-history-and-consistency.md)
- [Anti-pattern: Persisting per-day state on the durable record](../anti-patterns/persisting-per-day-state-on-the-durable-record.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
