# Decision: Simple Rituals adopts the UIScene lifecycle on SDK 57 through expo-build-properties

## Context
Build 30 (1.0.3) crashed at launch on iOS 27 on 2026-10-17: `EXC_BREAKPOINT` in UIKit
`_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`. EAS had moved `ios.image: "latest"`
to Xcode 27.1, and an app linked against the iOS 27 SDK that keeps the application-based life cycle
traps on iOS 27. The stopgap pinned every profile to `macos-tahoe-26.5-xcode-26.6` (SIM-241). Apple
requires App Store uploads to be built with the iOS 27 SDK from April 2027, so the pin had a
deadline (SIM-253).

Expo 57's prebuild emits no scene manifest and no scene delegate on its own: a baseline prebuild of
this app on 2026-10-31 carried zero `UIApplicationSceneManifest`. But `expo` 57.0.23 and newer ship
`ExpoAppSceneDelegate` and `SceneEventForwarder` natively, and `expo-build-properties` 57.0.22 adds
`ios.enableSceneSupport`, which turns them on. SDK 58's template generates `SceneDelegate.swift`
itself; BecomingOne and Shanks take that path (decision 022, SAT-154). Simple Rituals stays on the
Expo 57 pins, so the property is its way.

## Decision
- `expo-build-properties ~57.0.22` joins the dependencies, plugin only, no native code. `app.json`
  gains `["expo-build-properties", { "ios": { "enableSceneSupport": true } }]`.
- Prebuild then makes `AppDelegate` conform to `ExpoReactNativeFactoryProvider`, drops the
  `UIWindow`/`startReactNative` block, and writes a scene manifest with
  `UISceneDelegateClassName: EXExpoAppSceneDelegate` and `UIApplicationSupportsMultipleScenes: false`
  into `Info.plist`. Verified on the generated project; the app has no custom `AppDelegate`, so the
  plugin's template match holds.
- `eas.json` moves every profile from `macos-tahoe-26.5-xcode-26.6` to `macos-tahoe-26.6-xcode-27.1`,
  the image build 30 broke on. Still a full name, never `latest`.
- No JS changes. The app reads no cold-start URL (`Linking.getInitialURL` is unused) and registers no
  notification-response listener; its `AppState` hooks (`useOTAUpdates`, `useNudgesToggle`) ride
  UIKit's application notifications, which still fire under scenes.

## Consequences
- The fingerprint moves on both platforms: the plugin's files and the `app.json` entry are
  `expoConfigPlugins` sources regardless of platform. iOS `9b005c23` → `7f9c2921` (94 → 103 sources)
  with the plugin and the `eas.json` pin; Android `98c676c7` → `7dd15091` (96 → 106). This ships
  as a store build on both platforms. No Simple Rituals OTA may be published on the new runtime
  until a binary exists on it; the app has no OTA automation (no `.eas/workflows`, no GitHub job),
  so nothing publishes on merge.
- The iOS 27 launch check is a TestFlight build from the Xcode 27.1 image on an iOS 27 device. A
  local Release build against the iOS 27.2 SDK on an iOS 26.5 simulator exercises the scene
  lifecycle itself (the manifest is active on 26 too) but not the trap.
- When Simple Rituals moves to SDK 58, prebuild warns that the property is redundant; remove it then.

## Alternatives Considered
- SDK 58 now. An off-pin upgrade, against the Expo 57 pin policy, for one Info.plist key.
- Hand-written scene manifest without Expo's delegate. A black screen (expo/expo#50179).
- Keep the Xcode 26 pin. Defers the April 2027 deadline instead of meeting it.
