# Decision: Everything reaches persistence through a thin flag-dispatching facade

## Context
`docs/supabase-backend-spec.md` §1 proposes moving SimpleRituals off the shared
`goodparts-prod` Firestore onto a shared Supabase project so this app's daily
ritual-completion signal becomes joinable with two sibling apps under one identity —
today "each mint an unrelated Firebase anonymous uid against the same Firestore, so
there is no join key across apps."

The shipping backend had to stay byte-identical while that was explored, and the
store, hooks and components previously carried direct vendor SDK calls: several
facade files describe themselves as holding logic "extracted verbatim from the inline
Firestore calls that lived in ritualStore.ts / packOperations.ts."

## Decision
One thin module per capability lives under `src/backend/`: `reads.ts`, `writes.ts`,
`auth.ts`, `accountLinking.ts`, `switchPack.ts`, `dataReset.ts`, plus `flags.ts`. Each
exports functions with a backend-agnostic signature and ternaries on the single
module-level constant `useSupabaseBackend`:

```ts
export const loadRituals = (uid: string) =>
  useSupabaseBackend ? fetchRitualsSupabase(uid) : fetchRituals(uid);
```

Nothing outside `src/backend/`, `src/firebase/` and `src/supabase/` imports a backend
SDK. The one deliberate exception is the settings deletion hook
`src/components/settings/useDeleteData.ts`, which imports `auth` from
`../../firebase/config` to read `auth.currentUser` for the Firebase-only deletion
state machine (`SettingsView` does the same to test `isAnonymous`).

**The linking facade takes raw tokens.** `src/backend/accountLinking.ts` exposes
`linkApple(identityToken, rawNonce)` and `linkGoogle(idToken)` and builds the Firebase
credential internally (`linkAccount(appleCredential(identityToken, rawNonce))`). Its
header explains: "the facade takes RAW tokens (what both providers already have on
hand) and, on the Firebase branch, builds the credential internally. So call sites
never construct a backend-specific credential." Both functions are `async` so a
self-disable guard surfaces as a rejected promise — commented "async so the
self-disable throw surfaces as a rejected promise (the contract is
Promise<LinkOutcome>), letting the UI's error handler clear busy state."

**Where a capability cannot be honoured, the facade rejects.**
`src/backend/dataReset.ts`:

```ts
export function deleteAuthUser(user: User): Promise<void> {
  if (useSupabaseBackend) {
    return Promise.reject(new Error('Account deletion is unavailable on the Supabase backend'));
  }
  return deleteAuthUserFirebase(user);
}
```

**Each facade has a selection test.** `src/backend/` contains `reads.test.ts`,
`writes.test.ts`, `auth.test.ts`, `accountLinking.test.ts`, `switchPack.test.ts`,
`dataReset.test.ts` and `flags.test.ts`; every one of the six capability tests asserts
`not.toHaveBeenCalled()` on the implementation that should not have run.
`importSafety.test.ts` additionally proves the cold-start import chain
(`backend/reads` → `supabase/reads` → `supabase/config`) does not throw with the flag
off and the env unset.

## Rationale
The store's domain logic — ordering, rollover, rollback, queueing — is
backend-independent and should not change to swap persistence. Keeping the flag-off
path provably unchanged is stated repeatedly in the facade comments: "With the flag off
the store's load path is byte-identical to today", "Behavior is byte-identical so the
flag-off path (and the existing store tests) stay green."

Raw tokens are the lowest common denominator both providers accept, so the
credential-versus-token seam collapses into one file instead of leaking Firebase
`AuthCredential` types into every provider hook — `src/auth/appleSignIn.ts` and
`src/auth/useGoogleSignIn.ts` both import only from `../backend/accountLinking`.

A build-time constant makes the dispatch trivially reasoned about and trivially
tested: `flags.test.ts` covers unset, `'true'`, `'1'`, and production.

## Alternatives Considered
- **Direct vendor imports everywhere** — rejected: every call site would need editing to
  evaluate an alternative backend, and the flag-off path could not be shown unchanged.
- **A full repository/DI abstraction** — rejected: more ceremony than six functions need,
  and the explicit goal was a byte-identical default path rather than a general
  persistence interface.
- **Dynamic `import()` per backend** — rejected: the cold-start chain is imported
  unconditionally anyway, which is why `src/supabase/config.ts` instead makes *import*
  side-effect-free via a lazy `Proxy` ("IMPORT must stay side-effect-safe").
  Superseded for the Supabase branch by Decision 033: the static imports shipped the whole
  Supabase tree in every release bundle, so the facades now reach it through one guarded
  dynamic import.
- **Passing a pre-built Firebase credential through the facade** — rejected: it inverts
  the dependency, forcing every caller to know the Firebase credential type.

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Instant start without signup](../intent/feature-instant-start-without-signup.md)
- [Feature: Create, edit, move and delete rituals](../intent/feature-personal-ritual-editor.md)
- [Feature: Curated ritual sets](../intent/feature-ritual-packs.md)
- [Decision: Firestore remains the production backend; the alternate backend ships hard-disabled](007-firebase-ships-supabase-gated-off.md)
- [Decision: The facades reach the Supabase backend through one guarded dynamic import](033-supabase-backend-out-of-the-release-bundle.md)
- [Decision: Anonymous-first auth, persisted on device, with optional provider linking](002-anonymous-first-auth-with-optional-linking.md)
- [Decision: Serialize writes per target, deadline every write, and order destructive replaces write-before-delete](005-serialized-writes-and-deadlines.md)
- [Decision: Per-day completion is derived, keyed by a local-time date id, never persisted on the ritual](003-derived-day-completion-model.md)
- [Pattern: Flag-dispatching backend facade](../knowledge/patterns/flag-dispatch-backend-facade.md)
- [Pattern: Derive per-day state by overlaying, never by persisting](../knowledge/patterns/completion-overlay-derivation.md)
- [Pattern: Crash-safe replace — write all new, then best-effort remove old](../knowledge/patterns/write-new-before-delete-old.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
