# Decision: Anonymous-first auth, persisted on device, with optional provider linking

## Context
The app needs a durable per-user identity from the very first launch so every write
is scoped and recoverable, but a login wall in front of a two-minute morning ritual
loses people before they complete one. `SPEC.md` §C7 states the constraint directly:
"Anonymous auth first; Apple/Google link optional; account switch ! preserve
anonymous data."

On React Native the Firebase JS SDK also keeps the auth session in memory only unless
RN persistence is explicitly installed. `src/firebase/config.ts` records the
consequence in a comment: "without this the JS SDK keeps the session in memory only
on RN and a restart can mint a new uid, orphaning all of the user's data."

`AGENTS.md` flags a related trap: `getReactNativePersistence` "ships only in
firebase's RN build (Metro-resolved) and is **absent from the default `firebase/auth`
types**".

## Decision
Every session begins with a Firebase anonymous user. `ensureAuthenticated()` in
`src/firebase/config.ts` returns a promise that subscribes with `onAuthStateChanged`,
guards with a `settled` boolean so it resolves exactly once, resolves with
`user.uid` when a session already exists, and otherwise falls through to
`signInAnonymously(auth)`.

Apple and Google are strictly optional upgrades applied on top of that same uid.
`src/firebase/accountLinking.ts` calls `linkWithCredential(current, credential)` and
returns `{ status: 'linked', uid }`. There is no email/password path and no
signed-out application state — `SettingsView` only offers "Create an account" when
`auth.currentUser?.isAnonymous !== false`.

Persistence is installed at module load:

```ts
function resolveAuth() {
  try {
    return initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
  } catch (e) {
    if ((e as { code?: string }).code !== 'auth/already-initialized') {
      console.error('initializeAuth failed; falling back to in-memory auth:', e);
    }
    return getAuth(app);
  }
}
```

The catch tolerates only `auth/already-initialized` (expected under Fast Refresh) and
`console.error`s anything else before falling back to `getAuth`. The
`getReactNativePersistence` import carries a scoped `@ts-expect-error` with an
explanatory comment, because it exists only in Firebase's RN build.

`firebaseConfig` reads each `EXPO_PUBLIC_FB_*` variable with the production value as
its `??` fallback (`apiKey`, `authDomain`, `projectId`, `storageBucket`,
`messagingSenderId`, `appId`), using static member access. `.env.example` keeps all
six commented out with the note "Firebase production defaults are built in. Uncomment
all overrides together only when intentionally targeting another Firebase project."

The store consumes this through the facade: `src/backend/auth.ts` `ensureAuth()`
dispatches on `useSupabaseBackend`, and on the Firebase branch awaits
`ensureAuthenticated()` then `resumePendingAccountMigration(uid)` before returning.
`src/supabase/auth.ts` mirrors the shape with `getSession()` plus a single-flight
`signInAnonymously()`.

## Rationale
Anonymous auth gives a real uid — and therefore real per-user security-rule scoping —
at zero user-visible cost, and the link-credential flow upgrades that uid in place so
nothing has to be copied in the common case.

Data loss from a rotating uid is silent and unrecoverable, so the persistence path
must fail loudly rather than degrade quietly. The narrow catch is what makes that
true: the comment in `resolveAuth` says "Anything else means persistence was NOT
applied (in-memory only), so surface it rather than silently degrading to a
non-persistent session."

A Firebase web config is public by design — security lives in the Firestore rules —
so shipping it as a fallback costs nothing and lets `npm start` and CI work with no
setup. The file states this: "a Firebase web config is public, not a secret —
security lives in Firestore rules". `SPEC.md` §C9 explicitly permits it: "Firebase
public prod config fallback allowed; private secrets ⊥ client", reinforced by V20's
"Firebase public prod fallback accepted". The static member access is also load
bearing — the same comment notes "Static member access is required so Expo/Metro
inlines the values at build time (dynamic keys are NOT inlined)."

## Alternatives Considered
- **Require signup up front** — rejected: it kills first-run conversion for a product
  whose whole promise is starting immediately.
- **Device-local-only storage** — rejected: no cross-device recovery and no path to
  restore or merge, which §C7's "account switch ! preserve anonymous data" requires.
- **Plain `getAuth(app)`** — rejected: in-memory only on React Native, so the uid
  rotates across cold starts and orphans the user's data.
- **A catch-all silent fallback on persistence failure** — rejected: it hides the
  exact failure that loses user data. Only `auth/already-initialized` is swallowed.
- **Requiring all six Firebase env vars** — rejected: it breaks zero-config builds and
  CI for no security gain, since the values are public anyway.

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Instant start without signup](../intent/feature-instant-start-without-signup.md)
- [Feature: Optional account linking](../intent/feature-optional-account-linking.md)
- [Feature: Returning-account restore and merge](../intent/feature-returning-account-restore.md)
- [Decision: Expo SDK 57 / React Native / TypeScript stack with generated native projects](001-expo-react-native-typescript-stack.md)
- [Decision: Everything reaches persistence through a thin flag-dispatching facade](006-backend-facade-behind-flag.md)
- [Decision: A known credential becomes a restore, driven by a durable journal with existing-first merge and read-back verification](008-durable-migration-journal-and-merge.md)
- [Decision: Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release](014-env-and-build-config-self-disable.md)
- [Decision: Apple token revocation runs on a server endpoint, never in the client](010-server-side-apple-token-revocation.md)
- [Decision: Firestore rules live with the backend, and the app carries a linked audit rather than a copy](027-firestore-rules-custody-and-testing.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
