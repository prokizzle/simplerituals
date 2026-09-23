# Decision: Firestore remains the production backend; the alternate backend ships hard-disabled

## Context
`docs/supabase-backend-spec.md` proposes moving to a shared Supabase project
(`goodparts`, ref `leedktubqleobkmejral`) using native Supabase anonymous auth "so
this app's daily ritual-completion signal becomes joinable with goodparts and
becomingone under one identity." Today the three sibling apps "each mint an unrelated
Firebase anonymous uid against the same Firestore, so there is no join key across
apps."

In parallel this app is being taken to App Store release, and the release invariants
are exactly the axes where the alternate implementation is incomplete.

## Decision
Firebase + Firestore remain production. `SPEC.md` §C4: "Firebase + Firestore remain
production backend; Supabase stays flag-off + ⊥ iOS release gate", and §C14 adds
"Enabled production paths block release; hidden/flag-off feature debt ⊥ release gate."

Three independent layers enforce this.

1. **The flag itself.** `src/backend/flags.ts`:
   ```ts
   export const useSupabaseBackend =
     process.env.NODE_ENV !== 'production'
     && process.env.EXPO_PUBLIC_USE_SUPABASE === 'true';
   ```
   `flags.test.ts` asserts each arm, including "cannot enable Supabase in a production
   bundle".
2. **The build-time preflight.** `scripts/production-preflight.mjs` pushes an error
   when `EAS_BUILD_PROFILE === 'production'` and `EXPO_PUBLIC_USE_SUPABASE === 'true'`
   ("Supabase is not production-ready; EXPO_PUBLIC_USE_SUPABASE must be false.") and
   sets `process.exitCode = 1`.
3. **The build profile.** `eas.json`'s `production` profile pins
   `env.EXPO_PUBLIC_USE_SUPABASE: "false"`.

**Known divergences are documented in prose rather than papered over.**
- *Auth-user deletion is impossible from that client SDK.*
  `src/supabase/dataReset.ts` carries a `DIVERGENCE FROM FIREBASE` block: the client
  SDK "CANNOT delete the auth user — that requires the service-role
  `auth.admin.deleteUser`, which is server-only and must never ship in the app", so it
  deletes data and signs out, "which orphans an empty anon auth.users row". The facade
  `src/backend/dataReset.ts` therefore rejects outright rather than reporting success.
- *Ordering writes are not atomic there.* `src/backend/writes.ts` implements
  `writeRitualOrder` on the Supabase branch as `Promise.all(rituals.map(... writeRitualSupabase ...))`
  where the Firebase branch uses a single `writeBatch`.
- *Its account-collision merge resolves completions newest-wins.*
  `src/supabase/mergeAccountData.ts` merges completions "newest-wins per
  (date_id,time_of_day) by updated_at", where the Firebase migration unions completion
  ids (see Decision 008).
- *Provider linking depends on a dashboard toggle the client cannot read.*
  `src/supabase/linkingConfig.ts`: "Enable Manual Linking is a Supabase dashboard auth
  toggle … that the client cannot read", so the path self-disables via
  `EXPO_PUBLIC_SUPABASE_MANUAL_LINKING === 'true'`, default off.

The Supabase config module is nevertheless import-safe: `src/supabase/config.ts` builds
its client lazily behind a `Proxy` because "this module sits on the store's
unconditional cold-start import chain, and the default build ships with the env unset."

## Rationale
Shipping a backend that cannot honour the complete-deletion promise would be a store
rejection and a broken promise to users. `SPEC.md` V9 requires "account deletion
success → all app data deleted + auth user deleted + local state/reminders cleared",
and V12 forbids claiming success otherwise — neither can be satisfied on the Supabase
path today.

Defence in depth is deliberate because enabling the wrong backend in a release is a
data-integrity failure, not a cosmetic one: no stale shell export, copied build
profile, or forgotten `.env` file can ship it, because the flag also requires
`NODE_ENV !== 'production'`, the preflight fails the build, and the profile pins the
value.

Documenting the divergences in the source stops anyone "fixing" the gap by weakening
the Firebase path to match — the `DIVERGENCE FROM FIREBASE` comment names both the
Firebase behaviour and why the Supabase one differs.

## Alternatives Considered
- **Flip before release** — rejected: the deletion-parity gap violates a hard invariant
  (V9/V12), and §C4 makes Supabase explicitly not an iOS release gate.
- **Delete the alternate code until the flip is ready** — rejected: the phased plan in
  `docs/supabase-backend-spec.md` wants each phase shippable behind the flag, and the
  facade keeps the flag-off path byte-identical anyway.
- **Ship a service-role key in the client to enable deletion** — rejected outright: it is
  a server secret in a distributed binary, and §C9 forbids private secrets in the
  client.
- **Silently no-op the unsupported deletion step** — rejected: it would report success
  for an incomplete deletion, which V12 forbids ("⊥ 'Data deleted'").

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Permanent account deletion](../intent/feature-permanent-account-deletion.md)
- [Feature: Returning-account restore and merge](../intent/feature-returning-account-restore.md)
- [Decision: Everything reaches persistence through a thin flag-dispatching facade](006-backend-facade-behind-flag.md)
- [Decision: Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release](014-env-and-build-config-self-disable.md)
- [Decision: Account deletion as an ordered state machine with injected side effects](009-provider-aware-deletion-state-machine.md)
- [Decision: A known credential becomes a restore, driven by a durable journal with existing-first merge and read-back verification](008-durable-migration-journal-and-merge.md)
- [Pattern: Flag-dispatching backend facade](../knowledge/patterns/flag-dispatch-backend-facade.md)
- [Pattern: Staged durable journal with restore, existing-first merge and read-back verification](../knowledge/patterns/staged-migration-journal.md)
- [Decision: Firestore rules live with the backend, and the app carries a linked audit rather than a copy](027-firestore-rules-custody-and-testing.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
