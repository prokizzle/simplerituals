# Decision: Every touchable declares its role, label and state inline

## Context
React Native infers no accessibility semantics from a touchable — a screen reader sees
an unlabelled button unless told otherwise — and many controls here are glyph-only:
`TopBar`'s `⚙` / `📅` / `+` circles, `SettingsHeader`'s `‹` chevron, `SignInSheet`'s
`✕` close, `CheckView`'s ring, and the calendar's numbered cells.

The app also has to pass store review, and `SPEC.md` V23 makes the production archive's
declared capabilities part of the release gate.

## Decision
Every interactive element carries an explicit `accessibilityRole`, an
`accessibilityLabel` written as a sentence naming the action or the content it acts on,
and an `accessibilityState` mirroring selected / checked / disabled.

| Control | Role | Label | State |
|---|---|---|---|
| `CheckView` | `checkbox` | the ritual name, supplied by the caller (required prop) | `{ checked }` |
| `TabBar` tab | `tab` | `` `${tab.label} tab` `` | `{ selected: active }` |
| `settings/Row` toggle | `switch` | `title` (the visible title is `aria-hidden`, so the row is one stop) | `{ checked: toggle }` |
| `settings/Row` link | `button` | `title`, plus `detail` when the row renders it | — |
| `RitualEditorFields` window / tier | `radio` inside `radiogroup` | `` `${TIMES[window].label} window` ``, `` `${config.label} priority` `` | `{ checked: selected }` |
| `PackScreen` custom row | `radio` | `` `Edit ${customRitualName}` `` / `'Create one personal ritual'` | `{ checked }` + `aria-checked` |
| `PackScreen` pack rows | `radio` | `` `${p.name}, ${p.count} rituals` `` | `{ checked }` + `aria-checked` |
| `CalendarGrid` cell | `button` | `spokenDayLabel(y, m, d, st)`, e.g. `'Tuesday 28 October, kept'` | `{ selected: isSel }` |
| `TopBar` buttons | `button` | `'Open settings'` / `'Open calendar'` / `` `${seg} segment` `` / `'Add new ritual'` | `{ selected: active }` on segments |
| `OnboardingFooter` CTA | `button` | `primaryLabel(...)`, the same value it renders | `{ disabled: !canContinue }` |
| `OnboardingFooter` secondary | `button` | `'Skip reminders and open Today'` | — |
| `OnboardingView` skip | `button` | `'Skip setup and open Today'` | — |
| `WelcomeScreen` sign-in | `button` | `'Sign in to an existing account'` | — |
| `SettingsView` hero option | `button` | `` `${o.name} hero view, ${o.desc}` `` | `{ selected: on }` |
| `LockedWindowState` CTA | `button` | `'Unlock your full day'` | — |

A checkbox or switch is named for the **thing** it acts on, never the action — `CheckView`
takes `Mark X done` to mean "already done" once checked, so the name is the ritual itself
and the state carries the rest. `settings/Row` folds `detail` into the name only on the
branch that actually renders it; naming a switch after text that is not on screen
describes a row the user cannot find.

`accessibilityState` is the source of truth and is what iOS reads. It is invisible to the
`react-native-web` test alias, though — rendering a touchable with
`accessibilityState={{ disabled: true, busy: true }}` and nothing else emits no `aria-*`
at all, so an assertion on `aria-busy` would pass vacuously. Controls whose busy/checked
state is worth testing therefore also declare the equivalent `aria-*` prop (first-class in
React Native since 0.71, and mapped to the same native state). Do not delete those as
redundant: they are the only reason the state is observable in a test.

Status surfaces declare `accessibilityLiveRegion="polite"` — `StartupErrorView`'s root
and `CompletionSyncBanner`'s root.

Touch targets are sized deliberately. `CheckView` adds
`hitSlop={{ top: 9, bottom: 9, left: 9, right: 9 }}` so its 26pt visual clears 44pt.
Header, footer and row controls are sized at or above the minimum:
`OnboardingView.topAction` and `OnboardingFooter.secondaryButton` use `minHeight: 44`,
`RitualEditorFields.windowButton` uses `minHeight: 44`, `TopBar.glassBtn` is 44×44,
`PackScreen.packRow` is `minHeight: 78`. The minimum is a token, `HitTarget.min = 44`
in `src/design-tokens/spacing.ts`, with an assertion in `spacing.test.ts`: "minimum hit
target is at least 44 (Apple HIG)".

