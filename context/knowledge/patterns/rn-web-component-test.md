# Pattern: Component test through the react-native-web alias

## Description

Presentational components render with the DOM testing library in jsdom — React Native resolves to
react-native-web through the Vitest alias — and are asserted with role and accessible-name queries.

Screens that read the store or native modules are driven by hoisted mock factories with a mutable
state object so each test can vary conditions, a selector-compatible store mock that honours both
call shapes, and heavy children stubbed down to labelled probe buttons.

## When to Use

Every new component. Start from the presentational form; add the hoisted-mock form only when the
component reads the store, purchases, backend or notifications.

Never import the Jest-targeting React Native testing library — it does not run under Vitest.

## Pattern

**Presentational** — `render(<X ... />)` then `screen.getByText` / `getByRole` / `getByLabelText`
with `toBeInTheDocument()`.

**Screen-level** — declare mutable state via `vi.hoisted`, `vi.mock` each dependency including the
screen's own state hook, reset the state in `beforeEach`, and drive with `fireEvent` + `waitFor`.

Replace a Zustand store with a plain function that applies the selector when given one and returns
the whole state otherwise, with `getState` attached.

Stub interactive children as `<button aria-label=...>` invoking the callback under test, and
non-interactive ones as `() => null`.

## Example

```typescript
// src/components/FeatureRow.test.tsx — the canonical presentational pattern
import { render, screen } from '@testing-library/react';

describe('FeatureRow', () => {
  it('renders icon and text', () => {
    render(<FeatureRow icon="●" text="Priority support" />);
    expect(screen.getByText('●')).toBeInTheDocument();
    expect(screen.getByText('Priority support')).toBeInTheDocument();
  });
});

// src/components/PaywallProducts.test.tsx — asserting absence matters too
  it('never renders subscription copy even if a bad package reaches the view', () => {
    render(
      <PaywallProducts
        isReady
        products={[pkg('MONTHLY')]}
        purchasing={false}
        retrying={false}
        onPurchase={vi.fn()}
        onRetry={vi.fn()}
      />
    );
    expect(screen.getByText('Unlock')).toBeInTheDocument();
    expect(screen.getByText('Lifetime')).toBeInTheDocument();
    expect(screen.queryByText('Subscribe')).toBeNull();
    expect(screen.queryByText('Monthly')).toBeNull();
  });

// src/components/TodayTab.test.tsx — mutable hoisted state + selector-compatible store
const mocks = vi.hoisted(() => ({
  updateRitual: vi.fn(),
  deleteRitual: vi.fn(),
  addRitual: vi.fn(),
  toggleRitual: vi.fn(),
  isPro: true,
  timeSegment: 'morning',
  addOpen: false,
  ritual: {
    id: 'r1',
    n: 'Morning stretch',
    sub: '',
    t: '07:30',
    tier: 'should' as const,
    done: false,
  },
}));

vi.mock('../revenuecat/provider', () => ({
  useRevenueCat: () => ({ isPro: mocks.isPro }),
}));

vi.mock('../config/featureFlags', () => ({
  isTabBarEnabled: false,
}));

vi.mock('../store/ritualStore', () => {
  const state = {
    completions: {},
    toggleRitual: mocks.toggleRitual,
    updateRitual: mocks.updateRitual,
    deleteRitual: mocks.deleteRitual,
    addRitual: mocks.addRitual,
  };
  const useRitualStore = (selector?: (value: typeof state) => unknown) =>
    selector ? selector(state) : state;
  useRitualStore.getState = () => state;
  return { useRitualStore };
});

vi.mock('./DaysSheet', () => ({ DaysSheet: () => null }));
vi.mock('./PaywallView', () => ({ PaywallView: () => 'PAYWALL' }));

  it('opens the paywall instead of an editor from a locked window', () => {
    mocks.isPro = false;
    mocks.timeSegment = 'afternoon';
    render(<TodayTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Add new ritual' }));
    expect(screen.getByText('PAYWALL')).toBeInTheDocument();
    expect(screen.queryByText('NEW RITUAL')).toBeNull();
  });

// src/components/FeedScreen.test.tsx — children stubbed to labelled probes
vi.mock('./TodayTab', () => ({
  TodayTab: ({ onOpenSettings }: { onOpenSettings?: () => void }) => (
    <button aria-label="Open settings" onClick={onOpenSettings}>Today screen</button>
  ),
}));
vi.mock('./StatsView', () => ({ StatsView: () => null }));

// vitest.config.ts — the alias that makes all of the above work
export default defineConfig({
  // Render RN components in jsdom by resolving react-native to its web build.
  // Logic tests don't import 'react-native', so this only affects component tests.
  resolve: {
    alias: { 'react-native': 'react-native-web' },
  },
  // RN injects __DEV__ at build; define it for code under test that branches on it.
  define: { __DEV__: false },
  test: { environment: 'jsdom', /* … */ },
});
```

## Files Using This Pattern

- `vitest.config.ts` — the `react-native` → `react-native-web` alias, the jsdom environment, and
  the `__DEV__` define.
- `vitest.setup.ts` — the shared setup the config loads.
- `src/components/FeatureRow.test.tsx` — the reference presentational test.
- `src/components/PaywallProducts.test.tsx` — presentational, including negative assertions.
- `src/components/StartupErrorView.test.tsx` — presentational, retry callback.
- `src/components/settings/Row.test.tsx` — role and state assertions on the hand-drawn toggle.
- `src/components/settings/SectionGroup.test.tsx` — presentational grouping.
- `src/components/LockedWindowState.test.tsx` — presentational gate surface.
- `src/components/TopBar.test.tsx` — accessible-name queries on the segment control.
- `src/components/CalendarGrid.test.tsx` — fake timers plus accessible-name status queries.
- `src/components/DayDetailCard.test.tsx` — presentational day summary.
- `src/components/TodayTab.test.tsx` — the mutable-hoisted-state and selector-compatible store form.
- `src/components/FeedScreen.test.tsx` — labelled probe-button child stubs.
- `src/components/OnboardingView.test.tsx` — hoisted mocks driving the multi-step flow.
- `src/components/onboarding/PackScreen.test.tsx` — radio roles and label variation by state.

## Related

- [One test runner: Vitest in jsdom over a react-native-web alias, module mocks, and a single device smoke flow](../../decisions/020-vitest-jsdom-testing-strategy.md)
- [Every touchable declares its role, label and state inline](../../decisions/018-explicit-accessibility-on-every-touchable.md)
- [Assistive-technology-navigable interface](../../intent/feature-accessible-interface.md)
- [Guided first-run setup](../../intent/feature-guided-first-run-setup.md)
- [The day's ritual feed](../../intent/feature-daily-ritual-feed.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
