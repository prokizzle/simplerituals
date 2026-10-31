# Decision: A one-useState navigation shell over five explicit startup states

## Context
The app has at most four top-level screens (Today, Stats, Packs, You) plus modal
sheets, no deep links and no back stack.

Launch, though, has to resolve two independent async questions before it knows what to
show — has setup already been completed, and did the initial load succeed. Getting the
order wrong flashes setup at returning users or shows a blank screen on a network
failure. `SPEC.md` I.startup states the required shape: "`App.tsx` → loading |
onboarding | feed | recoverable error", and V19: "startup auth/read failure → error
screen + retry; retry success → normal onboarding/feed without restart."

Hiding the tab bar for the first release also orphans the settings screen and the
calendar, which were reachable only from it.

## Decision
**One `useState`, no navigation library.** `FeedScreen` holds
`useState<TabId>('today')` and conditionally renders `TodayTab`, `StatsView`,
`PacksView` and `SettingsView`. There is no route table and no stack. Sheets are
platform `Modal`s owned by whichever screen opens them (`DaysSheet`, `AddRitualSheet`,
the paywall, `SignInSheet`, `GoogleReauthenticationSheet`). The tab list lives in a
pure React-free module, `src/components/tabs.ts`, so its flag filtering is
unit-testable: "Pure (no react-native imports) so the filtering is unit-testable
without rendering, and so TabId has a single home shared by TabBar + FeedScreen."

**Five explicit startup states in a fixed priority order.** `App.tsx`:

```tsx
{startupError ? (
  <StartupErrorView onRetry={() => { void initialize(); }} />
) : showOnboarding === null ? (
  <View style={styles.loading} />
) : showOnboarding ? (
  <OnboardingView onComplete={() => setShowOnboarding(false)} />
) : isLoading ? (
  <View style={styles.loading} />
) : (
  <FeedScreen />
)}
```

`showOnboarding` is `useState<boolean | null>(null)` — commented "null = flag not yet
read; avoids flashing onboarding to returning users." The loading fill is
`backgroundColor: '#EFEAE2'`, the same colour as the splash `backgroundColor` in
`app.json`. `StartupErrorView` renders "Couldn't load your rituals … Your saved rituals
are still safe." with a "Try again" button and `accessibilityLiveRegion="polite"`, and
its retry re-runs `initialize()` in place.

**Single-page mode passes callbacks, not a mode enum.** With `isTabBarEnabled` false,
`FeedScreen` passes `onOpenSettings` to `TodayTab` and `onBack` to `SettingsView`:

```tsx
<TodayTab onOpenSettings={isTabBarEnabled ? undefined : () => setActiveTab('you')} />
...
<SettingsView onBack={isTabBarEnabled ? undefined : goToday} />
```

`TopBar` then renders `⚙` instead of `📅` with label "Open settings";
`SettingsHeader` renders a back chevron labelled "Back to today"; `SettingsDaysRow`
mounts the calendar inside Settings ("the calendar lives here because the Today header
shows the settings gear instead"); and `TodayTab` collapses its bottom clearance from
`140` to `40`.

**Hardware back is hand-wired.** `useAndroidBackToToday(activeTab === 'today',
goToday)` registers a `BackHandler` listener: "There is no navigation stack (FeedScreen
switches screens via useState), so without this the hardware back button exits the app
from Settings instead of returning to Today."

## Rationale
Four sibling screens with no deep-linking do not justify a navigation dependency, its
native linking configuration, or its bundle cost. The shell is testable by rendering it
with the children mocked — `FeedScreen.test.tsx` stubs `TodayTab` and `SettingsView`
down to labelled buttons and asserts "opens Settings and returns to Today".

Making every startup state a named branch means none can be reached by accident, and
the ordering encodes the two real hazards: never claim setup is needed before the flag
has been read (hence the `null` third state), and never show a broken feed when
initialisation failed (hence `startupError` first).

A flag that flips both the navigation chrome and the affordances depending on it lets
an unfinished surface be hidden without dead-ending what remains — the calendar and
settings both stay reachable with the tab bar off, which is the configuration
`app.json` ships (`features.tabBar: false`).

## Alternatives Considered
- **React Navigation or a file-router** — rejected as heavy for four flat screens with no
  stack semantics; the acknowledged cost is that Android hardware back had to be
  hand-wired in `useAndroidBackToToday`.
- **A state machine for the four-way tab switch** — rejected: over-modelling a single
  `TabId`.
- **A boolean `isReady` gate** — rejected: it collapses "flag unknown" and "data loading"
  into one state, reintroducing the setup flash the `null` case exists to prevent.
- **A spinner instead of the cream fill** — rejected: the fill matches the splash
  background so the handoff is seamless.
- **An error boundary** — rejected: the failure is an awaited async result stored as
  `state.error`, not a render throw, and it needs a retry affordance rather than a
  crash screen.
- **Shipping a two-tab bar** — rejected: more chrome than navigation, once Stats and
  Packs are flagged off.

## Outcomes
- 2026-10-31 (goodparts-rp3): the hand-wired back story had two gaps. Onboarding had no
  `BackHandler`, so Android Back left the app mid-setup; it now mirrors the on-screen Back
  through a generic `useAndroidBack(intercept, onBack)` (which `useAndroidBackToToday` now
  delegates to). And single-page Settings was a state switch with no iOS dismiss gesture;
  it is now a page sheet over Today (`SettingsSheet`: `Modal`, `pageSheet`,
  `allowSwipeDismissal`, `onRequestClose` → back to Today), consistent with "sheets are
  platform `Modal`s" above. Tab mode keeps Settings as a sibling screen. Still no navigation
  library: the sheet costs one component, no dependency.
- 2026-10-31 (goodparts-rp3): `android.predictiveBackGestureEnabled` stays `false`. The flag
  only writes `android:enableOnBackInvokedCallback`. RN 0.86.3's `ReactActivity` already
  routes Back through an always-enabled `OnBackPressedCallback` and `ReactModalHostView`
  registers its own on the dialog, so `BackHandler` and `Modal.onRequestClose` work with the
  flag either way. What it cannot deliver is a preview: nothing in a state-switched shell
  reports back progress, and RN's always-on callback suppresses the system back-to-home
  animation. No visible gain, and `app.json` is a fingerprint input, so the flip would force
  a store build for nothing. Revisit at the next native build once React Native exposes
  back progress to JS; the behavioural precondition (every modal and onboarding handle
  Back) is met.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Recoverable startup and honest save failures](../intent/feature-trustworthy-sync-and-startup.md)
- [Feature: The day's ritual feed](../intent/feature-daily-ritual-feed.md)
- [Feature: Quiet settings, legal and support](../intent/feature-quiet-settings-and-support.md)
- [Decision: Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release](014-env-and-build-config-self-disable.md)
- [Decision: Hand-rolled design tokens, one light theme, and hand-drawn controls instead of libraries](017-design-tokens-and-single-light-theme.md)
- [Decision: Optimistic store state with merge-aware rollback, and derived reads through memoized selectors](004-optimistic-store-state-and-derived-reads.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
