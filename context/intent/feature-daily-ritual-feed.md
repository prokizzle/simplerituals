# Feature: The day's ritual feed

## What
The home screen for the current day. A header switches between the three parts of the day and adds a ritual; a hero area answers "what is next" with a single highlighted ritual, a large complete action and a low-guilt postpone control; the list below already shows what comes after it (goodparts-r8o). The screen opens on the part of the day that matches the clock, and the person can switch. Below it the day's rituals are grouped under four commitment levels — Must (non-negotiable), Should (want to, most days), Could (if time allows) and Won't (intentionally parked) — each heading carrying its own done-of-total count. Tapping a circle marks a ritual done or undone instantly; tapping the row opens it for editing. Completed rituals are struck through and dimmed, parked ones are de-emphasised and excluded from the counts and from what is suggested next. A part of the day with no rituals stays genuinely empty and invites the person to add their first one.

## Why
The whole product is one screen someone opens each morning, so it has to answer "what is next" and "how am I doing" in a single glance and make marking something done a one-tap action. A list invites deferral; one named next action invites doing. Treating every intention as equally binding is what makes habit apps feel punishing, so naming something as merely "could" — or deliberately parking it — lets someone keep an honest list without failing at it, and postponing rather than skipping keeps a ritual on the day without turning it into a failure. Completion has to feel like a fresh page each morning, and a window someone deliberately cleared is a real state that must not be silently repopulated.

## Acceptance Criteria
- [ ] The screen shows the rituals for the currently selected part of the day, grouped under Must, Should, Could and Won't in that order, each with its mark, uppercase label, descriptive subtitle and a done-of-total count; an empty group is not rendered at all.
- [ ] Tapping an unchecked ritual marks it done immediately without waiting for a save; tapping a checked one clears it; only the tapped ritual changes.
- [ ] Each check or uncheck plays exactly one haptic: a light selection tick, or a success notification instead on the tap that completes the last non-parked ritual in the window. Nothing plays on re-render, on a failed save, or when the window was already clear.
- [ ] A completed ritual's name is struck through and dimmed; parked rituals are visually de-emphasised, never counted in the day's figures, and never offered as the next thing to do.
- [ ] Re-opening the app on the same day restores exactly that day's check-marks; re-opening on a later day shows everything unchecked.
- [ ] The screen opens on the part of the day that matches the clock: morning from 06:00 (and before it, since the day starts at midnight), afternoon from 12:00, evening from 19:00. A locked part of the day opens on its locked state. The person can still switch.
- [ ] "Next" is the first unchecked non-parked ritual in commitment order: every open Must, then Should, then Could; inside a level, list order. The list below uses the same order.
- [ ] The hero shows the window label, a done-of-total count, and the next ritual with its commitment mark, name and scheduled time (or "anytime"); it repeats nothing the list below shows (no progress track, no preview of the one after it, goodparts-r8o). Completing it advances the focus, and when everything is done it shows a compact all-clear: the "YOU'RE THROUGH" eyebrow and one line, "All your <window> musts. Done." A part of the day with nothing counted (empty, or only parked rituals) shows the empty state instead, never the all-clear.
- [ ] After a gap (nothing kept today, and the latest kept day is 3 or more days ago), the hero greets instead: "Welcome back. Start with one." leads, then one ritual, with only the complete action. The ritual is the first open Must, else the usual next. Nothing on the screen counts: no hero tally, no progress track, no tier done-of-total. There is no postpone and no "after this" preview, and the copy never says how long the person was away. Someone with no kept history never sees it, and it ends with the first completion of the day. It is derived from the completion record, never stored.
- [ ] Postponing moves a ritual to the end of its own commitment level, not the end of the day, advances the focus, and the new order survives closing and reopening the app; if it cannot be saved the previous order is restored and a "could not postpone" message explains why. Postponing the only open ritual of its level changes nothing and saves nothing.
- [ ] Adding, editing, deleting and moving rituals never leaves two rituals sharing a place, so reopening the app shows the same order as before.
- [ ] Returning to the app on the same day picks up rituals completed on another device, and the next tap keeps them.
- [ ] Two rapid postpones do not interleave — the resulting order reflects both taps in the order they were made.
- [ ] Tapping a ritual's row opens its details for editing.
- [ ] A part of the day with no rituals renders as a real empty state naming the window and offering to add the first ritual — never back-filled with sample or default rituals.
- [ ] The last ritual is never hidden behind the floating navigation.

## Related
- [Project Intent](project-intent.md)
- [Decision: Cross-Platform Mobile App Foundation](../decisions/001-expo-react-native-typescript-stack.md)
- [Decision: Derived Per-Day Completion Model](../decisions/003-derived-day-completion-model.md)
- [Decision: Optimistic State with Merge-Aware Rollback](../decisions/004-optimistic-store-state-and-derived-reads.md)
- [Decision: Serialized Writes and Write Deadlines](../decisions/005-serialized-writes-and-deadlines.md)
- [Decision: Local Navigation Shell and Explicit Startup States](../decisions/016-local-state-shell-and-startup-states.md)
- [Decision: Design Tokens and a Single Light Theme](../decisions/017-design-tokens-and-single-light-theme.md)
- [Decision: Explicit Accessibility on Every Touchable](../decisions/018-explicit-accessibility-on-every-touchable.md)
- [Decision: File Size Limits and Extraction](../decisions/019-eslint-size-limits-and-extraction.md)
- [Decision: One Today hero, chosen by us](../decisions/021-one-today-hero-no-picker.md)
- [Pattern: Deriving Per-Day State by Overlay](../knowledge/patterns/completion-overlay-derivation.md)
- [Pattern: Day-Rollover Choke Point](../knowledge/patterns/day-rollover-choke-point.md)
- [Pattern: Optimistic Update with Rollback](../knowledge/patterns/optimistic-write-rollback.md)
- [Pattern: Keyed Write Queue with Deadlines](../knowledge/patterns/keyed-promise-write-queue.md)
- [Pattern: Screen-State Hooks with Busy Guards](../knowledge/patterns/async-state-hook.md)
- [Pattern: Accessible Touchable Declaration](../knowledge/patterns/accessible-touchable.md)
- [Pattern: Design-Token Styling](../knowledge/patterns/design-token-styling.md)
- [Pattern: Component Test Through the Web Alias](../knowledge/patterns/rn-web-component-test.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped today screen, its hero variants, tier sections and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
