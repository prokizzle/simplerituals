# Anti-pattern: Persisting per-day state on the durable record

## The Anti-pattern

Adding the per-day `done` flag to the ritual document — the durable definition
of the ritual — instead of keeping it only in the dated completion record.

Concretely: putting `done` on `RitualDTO` in `src/utils/ritualUtils.ts`, or
letting `ritualToDTO` carry the in-memory `done` value through to a write.

## Why It Looks Reasonable

`Ritual` in `src/data/rituals.ts` genuinely has a `done` field:

```ts
export interface Ritual {
  id: string;
  n: string; // name
  sub: string; // subtitle
  t: string; // display time
  tier: Tier;
  done: boolean;
}
```

So the in-memory model and the persisted model differ by exactly one field,
and `ritualToDTO` looks like it is "forgetting" to map it. A contributor
tidying up a mapper, or making the DTO "match the model", will add it back
without hesitation. It also looks like a performance win: one collection to
read on startup instead of two.

## What Actually Breaks

`done` is per-day state. The ritual document is written by paths that have
nothing to do with completing a ritual, and every one of them would then stamp
a stale day's flags into durable storage.

**1. Editing a ritual on a later day rewrites yesterday's ticks as durable.**
`updateRitual` calls `syncRitual`, which writes the whole ritual through
`writeRitualFirebase`. If `done` rode along, renaming a ritual on Tuesday
morning would persist Monday night's `done: true`.

**2. Postponing one ritual would stamp the whole window.**
`postponeRitual` persists the entire window's order in a single batch —
`writeRitualOrderFirebase` maps *every* ritual in the window through
`ritualToDTO`. One postpone would durably write the done-state of every
sibling ritual.

**3. A day boundary becomes a data-corruption event.**
The app can sit open across local midnight. `rolloverIfNewDay` exists purely to
drop the stale overlay before anything reads or writes:

```ts
// `done` is per-day state derived from today's completion doc. When the app
// sits open across local midnight, that overlay is stale: every ritual still
// carries yesterday's flag. Drop them before anything reads or writes today's
// doc, otherwise yesterday's completed set gets recorded as today's.
```

With `done` on the ritual document, that guard would have to be replicated at
every ritual-write site instead of at the single completion choke point — and
one missed site silently inflates the person's history.

**4. Two owners for one field.** The completion record and the ritual record
would both claim authority over `done`, with no defined winner. The load path
would have to reconcile them; the app's own load path does not, because it
does not have to:

```ts
export function dtoToRitual(dto: RitualDTO): Ritual {
  // Always hydrate not-done; today's completions are overlaid separately.
  return {
    id: dto.id,
    n: dto.title,
    ...
    done: false,
  };
}
```

The product promise this protects is stated in the project intent: yesterday's
check-marks never quietly inflate today.

## Do This Instead

Keep the durable record free of per-day state, and derive `done` at read time
by overlaying the dated completion record. The DTO deliberately omits the
field, and says so:

```ts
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
```

Writes of per-day state go to the completion record and nowhere else. From
`src/store/ritualStore.ts`:

```ts
  toggleRitual: (id) => {
    get().rolloverIfNewDay();
    const { rituals, timeSegment } = get();
    const updated = flipRitualDone(rituals[timeSegment], id);
    set({ rituals: { ...rituals, [timeSegment]: updated } });
    // `done` is per-day state; persist it only to the completion doc, never to
    // the durable ritual document.
    get().syncCompletion(timeSegment);
  },
```

## How It Is Enforced

- **The type omits the field.** `RitualDTO` has no `done`, so adding it is a
  deliberate edit to a commented interface, not an accident.
- **The hydrate path hard-codes `done: false`** in `dtoToRitual`, with a
  comment explaining why.
- **The overlay is the only writer of `done` on load.** `applyCompletions` in
  `src/utils/ritualUtils.ts` is applied once, by `loadRituals`, after
  `loadCompletions` has run.
- **The project constitution says so twice.** `SPEC.md` §C6 ("`done` derives
  from per-day completion docs; ⊥ persist `done` on ritual docs") and §V16
  ("ritual `done` ∀ → today completion doc only"), and the Gotchas section of
  `AGENTS.md`.

## Related

- Decision: [Derived day completion model](../../decisions/003-derived-day-completion-model.md)
- Pattern: [Derive per-day state by overlaying, never by persisting](../patterns/completion-overlay-derivation.md)
- Pattern: [Stamp derived per-day state with its day, and guard at the write choke point](../patterns/day-rollover-choke-point.md)
- [Anti-patterns index](README.md)

## Status
- **Created**: 2026-08-04 (Phase: Learn)
- **Status**: Active
- **Note**: Extracted from the Gotchas section of `AGENTS.md`, which records
  this as a live hazard, and verified against `src/utils/ritualUtils.ts`,
  `src/store/ritualStore.ts`, `src/firebase/writes.ts` and `SPEC.md` §C6/§V16.
  Every excerpt above is copied verbatim from the repository.
