# Feature: Recoverable startup and honest save failures

## What
If the app cannot sign in or load a person's rituals and history at launch, it stops on an explained error that reassures them their saved rituals are still safe and offers a "Try again" that recovers in place, without a restart or a reinstall. In normal use, a check-in that cannot be saved raises a small banner offering Retry, a postpone that cannot be saved snaps the order back with an explanation, and an add, edit or delete that cannot be saved is undone. A successful retry clears the banner, and no save is ever allowed to hang the interface waiting.

## Why
Launch is the moment of highest abandonment: a blank or stuck first screen makes people assume they have lost everything and delete the app, while an explained failure with a working retry reads as a temporary hiccup. And silently pretending a change was saved is the worst thing a habit tracker can do, because the person then trusts a record that does not exist. Being honest, keeping the app usable, and offering one obvious retry is what preserves trust offline.

## Acceptance Criteria
- [ ] A launch that cannot reach the person's data shows "Couldn't load your rituals", explicitly reassures them their saved rituals are still safe, and offers "Try again".
- [ ] A sign-in failure at launch leaves an error state rather than a loading spinner; a failure loading history stops before rituals load rather than showing a partly-populated day.
- [ ] Retrying after connectivity returns clears the error and completes the full load, reaching the normal first screen without restarting the app.
- [ ] The app does not flash the setup flow at a returning user while it works out whether setup is already done.
- [ ] A failed check-in save shows a persistent banner naming that the check-in was not saved and offering Retry; retrying successfully removes it.
- [ ] A failure in one part of the day does not clear a pending failure reported for another.
- [ ] A failed postpone restores the previous order and shows a connection message; a failed add, edit or delete is reversed in the list.
- [ ] An unresponsive save is treated as a failure and handled the same way rather than hanging indefinitely.
- [ ] Both the startup error and the sync banner announce themselves to assistive technology.

## Related
- [Project Intent](project-intent.md)
- [Decision: Cross-Platform Mobile App Foundation](../decisions/001-expo-react-native-typescript-stack.md)
- [Decision: Optimistic State with Merge-Aware Rollback](../decisions/004-optimistic-store-state-and-derived-reads.md)
- [Decision: Serialized Writes and Write Deadlines](../decisions/005-serialized-writes-and-deadlines.md)
- [Decision: Local Navigation Shell and Explicit Startup States](../decisions/016-local-state-shell-and-startup-states.md)
- [Decision: Single Test Runner Strategy](../decisions/020-vitest-jsdom-testing-strategy.md)
- [Pattern: Optimistic Update with Rollback](../knowledge/patterns/optimistic-write-rollback.md)
- [Pattern: Keyed Write Queue with Deadlines](../knowledge/patterns/keyed-promise-write-queue.md)
- [Pattern: Hoisted Module Mocks in Tests](../knowledge/patterns/hoisted-module-mock-test.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped startup states, the retry view, the failed-check-in banner and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
