# Decision: Hand-rolled design tokens, one light theme, and hand-drawn controls instead of libraries

## Context
The UI came from a specific design handoff. The token files say so directly:
`colors.ts` is headed "SimpleRituals v2 — Color tokens (mirrors design handoff)",
`spacing.ts` "Spacing + radius tokens matching v2 design handoff", `typography.ts`
"Typography scale (matching Font.Ritual.* from SimpleRitualsDesignSystem)", and
`src/data/rituals.ts` "Data (mirrors design handoff tokens.jsx)".

The handoff is a warm cream/sage palette, a serif-plus-sans pairing, a spacing and
radius scale, per-window sky treatments, a pill window picker, a progress ring, a
sundial arc and a heatmap. Every screen has to consume them consistently, and the
platform's own controls and any charting library impose their own appearance.

## Decision
**Three token modules, all frozen with `as const`.**
- `colors.ts` — brand (`sage`, `accentSoft`, `forest`, `cream`, `backgroundBase`),
  named (`charcoal`, `amber`, `terracotta`), semantic (`background`, `surface`,
  `textPrimary/Secondary/Muted/Tertiary/InkLight`, `accent`, `accentText`, `success`,
  `error`, `warning`), hairlines (`hairline`, `hairlineSolid`, `divider`), per-window
  `timeGradients` for morning/afternoon/evening, glass (`tabBarGlass`,
  `tabBarBorder`), and `warmShadow`.
- `spacing.ts` — `Spacing` (`xxs`…`xxl` plus `feedListCardHorizontalInset`,
  `tabBarContentClearance`), `Radius` (`sm`, `md`, `lg`, `pill: 999`,
  `feedListSurfaceTop`), and `HitTarget` (`min: 44`, `tabBar: 45`).
- `typography.ts` — twenty ready-made `StyleSheet` text styles that bake in family,
  size, line height, letter spacing and colour: `display`, `largeTitle`, `title`,
  `title2`, `title3Serif`, `count`, `denominator`, `heroNumber` (96pt serif),
  `headline`, `body`, `bodyMedium`, `callout`, `subheadline`, `footnote`, `caption`,
  `captionBold`, `tabBarLabel`, `sectionEyebrow`, and three feed-row styles.

Components import them and compose a local `StyleSheet.create` block at the bottom of
the file — the pattern in every component read (`TodayTab`, `SettingsView`, `TabBar`,
`Row`, `CheckView`, `StartupErrorView`, …). There is no theme provider, no context, and
no styling library in `package.json`.

**One theme, pinned light.** `app.json` sets `"userInterfaceStyle": "light"`;
`App.tsx` renders `<StatusBar style="dark" />`; there are no dark variants in the
token files.

**Four bundled fonts, splash held open.** `App.tsx` calls
`SplashScreen.preventAutoHideAsync()` at module load and loads
`DMSerifDisplay-Regular`, `DMSans-Regular`, `DMSans-Medium` and `DMSans-Bold` with
`useFonts`; it returns `null` while `!fontsLoaded && !fontError`, hides the splash in
`onLayout` once either resolves, and `console.error`s a font failure while proceeding.

**Controls and visuals are plain `View`s.** The reminders switch in `settings/Row.tsx`
is a 44×26 rounded view with an absolutely-positioned 22pt knob that moves `left: 2 →
20`. Sky treatments are stacked translucent views (`PackPreviewSheet`'s `headerSky` /
`headerSkyBot` / `headerSun`), and the calendar is `aspectRatio: 1` cells in a wrapping
flex row (`CalendarGrid`).

This constraint has a limit worth recording. `RingHero` drew a progress arc by
conditionally colouring the four borders of a rotated circle, which quantised progress
to quarters — 1 of 3 complete lit two borders and read as roughly half. Faking an arc
without a drawing primitive was the one place border-and-view composition could not
express the thing honestly. It was removed rather than fixed; see
[Decision: One Today hero, chosen by us](021-one-today-hero-no-picker.md).

