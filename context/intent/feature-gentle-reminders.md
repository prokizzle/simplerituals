# Feature: Gentle nudges

## What
One quiet reminder a day at the moment each chosen part of the day opens — 6:00, 12:00 and 19:00 — carrying that part of the day's own name and single line of description rather than nagging about specific tasks. They arrive without sound or badge, appear as a plain banner even when the app is open, keep working after the phone restarts, and are removed entirely if the person deletes their account. During first-run setup the person is shown what a nudge looks like and when it would arrive before being asked once for permission; afterwards a "Gentle nudges" switch in settings turns them on and off, and a switch for each part of the day the person can open chooses which ones arrive. The switch never claims a state it has not achieved.

## Why
A ritual you forget is a ritual you did not do, but an app that nags is deleted and an app that begs repeatedly for notification permission is the opposite of calm. One silent, opt-in nudge per part of the day, asked for once at the moment its value is obvious, with a one-tap off switch, is the smallest thing that helps. And because this is the one feature that reaches out unprompted, a switch that disagrees with what the phone is actually doing destroys trust in the whole feature.

## Acceptance Criteria
- [ ] Exactly one daily reminder exists per enabled part of the day, timed to when that part of the day starts, repeating daily rather than firing once.
- [ ] A reminder never arrives for a part of the day the person cannot open. Since decision 036 every part of the day is open to everyone; the rule stays, so a paid policy could never advertise itself through a nudge.
- [ ] Opening every part of the day added no reminder anyone had not agreed to (decision 036). An install set up before it keeps its morning reminder as it was, and has its afternoon and evening reminders off until the person turns them on in Settings. A new install previews and gets all three.
- [ ] Buying the full day starts the afternoon and evening reminders straight away, without the person having to turn the switch off and on again; a preference set before buying is honoured the moment it becomes available rather than forgotten.
- [ ] Finishing first-run setup leaves every part of the day eligible for a reminder, not only the one its ritual belongs to, so buying the full day later actually adds the afternoon and evening nudges (SIM-241). Installs set up before that fix are repaired once.
- [ ] Reminder text uses that part of the day's own label and description; reminders never play a sound or set a badge, and show as a banner and in the notification list when the app is in the foreground.
- [ ] Turning off every part of the day leaves no reminders at all; changing which are enabled replaces the whole set rather than leaving a stale one behind.
- [ ] First-run setup previews a sample nudge and the times it would arrive before asking for permission, and offers both "Allow gentle nudges" and a way to skip; declining still completes setup and saves the chosen ritual.
- [ ] The times shown in that preview are the times reminders actually arrive. The preview is never written down separately from what the app schedules, so the two cannot disagree.
- [ ] The permission request is made only once — someone who has permanently declined is never re-prompted and is instead told to enable notifications for the app in their device settings, with a way straight to those settings and a way to decline for now. Coming back with permission granted turns nudges on without a second tap; coming back without it leaves the switch off and says nothing more.
- [ ] The "Gentle nudges" switch in settings reflects the saved preference on every visit, takes no tap until that preference has been read, moves to on only after reminders are actually scheduled, and moves to off only after they are actually cleared.
- [ ] Settings shows a reminder switch for each part of the day the person can open. Turning one off or on saves the choice and, while nudges are on, changes the schedule at once; a failure puts the switch back and says so. While nudges are off, the switches still show the saved choice but take no tap, and a line under them says they apply once nudges are on, so three on switches never claim a schedule that does not exist. A part of the day the person cannot open shows as locked and does nothing. A part of the day the person turned off stays off, through a purchase or an upgrade (SIM-241).
- [ ] If turning reminders on or off fails, the person is told to try again and the switch does not claim success.
- [ ] Rapidly tapping the switch does not produce overlapping or contradictory results.
- [ ] Launching the app re-applies the saved preference, and a failure to do so does not block the app from starting.
- [ ] Deleting the account removes every scheduled reminder.

## Related
- [Project Intent](project-intent.md)
- [Decision: Every part of the day is free, and the paid gate stays dormant](../decisions/036-every-part-of-the-day-free.md)
- [Decision: On-Device Reminders](../decisions/013-on-device-reminders.md)
- [Decision: Reminders never fire for locked windows](../decisions/026-reminders-never-fire-for-locked-windows.md)
- [Pattern: Screen-State Hooks with Busy Guards](../knowledge/patterns/async-state-hook.md)
- [Pattern: Hoisted Module Mocks in Tests](../knowledge/patterns/hoisted-module-mock-test.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the shipped reminder scheduler, the nudges switch, the setup permission step and their tests, then rewritten in user-facing language with all technical choices moved to the linked decisions and patterns.
