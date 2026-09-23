# Decision: Feather icons for affordances, emoji for nothing

## Context

The app had no icon library. Every icon was a character in a `<Text>`, and they fell into
two very different groups:

- **Monochrome text glyphs** — `✕` (close), `✓` (check), `★`, `✦`. These inherit `color`,
  scale with `fontSize`, and look like part of the type system. They were fine.
- **Colour emoji** — `📅` `🔒` `🔔` `📄` `🗑` `📖`, and `✉️`, which carries U+FE0F and so
  *forces* emoji presentation. iOS renders these as full-colour stickers regardless of the
  surrounding style. They cannot be tinted.

That second group sat directly beside a restrained serif wordmark in `TopBar`, `SettingsView`
and the tab bar. A multicolour calendar sticker next to `Simple Rituals.` reads as clip art
dropped into an otherwise deliberate interface, and it is the single loudest thing on those
screens.

## Decision

Add `@expo/vector-icons` (15.1.1, installed via `npx expo install` so it tracks SDK 57) and
use the **Feather** set for functional affordances. Every colour emoji is replaced; every
monochrome text glyph stays as it is.

Icons are always tinted from `src/design-tokens/colors.ts` — `Colors.charcoalMuted` for
inert affordances, `Colors.accent` for active ones, `Colors.destructive` for delete. No icon
carries a literal colour.

## Rationale

**Feather is stroke-based and monochrome, which is what makes it compatible.** It is a single
weight of thin, open, geometric strokes with no fills and no colour of its own. Next to
DM Serif Display and a sage/forest palette it behaves like a typeface: it takes the colour it
is given and holds the same visual weight as the caption text beside it. A filled or
multi-tone set (Material's default, most emoji) would not.

**Icons here are affordances, not identity.** This is the same split
[Decision: One Today hero, chosen by us](021-one-today-hero-no-picker.md) settled for
customization — the brand lives in the wordmark, the palette and the type; the icons just
say "this row opens the calendar". A generic set is the *correct* choice for that job,
because a person should recognise the glyph instantly rather than decode a bespoke one.
Drawing a house style for `calendar`, `lock`, `bell`, `mail` and `book` would be seven small
components to maintain and visually QA in service of affordances nobody should be looking at.

**`npx expo install`, not `npm install`.** The version is pinned to what SDK 57 expects
rather than latest.

## Alternatives Considered

- **Hand-draw every icon from Views**, as `TrashIcon` briefly did — rejected, and the
  prototype is deleted by this change. It proved the approach works with no dependency, but
  it scales badly: seven more components, each needing eyes at 18pt to confirm it reads
  correctly, all to avoid a dependency Expo already expects most apps to carry. Control that
  nobody benefits from.
- **Swap emoji for other text glyphs** (`⚙` `☀` `✉`) — rejected. Presentation is
  platform-dependent: some render text-style, some emoji-style, and a variation selector
  flips them. `✉️` is exactly that trap already. Trading one unpredictable glyph for another
  is not a fix.
- **Keep the emoji** — rejected on the anti-slop rule against decoration that undercuts a
  deliberate visual direction. It is also the cheapest visible quality win in the app.
- **Ionicons / MaterialCommunityIcons** — rejected. Both are heavier and more filled;
  Ionicons' iOS variants in particular carry Apple's visual language rather than this app's.

## Outcomes

Nine emoji replaced across `TopBar`, `SettingsView`, `settings/SettingsDaysRow`,
`LockedWindowState` and `components/tabs.ts`. `src/components/TrashIcon.tsx` deleted.
`Colors.destructive` (`#A33A32`) added as a token, replacing a hardcoded literal that had
been sitting in the ritual editor's delete button.

The `✕` / `✓` / `★` / `✦` text glyphs are deliberately untouched — they already behave
correctly and rewriting them would be churn.

**Cost:** `@expo/vector-icons` ships a font file per icon set used. Only Feather is imported,
so only Feather's font is bundled. Worth watching if more sets creep in — importing a second
set should be a deliberate decision, not a convenience.

## Related

- [Project Intent](../intent/project-intent.md)
- [Decision: Design tokens and a single light theme](017-design-tokens-and-single-light-theme.md)
- [Decision: One Today hero, chosen by us](021-one-today-hero-no-picker.md)
- [Decision: Every touchable declares its role, label and state inline](018-explicit-accessibility-on-every-touchable.md)

## Status
- **Created**: 2026-08-06 (Phase: Build)
- **Status**: Accepted
- **Note**: Chosen explicitly by the product owner over a hand-drawn set, after an inventory
  separated colour emoji from the monochrome glyphs that were never a problem.
