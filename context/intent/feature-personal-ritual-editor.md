# Feature: Create, edit, move and delete rituals

## What
A sheet for one ritual: a large name field, a choice of which part of the day it belongs to, a choice of commitment level, and an optional display time. A person can add their own ritual to any part of the day they can use, rename it, change its subtitle, time or level, move it to another part of the day, or delete it behind a confirmation. Saving is blocked until the name is non-empty and any time entered is a valid 24-hour time. Every change appears instantly and, if it cannot be saved, is undone rather than left looking saved — the sheet stays open with the person's text intact and explains what failed.

## Why
A ritual practice only sticks when the list is the person's own, and a list that silently loses edits is not trustworthy enough to rely on daily. Keeping the editor to four decisions makes personalising fast while gently nudging against over-ambitious lists, and keeping a failed sheet open with the typed text intact is the retry path — closing it and showing a toast would throw the edit away.

## Acceptance Criteria
- [ ] The sheet is titled for creating or editing, and offers only the parts of the day currently available to the person.
- [ ] A newly added ritual appears immediately at the end of the chosen part of the day.
- [ ] Editing name, subtitle, time or level updates it in place without disturbing whether it is checked off today.
- [ ] Moving a ritual to another part of the day removes it from the old one and appends it to the new one; a moved ritual that was already done today keeps its done state and is recorded against the correct part of the day.
- [ ] Save is disabled while the name is empty or the entered time is not a valid 24-hour time, which shows a format hint and outlines the field in red; the display time is explicitly optional.
- [ ] While a save is in flight the button reads "Saving…" and the sheet cannot be dismissed; a successful save closes it.
- [ ] A failed save keeps the sheet open with the typed text and reports that it could not be saved; a failed delete keeps the sheet open, restores the ritual to the list, and says so.
- [ ] Deleting asks for confirmation first, then removes the ritual from the list; it does not reappear on relaunch.
- [ ] Renaming a ritual, force-quitting the app and reopening still shows the new name.
- [ ] A save or delete that never completes offline gives up on its own instead of leaving the editor stuck forever.
- [ ] Undoing a failed change never discards an unrelated edit or check-off made in the meantime.

## Related
- [Project Intent](project-intent.md)
- [Decision: Derived Per-Day Completion Model](../decisions/003-derived-day-completion-model.md)
- [Decision: Optimistic State with Merge-Aware Rollback](../decisions/004-optimistic-store-state-and-derived-reads.md)
- [Decision: Serialized Writes and Write Deadlines](../decisions/005-serialized-writes-and-deadlines.md)
- [Decision: Single Persistence Facade Behind a Flag](../decisions/006-backend-facade-behind-flag.md)
- [Decision: One Source of Truth for the Window Gate](../decisions/012-window-gate-single-source-of-truth.md)
- [Decision: File Size Limits and Extraction](../decisions/019-eslint-size-limits-and-extraction.md)
- [Pattern: Flag-Dispatching Persistence Facade](../knowledge/patterns/flag-dispatch-backend-facade.md)
- [Pattern: Optimistic Update with Rollback](../knowledge/patterns/optimistic-write-rollback.md)
- [Pattern: Screen-State Hooks with Busy Guards](../knowledge/patterns/async-state-hook.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped ritual editor sheet, its field validation, its save/delete actions and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
