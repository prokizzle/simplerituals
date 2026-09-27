# Pattern: Accessible touchable declaration, doubling as the test selector

## Description

Every touchable declares its role, a sentence-shaped label naming the action or the content it acts
on, and a state mirroring selected, checked or disabled. Glyph-only and undersized controls add
extra touch area.

Because the test environment maps these onto ARIA, the same string a screen reader announces is
what tests query by accessible name and what the device smoke flow taps.

## When to Use

Every interactive element, without exception.

Prefer an accessible-name query over a text or test-id query in tests: it fails when the element
stops being reachable by assistive technology, which is exactly when you want it to fail.

## Pattern

- `accessibilityRole` from the real semantic — button / tab / checkbox / switch / radio /
  radiogroup.
- `accessibilityLabel` describing the action or content, never just the glyph.
- `accessibilityState` mirroring the visual state.
- `activeOpacity` for press feedback.
- `hitSlop` whenever the visual size is under the 44pt token.

Encode identifying data *and* current status into the label so a single query can assert both.
Status surfaces declare `accessibilityLiveRegion="polite"`.

## Example

```typescript
// src/components/CheckView.tsx — a 26pt circle padded out to the 44pt target
    <TouchableOpacity
      onPress={onToggle}
      activeOpacity={0.6}
      style={[
        styles.check,
        {
          borderColor: checked ? accent : 'rgba(30,30,30,0.22)',
          backgroundColor: checked ? accent : Colors.transparent,
        },
      ]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      hitSlop={{ top: 9, bottom: 9, left: 9, right: 9 }}
    >

// src/components/RitualRow.tsx — the label names the content, not the glyph
      <TouchableOpacity
        style={styles.content}
        onPress={onOpenDetail}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`View details for ${ritual.n}`}
        accessibilityHint="Opens ritual details"
      >

// src/components/CalendarGrid.tsx — identifying data + status in one label
            <TouchableOpacity
              key={i}
              style={[/* … */]}
              onPress={() => onSelect(d)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}: ${st}`}
              accessibilityState={{ selected: isSel }}
            >

// src/components/CalendarGrid.test.tsx — the same string is the test selector
  it('calls onSelect with the pressed day', () => {
    const onSelect = vi.fn();
    renderGrid(onSelect);
    fireEvent.click(screen.getByRole('button', { name: '2026-07-22: kept' }));
    expect(onSelect).toHaveBeenCalledWith(22);
  });

  it('exposes kept, missed, today, and future statuses', () => {
    renderGrid();
    expect(screen.getByRole('button', { name: /22: kept/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /23: missed/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /24: today/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /25: future/ })).toBeInTheDocument();
  });

// src/components/StartupErrorView.tsx — a status surface announces itself
    <View style={styles.root} accessibilityLiveRegion="polite">

// src/design-tokens/spacing.ts — the minimum is a token, not a convention
export const HitTarget = {
  min: 44,
  tabBar: 45,
} as const;
```

## Files Using This Pattern

- `src/components/CheckView.tsx` — `checkbox` role with `hitSlop` bringing a 26pt circle up to the
  44pt target.
- `src/components/RitualRow.tsx` — label naming the ritual plus a hint describing the destination.
- `src/components/TabBar.tsx` — `tab` role, `"<label> tab"` name, `selected` state.
- `src/components/TopBar.tsx` — context-dependent label for the leading button, `selected` state on
  each segment, a 44pt minimum height on the segment pills, and the `"Add new ritual"` name the
  smoke flow taps.
- `src/components/DaysSheet.tsx` — 44×44 close and month-navigation buttons on the shipped calendar
  sheet.
- `src/components/CalendarGrid.tsx` — date and status packed into one label.
- `src/components/CalendarGrid.test.tsx` — queries every status and the press handler by that label.
- `src/components/PaywallView.tsx` — 44pt close and restore controls on the shipped paywall header.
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
- [One test runner: Vitest in jsdom over a react-native-web alias, module mocks, and a single device smoke flow](../../decisions/020-vitest-jsdom-testing-strategy.md)
- [Assistive-technology-navigable interface](../../intent/feature-accessible-interface.md)
- [The day's ritual feed](../../intent/feature-daily-ritual-feed.md)
- [Kept days, gaps, and consistency over time](../../intent/feature-day-history-and-consistency.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
