# Feature: Curated ritual sets

## What
A browsable library of ready-made ritual sets — Slow Morning, Deep Work Block, Wind-Down Ritual, A Founder's Day, After a Hard Year, Quiet Sundays — each authored by a named person with its own tone, count and mood. It shows which set is currently active, a monthly editor's pick, and filters by time of day and paid status. Any set can be previewed in full before adopting, and adopting one replaces the current rituals with that set's, sorted into the right parts of the day. Some sets are free and some require the paid unlock. Editing anything afterwards detaches the list from the set, because it is no longer that set.

## Why
A blank list is the hardest place to start, so curated human-authored sets give someone a credible practice on day one and an ongoing reason to come back, and the editorial framing sets the calm, non-prescriptive tone of the product. Because adopting is inherently destructive, a full preview before switching prevents someone from unintentionally destroying a list they had built, and a half-finished swap that stranded them with an empty day would be far worse than the switch simply not happening.

## Acceptance Criteria
- [ ] Each set shows its name, one-line description, author, ritual count and whether it is free; the active one is shown first and marked as current, and offers no switch action.
- [ ] Previewing shows the author, the ritual count, a tally by commitment level, and every ritual with its mark, name, subtitle and time, plus a note that everything can be edited after switching.
- [ ] Adopting a set states that it replaces the current rituals and that the person can switch back, then results in exactly that set's rituals distributed across the three parts of the day by their times.
- [ ] If the new set cannot be saved, the person's previous rituals are still there — a failure never leaves them with no rituals at all.
- [ ] Adopting a set while another adoption is in progress is ignored; a set with no rituals defined is refused rather than emptying the list.
- [ ] The adopted set is remembered and shown as the active one on later launches; rituals from the previous set that are not in the new one disappear.
- [ ] Adopting a paid set without the unlock opens the purchase offer instead of switching.
- [ ] Editing, adding or deleting any ritual afterwards detaches the list from the set.
- [ ] Filters narrow the library by time of day and by paid status.

## Related
- [Project Intent](project-intent.md)
- [Decision: Serialized Writes and Write Deadlines](../decisions/005-serialized-writes-and-deadlines.md)
- [Decision: Single Persistence Facade Behind a Flag](../decisions/006-backend-facade-behind-flag.md)
- [Decision: Self-Disabling Configuration and Release Preflight](../decisions/014-env-and-build-config-self-disable.md)
- [Decision: Custom-First Setup with a Destructive-Write Guard](../decisions/015-onboarding-custom-first-with-destructive-guard.md)
- [Pattern: Flag-Dispatching Persistence Facade](../knowledge/patterns/flag-dispatch-backend-facade.md)
- [Pattern: Self-Disabling Config and Pure Gate Modules](../knowledge/patterns/env-self-disable-config-module.md)
- [Pattern: Crash-Safe Replace](../knowledge/patterns/write-new-before-delete-old.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped library screen, the preview sheet, the set-switch operation and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
