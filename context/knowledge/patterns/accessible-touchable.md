# Pattern: Accessible touchable declaration, doubling as the test selector

## Description

Every touchable goes through the shared `Touchable` primitive, and every call site declares its
role, a sentence-shaped label naming the action or the content it acts on, and a state mirroring
selected, checked or disabled. Glyph-only and undersized controls add extra touch area.
When motion is allowed, the primitive owns the shared pressed feedback; when the OS requests
reduced motion, it keeps the semantics and tint but drops the press-scale transform.

Because the test environment maps these onto ARIA, the same string a screen reader announces is
what tests query by accessible name and what the device smoke flow taps.

## When to Use

Every interactive element, without exception.

Prefer an accessible-name query over a text or test-id query in tests: it fails when the element
stops being reachable by assistive technology, which is exactly when you want it to fail.

## Pattern

- `Touchable` owns the shared press feedback (scale + tint when motion is allowed), disabled
  treatment, and focus ring.
- `accessibilityRole` from the real semantic — button / tab / checkbox / switch / radio /
  radiogroup.
- `accessibilityLabel` describing the action or content, never just the glyph.
- `accessibilityState` mirroring the visual state. Pass `{}` when the control has no checked /
  selected / disabled state to report.
- `hitSlop` whenever the visual size is under the 44pt token.
- `feedback="none"` only for special cases like a sheet scrim where scaling and tinting the whole
  target would be visually wrong.
- Sheet-style modals that pair with these controls also honor the same reduced-motion preference by
  switching from slide animation to an instant state change.

Encode identifying data *and* current status into the label so a single query can assert both.
Status surfaces declare `accessibilityLiveRegion="polite"`.

## Example

```typescript
// src/components/CheckView.tsx — a 26pt circle padded out to the 44pt target
    <Touchable
      onPress={onToggle}
      style={[
        styles.check,
        {
          borderColor: checked ? accent : 'rgba(30,30,30,0.22)',
          backgroundColor: checked ? accent : Colors.transparent,
        },
      ]}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      aria-checked={checked}
      hitSlop={{ top: 9, bottom: 9, left: 9, right: 9 }}
    >

// src/components/RitualRow.tsx — the label names the content, not the glyph
      <Touchable
        style={styles.content}
        onPress={onOpenDetail}
        accessibilityRole="button"
        accessibilityLabel={`View details for ${ritual.n}`}
        accessibilityState={{}}
        accessibilityHint="Opens ritual details"
      >

// src/components/PackPreviewSheet.tsx — a scrim still uses the primitive, but opts out of button feedback
        <Touchable
          style={{ flex: 1 }}
          onPress={onClose}
          feedback="none"
          accessibilityRole="button"
          accessibilityLabel="Dismiss pack preview"
          accessibilityState={{}}
        />

// src/components/CalendarGrid.tsx — the day and its status in words, in one label (goodparts-2wl)
            <Touchable
              key={i}
              style={[/* … */]}
              onPress={() => onSelect(d)}
              accessibilityRole="button"
              accessibilityLabel={spokenDayLabel(year, month, d, st)}
              accessibilityState={{ selected: isSel }}
            >

// src/components/CalendarGrid.test.tsx — the same string is the test selector
  it('calls onSelect with the pressed day', () => {
    const onSelect = vi.fn();
    renderGrid(onSelect);
    fireEvent.click(screen.getByRole('button', { name: 'Wednesday 22 July, kept' }));
    expect(onSelect).toHaveBeenCalledWith(22);
  });

  it('exposes kept, missed, today, and future statuses', () => {
    renderGrid();
    expect(screen.getByRole('button', { name: 'Wednesday 22 July, kept' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thursday 23 July, missed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Friday 24 July, today' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Saturday 25 July, not yet' })).toBeInTheDocument();
  });

// src/components/FeatureRow.tsx — a decorative glyph is hidden; a meaningful one reads its meaning
      <Text style={styles.featureIcon} aria-hidden>{icon}</Text>
// src/components/onboarding/DoneScreen.tsx
      <Text style={styles.mark} accessibilityLabel={TIERS[ritual.tier].label}>{TIERS[ritual.tier].mark}</Text>

// src/components/settings/Row.tsx — a switch row is one stop: the switch carries the title
      <Text style={/* … */} aria-hidden={toggle !== undefined || undefined}>{title}</Text>

// src/components/StartupErrorView.tsx — a status surface announces itself
    <View style={styles.root} accessibilityLiveRegion="polite">

// src/design-tokens/spacing.ts — the minimum is a token, not a convention
export const HitTarget = {
  min: 44,
  tabBar: 45,
} as const;
```

