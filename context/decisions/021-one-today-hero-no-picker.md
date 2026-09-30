# Decision: One Today hero, chosen by us

## Context

The Today screen shipped three interchangeable heroes behind a Settings picker:
`NextRitualHero` (the next ritual with Begin / Skip), `SundialHero` (a sun crossing a
horizon), and `RingHero` (a completion circle). `heroVariant` lived in the store and a
"TODAY'S VIEW" section in Settings let the user switch between them, previewed by a
fourth component, `settings/HeroGlyph`, whose only job was drawing miniatures of the
other three.

Two of the three misrepresented state:

- `RingHero` lit whole quadrant borders at `pct > 0 / .25 / .5 / .75`, so 1 of 3
  complete lit two quadrants and read as roughly 50%.
- `SundialHero` labelled its axis with the window's **clock range** but positioned the
  sun at `done / total`. At 11am with nothing done, the sun sat at dawn. The visual
  grammar promised time-of-day; the data delivered completion.

Fixing the ring properly needed a real arc, which needed `react-native-svg` — a native
dependency, a `prebuild`, and fresh device QA, days before App Store submission. That
cost forced the question of whether the feature was worth having at all.

## Decision

Ship **one** hero — `NextRitualHero` — and remove the picker.

Deleted: `SundialHero.tsx`, `RingHero.tsx`, `settings/HeroGlyph.tsx`, the `HERO_OPTIONS`
list and the "TODAY'S VIEW" section in `SettingsView`, and the `heroVariant` /
`setHeroVariant` / `HeroVariant` surface in the store and its types. `TodayTab` renders
`NextRitualHero` unconditionally.

## Rationale

**It was never a premium surface.** [Decision: Window gate as the single source of
truth](012-window-gate-single-source-of-truth.md) gates time windows via `isPro`; nothing
in the paywall ever read `heroVariant`. The picker carried no revenue weight, so removing
it costs nothing.

**Next up is the only one that answers the question the app exists to answer.** The
product is a set of rituals that resets daily; the user opens it to find what to do now,
not to be scored. A next-action card is forward-looking and cannot be failed at a glance.
It was already the default and already the fallback branch in `TodayTab` — the codebase
had effectively voted. External research agreed independently: across six studies,
remaining-focus framing ("what's next") raised perceived productivity, task evaluation
and future perseverance relative to accumulated-focus framing ("how much done").

**A completion ring is the wrong genre for this product.** Apple markets its Activity
rings as "Three rings. One goal: Close them every day," and later had to add ring
*pausing* so illness and rest days would not break streaks — an escape valve for pressure
the mechanic creates. This app deleted streaks deliberately. The goal-gradient evidence
that motivates progress rings is tied to reward programmes, so a ring reintroduces an
implicit daily reward target even where explicit rewards were removed. Fixing the ring's
geometry would have rendered that pressure signal *more* faithfully — spending a native
dependency to say better the thing the product decided not to say.

**Customization belongs at the edge, not the centre.** Minimalism does not require few
options: Streaks, a minimalist competitor, ships 78 themes and 600+ icons. What it and
Things, Bear, Opal and one sec all hold stable is the central information architecture —
Streaks' two-page task grid never changes shape. Those are *decoration* around a fixed
spine. The hero picker was not decoration: it changed what the Today screen fundamentally
*is*, which is the one thing none of them let users swap. Apple's HIG points the same way
— provide defaults that suit the largest number of people, keep settings to a minimum,
and put task-specific controls in the task rather than a distant Settings screen. A
Today-screen control living in Settings was misplaced regardless.

## Alternatives Considered

- **Build the real arc with `react-native-svg`** — rejected. A native dependency and
  re-QA immediately pre-submission, in service of a representation the product should not
  ship at any price.
- **Keep the picker, fix both heroes** — rejected. Two fixes plus permanent maintenance of
  four components, for a surface with no revenue weight and no evidence of demand. No
  strong evidence exists that cosmetic themes or alternate layouts raise retention in
  habit or wellness apps.
- **Keep `SundialHero` as a second option, fix its axis** — rejected, and this was the
  closest call. It is the most distinctive thing in the app visually. But a sundial does
  not represent progress; it represents *time*. Its natural role is a quiet timing cue
  beneath the next action, not a rival hero the user toggles to — habit research favours a
  stable time-or-event cue. If it returns, it returns as a strip under Next up, not as a
  choice.
- **Argue from choice overload** — considered and explicitly withdrawn. The 2015
  meta-analysis (99 observations, 53 studies, 7,202 participants) found overload depends
  on choice-set complexity, task difficulty, preference uncertainty and decision goal, not
  option count alone. Three options is not overload. The argument here is core-vs-edge, not
  option count.

## Outcomes

Removed 4 components, a store slice, a type, and a Settings section. `SettingsView` 184 →
150 lines, `ritualStore.ts` → 195, `TodayTab.tsx` → 186. No migration concern: the app has
no production users, so no stored `heroVariant` needs honouring.

Three Linear issues closed as a consequence: SIM-175 (persist the hero variant — there is no
longer a choice to persist), and SIM-179 and SIM-180 as won't-do, which removes the only
stated reason to add `react-native-svg`. The Settings surface itself is described in
[Feature: Quiet settings and support](../intent/feature-quiet-settings-and-support.md).

## Amendment (2026-09-30, SIM-188)

The one-hero rule stands: the person still never chooses a hero. `TodayTab` now picks between
two modes of it, and the choice is derived, not stored. After a gap it shows
`WelcomeBackHero`, which greets and points at one ritual. Every other time it shows
`NextRitualHero`. Both render the ritual through the shared `FocusedRitual`. The welcome mode
removes every tally for the session, which follows the rationale above: remaining focus, not
accumulated score.

## Related

- [Project Intent](../intent/project-intent.md)
- [Feature: Daily ritual feed](../intent/feature-daily-ritual-feed.md)
- [Feature: Quiet settings and support](../intent/feature-quiet-settings-and-support.md)
- [Decision: Window gate as the single source of truth](012-window-gate-single-source-of-truth.md)
- [Decision: Design tokens and a single light theme](017-design-tokens-and-single-light-theme.md)
- [Decision: ESLint size limits and extraction](019-eslint-size-limits-and-extraction.md)

## Status
- **Created**: 2026-08-05 (Phase: Learn)
- **Status**: Accepted
- **Note**: Decided from a structured reasoning pass; supersedes the hero-variant persistence work in SIM-175
