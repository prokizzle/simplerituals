# Pattern: Crash-safe replace — write all new, then best-effort remove old

## Description

A wholesale replacement performed as independent client writes with no transaction. New records are
written first, and any failure aborts before anything is removed.

The secondary metadata write and the removal of superseded records are both best-effort with their
errors swallowed, so a cosmetic failure cannot fail an operation whose essential work already
succeeded. The same "best-effort with a documented default" shape covers secondary reads that
improve a screen but are not required to render it.

## When to Use

Any destructive replace on a store with no usable multi-document transaction, where an interruption
must not leave the person with nothing.

Do **not** use the best-effort read variant for a read whose failure would silently produce a wrong
write — check and throw there instead.

## Pattern

1. Generate the new ids client-side and collect them.
2. Write every new record first, each wrapped in the write deadline, throwing on the first failure.
3. Update any pointer or metadata record with its error swallowed.
4. Delete previous records filtered by `!newIds.includes(id)`, fire-and-forget.
5. Return the new state so the store can adopt it in one `set`, behind a re-entrancy guard.

For a best-effort read: initialise a named default, `try`, assign on success, and carry a comment
in the `catch` saying the read is best-effort.

## Example

```typescript
// src/store/packOperations.ts
  const newRituals: Record<TimeOfDay, Ritual[]> = { morning: [], afternoon: [], evening: [] };
  const newIds: string[] = [];

  // Write new rituals FIRST — if this fails, old rituals are still intact.
  for (const pr of packRituals) {
    const id = 'x' + Math.random().toString(36).slice(2, 9);
    newIds.push(id);
    const timeOfDay = inferTimeOfDay(pr.t, pack.tone);
    const ritual: Ritual = { id, n: pr.n, sub: pr.sub, t: pr.t, tier: pr.tier, done: false };
    newRituals[timeOfDay].push(ritual);
    // Deadline every write: an offline Firestore promise never settles, and
    // switchToPack holds `isSwitching` until this returns. Without it a first
    // run offline strands the user on the onboarding Done screen forever and
    // blocks every later loadRituals for the rest of the session.
    await withWriteTimeout(setDoc(
      doc(db, 'users', uid, 'rituals', id),
      ritualToDTO(ritual, timeOfDay, newRituals[timeOfDay].length - 1, uid),
    ));
  }

  await withWriteTimeout(
    setDoc(doc(db, 'users', uid, 'profile', 'data'), { activePackId: pack.id }, { merge: true }),
  ).catch(() => {});

  for (const timeKey of ['morning', 'afternoon', 'evening'] as TimeOfDay[]) {
    currentRituals[timeKey]
      .filter((r) => !newIds.includes(r.id))
      .forEach((r) => deleteDoc(doc(db, 'users', uid, 'rituals', r.id)).catch(() => {}));
  }

  return { rituals: newRituals, activePackId: pack.id };

// src/store/ritualStore.ts — re-entrancy guard, one set from the returned result
  switchToPack: async (pack: Pack) => {
    const { uid, rituals, isSwitching } = get();
    if (!uid || isSwitching) return;
    set({ isSwitching: true });
    try {
      set(await switchToPackOp(pack, uid, rituals));
    } finally {
      set({ isSwitching: false });
    }
  },

// src/store/ritualLoadOperations.ts — the best-effort secondary read variant
  let activePackId = 'slow';
  try {
    const profileSnap = await getDocs(collection(db, 'users', uid, 'profile'));
    if (!profileSnap.empty) {
      activePackId = profileSnap.docs[0].data().activePackId || 'slow';
    }
  } catch {
    // profile read is best-effort
  }
```

## Files Using This Pattern

- `src/store/packOperations.ts` — the reference implementation: new writes deadlined and awaited,
  metadata and deletions best-effort, new state returned rather than set in place.
- `src/store/ritualStore.ts` — `switchToPack` guards re-entry with `isSwitching` and adopts the
  returned slice in a single `set`; `loadRituals` also refuses to run while switching.
- `src/store/ritualLoadOperations.ts` — the best-effort secondary read, with a named default and
  the reason in the `catch`.
- `src/backend/switchPack.ts` — the facade; its comment records that both implementations preserve
  the crash-safe ordering.
- `src/supabase/switchPack.ts` — the alternate implementation, same ordering.

## Related

- [Serialize writes per target, deadline every write, and order destructive replaces write-before-delete](../../decisions/005-serialized-writes-and-deadlines.md)
- [Everything reaches persistence through a thin flag-dispatching facade](../../decisions/006-backend-facade-behind-flag.md)
- [Curated ritual sets](../../intent/feature-ritual-packs.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
