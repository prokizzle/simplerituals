# Monetization Window Feature-Gate — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gate the afternoon + evening time-of-day windows behind the existing `Simple Rituals Pro` entitlement; morning stays free forever, and a single one-time unlock opens the full day.

**Architecture:** One pure gate function (`isWindowUnlocked`) is the single source of truth. The `TopBar` segment switcher shows a lock glyph on gated windows for free users; tapping a gated window still switches to it, but `TodayTab` renders a `LockedWindowState` ("taste" + unlock CTA) instead of the ritual feed. The CTA opens the existing `PaywallView` (given contextual copy). Onboarding shows a lock hint. When RevenueCat is unconfigured, the gate opens fully so there is never a dead end.

**Tech Stack:** Expo SDK 56, React Native, TypeScript, Zustand, RevenueCat (`react-native-purchases`), vitest + jsdom.

## Global Constraints

- Entitlement id: `ENTITLEMENT_ID = 'Simple Rituals Pro'` from `src/revenuecat/config.ts`. Never hardcode the string elsewhere.
- RC-configured flag: `isRevenueCatConfigured` (boolean) from `src/revenuecat/config.ts`. Features self-disable when unset — with RC off the gate must open (morning + afternoon + evening all accessible, no paywall affordance).
- Time-of-day type: `TimeOfDay = 'morning' | 'afternoon' | 'evening'` from `src/data/rituals.ts`. Window copy lives in `TIMES: Record<TimeOfDay, TimeConfig>` (fields include `label`, `copy`).
- ESLint `max-lines`: file > 200 lines = **error**; function > 80 = warning; one component per file. Extract, don't grow.
- Tests: vitest + jsdom. Pure-logic tests follow `src/config/featureFlags.test.ts` (`vi.doMock` / `vi.resetModules` / dynamic import). Component tests follow `src/components/FeatureRow.test.tsx` (`render` + `screen` from `@testing-library/react`, RN→RN-web alias in `vitest.config.ts`). Store/RC-heavy components stay `it.todo` (they need store/firebase/RC mocking).
- Verify commands: `npm run typecheck` (tsc --noEmit), `npm test` (vitest run), `npm run lint` (eslint src).
- Immutability everywhere; string-literal unions over enums.

## Resolved decisions (from the parked design doc's open questions)

1. **Author-but-gate (not block-in-AddRitualSheet).** `addRitual` (`src/store/ritualStore.ts:108`) writes to the current `timeSegment`. A free user works from morning, so new rituals land where they can see them. No AddRitualSheet change.
2. **Taste = window identity, and switching to a locked window is allowed.** Tapping a gated segment switches to it (shows its lock state) rather than hard-blocking the tap. `LockedWindowState` shows the window's `label` + `TIMES[window].copy` line + unlock CTA. This makes the paid value legible without plumbing a fake ritual list.
3. **RC-unconfigured ⇒ fully unlocked.** Gate = `window === 'morning' || isPro || !rcConfigured`. Prevents a dead end (locked window + hidden paywall) when RC is off.
4. **Store/price are out of band** (App = Free in ASC; one **non-consumable** IAP on `Simple Rituals Pro`; `EXPO_PUBLIC_RC_IOS_KEY` in EAS). Price ~$3.99–4.99.
5. **Paywall legal copy fixed for a one-time purchase.** The current footer claims "Subscription automatically renews" — invalid for a non-consumable. Default legal copy becomes one-time; headline/subcopy become contextual props.

---

### Task 1: `windowAccess` gate helper (pure)

**Files:**
- Create: `src/config/windowAccess.ts`
- Test: `src/config/windowAccess.test.ts`

**Interfaces:**
- Consumes: `TimeOfDay` from `src/data/rituals.ts`.
- Produces: `isWindowUnlocked(window: TimeOfDay, isPro: boolean, rcConfigured?: boolean): boolean` — `rcConfigured` defaults to `true`.

- [ ] **Step 1: Write the failing test**

