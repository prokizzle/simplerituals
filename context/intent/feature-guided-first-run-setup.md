# Feature: Guided first-run setup

## What
A four-step first run: a welcome, a choice of exactly one starting point (writing a single personal ritual, or adopting a ready-made list), a preview of what tomorrow will actually look like, and a final offer of one gentle reminder. Every step can be abandoned with "Skip for now" or reversed with "Back", a step indicator shows where the person is, and someone who already has an account can sign in from the very first screen and go straight to their existing rituals instead of setting up again. Setup ends on the person's own day list with their new ritual already in it.

## Why
People abandon habit apps during setup, and someone opening a ritual app for the first time has nothing to look at. Asking for one small commitment, showing exactly what they will get before they commit, and letting them leave at any point converts more first-time users and sets an honest expectation about how small a ritual should be. Ending on their own words already on screen turns the download into a first real use, and an early sign-in path stops returning users being forced to start over as strangers.

## Acceptance Criteria
- [ ] The opening screen states the personal promise that setup starts with one ritual in the person's own words, offers a primary action to begin and a separate "Already have an account? Sign in" link, and does not promise ready-made lists while they are unavailable.
- [ ] On the choice step the primary button is disabled and reads "Choose one above" until the person has either written a personal ritual or selected a ready-made list.
- [ ] Writing a personal ritual opens a form to name it; once saved it replaces any previously selected ready-made list in the preview and the button reads "Continue with my ritual".
- [ ] When ready-made lists are unavailable, only the write-your-own path is shown and no ready-made section appears.
- [ ] The preview names what is about to be created, states how many rituals will meet the person, in which part of the day and at what time, and reassures them everything can be changed later.
- [ ] The reminder step shows a sample notification for the chosen part of the day plus the nudge times, and offers both allowing nudges and going straight to the day list.
- [ ] Setup is only marked finished after the chosen rituals have actually been saved; a failure shows "Could not finish setup" and keeps the person in the flow rather than dropping them into an empty day.
- [ ] Skip is disabled and announced as busy while a terminal setup write is in progress, so it cannot race the save and leave the person with an empty day.
- [ ] Signing in with a credential that already had an account leaves setup immediately and never replaces the restored rituals with a ready-made list.
- [ ] Setup finishes on the person's day list with the new ritual visibly present.
- [ ] A step indicator shows which of the four steps is active.
- [ ] On Android, the system Back button or gesture returns to the previous step while there is one, exactly as the on-screen Back does; on the first step it leaves the app as usual.

## Related
- [Project Intent](project-intent.md)
- [Decision: Custom-First Setup with a Destructive-Write Guard](../decisions/015-onboarding-custom-first-with-destructive-guard.md)
- [Decision: Design Tokens and a Single Light Theme](../decisions/017-design-tokens-and-single-light-theme.md)
- [Decision: Single Test Runner Strategy](../decisions/020-vitest-jsdom-testing-strategy.md)
- [Pattern: Design-Token Styling](../knowledge/patterns/design-token-styling.md)
- [Pattern: Component Test Through the Web Alias](../knowledge/patterns/rn-web-component-test.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped four-step setup flow, its footer, preview builder and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
