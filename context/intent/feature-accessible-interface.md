# Feature: Assistive-technology-navigable interface

## What
Every interactive element announces what it is, what it is called and whether it is currently selected, checked or disabled — tabs, check circles, switches, radio choices, calendar days, sheet close buttons and step indicators included. Touch targets meet the platform minimum, and small check circles carry extra invisible touch area around them. Pressing a control gives one shared visual response, keyboard focus is visibly marked, and disabled actions both look and announce disabled. Error and status messages announce themselves when they appear.
Motion-heavy surfaces also honor the person's OS reduce-motion setting: controls stop shrinking on press, and sheets stop sliding, when someone has asked the device for less motion.
Secondary, tertiary and otherwise de-emphasized text still stays legible against the app's cream and white surfaces rather than fading below the normal-size contrast floor.

## Why
Someone using a screen reader has to be able to complete the same daily loop as everyone else, and store review checks for it. Building the labels in at each control rather than retrofitting them keeps the whole surface usable rather than only the parts that happened to get attention.

## Acceptance Criteria
- [ ] Tabs announce their name and whether they are selected.
- [ ] Ritual completion circles announce as checkboxes with their checked state and carry extra touch area beyond their visible size.
- [ ] The reminders control announces as a switch with its on/off state.
- [ ] Part-of-day, commitment-level and starter-list choices announce as radio options with their checked state.
- [ ] Calendar days announce their date in words ("Tuesday 28 October") and their status in the
      legend's words: kept, missed, today, no record, or not yet.
- [ ] Decorative glyphs stay silent; a mark that carries meaning, such as a ritual's priority
      mark, is read as what it means.
- [ ] Each settings switch row is read once, as its title, switch and on/off state.
- [ ] Disabled actions announce that they are disabled.
- [ ] Pressing a control visibly shrinks and tints it when motion is allowed.
- [ ] Motion-heavy surfaces honor the OS reduce-motion setting by removing transform animation or switching instantly.
- [ ] Keyboard focus is visibly marked on interactive controls.
- [ ] Primary touch targets are at least the platform minimum size.
- [ ] The startup error and the failed-check-in banner announce themselves when they appear, on
      both platforms.
- [ ] The onboarding step indicator reads as one element, "Step n of N", and each step's opening
      line is a heading that the screen reader lands on when the step changes.
- [ ] De-emphasized text and glyph labels still meet the contrast floor required at the size they are rendered.

## Related
- [Project Intent](project-intent.md)
- [Decision: Explicit Accessibility on Every Touchable](../decisions/018-explicit-accessibility-on-every-touchable.md)
- [Decision: One Pressable-based Touchable Primitive](../decisions/030-one-pressable-touchable-primitive.md)
- [Decision: Reduced motion is read from the OS and gates transform-heavy feedback](../decisions/031-reduced-motion-before-transforms.md)
- [Decision: Single Test Runner Strategy](../decisions/020-vitest-jsdom-testing-strategy.md)
- [Pattern: Accessible Touchable Declaration](../knowledge/patterns/accessible-touchable.md)
- [Pattern: Component Test Through the Web Alias](../knowledge/patterns/rn-web-component-test.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active (already implemented)
- **Note**: Extracted from the accessibility declarations on the shipped touchables, live regions
  and their tests, then rewritten in user-facing language with all technical choices moved to the
  linked decisions and patterns. On 2026-09-27 (SIM-200), the remaining known under-44pt touch
  targets on the shipping header, calendar sheet, paywall header and OTA update banner were raised
  to the platform minimum. On 2026-09-27 (SIM-198), the same feature grew to include the OS
  reduce-motion preference, so press-scale and sheet-slide motion now disappear when a person has
  asked for less motion. On 2026-10-31 (goodparts-a7s), the status announcements were made to reach
  iOS as well as Android, and onboarding step changes started moving the screen reader to the new
  step's heading. On 2026-11-06 (goodparts-2wl), calendar days started reading in words instead of
  ISO dates, decorative glyphs went silent, priority marks started reading as their names, and
  settings switch rows stopped reading their title twice.
