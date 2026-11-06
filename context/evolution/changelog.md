# Changelog

## 2026-11-06 — Screen readers hear words, not ISO dates and glyphs (goodparts-2wl)

- Calendar days read "Tuesday 28 October, kept" instead of "2026-10-28: unknown". Each status
  takes the calendar legend's word (kept, missed, today, no record), and a day still ahead reads
  "not yet", as on the day card (`DAY_STATUS_WORDS`, `spokenDayLabel` in `dateUtils.ts`).
- The paywall's ● and the ✓ on "This is your current set" are hidden from accessibility.
  Onboarding's tier marks (● ◐ ○ ×) read as their tier names (Must, Should, Could, Won't),
  since they carry meaning.
- A settings switch row is one screen-reader stop. The visible title is hidden, and the switch,
  already named after it, says "<title>, switch, on|off".
- No "locked" or "needs full day" copy is added: under the shipped `FREE_FOR_ALL` policy
  (decision 036), no window or reminder can be locked.
- Decision 018's label table and Outcomes, the accessible-touchable pattern and the
  accessible-interface intent describe the new labels.
- Source only; the fingerprint does not move (iOS `4cd97e43`, 102 sources; Android `80b1354a`,
  106 sources; the same on main).

## 2026-11-04 — Usage events beyond the purchase funnel (goodparts-1fnw)

- Decision 035 has a new Outcomes entry listing the added events. In short:
  - Library changes: add, edit, delete, move, postpone, skip and uncomplete, plus `pack_adopted`.
  - Screen views, the notification prompt and reminder switches.
  - The rating ask, account link and deletion.
  - `daily_snapshot`: ritual counts per window × tier, plus a bucketed install age.
- `ritual_completed` gains `tier`. Every event carries `build_channel`
  (`src/analytics/buildChannel.ts`), so test devices can be filtered out.
- `sanitizeAnalyticsEvent` takes the common properties as a third argument. `before_send` keeps
  `build_channel` through `analyticsPropertyKeys`. Booleans are allowed, for `reminders_changed`.
- New: `dailySnapshot.ts`, `useDailySnapshotTelemetry.ts` (mounted in App), `installStamps.ts`
  and `useScreenViewTelemetry.ts`.
- `DaysSheet` and `AddRitualSheet` count their own `screen_viewed`.
- `clearLocalAccount` keeps the two install day stamps when it clears storage.
- `locked_window_seen` and `paywall_viewed` stay in the allowlist. With every part of the day free
  (goodparts-je8r) they no longer fire, and they work again if a paid policy comes back.
- Tests:
  - Each new event has a sanitizer test that puts typed text in every slot and checks it is dropped.
  - Each call site has a test that a failed save sends nothing.
- src-only. The fingerprint is unchanged (iOS `4cd97e43…`, Android `80b1354a…`), so this ships by
  OTA. The privacy label is unchanged; decision 035 says why.

## 2026-11-04 — Every part of the day is free (goodparts-je8r)

- Nick, 2026-11-04: "at this point i'd rather having ratings than revenue, and i've made zero
  sales". Decision 036 records it. It supersedes the morning-only tier in decisions 011 and 012.
- `config/windowAccess.ts` now reads an `AccessPolicy`. The shipped `FREE_FOR_ALL` opens every
  window and every pack. `FULL_DAY_PAID`, the 1.0 policy, is kept dormant and still tested
  (`fullDayPaidAccess.testutil.ts`). New helpers: `isProPack`, `isPackUnlocked`, `sellsUpgrade`.
- Nothing paid can be reached:
  - Today: no locked state, no padlocks, and Add opens the editor in every window.
  - Packs: switching to a `free: false` pack no longer opens the paywall. The Plus and Rituals+
    badges and the Rituals+ filter chip are gone.
  - Onboarding: every pack and every window is offered.
  - Settings: no upgrade card, and no Purchases section with Restore.
  - The sign-out confirmation drops its lifetime-unlock sentence.
- RevenueCat stays initialised and uid-bound. The paywall, purchase funnel and restore code stay
  in the tree, unreachable.
- Reminders: the saved window set's marker moves from `'2'` to `'3'`. An older set is carried
  over once: morning as it was, afternoon and evening off. An existing install gets no new
  nudge until the person turns that window on in Settings. A new install previews and gets all
  three. An unreadable set, or one that is not an object with three booleans, now falls back
  to morning only, not all on. An install that finished onboarding but never saved a set (a
  skipped 1.0 setup) also gets morning only; skipping setup or restoring an account in
  onboarding now saves the set, so that case can only be an older install.
- The rating prompt (SIM-187) is unchanged. `day_completed` now counts all three windows, and
  `locked_window_seen` no longer fires.
- Tests: `windowAccess.test.ts`, `fullDayReminders.test.ts`, `PacksView.test.tsx`, and new
  `*.freeDay.test.tsx` files for Today, the day picker, Settings and onboarding.
- src-only, OTA. The iOS and Android fingerprints are unchanged.
## 2026-11-03 — The Today hero keeps its Begin path and drops the repeats (goodparts-r8o)

- The decision is recorded on the bead. The hero stays, because one tap to Begin is the screen's
  main action. Removing the hero, or hiding the next ritual from the list, were both rejected.
- `NextRitualHero` drops `ProgressDots`, because the `N OF M` count and the tier counts already
  show progress.
- It also drops `ThenRow`, because the next-after ritual is the next row of the list. Both
  components are deleted, and the hero no longer takes an `afterNext` prop.
- All-done state: the `YOU'RE THROUGH` eyebrow plus one line, 'All your <segment> musts. Done.'.
  - The line is `title3Serif` instead of `largeTitle`, in ink so the accent full stop still reads.
  - `time.copy` is dropped.
  - No copy changes. `WelcomeBackHero` is unchanged.
- Test: `NextRitualHero.test.tsx`.
- src-only. The iOS fingerprint is unchanged (`4cd97e43…`, 103 sources), so this ships by OTA on
  the live runtime.

## 2026-11-01 — Settings shows who you are signed in as, and lets you sign out (goodparts-mal)

- A linked user saw no account status in Settings and had no way out but Delete account.
  Settings > Account now shows "Signed in with Apple" / "Signed in with Google" ("Signed in" for
  any other provider, from `auth/accountStatus.ts`) and a Sign out row. Copy, approved by Nick, is
  in `components/settings/accountCopy.ts`.
- `settings/useSignOut.ts`: confirm, then settle any unfinished account switch
  (`backend/accountMigrationState.ts`, the same replay startup runs, under the write deadline),
  end the session (`backend/signOut.ts`: Firebase `signOut`; Supabase `scope: 'local'`), then
  clear the phone and return to setup as a fresh anonymous user. The account and its data stay.
