# Feature: Returning-account restore and merge

## What
When someone signs in with a credential that already had an account — for example after reinstalling on a new phone — they are signed back into that account, told "Welcome back", and see their old library restored. Anything they created on this device before signing in is folded in rather than thrown away, their day-by-day history from both sides is combined, and their paid unlock follows the account they end up in. If the restore is interrupted by a crash, a kill or a dropped connection, the next launch either finishes it or puts the data back where it came from.

## Why
A returning person's mental model is simply "my stuff should come back". Treating a known credential as a restore rather than an error is what lets them back in at all, and folding in whatever they built on the new device means reinstalling never costs them either their history or the work they just did. An account switch is the one moment a person's whole library is in flight, so guaranteeing every interruption resolves into either the fully merged library or the original one is what makes it safe to offer.

## Acceptance Criteria
- [ ] Signing in with a credential that already has an account restores that account's rituals and history instead of failing, with a "Welcome back" message explaining the rituals were merged.
- [ ] The restored account's rituals keep their original order; rituals created on this device before signing in are added after them, and where the same ritual exists on both sides the previously saved version is kept.
- [ ] Completion history for the same day and part of the day from both sides is combined rather than one overwriting the other.
- [ ] When rituals created before signing in are folded in, the person is no longer shown as following a preset list — the list is now their own.
- [ ] The paid unlock follows the account the person ends up in, not the device or the installation, and is re-associated before the restore is considered finished.
- [ ] Setup ends immediately after a restore, so the starter-list step can never run and delete the just-restored library; even if that exit is bypassed, a starter list is only applied to an account with no rituals.
- [ ] A failed switch leaves the original library untouched rather than reporting success on a partly-moved session.
- [ ] An interrupted restore is picked up automatically on the next launch: back in the original account the original rituals, completions and preferences are put back; in the destination account the merge is completed.
- [ ] An unfinished restore is not marked finished until the destination library has been read back and confirmed to contain the merged data, so a failed recovery can still be retried.
- [ ] A restore belonging to a different account than the one currently in use does not block startup and is left pending rather than applied to the wrong person.

## Related
- [Project Intent](project-intent.md)
- [Decision: Anonymous-First Authentication with Optional Linking](../decisions/002-anonymous-first-auth-with-optional-linking.md)
- [Decision: Primary Backend Ships, Alternate Gated Off](../decisions/007-firebase-ships-supabase-gated-off.md)
- [Decision: Durable Migration Journal and Existing-First Merge](../decisions/008-durable-migration-journal-and-merge.md)
- [Decision: Pending-token switch and proven destination](../decisions/029-pending-token-switch-and-proven-destination.md)
- [Decision: Lifetime-Only Purchase Bound to the Account](../decisions/011-revenuecat-lifetime-only-and-uid-bound.md)
- [Decision: Custom-First Setup with a Destructive-Write Guard](../decisions/015-onboarding-custom-first-with-destructive-guard.md)
- [Pattern: Staged Durable Migration Journal](../knowledge/patterns/staged-migration-journal.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped account-migration flow, the setup bail-out and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
