# Decision: One Pressable-based touchable primitive with shared pressed, disabled and focus feedback

## Context
Simple Rituals shipped with roughly thirty `TouchableOpacity` call sites across
`src/components/` and no `Pressable` usage at all. That left every control to pick its
own `activeOpacity`, disabled opacity, and focus behavior — or to skip those states
entirely. SIM-196 found the consequences in the shipped surface:

- the default-library opacity fade was the only shared pressed affordance;
- disabled treatment drifted between components, and some controls relied on
  `activeOpacity` alone;
- there was no shared focus treatment to match the accessibility contract; and
- every accessibility declaration from [Decision 018](018-explicit-accessibility-on-every-touchable.md)
  still had to be retyped on raw touchables, so forgetting one remained easy.

The app already requires explicit accessibility props on every touchable, tests query
those props through the `react-native-web` alias, and the UI stays deliberately
hand-rolled rather than library-owned.

## Decision
Simple Rituals uses one shared touchable primitive, `src/components/Touchable.tsx`,
implemented on React Native `Pressable`.

The primitive owns the shared interaction contract:

- **Pressed:** scale to `0.97` plus a tint overlay, but only when reduced motion is allowed.
- **Disabled:** one explicit visual treatment (`opacity: 0.45`) and native disabling.
- **Focus:** one shared visible focus ring and shadow.

The primitive also makes the accessibility contract hard to skip:

- `accessibilityRole` is a required prop.
- `accessibilityLabel` is a required prop.
- `accessibilityState` is a required prop, even when the caller passes `{}`.

Those props stay declared at the call site, inline with the control they describe, as
Decision 018 requires. The primitive does **not** invent names or states on behalf of
the caller. It only centralizes the shared interaction visuals and forwards the
required semantics.

The primitive exposes one narrow escape hatch: `feedback="none"` for cases like a
sheet scrim where scaling and tinting the whole target would be visually wrong. That
keeps the codebase on one touchable abstraction without forcing backdrops into button
feedback.

`TouchableOpacity` is removed from `apps/simplerituals/src/**`. Callers now use the
primitive and keep ownership of hit slop, size, copy, and state-specific labels.
Controls whose state must stay observable in web tests still declare the matching
`aria-*` props alongside `accessibilityState`, per Decision 018.

## Rationale
`Pressable` is the built-in primitive that exposes pressed and focused state directly,
which is exactly what SIM-196 needs. A wrapper on top of it solves the visual drift
once, without adding a dependency or a theme system the app does not otherwise use.

Requiring the three accessibility props in the primitive's TypeScript surface turns the
house rule from review guidance into compile-time pressure. That matches how `CheckView`
already makes its `label` required: the app prefers to make accessibility omissions hard
to compile, not merely easy to miss in review.

Keeping the labels and states inline at the call site preserves the second benefit of
Decision 018: those exact strings remain the selectors that component tests and the
device smoke flow query.

## Alternatives Considered
- **Keep raw `TouchableOpacity` and normalize each file by convention.**
  Rejected: it leaves the same drift surface in place, and a future touchable still has
  to rediscover the same pressed, disabled and focus rules by hand.
- **Replace `TouchableOpacity` with raw `Pressable` everywhere, no wrapper.**
  Rejected: that swaps APIs but keeps the duplicated visual logic and the risk of
  accessibility props being omitted.
- **Adopt a third-party button or touchable library.**
  Rejected: it adds a dependency to a surface whose styling decision is already to keep
  controls hand-rolled and local ([Decision 017](017-design-tokens-and-single-light-theme.md)).

## Consequences
- The shared pressed and disabled visuals now come from the primitive, so callers should
  not stack their own `activeOpacity`-style feedback or a second disabled-opacity layer.
- The pressed scale now depends on the reduced-motion gate from Decision 031, so callers
  must not reintroduce an unconditional transform at the call site.
- Scrims and similar full-surface targets still use the primitive, but opt out of press
  feedback with `feedback="none"`.
- A reusable code shape now exists for every new control, so the accessibility pattern
  and tests move to the primitive rather than being recopied from an older component.

## Outcomes
- 2026-09-27 (SIM-198): the primitive's shared pressed feedback now honors the OS
  reduce-motion preference. The tint remains, but the scale transform disappears when
  reduced motion is on, so the app's default tap affordance no longer bypasses the
  accessibility preference on every press.
- 2026-10-31 (goodparts-5if): **one deliberate exception.** The sign-in sheet's Apple
  button is `AppleAuthenticationButton` from the already-installed
  `expo-apple-authentication`, not a `Touchable`. Apple's HIG and App Review want the
  system `ASAuthorizationAppleIDButton` (or Apple's logo asset); the primitive drew the
  U+F8FF private-use glyph in DM Sans, which is neither. The call site keeps the house
  contract by other means: `accessibilityRole`, `accessibilityLabel` and
  `accessibilityState` go on the view as `ViewProps`, the busy state is enforced in the
  press handler and with `pointerEvents: 'none'` (the native view has no `disabled`), and
  the disabled look reuses the primitive's `opacity: 0.45`. Colour and radius go through
  `buttonStyle` and `cornerRadius`, because the view ignores both in `style`. This does not
  reopen the library question in Decision 017: the component is Apple's own, mandated
  control, not a styling library.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Assistive-technology-navigable interface](../intent/feature-accessible-interface.md)
- [Decision: Hand-rolled design tokens, one light theme, and hand-drawn controls instead of libraries](017-design-tokens-and-single-light-theme.md)
- [Decision: Every touchable declares its role, label and state inline](018-explicit-accessibility-on-every-touchable.md)
- [Decision: Reduced motion is read from the OS and gates transform-heavy feedback](031-reduced-motion-before-transforms.md)
- [Decision: A hard 200-line file cap, one component per file, and growth behind hooks](019-eslint-size-limits-and-extraction.md)
- [Decision: One test runner: Vitest in jsdom over a react-native-web alias, module mocks, and a single device smoke flow](020-vitest-jsdom-testing-strategy.md)
- [Pattern: Accessible touchable declaration, doubling as the test selector](../knowledge/patterns/accessible-touchable.md)

## Status
- **Created**: 2026-09-27 (Phase: Build)
- **Status**: Accepted
- **Note**: Written for SIM-196 before replacing `TouchableOpacity` across the shipped
  Simple Rituals surface.
