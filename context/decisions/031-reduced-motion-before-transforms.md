# Decision: Reduced motion is read from the OS and gates transform-heavy feedback

## Context
Simple Rituals already treats accessibility as a first-class surface: controls
declare explicit roles, names and state ([Decision 018](018-explicit-accessibility-on-every-touchable.md)),
the shared `Touchable` primitive centralizes interaction feedback
([Decision 030](030-one-pressable-touchable-primitive.md)), and the test strategy
queries those semantics through the `react-native-web` alias
([Decision 020](020-vitest-jsdom-testing-strategy.md)).

SIM-198 found the missing half of that contract: motion preferences were not read
at all. `PackPreviewSheet` animated its scrim opacity and sheet translateY
unconditionally, sheet-style `Modal`s always opened with `animationType="slide"`,
and the shared `Touchable` scaled controls on press for everyone. A screen reader
can navigate that UI, but someone who has told the OS to reduce motion still gets
the transforms anyway.

## Decision
Simple Rituals reads the OS reduce-motion preference with one shared hook,
`useReducedMotion`, built on React Native `AccessibilityInfo`.

The hook:

- reads `AccessibilityInfo.isReduceMotionEnabled()` on mount;
- subscribes to the OS `reduceMotionChanged` event so the app follows later
  changes in the same session; and
- fails closed until that async read resolves, so the app never shows motion to a
  person who has already asked the OS not to.

Animated surfaces gate motion through that hook:

- **Press feedback:** the shared `Touchable` keeps its tint and disabled/focus
  treatment, but skips the pressed scale transform when reduced motion is on.
- **System sheets and paywalls:** any `Modal` that would otherwise use
  `animationType="slide"` switches to `animationType="none"` when reduced motion
  is on.
- **Custom animated sheets:** `PackPreviewSheet` swaps the spring/timing exit and
  entrance transitions for an immediate visible/hidden state change when reduced
  motion is on.

The rule is broader than one component: new motion work must start from the same
hook rather than introducing an ungated transform and patching it later.

## Rationale
The preference lives at the OS level, so it must be read from the OS rather than
copied into local settings or inferred from another accessibility flag.

One shared hook keeps the behavior consistent and testable. Reading the setting
independently in every sheet would duplicate async state, duplicate listener
cleanup, and make it easier for one motion surface to drift from the others.

Failing closed is deliberate. `isReduceMotionEnabled()` is async-only; defaulting
to full motion until it resolves would create exactly the false negative the
preference exists to prevent.

## Alternatives Considered
- **Leave the touch feedback alone and gate only large sheets.** Rejected: the
  shared `Touchable` scale transform is still motion on every tap.
- **Add an in-app "reduce motion" setting.** Rejected: it duplicates the OS
  source of truth and introduces another preference-sync problem.
- **Keep `slide` and replace it with `fade`.** Rejected: the acceptance surface
  specifically needs transform motion removed or made instant, and a custom fade
  would still be another ungated animation path to remember.

## Consequences
- Any new transform-based motion in `apps/simplerituals/src/**` must consult
  `useReducedMotion`.
- Motion audits now include shared primitives like `Touchable`, not only large
  destination surfaces.
- Tests can prove the behavior in CI by mocking `AccessibilityInfo`, without a
  physical device.

## Outcomes
- 2026-09-27 (SIM-198): `useReducedMotion` now reads `AccessibilityInfo`,
  follows `reduceMotionChanged`, and gates the shipped motion surfaces. The
  shared `Touchable` no longer scales on press when reduced motion is on, the
  shipped sheet-style `Modal`s now fall back to `animationType="none"`, and
  `PackPreviewSheet` switches instantly instead of running translateY/opacity
  transitions.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Assistive-technology-navigable interface](../intent/feature-accessible-interface.md)
- [Decision: Every touchable declares its role, label and state inline](018-explicit-accessibility-on-every-touchable.md)
- [Decision: One test runner: Vitest in jsdom over a react-native-web alias, module mocks, and a single device smoke flow](020-vitest-jsdom-testing-strategy.md)
- [Decision: One Pressable-based touchable primitive with shared pressed, disabled and focus feedback](030-one-pressable-touchable-primitive.md)
- [Pattern: Accessible touchable declaration, doubling as the test selector](../knowledge/patterns/accessible-touchable.md)
- [Pattern: Hooks that own screen state, busy state, and effect-following toggles](../knowledge/patterns/async-state-hook.md)

## Status
- **Created**: 2026-09-27 (Phase: Build)
- **Status**: Accepted
- **Note**: Written for SIM-198 before wiring reduced-motion support through the shipped surfaces.