`OnboardingFooter` also labels its non-interactive progress dots as a group:
`accessibilityLabel={\`Step ${step + 1} of ${totalSteps}\`}`.

## Rationale
Declaring semantics at each control is the only way to get them in React Native, and
doing it at write time is far cheaper than an accessibility retrofit that would have to
touch every file anyway and would leave regressions unguarded.

The choice pays a second dividend. Under the `react-native` → `react-native-web` alias
the test suite uses (Decision 020), these attributes become the queryable ARIA
surface — `FeedScreen.test.tsx` queries `screen.getByRole('button', { name: 'Open
settings' })` and `{ name: 'Back to today' }`, which are exactly the labels `TopBar`
and `SettingsHeader` declare. They are also the strings the Maestro device flow taps
(`tapOn: "View details for …"`). So the labels are continuously verified rather than
drifting.

## Alternatives Considered
- **A post-hoc audit pass** — rejected: the same cost, with no ongoing protection against
  regressions.
- **Relying on rendered text as the implicit label** — rejected: many controls are
  glyph-only (`⚙`, `‹`, `✕`, `+`, the check ring, calendar day numbers).
- **Test ids as the test selector** — rejected: a test id would not fail when an element
  stops being reachable by assistive technology, whereas a role/name query does.

## Outcomes
- 2026-09-27 (SIM-200): the last known shipping sub-44pt controls on the released surfaces were
  raised to the platform minimum without widening the work into a new shared pressable primitive.
  `TopBar`'s morning / afternoon / evening segments now declare a 44pt minimum height;
  `DaysSheet`'s close and month-navigation buttons are 44×44; `PaywallView`'s close and restore
  controls are at least 44pt tall; and `UpdateBanner`'s reload and dismiss actions now actually
  meet the size its old comment claimed. The same minimum now covers `PackPreviewSheet`'s close
  button, `SettingsHeader`'s back button, and `SignInSheet`'s close button; the pack-preview close
  also declares its button role and label.
- 2026-09-27 (SIM-196): the contract now rides on one shared `Pressable`-based touchable
  primitive. The required role / label / state props stay inline at each call site, but the
  pressed, disabled, and focus visuals no longer drift across thirty separate touchables.
- 2026-09-27 (SIM-198): the same accessibility contract now includes the OS reduce-motion
  preference. The shared touchable skips its pressed scale when the OS asks for less motion, the
  shipped sheets fall back from `slide` to `none`, and `PackPreviewSheet` switches instantly
  instead of animating its translateY and scrim opacity.
- 2026-11-06 (goodparts-2wl): labels speak words, not data. A calendar cell reads
  `<Weekday> <day> <Month>, <status word>`, and `DAY_STATUS_WORDS` (`src/utils/dateUtils.ts`)
  maps each status to the legend's word: kept, missed, today, no record, and "not yet" for a day
  still ahead. Decorative glyphs (`FeatureRow`'s ●, the current-set ✓) are `aria-hidden`. A glyph
  that carries meaning reads as its meaning instead: onboarding's tier marks read Must, Should,
  Could, Won't. A `settings/Row` switch row is one stop, since its visible title is hidden and the
  switch carries the name.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Assistive-technology-navigable interface](../intent/feature-accessible-interface.md)
- [Feature: The day's ritual feed](../intent/feature-daily-ritual-feed.md)
- [Feature: Kept days, gaps, and consistency over time](../intent/feature-day-history-and-consistency.md)
- [Decision: One Pressable-based touchable primitive with shared pressed, disabled and focus feedback](030-one-pressable-touchable-primitive.md)
- [Decision: Reduced motion is read from the OS and gates transform-heavy feedback](031-reduced-motion-before-transforms.md)
- [Decision: One test runner: Vitest in jsdom over a react-native-web alias, module mocks, and a single device smoke flow](020-vitest-jsdom-testing-strategy.md)
- [Decision: Hand-rolled design tokens, one light theme, and hand-drawn controls instead of libraries](017-design-tokens-and-single-light-theme.md)
- [Pattern: Accessible touchable declaration, doubling as the test selector](../knowledge/patterns/accessible-touchable.md)
- [Pattern: Component test through the react-native-web alias](../knowledge/patterns/rn-web-component-test.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