**Sheets are platform modals; one exception is hand-animated.** `SignInSheet` and
`GoogleReauthenticationSheet` use `presentationStyle="pageSheet"`; the paywall uses
`presentationStyle="fullScreen"`. `PackPreviewSheet` — which needs a scenic header
bleeding to the sheet's rounded corners — is hand-animated with the classic `Animated`
API on the native driver (`Animated.spring` / `Animated.timing`, `useNativeDriver:
true`).

**Safe-area insets are applied manually.** Screens call `useSafeAreaInsets()` and pad
themselves (`<View style={{ height: insets.top + 10 }} />` in `TodayTab`,
`paddingTop: insets.top` in `OnboardingView`, `bottom: insets.bottom + 10` for the
floating `TabBar`) rather than wrapping in a safe-area view.

## Rationale
A single-theme app does not need runtime switching, and pre-composed named text styles
are what actually drive consistency — a heading is one import from being correct.

The product's identity is warm paper; a dark rendering would be a different design,
not a variant, and none of the tokens have dark counterparts to switch to.

Holding the splash rather than rendering fallback text eliminates the reflow that is
especially visible under `heroNumber`'s 96pt serif.

Rationale for hand-drawing the visuals is not documented in the existing codebase;
inferred from implementation and from `package.json`: there is no vector, gradient or
charting dependency at all, and the visuals are decorative and low-fidelity (a
four-quadrant ring, a dot on a line, three stacked translucent rectangles). Avoiding
those dependencies keeps the bundle small and sidesteps native-module risk on an SDK
upgrade — which matters given `AGENTS.md`'s standing warning that the SDK 56 → 57 move
"bit us repeatedly."

A safe-area wrapper would clip the `ScrollView` at the notch and make the floating tab
bar unpositionable, which is why the insets are applied as padding and offsets instead.

## Alternatives Considered
- **A CSS-in-JS or utility styling library** — rejected: runtime cost and an extra
  dependency for one static theme, and it would fight a very specific type scale
  (11pt, 12.5pt, 10.5pt with 2.1 letter-spacing).
- **A theme context** — rejected: there is exactly one theme.
- **System appearance with a dark token set** — deferred: it needs a second full design
  pass; `userInterfaceStyle` is pinned `light` today.
- **Vector/gradient/charting libraries and the platform `Switch`** — rejected: native
  dependencies for decoration that would need restyling to match the handoff anyway.
- **A bottom-sheet library** — rejected: a dependency for one non-standard sheet, and it
  would discard correct native sheet behaviour everywhere else.

## Outcomes
- **SIM-199 (2026-09-27):** the neutral text ladder moved from alpha-blended ink to solid
  shared tokens after three of the alpha variants missed WCAG AA at the sizes the app used
  them. `Colors.textMuted`, `textSecondary` and `textTertiary` now clear the normal-size
  contrast floor on the shipped cream and white surfaces, and `colors.test.ts` locks both the
  ratios and the "no inline neutral text rgba" rule.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: The day's ritual feed](../intent/feature-daily-ritual-feed.md)
- [Feature: Morning, afternoon and evening windows](../intent/feature-time-of-day-windows.md)
- [Feature: Guided first-run setup](../intent/feature-guided-first-run-setup.md)
- [Decision: A one-useState navigation shell over five explicit startup states](016-local-state-shell-and-startup-states.md)
- [Decision: Every touchable declares its role, label and state inline](018-explicit-accessibility-on-every-touchable.md)
- [Decision: A hard 200-line file cap, one component per file, and growth behind hooks](019-eslint-size-limits-and-extraction.md)
- [Decision: One Today hero, chosen by us](021-one-today-hero-no-picker.md)
- [Decision: Brand mark and launch screen as native assets](022-brand-mark-and-launch-screen.md)
- [Decision: Feather icons for affordances, emoji for nothing](024-feather-icons-over-emoji.md)
- [Pattern: Design-token imports, a bottom StyleSheet block, and the house typographic motifs](../knowledge/patterns/design-token-styling.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
