# Anti-pattern: Inline neutral text rgba bypasses the contrast floor

## The Anti-pattern
Writing de-emphasized text as an inline `rgba(30,30,30,...)` literal inside a component instead of
using the shared neutral text tokens.

## Why It Looks Reasonable
The app has many tiny copy treatments — eyebrows, captions, helper notes, chevrons, and sheet
close glyphs — and alpha-blending one neutral ink feels like the quickest way to make each one
"a little quieter" without minting another token.

## What Actually Breaks
That shortcut is what SIM-199 found. Three shared alpha tokens already missed WCAG AA at the sizes
the app rendered them, and component-level literals in `SettingsView`, `PacksView`, `DaysSheet`
and many other files quietly reintroduced the same failure outside the token file. Because the
contrast depended on whatever cream or white surface sat underneath, the same literal could look
acceptable on one card and fail on another.

## Do This Instead
Use `Colors.textMuted`, `Colors.textSecondary`, or `Colors.textTertiary` for neutral copy, and
reserve inline alpha suffixes for non-text chrome such as accent fills or borders.

```typescript
// src/components/DayDetailCard.tsx
<Text style={[Typography.sectionEyebrow, { color: Colors.textMuted }]}>
  {weekdayLabel}
</Text>
<Text style={[Typography.subheadline, { marginTop: 6, color: Colors.textSecondary }]}>
  {detail.s}
</Text>
```

## How It Is Enforced
`src/design-tokens/colors.test.ts` now does two things:
- calculates contrast for the neutral text ladder against the app's shipped text surfaces, and
- scans `src/components/` for inline neutral `rgba(30,30,30,...)` text-color literals so the old
  pattern fails CI immediately.

## Related
- [Decision: Hand-rolled design tokens, one light theme, and hand-drawn controls instead of libraries](../../decisions/017-design-tokens-and-single-light-theme.md)
- [Feature: Assistive-technology-navigable interface](../../intent/feature-accessible-interface.md)
- [Pattern: Design-token imports, a bottom StyleSheet block, and the house typographic motifs](../patterns/design-token-styling.md)

## Status
- **Created**: 2026-09-27 (Phase: Learn)
- **Status**: Active
- **Note**: Added after SIM-199 found both token-level and component-level neutral alpha text colors
  falling below the WCAG floor on shipped Simple Rituals surfaces.