```typescript
// src/config/windowAccess.test.ts
import { describe, it, expect } from 'vitest';
import { isWindowUnlocked } from './windowAccess';

describe('isWindowUnlocked', () => {
  it('morning is always unlocked, regardless of pro', () => {
    expect(isWindowUnlocked('morning', false)).toBe(true);
    expect(isWindowUnlocked('morning', true)).toBe(true);
  });

  it('afternoon/evening are locked for free users', () => {
    expect(isWindowUnlocked('afternoon', false)).toBe(false);
    expect(isWindowUnlocked('evening', false)).toBe(false);
  });

  it('afternoon/evening unlock when pro', () => {
    expect(isWindowUnlocked('afternoon', true)).toBe(true);
    expect(isWindowUnlocked('evening', true)).toBe(true);
  });

  it('opens fully when RevenueCat is unconfigured (no dead end)', () => {
    expect(isWindowUnlocked('afternoon', false, false)).toBe(true);
    expect(isWindowUnlocked('evening', false, false)).toBe(true);
  });

  it('defaults rcConfigured to true (afternoon stays locked for free)', () => {
    expect(isWindowUnlocked('afternoon', false)).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/config/windowAccess.test.ts`
Expected: FAIL — cannot find module `./windowAccess`.

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/config/windowAccess.ts
import type { TimeOfDay } from '../data/rituals';

/**
 * Single source of truth for the time-of-day window gate.
 * Morning is always free. Afternoon/evening require Pro.
 * When RevenueCat is unconfigured, everything opens so a free user
 * is never trapped on a locked window with no way to purchase.
 */
