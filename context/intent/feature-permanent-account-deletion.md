# Feature: Permanent account deletion

## What
Settings offers a delete action that permanently removes the person's account together with every ritual, completion and piece of history the app holds for them, cancels their scheduled reminders, and clears everything left on the device. An explicit destructive warning has to be confirmed first; someone who signed in with Apple or Google is asked to prove it is them immediately before anything is destroyed; and an Apple-linked account is also disconnected from that Apple ID. While it runs the row reads "Deleting account…" and cannot be tapped again. If any part does not complete, the app says "Deletion incomplete" rather than claiming success, and the person can retry.

## Why
Deleting an account on request is both a store requirement and basic respect for the person's data, and doing it completely — remote records, the account itself, the provider connection and on-device leftovers — is what makes the promise honest. Because it is irreversible, a phone left unlocked on a table must not be enough to wipe someone's history. And telling someone their data is gone when it is not is the worst possible failure for a privacy-sensitive action: they stop trying, and their data quietly remains.

## Acceptance Criteria
- [ ] A destructive confirmation states plainly that the account, rituals, completions and history are permanently removed and cannot be undone; cancelling changes nothing.
- [ ] An account linked to a sign-in provider must re-confirm identity with that provider before any data is destroyed, with a clear "Confirm it's you" prompt and a cancel option; an account with no linked sign-in is not asked.
- [ ] Cancelling the verification deletes nothing and is treated as a quiet no-op, not an error; a failed verification stops before any data is removed and leaves the account fully usable.
- [ ] Deleting an Apple-linked account disconnects the app from that Apple ID, using a freshly obtained confirmation each time, before any data is removed; if that disconnect fails, nothing is deleted and no success message is shown.
- [ ] On success every stored ritual, completion and profile record is removed, the account itself is removed, scheduled reminders are cancelled, on-device storage is cleared, and the app returns to a clean first-run state.
- [ ] The success message appears only after all of those steps have actually completed.
- [ ] While deletion runs the action is disabled and labelled as in progress, and repeated taps cannot start a second deletion.
- [ ] Any failure shows "Deletion incomplete", explains the account was not fully deleted, and leaves the person signed in and able to retry immediately.
- [ ] If this build cannot run the verification for the person's provider, it says so and refuses to proceed rather than deleting anything.

## Related
- [Project Intent](project-intent.md)
- [Decision: Primary Backend Ships, Alternate Gated Off](../decisions/007-firebase-ships-supabase-gated-off.md)
- [Decision: Provider-Aware Deletion State Machine](../decisions/009-provider-aware-deletion-state-machine.md)
- [Decision: Server-Side Apple Sign-In Disconnect](../decisions/010-server-side-apple-token-revocation.md)
- [Decision: Rules and Revoke Function in the Monorepo](../decisions/028-rules-and-revoke-function-in-backend-firebase.md)
- [Decision: On-Device Reminders](../decisions/013-on-device-reminders.md)
- [Pattern: Ordered Flow with Injected Steps](../knowledge/patterns/injected-steps-state-machine.md)
- [Pattern: Flag-Dispatching Persistence Facade](../knowledge/patterns/flag-dispatch-backend-facade.md)
- [Pattern: Hoisted Module Mocks in Tests](../knowledge/patterns/hoisted-module-mock-test.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped deletion flow, its ordered steps and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
