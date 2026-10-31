# Pattern: Flag-dispatching backend facade

## Description

One thin module per persistence capability picks between two implementations from a single
module-level flag and returns an identical type either way. Call sites import only the facade and
never a backend SDK.

Where one implementation cannot honour the contract, the facade rejects with a specific message
instead of degrading silently. Where a guard lives inside a promise-returning function, the
function is made `async` so the throw surfaces as a rejection the UI's error handler can catch.

## When to Use

Whenever a read, write, auth, linking or deletion operation is added. Never let the store, a hook
or a component import from a vendor SDK directly — add the operation to both implementations and
expose it through the facade.

Keep the shipping implementation as the else-branch, and keep the file comment recording that the
flag-off path is unchanged. That comment is what lets a reviewer confirm at a glance that a change
to the facade cannot alter production behaviour.

## Pattern

1. Import the flag and the shipping implementation. Reach the Supabase implementation only through
   `loadSupabaseBackend()` (Decision 033): add the function to `src/backend/supabaseModules.ts`
   and call it as `loadSupabaseBackend().then((sb) => sb.op(args))`. A static import of
   `src/supabase` puts supabase-js back in the release bundle, and `supabaseBackend.test.ts` fails.
2. Export `const op = (args) => useSupabaseBackend ? altImpl(args) : shippingImpl(args)`.
3. Adapt any signature mismatch inside the facade, not in the store.
4. Where the alternate implementation genuinely cannot do the job, return an explicit rejection
   rather than a silent no-op.
5. Pair each facade with a dispatch test that uses `vi.hoisted` spies, mocks both implementation
   modules, and per case does `vi.resetModules()` + `vi.stubEnv` + a dynamic import.

The dispatch test asserts **both** that the chosen implementation ran with the right arguments and
that the other did not run at all. The negative assertion is what catches a ternary written
backwards.

## Example

```typescript
// src/backend/writes.ts
import { useSupabaseBackend } from './flags';
import { loadSupabaseBackend } from './supabaseBackend';

// Write facade. Selects the Firebase (default) or Supabase implementation per
// flag. With the flag off the store's write path is byte-identical to today.
export const writeCompletion = (
  uid: string,
  dateId: string,
  timeOfDay: TimeOfDay,
  completedIds: string[],
) =>
  useSupabaseBackend
    ? loadSupabaseBackend().then((sb) => sb.writeCompletionSupabase(uid, dateId, timeOfDay, completedIds))
    : writeCompletionFirebase(uid, dateId, timeOfDay, completedIds);

// NOTE (pattern doc): signature mismatch is adapted here, not in the store —
// Supabase has no batch write, so the per-ritual writes are fanned out and
// collapsed back to void. This annotation is not in `src/backend/writes.ts`.
export const writeRitualOrder = (rituals: Ritual[], timeOfDay: TimeOfDay, uid: string) =>
  useSupabaseBackend
    ? Promise.all(rituals.map((ritual, position) =>
      writeRitualSupabase(ritual, timeOfDay, position, uid))).then(() => {})
    : writeRitualOrderFirebase(rituals, timeOfDay, uid);

// src/backend/dataReset.ts — a divergence the facade refuses to hide
export function deleteAuthUser(user: User): Promise<void> {
  if (useSupabaseBackend) {
    return Promise.reject(new Error('Account deletion is unavailable on the Supabase backend'));
  }
  return deleteAuthUserFirebase(user);
}

// src/backend/accountLinking.ts
// async so the self-disable throw surfaces as a rejected promise (the contract
// is Promise<LinkOutcome>), letting the UI's error handler clear busy state.
export async function linkApple(identityToken: string, rawNonce: string): Promise<LinkOutcome> {
  if (useSupabaseBackend) {
    assertSupabaseLinkingEnabled();
    return linkAppleSupabase(identityToken, rawNonce);
  }
  return linkAccount(appleCredential(identityToken, rawNonce));
}

// src/backend/reads.test.ts — assert the negative
it('uses Firebase when the flag is off', async () => {
  vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
  const { loadRituals } = await import('./reads');
  await loadRituals('u');
  expect(fbRituals).toHaveBeenCalledWith('u');
  expect(sbRituals).not.toHaveBeenCalled();
});
```

## Files Using This Pattern

- `src/backend/flags.ts` — the single module-level flag every facade dispatches on.
- `src/backend/reads.ts` — `loadRituals` / `loadCompletions`; the shortest example of the shape.
- `src/backend/writes.ts` — completion, ritual, delete and order writes; carries the signature
  adaptation for `writeRitualOrder`.
- `src/backend/auth.ts` — session acquisition behind the same dispatch.
- `src/backend/switchPack.ts` — dispatches the pack replace; both sides return the same
  `{ rituals, activePackId }` shape.
- `src/backend/dataReset.ts` — documents the auth-user divergence in a file comment and rejects
  rather than pretending to delete.
- `src/backend/accountLinking.ts` — unifies the credential-vs-raw-token seam so call sites pass
  tokens, never a backend-specific credential.
- `src/backend/reads.test.ts` — the canonical dispatch test with the negative assertion.
- `src/backend/dataReset.test.ts` — dispatch plus the explicit-rejection case.
- `src/backend/accountLinking.test.ts` — dispatch plus the self-disable rejection.
- `src/store/ritualStore.ts` — the largest consumer; imports only from `../backend/*`.

## Related

- [Everything reaches persistence through a thin flag-dispatching facade](../../decisions/006-backend-facade-behind-flag.md)
- [Firestore remains the production backend; the alternate backend ships hard-disabled](../../decisions/007-firebase-ships-supabase-gated-off.md)
- [Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release](../../decisions/014-env-and-build-config-self-disable.md)
- [Instant start without signup](../../intent/feature-instant-start-without-signup.md)
- [Create, edit, move and delete rituals](../../intent/feature-personal-ritual-editor.md)
- [Curated ritual sets](../../intent/feature-ritual-packs.md)
- [Permanent account deletion](../../intent/feature-permanent-account-deletion.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them. The `// src/...` path headers and
  any line prefixed `// NOTE (pattern doc):` are editorial annotations added here — they are
  not source comments and must not be pasted back into `src/`.