- Refused with "Still saving" while a pack switch, an unconfirmed check-in, any queued write
  (`hasAnyPendingWrite`, since a timed-out write's late-commit callback still updates the store),
  or an unsettled migration journal remains: the clean-up clears AsyncStorage, and the journal
  can hold the only copy of the rituals being moved.
- `account/clearLocalAccount.ts` is the clean-up lifted out of `useDeleteData`; deletion and
  sign-out share it. It now resets the store and raises the account-reset signal even when
  reminder or storage clean-up fails, so a gone account's rituals never stay on screen.
- Sign out and Delete account disable each other while either runs, Google reauthentication
  included.

## 2026-10-31 — Sync Retry, Welcome Sign in, Premium Unlock, the check ring and calendar cells reach 44pt and 48dp (goodparts-ooq)

- New token `HitTarget.android` (48): Material's minimum beside Apple's `HitTarget.min` (44). A
  control meets both when its box, or its box plus `hitSlop`, is 48 square. A slop never reaches
  past the parent's bounds and a sibling drawn over it takes the touch, so each fix also checks
  the parent leaves room.
- `CompletionSyncBanner`'s Retry was a bare 16pt caption with no style. It is a 48x48 box now, and
  the banner takes its height from it (48, was 44) instead of its own padding, inside the
  `SYNC_BANNER_CLEARANCE` the Today list already pads for.
- `WelcomeScreen`'s 13pt "Sign in" link is a 48-tall box; the margin it had sits inside the box.
- `PremiumCard`'s 36pt "Unlock once" pill keeps its look; `UNLOCK_HIT_SLOP` adds 6 above and
  below, inside the card's padding.
- `CheckView`'s 26pt ring had 9 of slop each way, 44 total. `CHECK_HIT_SLOP` is 11 vertically,
  and 4 left plus 18 right, because `RitualRow` draws the ring 4pt from its edge: the row's
  `ROW_GAP` to the detail button grew from 14 to 18 to hold the slop, so the two targets meet
  without overlapping. The ring did not move; titles sit 4pt further right.
- `CalendarGrid` cells were 13.5% wide and square, about 42.7dp on a 360dp phone; with the gaps,
  the seventh column overran a narrow screen. Cells are now flex children of seven-cell rows
  with `minHeight` 48, and their slop comes from the window width (`calendarLayout`, a pure
  module): half the gap each side when the cells are wide enough, so neighbours meet without
  overlapping, and wider on a narrower window until each cell's touch width is 48dp. Each row pads
  its ends by the slop, since a slop never reaches past the parent (Copilot on #1299), and the
  grid bleeds 10dp into the sheet's inset (`Spacing.sheetHorizontalInset`, which `DaysSheet` now
  uses) so the slop stays at half the gap on a 360dp phone (48dp cells) and 375pt (50dp). A
  320dp window's cells are 37dp wide with a 5.3dp slop each side: 48dp, overlapping their
  neighbours by 6.7dp, which beats a scrolling month grid (Copilot's second finding on #1299).
  The weekday letters and day numbers keep goodparts-2tz's `CHROME_MAX_FONT_SCALE` cap, and the
  legend still wraps. Every cell carries today's 1.5 border, transparent except on today, so the
  outline moves no number.
- Each control's test pins the sizes against both tokens; `RitualRow.test.tsx` pins the room the
  row leaves. Run against the old code, 9 of the new tests fail.
- Four large-text fixes from the superseded #1300 that goodparts-2tz's #1304 did not carry:
  `GoogleReauthenticationSheet` scrolls (`flexGrow` body) so its buttons stay on the sheet at the
  largest sizes, `TabBar` labels take the `CHROME_MAX_FONT_SCALE` cap, and the button labels in
  `GoogleReauthenticationSheet`, `GoogleSignInButton` and `EmptyRitualsState` centre when they
  wrap (the empty state's label sat left-aligned at AX-XL).
- JS only: the iOS (93 sources) and Android (96) fingerprints equal main's, measured in the same
  environment on a clean main checkout and on this branch after the rebase onto goodparts-2tz.
  OTA-safe.
## 2026-11-01 — An anonymous PostHog usage funnel (goodparts-5i4, store build)

- `posthog-react-native` 4.81.2, pinned exactly, with `@posthog/core` 1.59.1 and `@posthog/types`
  1.416.0: the versions GoodParts already locks, resolved with `--before=2026-10-16` so the two-day-old
  transitive releases stayed out. All MIT; the license gate passes.
- New `src/analytics/`: an allowlist of 13 events whose properties are fixed values or a capped count
  (part of the day, onboarding step, paywall trigger, rituals done). No identify, no person profiles,
  no autocapture, replay, lifecycle, exception or push capture, no flags or surveys, GeoIP off. The
  SDK's own events are dropped in `before_send`, which also cuts every funnel event to its own keys
  plus the ingest keys (no device name, locale, timezone, session id, `$ip`, `$set`). Decision 035, superseding 032's rejection of
  PostHog.
- Events: `app_opened` (cold start, or back after 30 s away), `onboarding_step_viewed`/`_completed`,
  `ritual_completed`, `day_completed`, `locked_window_seen`, `paywall_viewed`, `purchase_started`,
  `_completed`, `_cancelled`, `_pending`, `_failed`, `notification_opened`. The app now reads the
  launching notification response once and clears it.
- Off until `EXPO_PUBLIC_POSTHOG_KEY` is set on the EAS environment. No key: nothing is built or sent.
- The fingerprint does not move (iOS `4cd97e43`, Android `80b1354a`): the SDK is pure JS. It still
  ships as a store build, after the privacy label and policy change; AGENTS.md has the order.

## 2026-11-01 — zustand 5.0.16 (Dependabot #1234)

- `zustand` moves from 5.0.15 to 5.0.16, a patch release. Measured on main plus this change, the
  fingerprint is unchanged (iOS `4cd97e43`, Android `80b1354a`), so it can ship by OTA.

## 2026-10-31 — Version 1.0.4 for the UIScene store build (SIM-253)

- `expo.version` moves from 1.0.3 to 1.0.4 so App Store Connect accepts the build: 1.0.3 is released
  (build 31 live), and ASC refuses new builds on a released version.
- `expo.version` is a fingerprint input, so the runtime moves again: iOS `7f9c2921` → `4cd97e43`
  (103 sources), Android `7dd15091` → `80b1354a` (106). Any later OTA for 1.0.3 build 31 users
  (runtime `9b005c23`) must be published from a 1.0.3 commit, not from `main`; the same rule the
  1.0.0 and 1.0.1 backports followed. Android's version follows 1.0.4 whenever its build is cut.

## 2026-10-31 — The app adopts the UIScene lifecycle and builds on Xcode 27 again (SIM-253, store build)

- `expo-build-properties ~57.0.22` with `ios.enableSceneSupport: true`. Prebuild makes `AppDelegate`
  an `ExpoReactNativeFactoryProvider`, removes the legacy window/startup block and writes the scene
  manifest (`EXExpoAppSceneDelegate`) into `Info.plist`, so an app linked against the iOS 27 SDK no
  longer traps at launch on iOS 27. Expo 57 alone emitted no manifest. Decision 034.
- `eas.json` moves every profile off the SIM-241 pin, `macos-tahoe-26.5-xcode-26.6`, to
  `macos-tahoe-26.6-xcode-27.1`, still by full name.
- No JS changes: nothing reads a cold-start URL or a notification response, and the `AppState` hooks
  keep working under scenes.
- The fingerprint moves on both platforms (plugin files are config-plugin sources, and `eas.json` is
  an input too): iOS `9b005c23` → `7f9c2921` (94 → 103 sources), Android `98c676c7` → `7dd15091`
  (96 → 106). Store build on both; no OTA on the new runtime until a binary exists on it.
- Verified on a local Release build (Xcode 27.2, iOS 27.2 SDK) on an iOS 26.5 simulator: the installed
  `Info.plist` carries `UIApplicationSceneManifest` → `EXExpoAppSceneDelegate`; cold launch renders
  onboarding (no black screen); `simplerituals://` opens into the running process; Settings and back
  keeps the same pid; a simulated push is delivered. The iOS 27 device launch stays on the TestFlight
  checklist, since no iOS 27 simulator runtime is installed locally.

## 2026-10-31 — Notifications denied: the alert offers Open Settings instead of a dead-end OK (goodparts-n8y)

- When the OS has denied notification permission, the "Notifications are off" alert in
  `useNudgesToggle` offered only OK, and `Linking.openSettings` was used nowhere. It now offers
  "Not now" and "Open Settings", which opens the app's page in device settings.
- Coming back from settings with permission granted turns nudges on without a second tap: the hook
  watches `AppState` for the next `active` after "Open Settings", reads the OS state through the new
  `hasNotificationPermission()` in `scheduler.ts` (a read, never a request, so the one-prompt rule
  holds) and runs the same schedule-then-flip path a tap would, under the reminder lock. Coming
  back without permission leaves the switch off and shows nothing more. "Not now" arms nothing.
- Tests: both buttons, the foreground that turns nudges on, the one that does not, the ignored
  background transition, a failed schedule after returning, listener removal, and the scheduler's
  read-only check. ADR 013 records the outcome; the gentle-nudges feature intent carries the criterion.
- JS only: iOS `9b005c23…` (93 sources) and Android `98c676c7…` (96) fingerprints unchanged. OTA-safe.
## 2026-10-31 — Back navigation: Android Back in onboarding, Settings as a dismissable sheet, predictive back stays off (goodparts-rp3)

- Android system Back in onboarding returns to the previous step while there is one, mirroring the
  on-screen Back; on the first step it still leaves the app. It used to leave the app from every
  step, because the only `BackHandler` in the app was the feed's. The listener is the new generic
  `useAndroidBack(intercept, onBack)`; `useAndroidBackToToday` now delegates to it.
- In single-page mode (the shipped `features.tabBar: false`), Settings is a page sheet over Today
  (`SettingsSheet`, a `Modal` with `presentationStyle="pageSheet"` and `allowSwipeDismissal`),
  not a state switch that replaced Today. iOS gets the platform's swipe-down dismissal and Android
  Back lands on the sheet, both through `onRequestClose`; the on-screen "Back to today" chevron
  stays. Today stays mounted beneath. Settings reads its insets from a `SafeAreaProvider` inside
  the sheet, so it does not pad for a status bar the sheet sits below. Tab mode is unchanged.
- The paywall Settings opens is a full-screen modal; left to inherit the sheet's provider it would
  take the sheet's zero top inset and put Close and Restore under the status bar (Copilot on
  #1303). Its content now sits in a `SafeAreaProvider` of its own.
- `allowSwipeDismissal` is required for the gesture: RN 0.86's iOS modal sets
  `isModalInPresentation` when it is off and reports the swipe through `onRequestClose` only when
  it is on. The other page sheets (`SignInSheet`, `AddRitualSheet`, `DaysSheet`) still omit it and
  so cannot be swiped away; that is left as is here.
- `android.predictiveBackGestureEnabled` stays `false` in `app.json`, deliberately. The flag only
  writes `android:enableOnBackInvokedCallback`; RN 0.86.3's `ReactActivity` already routes Back
  through an always-enabled `OnBackPressedCallback` ("Due to enforced predictive back on targetSdk
  36, 'onBackPressed()' is disabled by default"), and `ReactModalHostView` registers its own on the
  dialog, so `BackHandler` and `onRequestClose` work either way. What the flag cannot deliver is a
  preview: nothing in this state-switched shell reports back progress, and RN's always-on callback
  suppresses the system's back-to-home animation. So flipping it buys no visible behaviour and
  costs a store build (`app.json` is a fingerprint input). Every modal and the onboarding now
  handle Back, so the behavioural precondition is met; revisit at the next native build once React
  Native exposes back progress to JS. Recorded on decision 016.
- Device checks (iOS swipe-down on the Settings sheet, nested sheets opened from it, Android Back
  through onboarding) are left for TestFlight and an Android build; `docs.expo.dev` and
  `reactnative.dev` were not reachable from the worker, so the behaviour above is read from the
  installed RN 0.86.3 sources.
## 2026-10-31 — Reminder switches tell the truth: window rows while nudges are off, nudges before it loads (goodparts-hx1)

- The per-window reminder switches read the saved window set and ignored the master switch, so
  three green switches showed while nothing was scheduled. `WindowReminderRows` now takes
  `nudgesOn` from `SettingsView`; while nudges are off the switches still show the saved choice but
  are disabled, and a caption under them reads "These apply once Gentle nudges is on."
- "Gentle nudges" started `false` and took a tap before its saved value had loaded. `useNudgesToggle`
  exposes `loaded`, ignores a tap before it, and the row is disabled until then, the way the window
  switches already were. The `interacted` ref is gone: no tap can precede the read any more.
- Tests: the hook's not-loaded state and ignored tap; the rows disabled and captioned while nudges
  are off, enabled and uncaptioned while on; SettingsView disabling the master switch until loaded
  and handing the rows the master value. ADR 013 records the outcome; the gentle-nudges feature
  intent carries both criteria.
## 2026-10-31 — VoiceOver hears the status messages and each onboarding step (goodparts-a7s)

- `CompletionSyncBanner` and `StartupErrorView` speak when they appear, through
  `AccessibilityInfo.announceForAccessibility` (`useAnnounceWhenShown`). They relied on
  `accessibilityLiveRegion`, which is Android-only, so a failed check-in save and a startup failure
  were silent under VoiceOver. The live regions are gone: TalkBack hears the announcement once, not
  the region and the announcement both. The banner names the failed window's retry; the error reads
  its title and reassurance, and the title is a header.
- The onboarding step dots are one accessible text element labelled `Step n of N`. The label sat on
  a plain View, which VoiceOver skipped.
- Each onboarding hero (`WelcomeScreen`, `PackScreen`, `DoneScreen`, `NotifyScreen`) is a header and
  takes a `heroRef`. `useHeroFocusOnStepChange` moves screen-reader focus to it 300 ms after the
  step changes (`focusAccessibilityLater`, the GoodParts shape), and never for the step the flow
  opens on. Focus used to stay on the footer button, whose label changed, so the new question was
  never read.
- Tests cover the announce calls, the hero focus move going forward and back, the heading roles and
  the dots label. react-native-web's `findNodeHandle` throws, so `OnboardingView.test.tsx` mocks
  `focusAccessibilityLater` and asserts the ref it receives points at the new hero.
## 2026-10-31 — Sign in with Apple uses Apple's own button (goodparts-5if)

- `SignInSheet` renders `AppleAuthentication.AppleAuthenticationButton` (type CONTINUE, style
  BLACK, `cornerRadius: Radius.sm`) in place of a black `Touchable` that drew the U+F8FF
  private-use glyph in DM Sans as the logo. Apple's HIG and App Review expect the system button
  or Apple's logo asset; this is the system button, so the logo, title and localisation are
  Apple's. Height stays 52, the Google button's.
- The accessibility label ("Link your account with Apple"), role and busy/disabled state travel
  as View accessibility props. The native view has no `disabled`, so a tap during an in-flight
  sign-in is ignored in the handler and the busy style sets `pointerEvents: 'none'` with the
  primitive's 0.45 opacity. Decision 030 records the exception.
- `expo-apple-authentication` was already a dependency; no package, lockfile or native change.
  The suite stubs its native button and asserts the props the sheet hands it.
- A device check that the official logo renders is left for TestFlight.
## 2026-10-31 — Banners, the editor and the onboarding footer respect the insets and the keyboard (goodparts-bfp)

- `UpdateBanner` pads its top by the safe-area inset, so it no longer renders under the status bar
  and Dynamic Island. Everything App.tsx renders under a showing banner sits inside
  `UpdateBannerInsetScope`, which hands it a zero top inset: TodayTab's spacer, the onboarding
  header and Settings stop padding for a status bar the banner has already cleared.
- `CompletionSyncBanner` sits `insets.bottom + 28` from the bottom instead of a fixed 28, off the
  home indicator. While it shows, the Today list pads by the inset plus the banner's clearance
  (`todayListPaddingBottom`), so the banner never covers the last ritual row.
- The ritual editor's ScrollView takes `automaticallyAdjustKeyboardInsets` and
  `keyboardDismissMode="interactive"`: the autofocused name field no longer leaves the time field
  and its error under the keyboard on iOS, and a drag puts the keyboard away. Android resizes the
  window, as before.
- The onboarding footer pads its bottom by `max(14, insets.bottom + 8)` instead of a fixed 38,
  which put the step dots under Android's 3-button navigation bar.
- The test stub for react-native-safe-area-context now exports `SafeAreaInsetsContext`, and its
  `useSafeAreaInsets` reads it, so a suite can supply real insets through the provider.
- JS only: iOS `9b005c23…` (93 sources) and Android `98c676c7…` (96) fingerprints unchanged. OTA-safe.
## 2026-10-31 — Large text no longer clips buttons, the top bar, the calendar or the reminder preview (goodparts-2tz)

- Every labelled button took a fixed `height`, so at accessibility text sizes its label was cut
  off: Today's Complete ritual, the empty state, the onboarding footer, Sign in with Apple and
  Google, Google re-authentication, and the set switch and preview buttons. They now take
  `minHeight` plus vertical padding and grow with the label. `buttonHeight.test.ts` fails any
  button style with a fixed height unless it is a square icon button.
- Chrome that cannot grow is capped at `CHROME_MAX_FONT_SCALE` (1.6, `design-tokens/typography.ts`):
  icon glyphs inside fixed circles, the top bar's segment labels, and the calendar's weekday and
  day numbers. The segment row also shrinks to fit, so the '+' button stays on screen. Content
  text is not capped.
- The onboarding reminder preview's front card is in layout flow, so it grows with its text;
  it no longer spills into the list below, and its "now" stamp stays inside the card. The
  calendar legend wraps, and the month title wraps between its buttons instead of pushing the
  next-month button off-screen.
- Onboarding measures its footer and ends each screen above it, so a taller footer no longer
  covers the last lines of a screen (the old fixed 160pt bottom padding is gone). The custom
  ritual card on the pack step and the editor's window and priority grids stack into a column
  above `STACK_FONT_SCALE` (1.35). The done step's eyebrow wraps so its count stays in the card.
- Rows that put a label beside a badge or count now wrap or shrink: Today's "next ritual" label
  row and each tier's header. The sign-in sheet scrolls, so every provider stays reachable.
- `src/` only. Fingerprint unchanged (iOS `d7a8f0a6…`, Android `fa0dce23…`, measured on a clean
  checkout of the base and of this branch). OTA-safe.

## 2026-10-31 — The release-bundle guard reads both quote styles, extensions and dynamic imports (goodparts-bg0)

- The boundary scanner in `supabaseBackend.test.ts` read only single-quoted specifiers, and missed
  an explicit source extension (`'./supabaseModules.ts'`). Copilot found both on #1291. It also let
  any file load a Supabase module by dynamic `import()`, which Metro on native bundles unless it
  folds the call away. The scanner now reads both quote styles and normalises the extension (and
  a bare directory to its index). Only `supabaseBackend.ts` may load the barrel by dynamic
  import. Fixture cases cover each form.
- Test and docs only. OTA-safe.
## 2026-10-31 — The release-bundle guard also catches re-exports and the barrel (goodparts-2pc)

- `supabaseBackend.test.ts` checked only `import … from '…/supabase/x'`. A static import of
  `supabaseModules.ts`, or an `export … from` a Supabase module, passed it and would put supabase-js
  back in the release bundle (Copilot on #1289). The check now covers `import … from`,
  `export … from`, a bare `import`, and `require`, for `src/supabase`, `supabaseModules.ts` and
  `@supabase/*`. Fixture cases show each bypass is caught and that type-only forms still pass.
- Test and docs only. OTA-safe.
## 2026-10-31 — The flag-off Supabase backend leaves the release bundle (SIM-210)

- The facades in `src/backend/` reach the Supabase implementation only through
  `loadSupabaseBackend()` (`src/backend/supabaseBackend.ts`). It is one dynamic import under an
  inline `process.env.NODE_ENV !== 'production'`, which Metro folds away in a production build.
  `supabaseModules.ts` re-exports what the facades call (Decision 033).
- Release bundle (`npx expo export`, 2026-10-31): iOS 6,635,908 → 6,019,640 B, Android 6,644,668 →
  6,028,140 B (−9.3% each). Every `@supabase/*` package and `react-native-url-polyfill` are gone.
  Both exports still exit 0.
- `supabaseBackend.test.ts` fails if any file outside `src/supabase/` imports a Supabase module at
  runtime other than through `supabaseModules.ts`, or imports `@supabase/*`.
- `react-native-purchases-ui` was already removed in #713 (SIM-229). Nothing here.
- No package or lockfile change: the fingerprint holds (iOS `9b005c23…`, Android `98c676c7…`),
  so this is OTA-safe.
## 2026-10-30 — The settings switch has a 48x48 hit area and a 3:1 off state (goodparts-12n)

- The hand-drawn 44x26 switch in `settings/Row.tsx` keeps its look (ADR 017; Nick kept the custom
  switch over the platform Switch on 2026-10-28). Its `hitSlop` (`SWITCH_HIT_SLOP`) grows the
  touch target to 48x48, which clears 44pt on iOS and 48dp on Android. The row's padding leaves
  room for it.
- The off track is the new token `Colors.switchTrackOff` (`#7D7A77`): 4.27:1 on the white settings
  card, up from 1.44:1 for `rgba(30,30,30,0.18)`. The white thumb (`Colors.switchThumb`) is
  4.27:1 on it and 5.0:1 on the accent.
- `Row.test.tsx` pins the hit area, the off and on track colours, and the hit area on a disabled
  switch. `colors.test.ts` checks the ratios. Run against the old Row, 3 of the new tests fail.
- JS only, so it ships as an OTA update.
## 2026-10-30 — The check ring, tier denominator and calendar numbers clear WCAG contrast (goodparts-2j8)

- New token `Colors.checkRing` (`#7D7A77`): the unchecked ring is 3.99:1 on surface and 3.56:1 on
  background, up from 1.58:1 for `rgba(30,30,30,0.22)`. A control's boundary needs 3:1.
- The Won't tier's check is no longer dimmed to 0.55. At that opacity no usable ring reaches 3:1
  (the old one was 1.27:1). The tier's header ("Won't", "Intentionally parked", ×) still marks
  the section.
- The tier denominator is `textMuted` (5.43:1 on surface) instead of `accent + '59'` (1.58:1),
  in `TierSection` and in `Typography.denominator`.
- Selected and today calendar numbers are `accentText` (5.84:1 on the selected tint) instead of
  `accent` (4.22:1).
- `colors.test.ts` catches accent-alpha text colours (`accent + '59'`, `rgba(74,122,78,…)`) and
  checks each new value's ratio. Run against the old components, 4 of its tests fail.
- JS only, so it ships as an OTA update.
## 2026-10-23 — The Supabase session binds to app=simplerituals (SIM-236)

- New `src/supabase/sessionBind.ts`, with `sessionBindAnswer.ts`, `sessionBindTypes.ts`,
  `launchBind.ts`, `jwtClaims.ts` and `signInActivity.ts`: a port of BecomingOne's BOI-24 bind,
  for `app=simplerituals` and Apple only (GOO-822). A Google link's session is left unbound, with
  a breadcrumb.
- `ensureAuth` awaits `ensureAppSessionBound()` on the Supabase path, after
  `ensureSupabaseAuth` and before the merge replay. It binds the anonymous session just minted, or
  one an earlier launch left unbound, once per session (an AsyncStorage marker
  `simplerituals:bound:<session_id>`). The bind never throws and is capped at 10 s.
- `linkApple` and `linkGoogle` count as an active sign-in while they run. After `linkIdentity`,
  or after the `signInWithIdToken` switch and its merge, the minted session is bound with the
  Apple id_token and raw nonce, then refreshed so the access token carries `app=simplerituals`.
- Reports go through `observability/sessionBindReporter.ts`, so every Sentry call stays in the
  scrubbed service folder; tags are a fixed vocabulary, never a token or a nonce.
- Dormant in release builds: `useSupabaseBackend` is false in production, and
  `appSessionBind.ts` then creates nothing and answers `not-bound` without touching supabase-js.
  JS only, so OTA-safe; no package or lockfile change.
## 2026-10-18 — Radius and elevation ladders; no inline radius or shadow literals (SIM-197)

- `Radius` is now one ladder: `xs 8, sm 12, md 16, lg 20, xl 28` plus `pill`, which draws any
  capsule or circle (React Native caps a radius at half the shorter side). There were 18 literal
  radii before. A screen uses at most three corner sizes.
- New `design-tokens/elevation.ts`:
  - `Elevation.raised/card/floating` is a three-level neutral ladder, plus `none`.
  - `Glow.button/cta` are the accent glows under primary actions.
  - `FocusRing` is the accent focus halo.
  Every token sets all five shadow properties, so iOS and Android stay in step.
- Every component in `src/components` takes its radii and shadows from the tokens.
  `tokenUsage.test.ts` fails on any inline literal. A circle derived from a token
  (`HitTarget.min / 2`) is not a literal.
- Visual changes are at most 2 px, plus a few shadows that now sit on a ladder level. They are
  listed in the PR with before/after/diff simulator shots. Today, the ritual sheet, Settings and
  the paywall are pixel-identical apart from those values.
- `src/` only: the runtime stays 9b005c23.
## 2026-10-18 — Ritual read-back is checked, not cast (SIM-206)

- `backend/ritualShape.ts` checks each ritual document at the read boundary, for both backends
  (Firestore `fetchRituals`, Supabase `fetchRitualsSupabase`). It covers every field the read
  path uses: id, title, subtitle, display time, a known tier, a known part of the day, and a
  numeric position or none. A document that fails is skipped. Before, it was cast and half-read;
  a missing display time, or a null Supabase row, threw and failed the whole load.
- Skipped documents produce one `reportHandledError` per load, with the backend, a count and the
  failing field names under `failedChecks`. The key is not `fields`, which the Sentry scrubber
  filters as content; a test sends the report through `beforeSendEvent`. It never includes ids
  or ritual text.
- Hand-rolled guard, no new dependency, so no ADR. Every writer has always written the full DTO
  and the tier set has never changed, so no stored ritual is newly dropped. A missing `position`
  is still accepted, as the read path has always ordered it first.
- `src/` only: the runtime stays 9b005c23.
## 2026-10-18 — The last reminder paths run under the reminder lock (SIM-252)

- Onboarding's "enable reminders" step, permission prompt included, now runs under
  `withReminderLock` (`notifications/onboardingReminders.ts`). A Pro person who reinstalls and
  whose entitlement arrives while the prompt is open now gets every part of the day: the
  entitlement sync waits, reads "nudges on" and widens the schedule. Before, it read "off",
  skipped, and left only the morning reminder until the next sync.
- Account deletion cancels reminders and clears local storage under the lock, so a switch's
  recovery reschedule in flight can no longer re-add reminders for a deleted account.
- The window switches read the saved set under the lock on mount, so re-entering the You tab
  during a change shows the changed set.
- `reminderLockGaps.test.ts` covers those three plus the double tap and the nudges-ON vs window-tap
  race, each failing with its guard removed; `useDeleteData.test.ts` covers the deletion order.
## 2026-10-18 — Separate Sentry field policy from scrub traversal

- Move content-key and sensitive-parameter policy to `sentryScrubPolicy.ts`, matching the
  GoodParts authority. The existing Sentry scrubber exports remain unchanged.
- The parity test checks that this policy module stays byte-identical to GoodParts.
## 2026-10-17 — iOS builds pinned to Xcode 26.6; build 30 crashed on launch on iOS 27 (SIM-241)

- Build 30 (1.0.3, EAS eb06c57b) crashed at launch on iOS 27: `EXC_BREAKPOINT` in UIKit
  `_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`. The production profile built on
  `ios.image: "latest"`, which moved between builds 29 and 30 to `macos-tahoe-26.6-xcode-27.1`. An
  app linked against the iOS 27 SDK that has not adopted the UIScene lifecycle traps at launch on
  iOS 27. Build 29 linked the iOS 26 SDK and runs.
- Every build profile now names the full image `macos-tahoe-26.5-xcode-26.6`, the one build 29
  used. Full names, not aliases: Expo moves the aliases.
- `eas.json` is a fingerprint input (`file:eas.json`, reason `easBuild`), so this moves the iOS
  runtime from `3c8fc938` to `9b005c23`. Only the internal TestFlight builds 29 and 30 sit on the
  old runtime; shipped 1.0.2 was already on its own. The image is not hashed, which is why build 30
  matched build 29's fingerprint.
- Apple requires apps to be built with the iOS 27 SDK from April 2027, so the pin is temporary. The
  way out is UIScene adoption: expo-build-properties `ios.enableSceneSupport` on SDK 57 (needs
  expo ≥ 57.0.23), or SDK 58. Unpin only together with that change.
- GoodParts, BecomingOne and Shanks Awareness get the same pin at their next store build
  (GOO-1142, BOI-49, SAT-154); pinning them now would cut OTA to their shipped builds.
## 2026-10-16 — Local storage failures are reported, not swallowed (SIM-207)

- The six best-effort AsyncStorage catches in `notifications/prefs.ts` and
  `utils/onboardingStorage.ts` now report through `reportStorageFailure` (`utils/storageFailures.ts`),
  which calls `reportHandledError` with a stable code, for example `prefs.enabledWindows.read`. The
  code goes out as a Sentry tag and fingerprint, so each failing preference groups on its own. No
  stored value is sent.
- Every fallback is unchanged: the nudges switch reads off, the window set reads all on (a corrupt
  saved set too), onboarding reads not complete, and no write throws.
- The other way round for the foreground completion reads (SIM-238): a server-only read that
  rejects with `unavailable` is the device being offline, expected on any foreground without a
  network, so the same-day refresh and the rollover reload no longer report it (`isOfflineRead`,
  `utils/offlineRead.ts`). Every other code is still reported, and both still change nothing.
- JS only; fingerprint unchanged.
## 2026-10-16 — A reminder switch for each part of the day in Settings (SIM-241, store build)

- Under "Gentle nudges", Settings lists one switch per part of the day: "Morning reminder",
  "Afternoon reminder", "Evening reminder" (`WindowReminderRows`, `useWindowReminders`). A switch
  saves the window set with the version marker, so the one-time repair never overrides it, and
  while nudges are on it reschedules at once: the saved windows the person can open. A failed
  reschedule, or a set that could not be saved, restores the switch and the saved set, with an
  alert: `setEnabledWindows` now resolves whether it saved, and still never throws.
- A failed reschedule also restores the phone's schedule. It cancels everything before adding, so
  a failed add could leave some reminders or none; the switch now reschedules the previous
  unlocked set. If that fails too, it reports "Reminder schedule not restored" and the alert
  still only asks for a retry.
- The switches stay disabled until the saved set has loaded, so a tap cannot save the all-on
  placeholder and turn back on a window the person had switched off.
- The master switch, the window switches and the launch sync each run as one step under a
  shared lock (`withReminderLock`), from the preference read to the schedule write. A window
  tap or a sync that read "nudges on" can no longer reschedule after the master switch's cancel.
- A part of the day that is not unlocked shows a "LOCKED" badge and no switch. `Row` drops its
  chevron when the row has no action, so the locked row does not look tappable.
- A new control, so it ships in a reviewed store build, not by OTA (AGENTS.md). JS only; the
  fingerprint is unchanged.
## 2026-10-16 — Full-day buyers get a reminder for each part of the day (SIM-241)

- Bug: onboarding saved only its first ritual's window as on (`selectedWindows = new Set([preview.window])`),
  and no released build let anyone turn a window on afterwards. So someone who bought the full day
  kept getting one reminder a day, despite the gentle-reminders promise that buying "starts the
  afternoon and evening reminders straight away".
- Fix, JS only:
  - Onboarding now saves every part of the day as on, and schedules only the windows the person
    can open (decision 026). Before, a free user whose custom ritual sat in a locked window had that
    window scheduled.
  - The permission step previews exactly what is scheduled, with the ritual's own window first.
  - `getEnabledWindows` repairs a window set that an older onboarding saved, once. Sets saved
    without the new `simplerituals.enabledWindowsVersion` marker become all on; any set this version
    saves keeps its marker and is left as it is.
  - `useReminderSync` was already rescheduling on every entitlement change, so the unlock transition
    now widens the schedule, on a purchase and on a restore alike.
- Fingerprint unchanged against main (iOS `3c8fc938`, Android `9f4fa72c`), so it ships by OTA on that
  runtime. Reaching 1.0.2 (`37a1a390` / `dcf36746`) needs a backport OTA.
- Not here: the per-window switch in Settings. A new control is a feature, so it ships in a store
  build, not by OTA (AGENTS.md "Never use OTA to ship features"); it follows separately.
## 2026-10-16 — NEXT RITUAL follows tier order; postpone stays in its tier; Today opens on the clock (SIM-238)

- One order for Today: Must, Should, Could (then Won't), and list position inside a tier.
  `orderForFeed` in `ritualSelectors.ts` drives `next`, `afterNext` and the grouped list, and
  welcome-back's first open Must is now the same ritual. The test-only `findAfterNext` is the
  production path and the inline copy in `feedSelectors.ts` is gone (SIM-205).
- Postpone moves a ritual to the end of its own tier and saves the window in that order, positions
  0..n-1 in one write. With no other open ritual in its tier it is a no-op with no server write.
- Saved positions stay unique: after an add, edit, delete or move to another window, the window
  it touched is renumbered 0..n-1 (`renumberWindow`). That write sets only `position`
  (`writeRitualPositions`, a Firestore batch of `update`s), so a ritual deleted or renamed on
  another device is never recreated or reverted. It is best effort and not awaited: it runs
  after the change has landed, outside its deadline, on the postpone's queue key. Delete-then-add
  no longer gives two rituals one position, so a reload reproduces the in-session order.
  The renumber touches only rituals the server still has in that window: Supabase filters on
  `time_of_day`, and Firestore checks `timeOfDay` in a transaction. So a sibling moved or deleted
  on another device keeps the position it was given there.
- Today opens on the window matching the clock (`windowForClock`, from `WINDOW_START`): the latest
  window that has started, and morning before 06:00, because the day rolls over at midnight. A
  locked window opens on its locked state.
- A completion write carries one tap, never a set. Each window's record is a whole set, so writing
  this device's set erased a ritual completed on another device; diffing against a stored copy of
  the server's set still lost completions in several ways (a ritual this device had not loaded, a
  write queued before midnight that ran after it, a pack switch). Now each tap is an op fixed when
  it is made: its account, day, window, ritual and add or remove (`recordCompletionChange` in
  `completionOps.ts`). Firestore applies an add as a blind `arrayUnion` merge and a remove as an
  `arrayRemove` in a transaction, which deletes the doc only when the server says the id was its
  last. Supabase applies the same change as a compare-and-swap on `updated_at`, reading again when
  another write got there first. Nothing is ever written from a stored set.
- A failed tap stays queued and is sent again on the next tap, the next foreground or Retry. A
  newer tap on the same ritual replaces a failed one. A tap past its deadline whose write may still
  land shows in the retry banner but is not re-sent until that write settles: a late commit
  confirms it, a late failure makes it retryable. A Firestore transaction needs the server, so
  an offline remove fails at once into the retry banner instead of waiting in the SDK's queue.
  Binding the store to another account (sign-in to an existing account, or a switch recovery)
  drops the previous account's taps and recomputes the banner, so it never offers a Retry that has
  nothing to send.
- A foreground, same-day or after a rollover, adopts the server's sets for today, including ids
  for rituals this device has not loaded, and lays over them every tap the read could not have
  seen: one still sending, one that failed, or one confirmed after the read started (a logical
  clock tells which). So a ritual completed on another device stops being NEXT here, and no tick
  is lost to a slow or stale read. A later day still rolls over, and now also opens on the window
  matching the clock; a same-day resume keeps the window the person chose.
- Both foreground reads read the server only (`fromServer`, Firestore's `getDocsFromServer`).
  Offline under React Native, plain `getDocs` resolves from the eager-GC memory cache, usually
  empty, instead of rejecting, which cleared the heatmap and streaks. An offline foreground now
  fails and changes nothing. Supabase reads have no offline cache, so they already reject.
- A failed rollover read puts yesterday's stamp back only if nothing changed during the read, so
  the next foreground retries without clearing a tick made while the read was failing.
- Two foreground reads can overlap, and the older one can resolve last; it is dropped instead of
  replacing what the newer read applied. Recording a tap also sets that ritual's own `done` flag, so
  a done ritual moved to another window during a refresh does not show as open there.
- Builds from before this release still write whole sets; that is accepted, as before.
- An empty or Won't-only window shows the empty state instead of "All your … musts. Done. 0 OF 0";
  parked rituals stay listed below it so they can still be opened.
- JS only. Fingerprint unchanged against main: iOS `3c8fc938c45bd8b3210eb040cd0bf5b14ed83eee`
  (93 sources), Android `9f4fa72c85ff83d7d27f87a4d4cc1751b5014e86` (96), measured before and after.
  Ships by OTA on that runtime.
## 2026-10-16 — Unused xstate machine and both xstate packages removed (SIM-204)

- `src/machines/ritualMachine.ts` and its test are deleted. Nothing imported the machine; it kept
  its own completed set, which would have been a second owner of `done` (Decision 004).
- `xstate` and `@xstate/react` are uninstalled, and with them the two packages only they pulled in
  (`use-isomorphic-layout-effect`, `use-sync-external-store`). The lockfile was regenerated with
  npm 11.11.0; it only loses entries, and it carries no `libc` selectors before or after.
- AGENTS.md no longer lists `machines/`; Decisions 001 and 004 record the removal.
- Fingerprint unchanged, measured before and after: iOS `3c8fc938c45bd8b3210eb040cd0bf5b14ed83eee`
  (93 sources), Android `9f4fa72c85ff83d7d27f87a4d4cc1751b5014e86` (96). Simple Rituals' fingerprint
  hashes native modules' `package.json`, the `scripts` field and react-native, not the lockfile, and
  neither package is native. So this can ship by OTA.
## 2026-10-16 — A locked part of the day says so to a screen reader (SIM-201)

- The Today header's segment buttons were labelled only "afternoon segment"; the lock icon was the
  only sign a window was locked. A locked segment is now labelled "afternoon segment, locked", and
  the icon is hidden from assistive tech as decoration. An unlocked segment's label is unchanged.
- JS only (`TopBar.tsx`); ships by OTA.
## 2026-10-16 — A locked part of the day says so to a screen reader (SIM-201)

- The Today header's segment buttons were labelled only "afternoon segment"; the lock icon was the
  only sign a window was locked. A locked segment is now labelled "afternoon segment, locked", and
  the icon is hidden from assistive tech as decoration. An unlocked segment's label is unchanged.
- JS only (`TopBar.tsx`); ships by OTA.
## 2026-10-13 — Simple Rituals 1.0.3: store build carrying GOO-1077 and GOO-1080

- `expo.version` 1.0.3 for the store build that ships the Expo 57 patch refresh and react-native-purchases 10.12.2 (GOO-1077) and supabase-js 2.117.3 (GOO-1080). Simple Rituals needed no GOO-1076 lockfile fix, and GOO-1082 (the firebase uninstall) is GoodParts-only. Build numbers come from EAS (`appVersionSource: remote`, `autoIncrement`).
- Store build, not OTA: the version and those dependency changes all move the runtime fingerprint.
## 2026-10-12 — @supabase/supabase-js 2.116.0 → 2.117.3 (GOO-1080)

- Exact pin and lockfile move to 2.117.3 with every other home (root changelog). This
  change leaves the fingerprint where GOO-1077 put it (entry below): iOS
  `20409e5b642ddb57a595b6b9d15fbea60433f037`, Android `0ae7dffba972c3aa0e4b988ebf8e65164a399768`,
  measured before and after. It ships with GOO-1077's store build.
## 2026-10-12 — Expo 57 patch refresh and react-native-purchases 10.12.2, store build (GOO-1077)

- `npx expo install expo@~57.0.28 --fix`, then `expo install --check` is clean. Every package stays
  on Expo 57's pins:
  - expo 57.0.28 and expo-updates 57.0.26;
  - expo-notifications 57.0.22, which retries push-token requests after a transient failure;
  - expo-splash-screen 57.0.10 and expo-dev-client 57.0.20;
  - expo-auth-session 57.0.15 and expo-crypto 57.0.4;
  - expo-modules-core 57.0.22, which fixes the iOS "app context has been lost" crash.
- react-native-purchases 10.10.2 → 10.12.2, still an exact pin. PurchasesHybridCommon moves
  19.3.1 → 19.10.0, and with it purchases-ios 5.94 and purchases-android 10.26. That is native
  code.
  - It is the core SDK only: Simple Rituals does not install `react-native-purchases-ui`, so
    RevenueCatUI fixes in that range, such as purchases-ios #7836 (paywall crash on logout), do not
    ship. PurchasesHybridCommon 19.8.0's iOS fix for `automaticDeviceIdentifierCollectionEnabled`
    (#1956) does ship; the app does not set that option.
- `npm audit --package-lock-only` goes from 0 critical / 23 high / 8 moderate to 0 / 22 / 8.
- iOS fingerprint `37a1a39038cdd8c20b7613b2df579c49a2515dbe` (93 sources) →
  `20409e5b642ddb57a595b6b9d15fbea60433f037` (93). Android
  `dcf3674669c0d152568825c4b1eb4b6e2f0a5467` (96) → `0ae7dffba972c3aa0e4b988ebf8e65164a399768`
  (96). **Store build, not OTA:** submit both store builds before any OTA targets the new runtime.
- Typecheck and vitest pass (125 files, 1,183 tests).
## 2026-10-08 — No account id reaches Sentry, and tests hold it (GOO-1016)

- Simple Rituals already sent Sentry no account id (`sendDefaultPii` false, no `Sentry.setUser`;
  Sentry's last 30 days held only installation-id-shaped user ids). This pins it: the privacy
  contract test fails if any non-test source sets a Sentry user, and `beforeSendEvent` /
  `beforeSendTransactionEvent` now drop `user` from every JS event, including the native
  installation id `DeviceContext` copies onto one. Log user attributes were already dropped by
  `beforeSendLog`; a test now pins it. Native crash reports and release-health sessions still carry
  Sentry's per-install installation id; decision 023's amendment lists exactly what reaches Sentry.
  JS only under `src/`: no `app.json`, version or `package.json` change, so OTA-safe.
## 2026-10-03 — Sentry scrubber preserves untouched event arrays

- `src/observability/sentryScrub.ts` takes the GoodParts authority's internal array mapper, as its
  parity test requires. Exception values, request query pairs, spans and breadcrumbs keep their
  original arrays whenever none of their children need filtering.
  
## 2026-10-04 — Measure the lifetime purchase funnel (SIM-242)

- Each visible full-day paywall presentation records a RevenueCat custom impression. Sentry records
  paywall source, purchase lifecycle and restore outcome through structured logs protected by a
  strict allowlist; ritual content, uid and arbitrary error text are removed. The provider's
  `notePurchaseFlow()` lifecycle and RevenueCat errors retain their existing behavior.
- Updated the two Simple Rituals App Store Connect vendor numbers in RevenueCat to `94027869`.
- JS and dashboard configuration only: no dependencies or native config changed. iOS runtime
  `37a1a390…` and Android runtime `dcf36746…` remain unchanged.
## 2026-10-02 — Deleting an account returns to first run with a fresh account (SIM-246)

- Bug: after Settings → Delete account (anonymous or Apple), the app stayed on an empty rituals
  list with no signed-in account, so no ritual could be created and onboarding never came back.
  `App.tsx` read the onboarding flag and ran `initialize()` (the anonymous sign-in) once, at mount;
  the delete flow cleared AsyncStorage and reset the store, but nothing told `App`.
- Fix: `src/account/accountReset.ts` is a small reset signal. `useDeleteData`'s `clearLocalData`
  announces it after the store reset, and `useAccountResetRecovery` in `App` answers it by showing
  onboarding and re-running `initialize()`, which signs in a fresh anonymous account (Firebase has
  no current user after the delete).
- JS only: iOS runtime `37a1a390…` and Android `dcf36746…` are unchanged, the 1.0.2 (build 28) line,
  so it can ship as an OTA.
## 2026-10-01 — Android launch prep: anonymous-only, Play key preflight, native config

- **Preflight requires the Play key.** `scripts/production-preflight.mjs` now fails an Android
  production build without `EXPO_PUBLIC_RC_ANDROID_KEY`, as it already did iOS without
  `EXPO_PUBLIC_RC_IOS_KEY`. The first Android binary has to gate afternoon and evening: adding
  the key later by OTA would lock windows installed users already had for free (the preflight
  does not run for `eas update`). SPEC C9/V20 and `.env.example` say so; five new preflight tests.
- **Native config (`app.json`).** `android.blockedPermissions` drops `AD_ID`,
  `SYSTEM_ALERT_WINDOW` and the two external-storage permissions that dependencies merge in;
  `VIBRATE` stays for the check-off haptic. `expo-notifications` gets a small icon,
  `assets/notification-icon.png` (96×96, white on transparent, cut from the adaptive
  monochrome icon) and the accent `#4A7A4E`. `allowBackup` keeps its default.
  `extra.supportEmail` is `support@feelingmindful.com` (was a personal address), and
  `config/links.ts` falls back to the same. **Fingerprint:** iOS `b0e905c3` → `37a1a390`,
  Android `3f748e77` → `dcf36746`; only `contents/expoConfig` moved. Installed iOS builds stop
  receiving OTAs from this merge, so it ships with the next iOS store build, and any interim
  iOS OTA for `b0e905c3` is published from the commit before it.
- **No sign-in dead end on Android.** New `src/auth/signInProviders.ts` exports
  `hasAnySignInProvider` (iOS, where Apple exists, or a configured Google client id). Without
  one, Settings hides "Create an account" and Welcome hides "Already have an account? Sign in".
  iOS is unchanged. Android launches anonymous-only.
- **Android polish.** SignInSheet, GoogleReauthenticationSheet, AddRitualSheet and DaysSheet
  take `SafeAreaView` from `react-native-safe-area-context`: core's is iOS-only and a plain View
  on Android. The native view measures its own insets inside a Modal and needs no provider; on
  iOS it pads a page sheet as core's did. A source test keeps core's out; `vitest.setup.ts`
  stubs the module for jsdom. A pending payment (`PAYMENT_PENDING_ERROR`) now reads "Payment
  pending: Pro unlocks once Google Play confirms it." (the App Store on iOS) instead of
  "Purchase failed", via the pure `components/purchaseFailure.ts`. The Rate row's missing-link
  copy names no store. `ensureNotificationPermission()` creates the reminder channel first,
  since Android 13+ prompts only once a channel exists.
- **Sentry: `uid` is filtered.** `observability/sentryScrub.ts` adds `uid` to the content-key
  denylist, after the GoodParts copy (parity test). The migration-journal reports passed
  `{ uid, … }` into `extra`, which would have put User IDs under Analytics on the Play Data
  safety form. Exact key only: `ritualId`, `sourceUid` and the rest stay readable.
## 2026-09-30

- **Scrubber sanitizes spans and the transaction request; `email` is content (GOO-877).**
  `src/observability/sentryScrub.ts` takes the GoodParts copy's change, which its parity test
  requires. It now also scrubs a transaction's spans: each span's description and attributes, the trace context's root-span
  `data`, and the request's `url` and `query_string`. In `url`, `http.url`, `url.full`,
  `http.target`, `url.path` (any key ending in `url`), and in `http.query`, `url.query`,
  `http.fragment` and `url.fragment`, the values of `user_id`, `uid`, `token`, `access_token`,
  `refresh_token`, `apikey`, `api_key`, `key`, `signature`, `sig`, `code`, `email`, `phone` (and
  any `…token`, `…signature`, `…credential`, `…secret`, `…password`, `…apikey` name, or a content
  key) become `[Filtered]`, credentials before the host go, and every UUID becomes `[Filtered]`.
  UUIDs are masked because Supabase storage paths start with the auth uid; Sentry's span grouping
  parameterises ids anyway, so grouping loses nothing. The path and other parameters stay. Span
  attributes also go through the content-key denylist at any depth, plus those sensitive keys.
  `email` joins the content-key denylist. Scanning stays linear (index scans, one split, a
  fixed-width UUID pattern, input cut at `MAX_SCAN_CHARS`), with hostile-input timing tests.
  `beforeSendTransactionEvent` already calls `scrubEventSafely`. `src/` only: the runtime stays
  `ffe7ad89` (iOS) and `476eb73b` (Android), measured before and after.
  Review follow-ups: `QUOTED_FIELD_START` starts a match only where a hyphenated word does
  (`(?<![\w-])`), since a bare `\b` made `a-a-a-…` quadratic once every span description and
  span-data string went through `scrubText`; 300 hostile 16K spans now scrub in about 120 ms.
  Email addresses are filtered in free text, URL paths and PostgREST filters (bounded index scans
  from each `@`), and any key ending in `email` or `emailAddress` is content. Fetch, xhr and http
  breadcrumbs get the span URL treatment for `url`, `http.query` and `http.fragment`; in span data,
  breadcrumb data and request headers any string that looks like a URL is URL-sanitized at any
  depth. The request's tuple-form `query_string` and its headers are scrubbed (`Authorization` and
  `Cookie` filtered). Span descriptions mask `<sensitive>=value` outside a query, keeping
  SQLSTATE/PostgREST codes. Span URLs mask Firestore document paths and hash-route parameters, the
  trace context's `data` gets only the span pass, `gen_ai.*` message and instruction attributes are
  filtered, and a transaction that cannot be scrubbed is dropped rather than sent as a skeleton.
- **Sentry content scrubbing; replay off (SIM-237, port of GOO-865).** `src/observability/sentryScrub.ts`
  is a copy of GoodParts' scrubber, identical below the header but for quote style, which
  `sentryScrub.test.ts` checks against `apps/goodparts/src/services/sentryScrub.ts`. `App.tsx`
  runs every breadcrumb, event and transaction through it (`beforeBreadcrumb`, `beforeSend`,
  `beforeSendTransaction`), failing closed. The denylist gains ritual names and subtitles (`title`,
  `subtitle`, `n`, `sub`, a whole `ritual`), completion notes, Firestore document `fields` and
  REST values, and a FirebaseError's `customData`; Firestore document paths, which carry the user
  id, are cut from error text. Console breadcrumbs are dropped from release builds, since
  `reportHandledError` logs every caught value whole. Replay is refused (the `MobileReplay`
  integration filtered, both rates 0), traces drop from 0.2 to 0.05, and profiling stays off.
  Screenshots, the view hierarchy and default PII are off explicitly.
  It also filters Firestore's description of a rejected value (`but it was: …`, `Unsupported field
  value: …`), a bare `Failing row contains (…)` and the value of any `<content key>=`, each to the
  end of its line; completion notes are left to the `note` suffixes; and a fail-closed event keeps
  `debug_meta`, so it still symbolicates. The privacy contract test reads the `Sentry.init`
  options alone, and fails on any `@sentry/` import outside `observability/` other than
  `reportHandledError`'s `Sentry` namespace.
  `src/` and `App.tsx` only: the runtime stays `ffe7ad89` (iOS) and `476eb73b` (Android),
  measured before and after, so OTAs still reach build 26. Build 24 (1.0.0, runtime `40c58aba`)
  needs a cherry-pick onto a branch from `fa32e0c9` and its own OTA, which this change does not
  publish.

- **Dev and web dependency patch bumps (Dependabot #735).** `@typescript-eslint/eslint-plugin`
  8.70.1, `@vitest/coverage-v8` 5.0.2, `jsdom` 30.1.1 and `react-native-web` 0.21.3, plus their
  lockfile updates. Everything is test tooling or web-only, so the runtime stays `ffe7ad89` (iOS)
  and `476eb73b` (Android), measured after `npm ci`, and OTAs still reach build 26.
- **`@supabase/supabase-js` joins the repo-wide exact pin at 2.116.0 (GOO-793 hold).** The
  caret range `^2.116.0` let Dependabot #709 move Simple Rituals alone to 2.117.2, and the
  required pin check never saw it because Simple Rituals wasn't one of its homes. The
  package.json and lockfile are now homes in `backend/scripts/check-supabase-js-pins.mjs`, and
  the Simple Rituals Dependabot entry ignores the package at every version. The runtime stays
  `ffe7ad89` (iOS) and `476eb73b` (Android), measured before and after, so OTAs still reach
  build 26.
- **Unused native modules removed (GOO-798).** `react-native-gesture-handler` and `expo-blur`
  were declared but used nowhere: no import, no plugin, and nothing in the lockfile depends on
  them. Both are gone from package.json and the lockfile, which drops dead native code from the
  binary. It also takes the gesture-handler 2 → 3 step out of SR's SDK 58 upgrade. expo-doctor
  passes 21/21. Native, so it merges at the 1.0.2 cut.

- **Expo SDK 57 patch alignment for the 1.0.2 build (GOO-797).** `npx expo install --fix` moves
  every SDK-owned package to the current SDK 57 pins: expo 57.0.26, expo-updates 57.0.24, and
  expo-notifications 57.0.21, plus the rest of the expo-* set. expo-updates brings the
  path-separator traversal fix (57.0.14) and the iOS repairs for devices stuck in a launch loop
  after an interrupted OTA download (57.0.19), which matter for an app that lives on OTAs.
  `react-native` goes to the SDK's 0.86.3. The GOO-564 reason for holding 0.86.2 no longer
  applies, and GoodParts moved in #679. `npx expo install --check` is clean, expo-doctor passes
  21/21, and typescript 6.0.3, Sentry 7.11, async-storage 2.2.0 and gesture-handler 2.x are
  unchanged. Native, so it merges at the 1.0.2 cut.

- **Version 1.0.2 and a Node floor that matches the test stack (SIM-229).** `expo.version` goes
  to 1.0.2 for the next store build. `engines.node` goes from `>=22.13.0` to
  `^22.22.2 || ^24.15.0`, the range jsdom 30 requires. Both are fingerprint inputs, so this
  merges only at the 1.0.2 cut. Until then 1.0.1 keeps receiving OTAs on `ffe7ad89`.
- **Privacy manifest declares email address and purchase history (SIM-229).**
  `ios.privacyManifests.NSPrivacyCollectedDataTypes` adds `EmailAddress` (Sign in with Apple
  can share one, and the account keeps it) and `PurchaseHistory` (RevenueCat records the lifetime
  purchase against the account). Both are linked, not used for tracking, and declared for app
  functionality only, matching the App Store privacy label.
- **RevenueCat 10.2.0 → 10.10.2 for the 1.0.2 build (SIM-229).** `react-native-purchases` is
  pinned exactly to 10.10.2, and `react-native-purchases-ui` is removed: nothing imports it. The
  changelog shows no breaking change for this app: the iOS minimum stays 13.0 and there's no
  config-plugin change. 10.10.2 normalizes bridge errors to the `PurchasesError` shape, which
  keeps `userCancelled`. The Dependabot ignore stays, re-pointed to 1.0.2, so RevenueCat moves only
  with a store build. Native module, so this merges only at the 1.0.2 cut.
- **RevenueCat 10.2.0 → 10.10.2 for the 1.0.2 build (SIM-229).** `react-native-purchases` and
  `-ui` go back to a caret range at the current release, and the Dependabot ignores that held
  them (#703) are lifted. The changelog shows no breaking change for this app: the iOS minimum
  stays 13.0 and there's no config-plugin change. 10.10.2 normalizes bridge errors to the
  `PurchasesError` shape, and `PaywallView` reads only `userCancelled`, which that shape keeps.
  Native module, so this merges only at the 1.0.2 cut.
- **Lint moves from ESLint to Biome (GOO-821).** `npm run lint` now runs the monorepo's root
  Biome (`biome.json`, pinned in `tools/biome`), and the ESLint, typescript-eslint, react and
  unicorn devDependencies are removed. Decision 019's size and shape rules keep their exact
  meaning. One component per file, 200 lines of *code* per file, and the `typeof … ===
  'undefined'` ban now live in `src/sourceShape.test.ts`, because Biome has no one-component
  rule and its file cap counts comments. Functions warn at 80 in Biome. The limits were set by
  hand, since `biome migrate` had turned 200 into 300 and 80 into 50. The Simple Rituals CI lint
  step installs the pinned Biome. `package.json` scripts are a fingerprint input, so this
  ships with a store build (SIM-229).
  Rebased over SIM-237: `src/observability/sentryScrub.ts` (609 code lines) is exempt from the
  line limit only, as its ESLint `max-lines` override was, because its parity test with the
  GoodParts copy forbids splitting it. Biome reports 0 errors on `src/observability/`.
- **RevenueCat pinned back to the version 1.0.1 shipped with, so OTAs reach the App Store build.**
  Dependabot's grouped bump (`93be70d9`) took `react-native-purchases` and `-ui` from 10.2.0 to
  10.10.1. Both are native modules, so the Expo fingerprint moved the iOS runtime from
  `ffe7ad89` (1.0.1, build 26) to `91623a2f`, and an `eas update` from main would have matched
  no installed binary. They're pinned exactly to 10.2.0, which restores `ffe7ad89` on iOS and
  `476eb73b` on Android (both checked against build 26's commit). Dependabot now ignores both;
  they move with the 1.0.2 store build (SIM-229).

- **Welcome back after a gap (SIM-188).** When nothing is kept today and the latest kept day is
  3 or more days ago, the Today hero greets: "Welcome back. Start with one." Below that sits one
  ritual (the first open Must, else the usual next) with only the complete action. For that
  session the screen stops counting. There is no hero tally or progress dots, no done-of-total in
  the tier headers, no postpone and no "after this" preview. The copy never says how long the
  person was away. It's derived from the completion record (`store/welcomeBack.ts`), so a new user
  never sees it and the first completion of the day ends it. `FocusedRitual` is extracted so both
  hero modes render the ritual the same way, and ADR 021 is amended.

- **Settings → Rate Simple Rituals now opens the App Store review form (SIM-228).** The row called
  `StoreReview.requestReview()` whenever it was available. That is the in-app sheet iOS rations
  (about three times a year, never again after a rating) and declines silently, so a tap usually
  did nothing. The row now always opens the `ios.appStoreUrl` product page with
  `action=write-review`, which is Apple's recommended target for a button. The old fallback opened
  the plain product page. A missing URL now explains itself instead of alerting with an empty
  message. The rationed sheet is left to app-initiated asks.
## 2026-09-29

- **The Today feed, Today tab and Packs view stop re-rendering on unrelated store writes (SIM-203).**
  `useTodayFeed`, `TodayTab` and `PacksView` called `useRitualStore()` with no selector, so any
  `set()` re-rendered them, including `completionSyncError`, `isSwitching` and `uid`, none of which
  they show. Each now selects only the fields it reads. `PacksView` reads `isSwitching` through
  `getState()` inside the tap handler. A render-count test on `useTodayFeed` locks this in: it went
  from 4 renders to 1 across three unrelated writes. No `useRitualStore()` call without a selector
  remains in `src/`.

- **Ask for an App Store rating after a moment of success (SIM-187).** Before this, the rating
  sheet was reachable only from a Settings row. Now it's requested on an all-clear: the tap that
  completes a window's last non-parked ritual, and only once that completion has saved. The person
  must have 7 or more kept days, and we ask at most once per app version (recorded before the
  sheet opens, since iOS rations it silently). The ask never happens before onboarding finishes,
  and never within 10 minutes of a purchase or restore. `StoreReview.isAvailableAsync()` is checked
  first, and the Settings row stays. `expo-store-review` was already a dependency, so this is OTA-safe.

- **Checking off a ritual now has a feel (SIM-186).** Each check or uncheck plays one light
  selection haptic. The tap that completes the last non-parked ritual in a window plays a success
  notification in its place, so it's still one haptic per tap. The haptic lives in the store's
  `toggleRitual`, so the hero's "Begin" and the row tap share it. Rollbacks never pass through
  there. `expo-haptics` was already a dependency, so there's no native change and this is OTA-safe.
  It still needs a check on a physical iPhone; the simulator has no haptics.

- **Coverage thresholds now protect something (SIM-208).** Measured coverage is statements
  86.09%, branches 80.15%, functions 84.06% and lines 87.24%, over 784 tests. The floors were
  15/5/15/15, and CI ran plain `npm test`, so they were never enforced. They are now 84/78/82/85,
  and the `simplerituals` job in `becomingone.yml` runs `npm run test:coverage`, so a real drop
  fails the check. No area is excluded on purpose. The 0%-covered files (`revenuecat/provider.tsx`,
  `hooks/useTodayFeed.ts`, `components/StatsView.tsx` and a few small ones) are real gaps, not
  flag-off exemptions.
## 2026-09-26

- **Welcome no longer promises a starter list while packs ship off by default (SIM-222).**
  The first-run screen now says setup starts with one ritual in the person's own words,
  matching the current packs-off onboarding path and the App Store listing. The Welcome
  screen test now locks that copy and asserts the stale starter-list promise stays gone.

- **SIM-220 tidy pass on the SIM-218 auth hardening.** The leftover review items from the
  returning-account switch landed without widening the feature:
  - Handled sign-in failures that never became a Firebase `AccountLinkError` now report the stage
    they came from — `link-precondition` or `supabase-link` — instead of the old catch-all
    `provider`.
  - A failed adopt that only moved the in-memory session no longer reports a clean switch; the app
    rolls the auth session back to the anonymous source and restores that library, so a failed
    switch leaves the library untouched.
  - The rollback path now checks the live auth session even when re-adopting the source uid throws;
    if the session is already back on the source account, the source library is restored
    immediately in the current session **and the journal is kept** until startup can confirm which
    auth session actually persisted.
  - If that rollback leaves the live auth session on the destination instead, the app finishes the
    merge and rebinds the store to that destination session instead of leaving auth and store state
    disagreeing. The journal is kept here too, so the next launch can still resolve whichever auth
    session really persisted.
  - ADR 023 now quotes the four-argument `reportHandledError` signature and records the `scope`
    passthrough used for sign-in fingerprints; ADR 029, the returning-account feature intent and
    the staged-journal pattern were updated to match the shipped behavior.
- A retained source-side journal now refreshes from the restored source account immediately, and
  later successful source-side writes refresh it again. A retry or a destination cold start
  therefore cannot replay the pre-restore snapshot over newer source edits.
- Those retained-journal refreshes now serialize through one queue, so an older snapshot cannot win
  a later race and overwrite a newer one. And if a post-commit journal refresh fails, the app now
  reports and retries the journal maintenance in the background instead of turning the already-
  committed user write into a visible failure.

- **Account deletion failures now reach Sentry with their failing step (SIM-213).**
  `useDeleteData` used to catch every deletion failure, alert "Deletion
  incomplete", and drop the error. Apple revoke outages therefore left no Sentry
  signal at all. The hook now remembers the last non-terminal deletion stage and
  reports a sanitized `DeletionFailure` tagged by step — revoke, remote data
  delete, auth delete, or the earlier verification stage — without forwarding
  tokens, emails or account ids. JS only, so it can ship over the air.

- **Review hardening on SIM-213.** `reportDeletionFailure.ts` no longer treats any
  well-shaped `Error.name` as safe. It now allowlists the known names this app
  can emit and collapses everything else to `unknown`, so a custom name cannot
  leave the device in the synthesized failure detail or Sentry
  `extra.errorType`.
## 2026-09-27

- **SIM-198: Simple Rituals now honors the OS reduce-motion preference.**
  The app now reads `AccessibilityInfo.isReduceMotionEnabled()` through one shared hook, follows
  later OS preference changes in-session, and gates the shipped transform-heavy motion through it.
  `PackPreviewSheet` now switches instantly instead of animating translateY and scrim opacity when
  reduced motion is on; every shipped sheet-style `Modal` falls back from `slide` to `none`; and
  the shared `Touchable` keeps its tint but drops the pressed scale transform for people who have
  asked the OS for less motion. The accessibility feature intent, touchable pattern, and the
  relevant ADRs were updated alongside a new anti-pattern covering unconditional motion.

- **SIM-196 replaced `TouchableOpacity` with one shared touchable primitive.**
  Simple Rituals now routes every shipped control through one `Pressable`-based
  `Touchable` wrapper, so pressed actions share the same scale-and-tint feedback,
  disabled actions share one visual treatment, and keyboard focus now gets a visible
  ring. `TouchableOpacity` is gone from `src/`, the new primitive has its own test
  coverage, and the accessibility pattern / feature intent / ADRs were updated with
  the shared contract.

- **Shipping touch targets now meet the 44pt floor on the known Simple Rituals offenders (SIM-200).**
  The morning / afternoon / evening pills in `TopBar` now declare a 44pt minimum height; the
  `DaysSheet` close and month-navigation buttons are 44×44; the `PaywallView` close and restore
  controls are at least 44pt tall; and `UpdateBanner`'s reload and dismiss actions now match the
  comment the banner used to over-claim. The regression coverage stays light: the existing
  component tests now assert the size contract directly.

- **SIM-199 text contrast pass for neutral copy and glyph labels.** The neutral text ladder is
  now solid and contrast-checked: `Colors.textMuted`, `textSecondary`, and `textTertiary` all
  clear the normal-size WCAG floor on the shipped Simple Rituals text surfaces, `textInkLight`
  and `error` were removed so they cannot be adopted below that floor, and
  `colors.test.ts` now both calculates the ratios and scans `src/components/` for inline neutral
  `rgba(30,30,30,...)` text-color literals. The component tree was moved onto the shared tokens,
  including the Settings, Packs, Days, onboarding, paywall, and feed surfaces that had been
  bypassing them.

- **Google reauthentication sheet failures now report as `reauthenticating` too (SIM-213).**
  The delete hook already reported failures after `continueWithGoogle()` entered the
  ordered deletion flow, but a non-cancel error from the Google verification sheet
  took the separate `handleGoogleError` branch, which only alerted "Verification
  failed". That branch now routes through `reportDeletionFailure('reauthenticating', …)`
  before alerting, so the last pre-delete Google verification failure also reaches
  Sentry without forwarding a raw error message, token, email, or uid. A hook
  regression test locks the branch in.

- **The fail-closed unsupported-provider path reports too (SIM-213).**
  `beginDelete()` verifies the provider before it calls `runDelete()`, and its
  documented unsupported-provider refusal was still caught in a separate branch
  that only showed "Deletion unavailable". That catch now reports through
  `reportDeletionFailure('unknown', …)` before alerting, so the last remaining
  pre-delete refusal is observable in Sentry without widening the payload.
## 2026-09-24

- **Version 1.0.1.** App Store Connect accepts no more builds for 1.0.0 once it is released, so
  the SIM-218 TestFlight build (EAS build 25, 1.0.0) was refused with
  `SUBMISSION_SERVICE_IOS_OLD_APP_VERSION`. `expo.version` is a fingerprint input: at 1.0.1 the
  runtime is `ffe7ad89…`, not build 24's `40c58aba…`. So an OTA for build 24 must be published
  from a commit that still says 1.0.0. `fa32e0c9` is the last such commit on `main`, and it has
  the SIM-218 fix. Later OTAs for 1.0.0 need a branch cut from it.
- **Sign in with Apple now reaches an existing account (SIM-218).** On build 24, every returning
  Apple user got "Sign-in failed". The link spent the single-use Apple token. The switch re-sent
  it, and Firebase refused it with `auth/missing-or-invalid-nonce` after the anonymous library had
  already been deleted, so the library was restored. The fix:
  - The link asks for the IdP credential, and the switch uses the conflict's pendingToken.
  - The existing account is proven on a separate in-memory sign-in before anything is deleted.
  - The one Apple prompt and all copy are unchanged.
- **Every sign-in failure except a cancel now reaches Sentry**, as a sanitized `SignInFailure`. It
  carries the stage, the code and yes/no facts, never tokens or the email.
- New decision 029 supersedes decision 008's credential choice and delete-before-sign-in order.
  `SPEC.md` V8 and §B, the staged-journal pattern and a new anti-pattern record the change.
- **Review hardening of the same switch.** A retry after a failed restore now puts the journalled
  library back before it takes a new snapshot, instead of saving a partial one over the only full
  copy. Every migration read (snapshot, delete enumeration, merge, verify) goes to the server, so
  an offline window after the sign-in fails the switch before anything is deleted instead of
  moving an empty library.
- JS only, and the runtime version is unchanged (`40c58aba…`), so it can reach build 24 as an OTA
  published from `fa32e0c9` (see the 1.0.1 entry above).
## 2026-09-26

- **Account deletion now settles the whole remote sweep before failing (SIM-219).** `deleteAllUserData`
  used `Promise.all` per subcollection, so one rejected document delete stopped the loop before the
  remaining subcollections were even attempted. The sweep now waits for every issued delete in each
  subcollection to settle, keeps going, and then rethrows the first failure. The app still reports
  "Deletion incomplete", but a retry no longer starts from an avoidably shorter list.
## 2026-09-23

- Account deletion for Apple-linked people stopped working in the shipped app: every Cloud
  Function in `goodparts-prod` was deleted, the revoke endpoint included, and deletion failed
  closed with "Deletion incomplete". The endpoint and the Firestore rules are restored to the
  monorepo's `backend/firebase/` (SIM-212), with the profile owner-delete rule the deletion
  sweep needs. Both are pending deploy, rules first.
- New decision 028 supersedes 027: the rules and their tests, and the revoke function, now live
  in the monorepo. Decision 010 records the outage as an outcome, and `SPEC.md` I.revoke,
  `AGENTS.md` and the rules audit point at the new home.
- The rules suite's deletion sweep now lists each collection before deleting from it, as
  `dataReset.ts` does. Audit finding F5 records that profile owner-delete lets the owner reset
  the server-managed profile fields, which nothing reads today.
## 2026-09-22

- Google sign-in now self-disables unless the current platform's OAuth client ID is configured.
- Reminder cancellation now serializes with rescheduling, so an in-flight schedule cannot outlive a disable or account deletion.
- Onboarding Skip now shares the terminal-write guard and stays accessibly disabled until setup persistence finishes.
## [Current State] - Context Mesh Added

### Existing Features (documented)

- Instant start without signup
- Optional account linking
- Returning-account restore and merge
- Permanent account deletion
- The day's ritual feed
- Morning, afternoon and evening windows
- Create, edit, move and delete rituals
- Curated ritual sets (built, ships behind a default-off build flag)
- Kept days, gaps, and consistency over time (calendar shipped; stats behind a
  default-off build flag)
- One-time full-day unlock
- Gentle nudges
- Guided first-run setup
- Recoverable startup and honest save failures
- Quiet settings, legal and support
- Assistive-technology-navigable interface

### Tech Stack (documented)

- Expo SDK 57 / React Native / TypeScript stack with generated native projects
- Anonymous-first auth, persisted on device, with optional provider linking
- Per-day completion is derived, keyed by a local-time date id, never persisted
  on the ritual
- Optimistic store state with merge-aware rollback, and derived reads through
  memoized selectors
- Serialize writes per target, deadline every write, and order destructive
  replaces write-before-delete
- Everything reaches persistence through a thin flag-dispatching facade
- Firestore remains the production backend; the alternate backend ships
  hard-disabled
- A known credential becomes a restore, driven by a durable journal with
  existing-first merge and read-back verification
- Account deletion as an ordered state machine with injected side effects
- Apple token revocation runs on a server endpoint, never in the client
- RevenueCat for purchases, allowlisted to one lifetime product, bound to the
  account uid
- One pure function decides which parts of the day are unlocked
- Reminders are on-device only, replaced wholesale, with a switch that reports
  the OS state
- Configuration self-disables its feature, and a build-time preflight blocks a
  misconfigured release
- Setup leads with the person's own ritual, and guards the destructive
  starter-list write twice
- A one-useState navigation shell over five explicit startup states
- Hand-rolled design tokens, one light theme, and hand-drawn controls instead
  of libraries
- Every touchable declares its role, label and state inline
- A hard 200-line file cap, one component per file, and growth behind hooks
- One test runner: Vitest in jsdom over a react-native-web alias, module mocks,
  and a single device smoke flow

### Patterns Identified

- Flag-dispatching backend facade
- Self-disabling config and pure gate modules
- Derive per-day state by overlaying, never by persisting
- Stamp derived per-day state with its day, and guard at the write choke point
- Optimistic update, await the write, roll back merge-aware
- Keyed promise-chain write queue with a deadline on every write
- Crash-safe replace: write all new, then best-effort remove old
- Staged durable journal with restore, existing-first merge and read-back
  verification
- Ordered destructive flow with injected side effects and a re-entrancy guard
- Hooks that own screen state, busy state, and effect-following toggles
- Catalog allowlist enforced at both the render and the purchase boundary
- Accessible touchable declaration, doubling as the test selector
- Design-token imports, a bottom StyleSheet block, and the house typographic
  motifs
- Component test through the react-native-web alias
- Hoisted module mocks for backends, native modules, hooks and build scripts

---

*Context Mesh added: 2026-08-04*

*This changelog documents the state when Context Mesh was added.*

*Future changes will be tracked below.*
## Related

- [Project Intent](../intent/project-intent.md)
## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Seeded from the Context Mesh extraction index. Each bullet
  corresponds to a file in `intent/`, `decisions/` or `knowledge/patterns/`.
  Entries for future work are appended beneath the footer above.

---
## 2026-08-05 — One Today hero

### Removed
- `SundialHero`, `RingHero`, `settings/HeroGlyph`, the "TODAY'S VIEW" picker in
  `SettingsView`, and the `heroVariant` / `setHeroVariant` / `HeroVariant` surface in the
  store. `TodayTab` renders `NextRitualHero` unconditionally.

### Why
Two of the three heroes misrepresented state — `RingHero` quantised progress to quarters,
and `SundialHero` labelled its axis in clock time while driving the sun from `done/total`.
Neither carried revenue weight, and a hero picker changes what the primary screen *is*,
which is the one thing minimalist products hold stable. Recorded in
[Decision: One Today hero, chosen by us](../decisions/021-one-today-hero-no-picker.md).

### Consequences
- SIM-175 (persist the hero variant) is obsolete — there is no longer a choice to persist.
- SIM-179 and SIM-180 close as won't-do, removing the only reason to add `react-native-svg`.
- Docs corrected for the deletion: decisions 017 and 019, and the `async-state-hook` and
  `rn-web-component-test` patterns, all referenced components or code that no longer exist.

---
## 2026-08-05 — Four-step onboarding

### Changed
- Onboarding is four steps (Welcome, Pack, Done, Notify); `PhilosophyScreen` and
  `TimesScreen` are deleted. Reminder windows are inferred from the window of the ritual
  the person chose rather than toggled on their own step, the pack step honours
  `isPacksEnabled`, and the notify step is terminal.
- Named the five remaining onboarding touchables, completing the accessibility sweep
  that [Decision: Explicit accessibility on every touchable](../decisions/018-explicit-accessibility-on-every-touchable.md)
  requires. Repo-wide gaps 13 → 8; the rest sit behind `packs: false`.

### Note on the docs
`intent/feature-guided-first-run-setup.md` and
[Decision: Onboarding leads with the person's own ritual](../decisions/015-onboarding-custom-first-with-destructive-guard.md)
already described this four-step flow — they were extracted while it existed only as
uncommitted work, so they ran ahead of `main`. This entry is the point where the code
catches up with them; no rewrite was needed.

---
## 2026-08-05 — Brand mark and launch screen

### Changed
- Replaced Expo's scaffold art on both first-impression surfaces. The launch screen is the
  `Simple / Rituals.` wordmark in `charcoal` on `backgroundBase` with the period in `sage`;
  the app icon is a serif `S.` in `cream` on `forest`. iOS uses the iOS 26 `.icon` bundle,
  Android the three adaptive layers, per
  [Decision: Brand mark and launch screen as native assets](../decisions/022-brand-mark-and-launch-screen.md).
- `assets/splash-icon.png` deleted; `assets/icon.png` kept opaque (the App Store rejects an
  alpha channel).

### Learned the hard way
Two defects shipped past every automated gate and were caught only by looking at the device:

- The new splash **never reached the binary**. `expo run:ios` reuses an existing `ios/`, and
  splash art is baked in at prebuild time, so the app launched with placeholder art dated
  weeks earlier — no error, no warning.
- The icon rendered **near-blank**. The `.icon` layer PNG was transparent while `icon.json`
  still said `"fill": "automatic"`, so iOS supplied a light background and the `cream` glyph
  disappeared into it.

Both are recorded in
[Anti-pattern: Stale native assets survive an incremental prebuild](../knowledge/anti-patterns/stale-native-assets-survive-incremental-prebuild.md),
along with the rule they share: for anything whose only correct output is visual, a rendered
preview is not evidence.

---
## 2026-08-05 — Pre-submission audit fixes

### Changed
- **Handled failures now reach Sentry.** Thirteen enabled-path catch sites logged only to
  `console.error`, which is invisible in a release build — so a failed purchase, deletion or
  ritual sync produced no signal at all. All now route through
  `src/utils/reportHandledError.ts`, per
  [Decision: Handled failures are reported, not just logged](../decisions/023-report-handled-errors-to-sentry.md).
- **The privacy manifest declares what the app collects.** `NSPrivacyCollectedDataTypes` was
  empty while the app writes `users/{uid}/rituals` and `users/{uid}/completions` with the uid
  embedded. Declared user ID, other user content, and product interaction — all linked, none
  tracking — via `ios.privacyManifests` in `app.json`, and verified against the file Expo
  actually generates rather than the config that requests it.
- App Store Connect version record renamed `1.0` → `1.0.0` to match every uploaded build. ASC
  only offers builds whose `CFBundleShortVersionString` matches the version record, so no
  build could be attached until these agreed.
- `npm run test:e2e` and `npm run test:smoke` now exist; both are release gates, not PR CI,
  because each needs a booted simulator and a Release build.

### Corrected
Two statements in the repo were factually wrong and had been misleading readers:
- `AGENTS.md` claimed seven components "stay `it.todo` stubs". There are **zero** `it.todo`
  occurrences in `src/` and all seven have real test files — it was instructing agents not to
  write tests that already exist.
- `DayDetailCard.tsx` said "Per-ritual history is not persisted". It is: every completion doc
  carries `completedIds` (`src/firebase/writes.ts`). The real constraint is that ritual
  definitions are not versioned, so old ids cannot be resolved to names. Three independent
  analyses reached the wrong conclusion from that comment.

- **Source maps now upload on production builds.** `SENTRY_DISABLE_AUTO_UPLOAD: "true"` is
  removed from the `production` EAS profile; it stays on `development` and `preview`, where
  it keeps local builds from failing. Copying it to `production` was the original mistake —
  it would have made every release stack trace minified and unreadable. Unblocked by a
  `SENTRY_AUTH_TOKEN` account-scoped EAS secret; without one the upload phase fails the
  build outright, so the flag could not come off any earlier.

### Corrected the same day
Removing `SENTRY_DISABLE_AUTO_UPLOAD` turned out to be necessary but **not sufficient**.
Build 21 was cut with the flag off and `SENTRY_AUTH_TOKEN` present, succeeded, and shipped a
bundle with **no Sentry debug ID in it** — found by extracting `main.jsbundle` from the IPA.
Without a debug ID an uploaded source map cannot be matched to the bundle, so traces stay
minified. The build reports nothing wrong either way.

The repo had no `metro.config.js`, so Expo's default Metro config was used and Sentry's
serializer never ran. Added one built on `getSentryExpoConfig`. Verified by local export:
zero `sentry-dbid-*` markers before, one real ID after.

### Still open
That a real error symbolicates end-to-end in Sentry. The bundle now carries a debug ID and
upload is enabled, but only a triggered error on a shipped build proves the full chain.

---
## 2026-08-06 — Ritual editor toolbar, Feather icons

### Changed
- **Delete moved out from under the keyboard.** The ritual editor's delete button sat at the
  bottom of the scroll content, below the note — so the keyboard covered it exactly when
  someone was editing a ritual's name. It is now a trash icon in the sheet's toolbar, and the
  toolbar itself moved *outside* the `ScrollView` so Cancel / Delete / Save stay put whatever
  the keyboard does. The icon is grouped with Cancel rather than beside Save, keeping the
  destructive action away from the primary one; the confirmation alert is unchanged.
- **Colour emoji replaced with Feather icons**, per
  [Decision: Feather icons for affordances, emoji for nothing](../decisions/024-feather-icons-over-emoji.md).
  `📅 🔒 🔔 📄 🗑 📖` and `✉️` rendered as full-colour stickers on iOS next to a serif
  wordmark and could not be tinted. Nine call sites across `TopBar`, `SettingsView`,
  `settings/Row`, `settings/SettingsDaysRow`, `LockedWindowState`, `TabBar` and
  `components/tabs.ts` now use `@expo/vector-icons` Feather, tinted from tokens.
- `Row.icon` and `TabDef.icon` are typed as Feather glyph names, so a typo is a compile
  error rather than a blank row. `tabs.ts` stays runtime-pure via a type-only import.
- `Colors.destructive` (`#A33A32`) added — it was a hardcoded literal in the delete button.

### Learned
Two test-infrastructure notes, both the same shape as the Sentry stub:
- `@expo/vector-icons` resolves `createIconSet` without a file extension, which only Metro
  follows. Under Node ESM it throws at *import* time and takes the entire suite file down —
  7 files stopped loading at once, which reads as 46 missing tests rather than an error.
- The stub renders a hidden `[data-icon]` marker rather than `null`. Returning `null` would
  have quietly deleted TopBar's premium-lock coverage, since those tests assert an icon *is*
  shown. `aria-hidden` keeps it out of accessible names, which is what the `Row` tests assert.

---
## 2026-08-07 — EAS Update

### Added
- **Over-the-air updates**, which the app had never had — `expo-updates` was absent, no
  `updates`/`runtimeVersion` config existed, no channels were declared, and the generated
  `Expo.plist` read `EXUpdatesEnabled: false`. Per
  [Decision: EAS Update, gated by a fingerprint runtime version](../decisions/025-eas-update-fingerprint-runtime.md).
- `runtimeVersion` uses the **`fingerprint`** policy so an update can never reach a binary
  whose native code differs. Verified by measurement, not assumption: a JS-only edit leaves
  the fingerprint identical (update allowed) while a native config change moves it (update
  blocked).
- One channel per build profile: `development`, `preview`, `production`.

### Changed
- `expo` 57.0.10 → 57.0.11 and `expo-notifications` 57.0.8 → 57.0.9, restoring
  `expo-doctor` to 20/20. Folded in here rather than split out because this change already
  forces a rebuild, and a release-affecting PR cannot claim its own Definition of Done with
  a failing doctor check. `expo-notifications` 57.0.9 fixes an Android crash on notification
  tap and a web crash when browser storage is blocked — neither affects the iOS submission.

### Watch out
`eas update:configure` writes `runtimeVersion: { policy: "appVersion" }` by default and
overwrites whatever was there. It did exactly that here and had to be corrected by hand.
Re-check the policy after ever running that command.

### Still unproven
That an update actually **reaches** an installed binary. Publishing one proves nothing about
delivery — that needs a build carrying `expo-updates`, installed on a device, with an update
published to its channel and observed to arrive. Build 22 and earlier can never receive one:
`expo-updates` is native, so coverage starts with the next build.

### Update-apply policy (same change)
- **A downloaded update is offered, never taken.** Nothing reloads automatically. A thin
  dismissible banner offers "Reload now"; ignore it and the update lands on the next cold
  start regardless. A banner rather than a modal because a fifteen-second ritual check-in is
  the wrong moment to demand a decision — and the editor is a `pageSheet` Modal, so the banner
  is unreachable while someone is typing a ritual name.
- `reloadForUpdate` drains the completion write queue before restarting the runtime.
  `reloadAsync` destroys the JS runtime, and a write still in flight would take a just-ticked
  ritual with it, silently.
- **Foreground checks added**, which is the part that actually matters.
  `EXUpdatesCheckOnLaunch: ALWAYS` fires on cold start only, and this app is opened for
  seconds and backgrounded; iOS can keep it resident for days, so a launch-only check would
  leave a resident app never seeing an update. `useOTAUpdates` re-checks on every foreground,
  throttled to 15 minutes.
- Decided by surveying the org's other Expo apps rather than by preference. **No app reloads
  automatically**, but they split on offering it: `wafflecamp-mobile` shows a dialog with an
  explicit Update button, `cutengine` shows an informational banner, `goodparts` does nothing
  and waits for the next cold start. This app follows `goodparts` — a fifteen-second ritual
  check-in is the wrong moment for a modal about app updates. `src/updates/otaUpdates.ts`
  mirrors goodparts' service, and a test asserts `reloadAsync` is never called so the policy
  cannot be quietly reversed. 15 new tests, suite 522 → 537.

---
## 2026-08-07 — Settings footer

### Changed
- The Settings footer read `SimpleRituals v1.0.0 · Expo SDK 57`. The version comes from
  `Constants.expoConfig.version`, but the SDK half was a string literal with no source of
  truth — the first SDK bump would have made it silently wrong. It also exposed build-stack
  detail that nobody reading Settings has any use for. Now just the version.
- Two tests guard it: one asserts the version renders, one asserts nothing matching
  `/Expo SDK/i` does. Verified both fail if the string is put back.

---
## 2026-08-07 — App Store listing, and three defects the listing audit surfaced

### Changed
- **App Store listing rewritten.** Keywords 75 → 100/100 characters with zero token overlap
  against the app name or subtitle (`rituals` had been duplicating the name, spending a slot
  for nothing); description 642 → 3856/4000; promotional text 49 → 162/170; subtitle
  "Small rituals, calmer days" → "Three windows. No streaks."; categories set to
  PRODUCTIVITY / LIFESTYLE. `meditation` and `wellness` were dropped as unwinnable head terms
  that also misdescribe the product.
- **App display name is now "Simple Rituals"** (`app.json` `expo.name`, previously
  `SimpleRituals`). The store listing has always read "Simple Rituals", and a home-screen name
  that differs from the store name is Guideline 2.3.8. `slug` and `scheme` are identity keys
  and were deliberately left alone. User-facing copy followed: the Settings footer and Rate
  row, the first-run notification preview, the notifications-denied alert, and the support
  email subject. **This is a native change — it needs a new build and cannot ship over OTA.**
- **The paywall says "Apple Account", not "Apple ID"** — Apple retired that name, and the new
  description states the purchase is "charged once to your Apple Account".

### Fixed
- **Reminders no longer fire for a window the person cannot open.** `useNudgesToggle`
  scheduled from `getEnabledWindows()`, which defaults to all three windows and knows nothing
  about entitlement — so a free user turning on nudges was scheduled 12:00 and 19:00 reminders
  for windows the paywall would then refuse to open. Two notifications a day advertising a
  purchase is the opposite of what this product is. `filterUnlockedWindows` now intersects the
  saved preferences with `isWindowUnlocked` at schedule time (the only moment the decision can
  be made — a scheduled local notification fires whether or not the app is running), and an
  entitlement change re-schedules so a purchase adds the windows immediately. Stored
  preferences are never rewritten, so an evening nudge chosen before buying starts working the
  moment it becomes available. See
  [ADR 026](../decisions/026-reminders-never-fire-for-locked-windows.md).
- **First-run no longer previews nudge times that never arrive.** `NotifyScreen` hardcoded
  `13:00` and `19:30`; the scheduler fires afternoon at `12:00` and evening at `19:00`. Two
  copies of the same fact, and the one people read first was wrong — it also contradicted the
  feature intent ("6:00, 12:00 and 19:00") and the App Store description. `WINDOW_START` and
  `windowStartLabel` now live in `src/data/rituals.ts`; `scheduler.ts` re-exports the constant
  and `NotifyScreen` derives the label, so there is no second copy to drift. Found by rendering
  the App Store screenshots and reading them against the source — **the existing tests asserted
  `13:00` and `19:30`, so they had locked the defect in.**

### Verified, not changed
- The claim that the paywall could surface a renewing product was **wrong**. `provider.tsx`
  already routes offerings through `filterLifetimePackages`, and `isLifetimePackage` requires
  `productCategory === 'NON_SUBSCRIPTION'`. Nothing renewing can reach the paywall.
- Description facts were checked against source rather than trusted: window times match
  `TIMES` in `src/data/rituals.ts` verbatim, and `shouldPlaySound: false` /
  `shouldSetBadge: false` back the "no sound and no badge" claim.

### Learned
- `Platform.select` copy is unreachable under the react-native-web test alias — `Platform.OS`
  is always `'web'`, so only the fallback branch renders and a negative assertion passes for
  the wrong reason. Platform-varying strings now live in a pure OS-taking function
  (`paywallLegal.ts`). See
  [Anti-pattern](../knowledge/anti-patterns/platform-select-is-unreachable-under-the-web-test-alias.md).
- `asc metadata push` reported `errors: none` while Apple rejected the whole PATCH, because it
  batched `whatsNew` — which **cannot be edited on an initial release** — with the other
  fields. The failure was only visible by reading the values back. Never trust that command's
  success output; verify with `asc localizations list`.

Suite 537 → 562 tests, 89 files. `npm run typecheck`, `npm run lint` (0 errors) and
`npm test` all green.
