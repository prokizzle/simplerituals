# Feature: Quiet settings, legal and support

## What
A single scrolling "You" screen headed "Quiet settings" holding everything outside the daily loop, grouped under labelled sections: an identity card, an invitation to create an account for people who do not have one, the full-day unlock offer, the choice of how the day greets them, the reminders switch, restoring a previous purchase, links to the privacy policy, terms of use, contacting support and rating the app, account deletion, and the app version. A destination that has not been set up for this build says so specifically rather than doing nothing.

## Why
Everything that is not "do today's rituals" needs one predictable home, and store review requires privacy, terms, support, purchase restoration and account deletion all to be reachable in a small number of taps. Grouping them into labelled cards keeps a legally-required screen from feeling bureaucratic, and saying "this isn't configured yet" out loud is far better than a dead tap, which reads as a bug and erodes confidence in everything else.

## Acceptance Criteria
- [ ] The screen is headed "You" / "Quiet settings" and groups its rows under uppercase section headings.
- [ ] "Create an account" is shown only to people who have not yet linked one; the unlock card only to people who have not unlocked the full day, and only when purchasing is available in this build.
- [ ] Restoring reports either that purchases were restored or that there is nothing to restore; a failure reports that the restore failed.
- [ ] Rows are offered for the privacy policy, terms of use, contacting support and rating the app, and each opens its destination.
- [ ] A row whose destination is not configured shows a specific message naming what is unavailable rather than failing silently; a destination that fails to open asks the person to try again later.
- [ ] Contacting support opens an email addressed to the app's support address with a pre-filled subject.
- [ ] Rating uses the platform's in-place rating prompt when available and otherwise opens the store listing.
- [ ] The app version is shown at the bottom of the screen.
- [ ] Account deletion is reachable from this screen.
- [ ] When the day list has no tab bar, the screen opens as a sheet over it and can be put away with the platform's own gesture (a swipe down on iOS, Back on Android) as well as the on-screen back control.

## Related
- [Project Intent](project-intent.md)
- [Decision: Provider-Aware Deletion State Machine](../decisions/009-provider-aware-deletion-state-machine.md)
- [Decision: Self-Disabling Configuration and Release Preflight](../decisions/014-env-and-build-config-self-disable.md)
- [Decision: Local Navigation Shell and Explicit Startup States](../decisions/016-local-state-shell-and-startup-states.md)
- [Decision: File Size Limits and Extraction](../decisions/019-eslint-size-limits-and-extraction.md)
- [Decision: One Today hero, chosen by us](../decisions/021-one-today-hero-no-picker.md)
- [Pattern: Self-Disabling Config and Pure Gate Modules](../knowledge/patterns/env-self-disable-config-module.md)
- [Pattern: Screen-State Hooks with Busy Guards](../knowledge/patterns/async-state-hook.md)
- [Pattern: Design-Token Styling](../knowledge/patterns/design-token-styling.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped settings screen, its rows, its store-compliance actions and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
