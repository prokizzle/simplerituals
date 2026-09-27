# Pattern: Design-token imports, a bottom StyleSheet block, and the house typographic motifs

## Description

Every component imports the colour, typography and spacing tokens and declares its own StyleSheet
block at the bottom of the file: layout and one-off geometry live locally, colour and type come from
tokens.

Typography is applied either by spreading into a named style (when reused in the file) or inline
with an override (for a one-off). Translucency has two forms, and the repository uses both:
accent and chrome tints are a hex-alpha suffix on the token (`Colors.accent + '14'`), while
neutral text comes from the shared ladder (`Colors.textMuted`, `textSecondary`, `textTertiary`).
Reach for a fresh named colour only when neither of those fits.

Serif headlines end with their terminal punctuation tinted in the accent — the most repeated
typographic gesture in the product.

## When to Use

Every new component. This is the baseline file shape for the whole UI layer; deviating from it is
what makes a component look like it came from somewhere else.

Use the accent-punctuation motif on serif display headlines only — never on body copy, eyebrows or
UI labels.

## Pattern

Import tokens → declare the component → declare `const styles = StyleSheet.create({...})` at the
bottom.

Spread `{ ...Typography.x, ...overrides }` into a named entry when the style is reused or part of
the component's identity; use `style={[Typography.x, { ...overrides }]}` for a single-use tweak.
Never re-declare family or size from scratch when a token covers it.

Build tints as `Colors.accent + 'NN'` — `'10'`–`'16'` for faint fills, `'22'`–`'33'` for borders and
dividers, `'55'`–`'59'` for de-emphasised text — and apply the same suffixes to any threaded
`accent` prop, which defaults to the token.

## Example

```typescript
// src/components/EmptyRitualsState.tsx — the baseline file shape
export function EmptyRitualsState({ segmentLabel, onAdd }: EmptyRitualsStateProps) {
  return (
    <View style={styles.wrap}>
      <Text style={[Typography.title2, styles.title]}>Nothing here yet</Text>
      <Text style={[Typography.subheadline, styles.body]}>
        No rituals for your {segmentLabel.toLowerCase()}. Add one to begin.
      </Text>
      <TouchableOpacity
        style={styles.cta}
        onPress={onAdd}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Add your first ritual"
      >
        <Text style={styles.ctaText}>Add your first ritual</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24 },
  title: { color: Colors.charcoal, marginBottom: 6 },
  body: { color: Colors.textMuted, textAlign: 'center', marginBottom: 20 },
  cta: {
    paddingHorizontal: 22,
    height: 48,
    borderRadius: 999,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

// src/components/onboarding/DoneScreen.tsx — spread form, reused within the file
const styles = StyleSheet.create({
  eyebrow: { ...Typography.sectionEyebrow, color: Colors.textSecondary },
  subheadline: { ...Typography.subheadline, marginTop: 12, color: Colors.textTertiary },
  ritualName: { ...Typography.bodyMedium, fontSize: 14, color: '#1A1A1A' },
  ritualSub: { ...Typography.caption, color: Colors.textSecondary, fontStyle: 'italic' },
});

// src/components/settings/Row.tsx — hex-alpha tints from one token
  rowIcon: { width: 30, height: 30, borderRadius: 8, backgroundColor: Colors.accent + '14', alignItems: 'center', justifyContent: 'center' },
  rowBadge: { backgroundColor: Colors.accent + '14', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },

// src/components/TierSection.tsx — the same idiom on a threaded accent prop
      <View style={[styles.header, { borderBottomColor: accent + '22' }]}>
        {/* … */}
        <View style={styles.countRow}>
          <Text style={[Typography.title2, { color: accent }]}>{done}</Text>
          <Text style={[Typography.denominator, { color: accent + '59' }]}>/{items.length}</Text>
        </View>
      </View>

// The accent-punctuation motif
// src/components/settings/SettingsHeader.tsx
      <Text style={Typography.largeTitle}>
        Quiet settings<Text style={{ color: Colors.accent }}>.</Text>
      </Text>

// src/components/StatsView.tsx
          <Text style={Typography.largeTitle}>What repeats<Text style={{ color: Colors.accent }}>,</Text> reveals</Text>

// src/components/onboarding/PackScreen.tsx
      <Text style={styles.heroText}>What would make tomorrow feel a little better<Text style={{ color: Colors.accent }}>?</Text></Text>

// …and terracotta, only on the focused ritual
// src/components/NextRitualHero.tsx
          <Text style={Typography.largeTitle}>
            {nextRitual.n}
            <Text style={{ color: Colors.terracotta }}>.</Text>
          </Text>
```

## Files Using This Pattern

- `src/design-tokens/colors.ts` — the palette, including `accent`, `terracotta`, `charcoal` and
  `hairline`.
- `src/design-tokens/typography.ts` — every named type style the components spread or compose.
- `src/design-tokens/spacing.ts` — spacing, radius and hit-target scales.
- `src/components/EmptyRitualsState.tsx` — the smallest complete example of the file shape.
- `src/components/TierSection.tsx` — threaded `accent` prop with `'22'` and `'59'` tints.
- `src/components/RitualRow.tsx` — typography tokens applied directly, local geometry only.
- `src/components/NextRitualHero.tsx` — the terracotta variant of the punctuation motif.
- `src/components/settings/Row.tsx` — `'14'` fills on icon and badge chrome.
- `src/components/settings/SectionGroup.tsx` — grouped-surface geometry over token colour.
- `src/components/settings/SettingsHeader.tsx` — eyebrow plus accent-punctuation headline.
- `src/components/onboarding/DoneScreen.tsx` — the spread form used throughout its StyleSheet.
- `src/components/onboarding/WelcomeScreen.tsx` — accent punctuation mid-headline.
- `src/components/onboarding/PackScreen.tsx` — accent question mark on the setup headline.
- `src/components/StatsView.tsx` — accent comma and full stop on two different headlines.
- `src/components/PaywallView.tsx` — accent applied to a word rather than punctuation.
- `src/components/PackRow.tsx` — token colours with local card geometry.
- `src/components/CalendarGrid.tsx` — `Colors.accent + '16'` selection fill and token-derived dots.

## Related

- [Hand-rolled design tokens, one light theme, and hand-drawn controls instead of libraries](../../decisions/017-design-tokens-and-single-light-theme.md)
- [A hard 200-line file cap, one component per file, and growth behind hooks](../../decisions/019-eslint-size-limits-and-extraction.md)
- [The day's ritual feed](../../intent/feature-daily-ritual-feed.md)
- [Morning, afternoon and evening windows](../../intent/feature-time-of-day-windows.md)
- [Guided first-run setup](../../intent/feature-guided-first-run-setup.md)
- [Quiet settings, legal and support](../../intent/feature-quiet-settings-and-support.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