## Files Using This Pattern

- `src/components/Touchable.tsx` — the shared `Pressable` wrapper that owns the reduced-motion-
  aware pressed feedback, disabled opacity, and focus ring.
- `src/components/CheckView.tsx` — `checkbox` role with `hitSlop` bringing a 26pt circle up to the
  44pt target.
- `src/components/RitualRow.tsx` — label naming the ritual plus a hint describing the destination.
- `src/components/TabBar.tsx` — `tab` role, `"<label> tab"` name, `selected` state.
- `src/components/TopBar.tsx` — context-dependent label for the leading button, `selected` state on
  each segment, a 44pt minimum height on the segment pills, and the `"Add new ritual"` name the
  smoke flow taps.
- `src/components/PackPreviewSheet.tsx` — the scrim uses `feedback="none"` while the close and
  switch actions keep the shared interaction contract.
- `src/components/DaysSheet.tsx` — 44×44 close and month-navigation buttons on the shipped calendar
  sheet.
- `src/components/CalendarGrid.tsx` — date and status packed into one label.
- `src/components/CalendarGrid.test.tsx` — queries every status and the press handler by that label.
- `src/components/PaywallView.tsx` — 44pt close and restore controls on the shipped paywall header.
- `src/hooks/useReducedMotion.ts` — the OS preference hook the primitive and shipped sheet modals
  consult before animating transforms.
- `src/components/settings/Row.tsx` — `switch` role with `checked` for a hand-drawn toggle;
  `button` role with the row title as its name otherwise.
- `src/components/RitualEditorFields.tsx` — `radiogroup` wrappers with `radio` children for window
  and priority, plus labelled text inputs.
- `src/components/onboarding/PackScreen.tsx` — `radio` role whose label changes with whether a
  personal ritual exists yet.
- `src/components/onboarding/OnboardingFooter.tsx` — `disabled` state on the primary action and a
  `"Step N of M"` label on the progress dots.
- `src/components/StartupErrorView.tsx` — polite live region plus a labelled retry button.
- `src/components/CompletionSyncBanner.tsx` — polite live region plus a retry button.
- `src/components/UpdateBanner.tsx` — 44pt reload and dismiss actions on the OTA offer strip.
- `src/design-tokens/spacing.ts` — `HitTarget.min` makes the 44pt floor a token.
- `maestro/enabled-path-smoke.yaml` — taps by the same accessible names the unit tests query.

## Related

- [Every touchable declares its role, label and state inline](../../decisions/018-explicit-accessibility-on-every-touchable.md)
- [One Pressable-based touchable primitive with shared pressed, disabled and focus feedback](../../decisions/030-one-pressable-touchable-primitive.md)
- [Reduced motion is read from the OS and gates transform-heavy feedback](../../decisions/031-reduced-motion-before-transforms.md)
- [One test runner: Vitest in jsdom over a react-native-web alias, module mocks, and a single device smoke flow](../../decisions/020-vitest-jsdom-testing-strategy.md)
- [Assistive-technology-navigable interface](../../intent/feature-accessible-interface.md)
- [The day's ritual feed](../../intent/feature-daily-ritual-feed.md)
- [Kept days, gaps, and consistency over time](../../intent/feature-day-history-and-consistency.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
