# Feature: Instant start without signup

## What
Someone can open the app for the first time and immediately create and complete rituals without entering an email, a password, or any credential. Everything they build is saved for them and is still there the next time they open the app on that phone, with no account ever created.

## Why
Asking for a signup before a person has felt any value is the single biggest drop-off point for a small habit app. Letting people start in one tap — and only inviting them to secure their data later — means the product proves itself first, and nobody loses work because they skipped a login screen.

## Acceptance Criteria
- [ ] On first launch the person is given a durable personal space to save into without being asked for any credential.
- [ ] Rituals, completions and preferences created before any sign-in are still present after force-quitting and reopening the app, and after a device restart.
- [ ] The same personal space is reused on every subsequent launch, so returning to the app never presents an empty library.
- [ ] Two parts of the app starting at the same time never create two separate identities and split the person's data.
- [ ] If that personal space cannot be established — for example with no network on first run — the app shows a recoverable error state instead of silently discarding what the person does next.

## Related
- [Project Intent](project-intent.md)
- [Decision: Cross-Platform Mobile App Foundation](../decisions/001-expo-react-native-typescript-stack.md)
- [Decision: Anonymous-First Authentication with Optional Linking](../decisions/002-anonymous-first-auth-with-optional-linking.md)
- [Decision: Single Persistence Facade Behind a Flag](../decisions/006-backend-facade-behind-flag.md)
- [Pattern: Flag-Dispatching Persistence Facade](../knowledge/patterns/flag-dispatch-backend-facade.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped implementation and its tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
