# Feature: Morning, afternoon and evening windows

## What
The day is split into three named parts — morning, afternoon and evening — each with its own rituals, greeting, colour of sky and framing copy. A pill picker at the top switches between them, and completion is tracked separately for each. A ritual belongs to exactly one part of the day: one given a clock time lands in the part that time falls in, and one with no time takes the part implied by where it came from.

## Why
Showing an entire day's list at once is overwhelming and makes the practice feel like a chore list. Splitting the day into three calm stretches keeps each list short enough to actually finish and gives each stretch its own mood and intent, so the rituals have a natural rhythm rather than being one long undifferentiated checklist.

## Acceptance Criteria
- [ ] Every ritual belongs to exactly one of morning, afternoon or evening.
- [ ] The header shows three options and highlights the active one; switching changes the visible list, the greeting and the accompanying copy.
- [ ] Completion is tracked separately per part of the day, so finishing the morning does not affect the evening.
- [ ] A ritual given a clock time is placed in the part of the day that time falls in; a ritual with no time takes the part implied by its source.
- [ ] Each part of the day carries its own visual atmosphere, used consistently wherever that part of the day is depicted.

## Related
- [Project Intent](project-intent.md)
- [Decision: One Source of Truth for the Window Gate](../decisions/012-window-gate-single-source-of-truth.md)
- [Decision: Design Tokens and a Single Light Theme](../decisions/017-design-tokens-and-single-light-theme.md)
- [Pattern: Self-Disabling Config and Pure Gate Modules](../knowledge/patterns/env-self-disable-config-module.md)
- [Pattern: Design-Token Styling](../knowledge/patterns/design-token-styling.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped window definitions, the day picker and the placement rules, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
