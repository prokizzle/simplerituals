# Feature: Kept days, gaps, and consistency over time

## What
A month calendar marks every past day as kept or missed, marks today distinctly, leaves future days blank, and explains its markers in a legend. Selecting a day gives a short honest statement — "Kept.", "A gap here.", "Not yet.", "No record." — and never invents a list of which rituals were done. A stats view shows a five-week grid alongside the number and percentage of days kept since the person first recorded anything. A day counts as kept when anything at all was completed in any part of it; unchecking everything in a part of the day returns it to having no record rather than recording a miss; and if the app is left open past midnight the next interaction starts a clean day.

## Why
Seeing a run of kept days is the strongest motivator a habit app has, and seeing a gap without judgement is what lets someone start again. That only works if the record is trustworthy: a generous "any completion counts" rule keeps the history encouraging rather than accusatory, anchoring the percentage to when the person actually started avoids punishing them for days before they used the app, turning an accidental tap and undo into a permanent missed day would make the history feel punitive, and filing yesterday's completed list under today would corrupt both days.

## Acceptance Criteria
- [ ] Any day with at least one completed ritual in any part of the day is shown as kept; a day with no record at all is shown as unknown, never as missed.
- [ ] Completing at least one ritual in a part of the day records that day as kept; unchecking everything there returns it to no record; a day where one part was kept and another emptied still counts as kept.
- [ ] Today is always distinguished from past and future days, and days after today are de-emphasised, read as "Not yet.", and never marked kept or missed.
- [ ] The calendar shows one selectable cell per real day of the displayed month, arrows move between months rolling the year correctly, and a legend explains the markers.
- [ ] Selecting a day shows a day-level statement only — never a fabricated list of rituals or counts.
- [ ] The five-week grid ends on today, runs backwards in whole weeks, and shows kept, missed, today and not-yet-tracked as visually distinct states.
- [ ] Days before the person's first recorded day are shown as untracked, not missed; days after it with no completion are shown as missed.
- [ ] The kept percentage is computed over the span from the first recorded day to today inclusive, and is stated as a kept-of-total count with correct singular and plural.
- [ ] With no history at all the view shows an encouraging placeholder rather than zero-valued statistics or an error.
- [ ] A tap made after local midnight clears the previously shown check-marks first and records only the new one against the new day; nothing is cleared before the day's records have ever been loaded.
- [ ] Each day cell announces its date and status to assistive technology.

## Related
- [Project Intent](project-intent.md)
- [Decision: Derived Per-Day Completion Model](../decisions/003-derived-day-completion-model.md)
- [Decision: Explicit Accessibility on Every Touchable](../decisions/018-explicit-accessibility-on-every-touchable.md)
- [Pattern: Deriving Per-Day State by Overlay](../knowledge/patterns/completion-overlay-derivation.md)
- [Pattern: Day-Rollover Choke Point](../knowledge/patterns/day-rollover-choke-point.md)
- [Pattern: Accessible Touchable Declaration](../knowledge/patterns/accessible-touchable.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped calendar, day-detail card, stats view, the kept-day rules and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
