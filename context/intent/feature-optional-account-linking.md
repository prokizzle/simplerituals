# Feature: Optional account linking

## What
From the welcome step of setup or from settings, a person can attach an Apple or Google sign-in to the rituals they have already built, so their library can be recovered after a reinstall or on a new phone. The invitation only offers the sign-in methods that can actually complete on this device and in this build, and settings only shows it while the person has not yet linked anything.

## Why
People change phones, reinstall apps and lose devices, and a streak-based product where the whole history is one reinstall away from gone is the worst possible outcome. Offering a one-tap way to make an existing library recoverable — after the person has already invested in it, and only when they want it — protects months of practice without a signup wall. Showing a sign-in button that always fails when tapped is worse than showing none.

## Acceptance Criteria
- [ ] The invitation is reachable both during first-run setup and from settings, and explains that linking protects rituals and history across reinstalls and new phones.
- [ ] Settings hides the invitation once a sign-in has been linked, so tapping it can never produce a confusing failure.
- [ ] Linking preserves every ritual, completion and preference created beforehand — nothing is reset and setup is not repeated.
- [ ] A sign-in method appears only when it can actually complete in this build and on this device; when none can, a plain note says sign-in is not available yet.
- [ ] The Apple option is Apple's own "Continue with Apple" button, with the official logo, title and localisation, at the same size as the Google option.
- [ ] A busy indicator shows while a sign-in is in progress and the buttons are disabled; the sheet can be closed at any time without linking.
- [ ] Dismissing the provider prompt leaves everything unchanged and shows no error message.
- [ ] A genuine failure shows a plain "could not sign in, please try again" message and returns the sheet to a usable state rather than leaving it spinning.
- [ ] Declining entirely leaves the app fully usable.

## Related
- [Project Intent](project-intent.md)
- [Decision: Anonymous-First Authentication with Optional Linking](../decisions/002-anonymous-first-auth-with-optional-linking.md)
- [Decision: Durable Migration Journal and Existing-First Merge](../decisions/008-durable-migration-journal-and-merge.md)
- [Decision: Self-Disabling Configuration and Release Preflight](../decisions/014-env-and-build-config-self-disable.md)
- [Pattern: Self-Disabling Config and Pure Gate Modules](../knowledge/patterns/env-self-disable-config-module.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped sign-in sheet, its shared sign-in behaviour and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
