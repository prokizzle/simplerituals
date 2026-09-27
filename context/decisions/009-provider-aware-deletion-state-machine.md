# Decision: Account deletion as an ordered state machine with injected side effects

## Context
Deletion has to behave differently for anonymous, Apple and Google accounts; must
never destroy data before identity is re-confirmed; and must never report success on
partial completion. `SPEC.md` V9 requires "all app data deleted + auth user deleted +
local state/reminders cleared"; V10 requires "provider reauthentication before
destructive work" with cancellation preserving a retry path; V12 requires "deletion
failure → actionable UI; ⊥ 'Data deleted'; local session remains recoverable."

It is also impossible to exercise end to end if it reaches into the auth SDK directly.
And it has to clean up on-device leftovers, because reminders are scheduled locally
(`SPEC.md` §C5) and nothing server-side would ever cancel them.

## Decision
`runAccountDeletion(steps)` in `src/firebase/accountDeletion.ts` implements a fixed
sequence and reports each transition through an optional `onStage` callback:

```ts
export async function runAccountDeletion(steps: AccountDeletionSteps): Promise<void> {
  try {
    await reauthenticate(steps, accountProvider(steps.user));
    steps.onStage?.('deleting-data');
    await steps.deleteData(steps.user.uid);
    steps.onStage?.('deleting-auth');
    await steps.deleteAuthUser(steps.user);
    steps.onStage?.('clearing-local');
    await steps.clearLocalData();
    steps.onStage?.('succeeded');
  } catch (error) {
    steps.onStage?.('failed');
    throw error;
  }
}
```

`reauthenticate` returns immediately for `'anonymous'`; for `'google'` it requires
`steps.googleIdToken` and calls `reauthenticateWithCredential`; for Apple it requires
a `revokeApple` step, obtains a fresh credential via `requestAppleCredential()`,
reauthenticates, emits `'revoking'`, and calls `revokeApple(credential.authorizationCode,
steps.user)`. The `DeletionStage` union is `'reauthenticating' | 'revoking' |
'deleting-data' | 'deleting-auth' | 'clearing-local' | 'succeeded' | 'failed'`.

**Every side effect is injected by the caller** — `deleteData`, `deleteAuthUser`,
`clearLocalData`, `revokeApple`, `googleIdToken`, `onStage` are all fields of
`AccountDeletionSteps`.

**`accountProvider(user)` derives the provider and fails closed.** It checks
`user.isAnonymous`, then `providerData` for `apple.com` and `google.com`, and
otherwise `throw new Error('This sign-in provider is not supported for account
deletion')`.

**`clearLocalData` runs last and clears the device.** In
`src/components/settings/useDeleteData.ts` it is
`async () => { await cancelAllReminders(); await AsyncStorage.clear(); resetStore(); }`.

**The settings hook guards the action.** It holds a `useRef` re-entrancy flag
(`deleting.current`) plus a stage gate (`confirmDelete` returns early unless
`stage === 'idle'`), re-verifies at execution time that
`user.uid === useRitualStore.getState().uid`, treats the providers' shared
cancellation code as a silent no-op (`if ((error as { code?: string })?.code ===
'ERR_REQUEST_CANCELED') return;`), and only alerts "Account deleted" on a genuine
success — anything else alerts "Deletion incomplete … Check your connection and try
again." Google accounts route through `stage: 'awaiting-google'` and the
`GoogleReauthenticationSheet` ("Confirm it's you"), and bail with an explanatory alert
when `!isGoogleConfigured`.

`src/firebase/accountDeletion.test.ts` asserts each ordering invariant directly:
"preserves all data when provider reauthentication is cancelled", "does not revoke or
delete when reauthentication fails", "does not delete data when Apple revocation
fails", "does not delete the auth user when remote data deletion fails", "does not
clear local state or report success when auth deletion fails".

## Rationale
Injecting the effects is what makes each ordering invariant directly testable — the
test names above are one-to-one with the failure modes V10 and V12 describe, and none
of them would be reachable if the flow called the auth SDK directly.

Ordering the local wipe last is what makes the failure path safe. Clearing device
storage first would drop the persisted auth session and strand the person with no
session and undeleted remote data, contradicting V12's "local session remains
recoverable."

Throwing on an unknown provider fails closed rather than deleting without
verification: an account linked to some future provider would otherwise skip
reauthentication entirely.

Cancelling reminders inside `clearLocalData` is required by V9's "local
state/reminders cleared" and is only necessary because reminders are on-device
(Decision 013) — no server would ever cancel them.

## Alternatives Considered
- **Inline the flow in the settings hook** — rejected: untestable, and it mixes UI
  concerns with the ordering invariant that the release depends on.
- **Boolean return instead of throwing** — rejected: it encourages ignoring failures and
  reporting success, which V12 forbids.
- **Clear local storage first** — rejected: a later failure leaves the person
  unrecoverable, with remote data still present and no session to retry with.
- **Selectively remove known storage keys** — rejected: easy to miss one, and the account
  is going away entirely, so `AsyncStorage.clear()` is the correct scope.

## Outcomes
- 2026-09-26 (SIM-219) — `deleteAllUserData` now waits for every issued document delete in every
  user subcollection to settle before it surfaces a failure. One rejected delete therefore no
  longer stops the sweep partway through and strands later subcollections behind a retry, while the
  first failure still reaches the caller so the app refuses to claim success.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Permanent account deletion](../intent/feature-permanent-account-deletion.md)
- [Feature: Quiet settings, legal and support](../intent/feature-quiet-settings-and-support.md)
- [Decision: Apple token revocation runs on a server endpoint, never in the client](010-server-side-apple-token-revocation.md)
- [Decision: Firestore remains the production backend; the alternate backend ships hard-disabled](007-firebase-ships-supabase-gated-off.md)
- [Decision: Reminders are on-device only, replaced wholesale, with a switch that reports the OS state](013-on-device-reminders.md)
- [Decision: Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release](014-env-and-build-config-self-disable.md)
- [Pattern: Ordered destructive flow with injected side effects and a re-entrancy guard](../knowledge/patterns/injected-steps-state-machine.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