export function isWindowUnlocked(
  window: TimeOfDay,
  isPro: boolean,
  rcConfigured = true,
): boolean {
  return window === 'morning' || isPro || !rcConfigured;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/config/windowAccess.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/config/windowAccess.ts src/config/windowAccess.test.ts
git commit -m "feat(monetization): add isWindowUnlocked window gate helper"
```

---

### Task 2: TopBar lock affordance on gated segments

**Files:**
- Modify: `src/components/TopBar.tsx` (props at 7-15; segment map at 36-62)
- Test: `src/components/TopBar.test.tsx` (create)

**Interfaces:**
- Consumes: `isWindowUnlocked` (Task 1); `TimeOfDay`.
- Produces: `TopBarProps` gains `isPro: boolean` and `rcConfigured: boolean`. Existing props unchanged. Tapping any segment still calls `onSegmentChange(seg)` (locked windows show their state in `TodayTab`).

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/TopBar.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TopBar } from './TopBar';

const baseProps = {
  timeSegment: 'morning' as const,
  onSegmentChange: vi.fn(),
  onCalendar: vi.fn(),
  onAdd: vi.fn(),
};

describe('TopBar window locks', () => {
  it('shows a lock on afternoon/evening for a free user', () => {
    render(<TopBar {...baseProps} isPro={false} rcConfigured={true} />);
    expect(screen.getAllByText('🔒')).toHaveLength(2);
  });

  it('shows no locks when pro', () => {
    render(<TopBar {...baseProps} isPro={true} rcConfigured={true} />);
    expect(screen.queryByText('🔒')).toBeNull();
  });

  it('shows no locks when RevenueCat is unconfigured', () => {
    render(<TopBar {...baseProps} isPro={false} rcConfigured={false} />);
    expect(screen.queryByText('🔒')).toBeNull();
  });

  it('still switches segment when a locked window is tapped', () => {
    const onSegmentChange = vi.fn();
    render(
      <TopBar {...baseProps} onSegmentChange={onSegmentChange} isPro={false} rcConfigured={true} />,
    );
    fireEvent.click(screen.getByLabelText('afternoon segment'));
    expect(onSegmentChange).toHaveBeenCalledWith('afternoon');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/TopBar.test.tsx`
Expected: FAIL — `isPro`/`rcConfigured` not accepted; no `🔒` rendered.

- [ ] **Step 3: Write minimal implementation**

Edit the props interface (`src/components/TopBar.tsx:7-15`) to add the two fields:

```tsx
interface TopBarProps {
  timeSegment: TimeOfDay;
  onSegmentChange: (segment: TimeOfDay) => void;
  onCalendar: () => void;
  // When provided (single-page mode), the upper-left button becomes Settings
  // instead of the calendar — the calendar moves into the Settings screen.
  onSettings?: () => void;
  onAdd: () => void;
  isPro: boolean;
  rcConfigured: boolean;
}
```

Add the import near the top (after line 5):

```tsx
import { isWindowUnlocked } from '../config/windowAccess';
```

Update the destructure (line 19) and the segment map (lines 36-62) so a locked segment renders a lock glyph:

```tsx
export function TopBar({ timeSegment, onSegmentChange, onCalendar, onSettings, onAdd, isPro, rcConfigured }: TopBarProps) {
  const showSettings = !!onSettings;
  return (
    <View style={styles.container}>
      {/* Upper-left glass circle: Settings in single-page mode, else Calendar */}
      <TouchableOpacity
        style={styles.glassBtn}
        onPress={showSettings ? onSettings : onCalendar}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={showSettings ? 'Open settings' : 'Open calendar'}
      >
        <Text style={styles.glassIcon}>{showSettings ? '⚙' : '📅'}</Text>
      </TouchableOpacity>

      {/* Time segment picker */}
      <View style={styles.segmentControl}>
        {segments.map((seg) => {
          const active = timeSegment === seg;
          const locked = !isWindowUnlocked(seg, isPro, rcConfigured);
          return (
              <TouchableOpacity
                key={seg}
                style={[styles.segment, active && styles.segmentActive]}
                onPress={() => onSegmentChange(seg)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`${seg} segment`}
                accessibilityState={{ selected: active }}
              >
              <View style={styles.segmentInner}>
                <Text
                  style={[
                    Typography.captionBold,
                    {
                      color: active ? Colors.charcoal : 'rgba(30,30,30,0.5)',
                      textTransform: 'capitalize',
                      letterSpacing: 0.2,
                    },
                  ]}
                >
                  {seg}
                </Text>
                {locked && <Text style={styles.lockGlyph}>🔒</Text>}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Add button — accent circle */}
      <TouchableOpacity
        style={[styles.glassBtn, styles.addBtn]}
        onPress={onAdd}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Add new ritual"
      >
        <Text style={styles.addIcon}>+</Text>
      </TouchableOpacity>
    </View>
  );
}
```

Add two style keys to the `StyleSheet.create` block:

```tsx
  segmentInner: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lockGlyph: { fontSize: 10, opacity: 0.55 },
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/TopBar.test.tsx`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/TopBar.tsx src/components/TopBar.test.tsx
git commit -m "feat(monetization): show lock glyph on gated windows in TopBar"
```

> Note: TodayTab (the only caller) does not yet pass `isPro`/`rcConfigured`, so `npm run typecheck` will error until Task 4. That is expected — Task 4 completes the wiring. Do not "fix" it here by giving the props defaults.

---

### Task 3: LockedWindowState component (taste + unlock CTA)

**Files:**
- Create: `src/components/LockedWindowState.tsx`
- Test: `src/components/LockedWindowState.test.tsx`

**Interfaces:**
- Consumes: nothing from other tasks (pure presentational).
- Produces: `LockedWindowState({ windowLabel, windowCopy, onUnlock }: LockedWindowStateProps)` where `LockedWindowStateProps = { windowLabel: string; windowCopy: string; onUnlock: () => void }`.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/LockedWindowState.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LockedWindowState } from './LockedWindowState';

describe('LockedWindowState', () => {
  it('renders the window label and copy as a taste', () => {
    render(
      <LockedWindowState windowLabel="Evening" windowCopy="Closing the loops." onUnlock={vi.fn()} />,
    );
    expect(screen.getByText('Evening')).toBeInTheDocument();
    expect(screen.getByText('Closing the loops.')).toBeInTheDocument();
  });

  it('fires onUnlock when the CTA is pressed', () => {
    const onUnlock = vi.fn();
    render(
      <LockedWindowState windowLabel="Evening" windowCopy="Closing the loops." onUnlock={onUnlock} />,
    );
    fireEvent.click(screen.getByText('Unlock your full day'));
    expect(onUnlock).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/LockedWindowState.test.tsx`
Expected: FAIL — cannot find module `./LockedWindowState`.

- [ ] **Step 3: Write minimal implementation**

```tsx
// src/components/LockedWindowState.tsx
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Typography } from '../design-tokens/typography';
import { Spacing } from '../design-tokens/spacing';

interface LockedWindowStateProps {
  windowLabel: string;
  windowCopy: string;
  onUnlock: () => void;
}

export function LockedWindowState({ windowLabel, windowCopy, onUnlock }: LockedWindowStateProps) {
  return (
    <View style={styles.card}>
      <Text style={styles.lock}>🔒</Text>
      <Text style={[Typography.title2, { fontSize: 24, marginTop: 12 }]}>{windowLabel}</Text>
      <Text
        style={[
          Typography.subheadline,
          { color: 'rgba(30,30,30,0.6)', fontStyle: 'italic', textAlign: 'center', marginTop: 8 },
        ]}
      >
        {windowCopy}
      </Text>
      <TouchableOpacity
        style={styles.cta}
        onPress={onUnlock}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Unlock your full day"
      >
        <Text style={[Typography.captionBold, { color: Colors.white }]}>Unlock your full day</Text>
      </TouchableOpacity>
      <Text style={[Typography.caption, { color: 'rgba(30,30,30,0.4)', marginTop: 10 }]}>
        One-time — morning stays free.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: Spacing.lg,
  },
  lock: { fontSize: 34, opacity: 0.5 },
  cta: {
    marginTop: 24,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 999,
    backgroundColor: Colors.accent,
  },
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/LockedWindowState.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/LockedWindowState.tsx src/components/LockedWindowState.test.tsx
git commit -m "feat(monetization): add LockedWindowState taste + unlock CTA"
```

---

### Task 4: Wire TodayTab — render locked state + host paywall modal

**Files:**
- Modify: `src/components/TodayTab.tsx` (imports 1-16; body render 45-111)
- Test: `src/components/TodayTab.test.tsx` (create — `it.todo` stubs per convention)

**Interfaces:**
- Consumes: `isWindowUnlocked` (Task 1), `LockedWindowState` (Task 3), `PaywallView` (`src/components/PaywallView.tsx`, gains optional copy props in Task 6 — this task uses only `onDismiss`), `useRevenueCat` (`src/revenuecat/provider.tsx`, gives `isPro`), `isRevenueCatConfigured` (`src/revenuecat/config.ts`), `TIMES` (`src/data/rituals.ts`).
- Produces: TopBar now receives `isPro` + `rcConfigured`; a `Modal`-hosted `PaywallView` opens from the locked state.

- [ ] **Step 1: Write the test stubs (documented, `it.todo`)**

```tsx
// src/components/TodayTab.test.tsx
import { describe, it } from 'vitest';

// TodayTab is store/RC/hook-heavy; full render needs store + RevenueCat mocking
// (see AGENTS.md testing notes). These document the intended behavior; the pure
// gate logic is covered in src/config/windowAccess.test.ts and the presentational
// pieces in TopBar.test.tsx / LockedWindowState.test.tsx.
describe('TodayTab window gate', () => {
  it.todo('free user on afternoon sees LockedWindowState, not the feed');
  it.todo('free user on morning sees the normal feed');
  it.todo('pro user sees the feed on all three windows');
  it.todo('RC unconfigured shows the feed on all three windows');
  it.todo('tapping unlock opens the paywall modal');
});
```

- [ ] **Step 2: Run stubs to confirm they are collected as todo**

Run: `npx vitest run src/components/TodayTab.test.tsx`
Expected: PASS with 5 todo (skipped) tests reported.

- [ ] **Step 3: Implement the wiring**

Replace the import block (`src/components/TodayTab.tsx:1-16`) — add `Modal`, RevenueCat, config, the two new components:

```tsx
import React, { useState } from 'react';
import { View, ScrollView, Modal, StyleSheet } from 'react-native';
import { Colors } from '../design-tokens/colors';
import { Spacing, Radius } from '../design-tokens/spacing';
import { TopBar } from './TopBar';
import { NextRitualHero } from './NextRitualHero';
import { SundialHero } from './SundialHero';
import { RingHero } from './RingHero';
import { DaysSheet } from './DaysSheet';
import { AddRitualSheet } from './AddRitualSheet';
import { TierSection } from './TierSection';
import { EmptyRitualsState } from './EmptyRitualsState';
import { LockedWindowState } from './LockedWindowState';
import { PaywallView } from './PaywallView';
import { TIER_ORDER, TIMES } from '../data/rituals';
import { useRitualStore } from '../store/ritualStore';
import { useTodayFeed } from '../hooks/useTodayFeed';
import { useRevenueCat } from '../revenuecat/provider';
import { isRevenueCatConfigured } from '../revenuecat/config';
import { isWindowUnlocked } from '../config/windowAccess';
import { isTabBarEnabled } from '../config/featureFlags';
```

Inside the component, after the `useTodayFeed()` destructure (currently ends line 40) and the `toggleRitual` line (42), add the gate + local paywall state:

```tsx
  const { toggleRitual } = useRitualStore();
  const { isPro } = useRevenueCat();
  const [paywallOpen, setPaywallOpen] = useState(false);
  const unlocked = isWindowUnlocked(timeSegment, isPro, isRevenueCatConfigured);
  const hasAny = TIER_ORDER.some((t) => grouped[t]?.length);
```

Pass the gate props to TopBar (was 53-59):

```tsx
        <TopBar
          timeSegment={timeSegment}
          onSegmentChange={setTimeSegment}
          onCalendar={() => setDaysOpen(true)}
          onSettings={onOpenSettings}
          onAdd={() => setAddOpen(true)}
          isPro={isPro}
          rcConfigured={isRevenueCatConfigured}
        />
```

Wrap the hero + list surface so the locked window renders the taste instead (replace the hero `View` at 61-75 and list `View` at 77-98 with a single conditional). The new body between `</TopBar>` and `</ScrollView>`:

```tsx
        {!unlocked ? (
          <LockedWindowState
            windowLabel={TIMES[timeSegment].label}
            windowCopy={TIMES[timeSegment].copy}
            onUnlock={() => setPaywallOpen(true)}
          />
        ) : (
          <>
            <View style={styles.heroWrapper}>
              {heroVariant === 'ring' && <RingHero time={time} done={doneCount} total={totalCount} />}
              {heroVariant === 'sundial' && <SundialHero time={time} done={doneCount} total={totalCount} />}
              {(heroVariant === 'nextup' || !heroVariant) && (
                <NextRitualHero
                  time={time}
                  done={doneCount}
                  total={totalCount}
                  nextRitual={next}
                  afterNext={afterNext}
                  onBegin={handleBegin}
                  onSkip={handleSkip}
                />
              )}
            </View>

            <View style={styles.listSurface}>
              <View style={styles.listSurfaceHairline} />
              {hasAny ? (
                TIER_ORDER.map((tierKey) => {
                  const items = grouped[tierKey];
                  if (!items?.length) return null;
                  return (
                    <TierSection
                      key={tierKey}
                      tier={tierKey}
                      items={items}
                      onToggle={toggleRitual}
                      onOpenDetail={() => {}}
                    />
                  );
                })
              ) : (
                <EmptyRitualsState segmentLabel={TIMES[timeSegment].label} onAdd={() => setAddOpen(true)} />
              )}
              {/* Clears the floating tab bar; collapses when there's no bar. */}
              <View style={isTabBarEnabled ? styles.bottomClearance : styles.bottomClearanceFlat} />
            </View>
          </>
        )}
```

After the existing `<AddRitualSheet ... />` (currently ends line 109), add the paywall modal before the closing `</View>`:

```tsx
      <Modal
        visible={paywallOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setPaywallOpen(false)}
      >
        <PaywallView
          headline="Unlock your full day"
          subcopy="Morning is always free. Open the afternoon and evening windows with a one-time purchase."
          onDismiss={() => setPaywallOpen(false)}
        />
      </Modal>
```

> If TodayTab crosses 200 lines after this edit (`npm run lint` reports `max-lines`), extract the unlocked-body `<>...</>` into a sibling presentational component `src/components/TodayFeedBody.tsx` (props: `heroVariant, time, doneCount, totalCount, next, afterNext, handleBegin, handleSkip, grouped, hasAny, toggleRitual, timeSegment, setAddOpen`) and render `<TodayFeedBody ... />` in the `unlocked` branch. Keep the extraction commit separate.

- [ ] **Step 4: Verify typecheck, lint, and the full suite**

Run: `npm run typecheck && npm run lint && npm test`
Expected: typecheck clean (Task 2's dangling props are now satisfied), lint clean, all tests pass with TodayTab todos skipped.

- [ ] **Step 5: Commit**

```bash
git add src/components/TodayTab.tsx src/components/TodayTab.test.tsx
git commit -m "feat(monetization): gate afternoon/evening windows in TodayTab with paywall"
```

---

### Task 5: Onboarding lock hint on gated windows

**Files:**
- Modify: `src/components/onboarding/types.ts` (`TimesScreenProps`)
- Modify: `src/components/onboarding/TimesScreen.tsx` (map at 16-34)
- Modify: `src/components/onboarding/OnboardingView.tsx` (renders `<TimesScreen />`)
- Test: `src/components/onboarding/TimesScreen.test.tsx` (create)

**Interfaces:**
- Consumes: `isWindowUnlocked` (Task 1), `useRevenueCat` (`isPro`), `isRevenueCatConfigured`.
- Produces: `TimesScreenProps` gains `isPro: boolean` and `rcConfigured: boolean`. Toggling stays a notification-preference concern (unchanged); the hint is informational only.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/onboarding/TimesScreen.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TimesScreen } from './TimesScreen';

const base = {
  enabledWindows: new Set<'morning' | 'afternoon' | 'evening'>(['morning']),
  onToggle: vi.fn(),
};

describe('TimesScreen lock hint', () => {
  it('hints afternoon/evening are unlockable for a free user', () => {
    render(<TimesScreen {...base} isPro={false} rcConfigured={true} />);
    expect(screen.getAllByText('🔒 Unlock with Pro')).toHaveLength(2);
  });

  it('shows no hint when pro', () => {
    render(<TimesScreen {...base} isPro={true} rcConfigured={true} />);
    expect(screen.queryByText('🔒 Unlock with Pro')).toBeNull();
  });

  it('shows no hint when RevenueCat is unconfigured', () => {
    render(<TimesScreen {...base} isPro={false} rcConfigured={false} />);
    expect(screen.queryByText('🔒 Unlock with Pro')).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/onboarding/TimesScreen.test.tsx`
Expected: FAIL — `isPro`/`rcConfigured` not accepted; no hint rendered.

- [ ] **Step 3: Implement**

In `src/components/onboarding/types.ts`, extend `TimesScreenProps` (add the two fields to the existing interface):

```typescript
export interface TimesScreenProps {
  enabledWindows: Set<TimeOfDay>;
  onToggle: (id: TimeOfDay) => void;
  isPro: boolean;
  rcConfigured: boolean;
}
```

In `src/components/onboarding/TimesScreen.tsx`, add the import (after line 5):

```tsx
import { isWindowUnlocked } from '../../config/windowAccess';
```

Update the signature (line 9) and, inside the map (16-34), compute `locked` and render the hint after the `w.copy` line (after line 27):

```tsx
export function TimesScreen({ enabledWindows, onToggle, isPro, rcConfigured }: TimesScreenProps) {
```

```tsx
              <View style={{ flex: 1 }}>
                <Text style={[Typography.title2, { fontSize: 22 }]}>{w.label}</Text>
                <Text style={[Typography.caption, { color: 'rgba(30,30,30,0.5)', marginTop: 3 }]}>{w.hrs}</Text>
                <Text style={[Typography.caption, { color: 'rgba(30,30,30,0.55)', fontStyle: 'italic', marginTop: 4 }]}>{w.copy}</Text>
                {!isWindowUnlocked(w.id, isPro, rcConfigured) && (
                  <Text style={[Typography.caption, { color: Colors.accent, marginTop: 4 }]}>🔒 Unlock with Pro</Text>
                )}
              </View>
```

In `src/components/onboarding/OnboardingView.tsx`, source `isPro`/`rcConfigured` and pass them to `<TimesScreen />`. Add near the other hooks:

```tsx
import { useRevenueCat } from '../../revenuecat/provider';
import { isRevenueCatConfigured } from '../../revenuecat/config';
```

```tsx
  const { isPro } = useRevenueCat();
```

And on the existing `<TimesScreen ... />` render, add:

```tsx
          isPro={isPro}
          rcConfigured={isRevenueCatConfigured}
```

- [ ] **Step 4: Verify**

Run: `npx vitest run src/components/onboarding/TimesScreen.test.tsx && npm run typecheck`
Expected: 3 tests PASS; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add src/components/onboarding/types.ts src/components/onboarding/TimesScreen.tsx src/components/onboarding/OnboardingView.tsx src/components/onboarding/TimesScreen.test.tsx
git commit -m "feat(monetization): show Pro unlock hint on gated windows in onboarding"
```

---

### Task 6: PaywallView contextual copy + one-time legal text

**Files:**
- Modify: `src/components/PaywallView.tsx` (props 14-16; body copy 78-83; legal 100-102)
- Test: `src/components/PaywallView.test.tsx` (create)

**Interfaces:**
- Consumes: nothing new.
- Produces: `PaywallViewProps` gains optional `headline?: string`, `subcopy?: string`, `legal?: string`. Defaults preserve existing behavior for the pack-unlock callers (PacksView, SettingsView) except the legal footer, which changes to one-time wording for the non-consumable product.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/PaywallView.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

// Mock the RevenueCat provider + config so PaywallView renders headless.
vi.mock('../revenuecat/provider', () => ({
  useRevenueCat: () => ({
    offerings: [],
    purchasePackage: vi.fn(),
    restorePurchases: vi.fn(),
    reloadOfferings: vi.fn(),
    isReady: true,
  }),
}));
vi.mock('../revenuecat/config', () => ({ ENTITLEMENT_ID: 'Simple Rituals Pro' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import { PaywallView } from './PaywallView';

describe('PaywallView contextual copy', () => {
  it('renders a custom headline and subcopy when provided', () => {
    render(<PaywallView onDismiss={vi.fn()} headline="Unlock your full day" subcopy="Open afternoon and evening." />);
    expect(screen.getByText('Unlock your full day')).toBeInTheDocument();
    expect(screen.getByText('Open afternoon and evening.')).toBeInTheDocument();
  });

  it('does not claim auto-renewing subscription in the default legal copy', () => {
    render(<PaywallView onDismiss={vi.fn()} />);
    expect(screen.queryByText(/automatically renews/i)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/PaywallView.test.tsx`
Expected: FAIL — props not accepted and/or default legal text still says "automatically renews".

- [ ] **Step 3: Implement**

Update props (14-16):

```tsx
interface PaywallViewProps {
  onDismiss: () => void;
  headline?: string;
  subcopy?: string;
  legal?: string;
}

const DEFAULT_LEGAL =
  'A one-time purchase, charged to your Apple ID. Yours to keep — no subscription, no renewal. Restore anytime on a new device.';
```

Update the signature (18) and destructure with defaults:

```tsx
export function PaywallView({ onDismiss, headline, subcopy, legal }: PaywallViewProps) {
```

Replace the title + subheadline block (78-83) so a custom headline overrides the default, else fall back to the branded title:

```tsx
        {headline ? (
          <Text style={Typography.largeTitle}>{headline}</Text>
        ) : (
          <Text style={Typography.largeTitle}>
            Simple Rituals<Text style={{ color: Colors.accent }}> Pro</Text>
          </Text>
        )}
        <Text style={[Typography.subheadline, { marginTop: 8, color: 'rgba(30,30,30,0.6)', fontStyle: 'normal' }]}>
          {subcopy ?? 'Every ritual pack, including the ones still to come.'}
        </Text>
```

Replace the legal footer (100-102) to use the prop with the one-time default:

```tsx
        <Text style={[Typography.caption, { marginTop: 24, textAlign: 'center', color: 'rgba(30,30,30,0.35)', lineHeight: 18 }]}>
          {legal ?? DEFAULT_LEGAL}
        </Text>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/PaywallView.test.tsx && npm run typecheck`
Expected: 2 tests PASS; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add src/components/PaywallView.tsx src/components/PaywallView.test.tsx
git commit -m "feat(monetization): contextual paywall copy + one-time legal text"
```

---

### Task 7: Relabel the SettingsView premium card to one-time full-day

**Files:**
- Modify: `src/components/SettingsView.tsx` (premium card 87-100)
- Test: none new — card is inside the RC/store-heavy SettingsView (`it.todo` per convention); covered manually + by device QA.

**Interfaces:**
- Consumes: `PaywallView` (Task 6 props). No signature changes.
- Produces: nothing consumed downstream.

- [ ] **Step 1: Update the premium card copy (87-100)**

Replace the card's text nodes so it advertises the one-time full-day unlock. Keep the `{!isPro && (` gate and `setPaywallVisible(true)` handler:

```tsx
{!isPro && (
  <View style={styles.premiumCard}>
    <Text style={[Typography.captionBold, { color: '#e8a55c', letterSpacing: 2, marginBottom: 8 }]}>✦ FULL DAY</Text>
    <Text style={[Typography.title, { color: '#fff', fontSize: 24 }]}>
      Unlock your full day<Text style={{ color: '#e8a55c' }}>.</Text>
    </Text>
    <Text style={[Typography.caption, { color: 'rgba(255,255,255,0.65)', marginTop: 8, fontStyle: 'italic' }]}>
      Morning is always free. Open the afternoon and evening windows — one-time, yours to keep.
    </Text>
    <TouchableOpacity style={styles.premiumBtn} activeOpacity={0.85} onPress={() => setPaywallVisible(true)}>
      <Text style={[Typography.captionBold, { color: '#1f3320' }]}>Unlock — one-time</Text>
    </TouchableOpacity>
  </View>
)}
```

- [ ] **Step 2: Pass the window headline into the Settings paywall modal**

At the Settings paywall `<Modal>` (around 168-170), give `PaywallView` the matching copy:

```tsx
<Modal visible={paywallVisible} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setPaywallVisible(false)}>
  <PaywallView
    headline="Unlock your full day"
    subcopy="Morning is always free. Open the afternoon and evening windows with a one-time purchase."
    onDismiss={() => setPaywallVisible(false)}
  />
</Modal>
```

- [ ] **Step 3: Verify typecheck + full suite**

Run: `npm run typecheck && npm run lint && npm test`
Expected: all clean; full vitest suite green (todos skipped).

- [ ] **Step 4: Commit**

```bash
git add src/components/SettingsView.tsx
git commit -m "feat(monetization): relabel settings premium card to one-time full-day unlock"
```

---

## Out-of-band prerequisites (not code — do before shipping the gate)

- App Store Connect: set the app to **Free**.
- Create one **non-consumable** IAP (~$3.99–4.99), attach it to the existing **`Simple Rituals Pro`** entitlement as the single package in the current RevenueCat offering. (Existing pack-unlock and this window-unlock now share one product/entitlement.)
- Set `EXPO_PUBLIC_RC_IOS_KEY` in EAS env. With it unset, `isRevenueCatConfigured` is false → the gate opens fully and all paywall affordances hide (verified by Task 1 + Task 2 + Task 5 tests).
- Native dev build + device QA: buy → all three windows open; delete + reinstall → Restore re-grants; RC-key-removed build → morning/afternoon/evening all usable, no lock glyphs, no paywall.

## Self-review

- **Spec coverage:** windowAccess helper (T1) ✓; TopBar lock (T2) ✓; feed shows unlock prompt not rituals for locked window (T3+T4) ✓; default lands on morning (store default `'morning'` unchanged) ✓; onboarding lock hint / don't-enable-as-free (T5, hint-only; access still gated) ✓; PaywallView "unlock your full day" + Restore (T6, existing Restore retained) ✓; SettingsView relabel hidden when `isPro` (T7) ✓; AddRitualSheet author-but-gate (Resolved #1, no change needed) ✓; RC-unconfigured graceful (Resolved #3, tested) ✓.
- **Placeholder scan:** none — every code step shows full code; every run step shows expected output.
- **Type consistency:** `isWindowUnlocked(window, isPro, rcConfigured?)` used identically in T2/T4/T5. `PaywallViewProps` optional `headline/subcopy/legal` used in T4 and T7. `TimesScreenProps` `isPro/rcConfigured` used in T5. `LockedWindowStateProps` `{windowLabel, windowCopy, onUnlock}` produced in T3, consumed in T4.
