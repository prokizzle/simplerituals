# Decision: Expo SDK 57 / React Native / TypeScript stack with generated native projects

## Context
A solo-maintained iPhone-first habit app needs a cross-platform-capable codebase, a
hosted backend it does not have to operate, and a build pipeline that survives yearly
SDK upgrades without native merge conflicts. `SPEC.md` §G states the goal as shipping
production-ready iOS code plus an Android-compatible build on Expo SDK 57, and §C1
pins the runtime floor: "Expo SDK 57 stable only; React Native 0.86; React 19.2.3;
Node ≥22.13." §C13 scopes the first release to iPhone, with iPad unsupported and
Android production build/QA deferred but export and type compatibility required.
(Superseded for Android on 2026-10-01, SIM-229: Android launches from the 1.0.2 commit,
anonymous-only, with its own production preflight and native config.)

## Decision
The stack, as declared in `package.json`, is Expo `~57.0.9`, React Native `0.86.2`,
and React `19.2.3`, compiled by TypeScript `~6.0.3`. The whole `tsconfig.json` is
six lines — it extends `expo/tsconfig.base` and adds exactly one option,
`"strict": true`.

State is Zustand (`zustand ^5.0.14`) with `reselect ^5.2.0` selectors; persistence is
Firebase (`firebase ^12.14.0`) against the shared `goodparts-prod` Firestore project;
purchases are RevenueCat (`react-native-purchases ^10.2.0`); tests are Vitest
(`vitest ^4.1.8`). `xstate` and `@xstate/react` were installed for an unwired machine
under `src/machines/`; SIM-204 removed the machine and both packages (see Decision 004).

`ios/` and `android/` are gitignored — `.gitignore` ends with a `# generated native
folders` section listing `/ios` and `/android` — and are owned by Continuous Native
Generation. `SPEC.md` §C3: "CNG owns gitignored `ios/` + `android/`; regenerate via
`npx expo prebuild --clean`; ⊥ hand-edit/commit generated files." All native
configuration therefore lives in `app.json`: the `plugins` array (`expo-font`,
`expo-splash-screen`, `expo-web-browser`, `expo-apple-authentication`,
`expo-notifications`, `@sentry/react-native`, `expo-status-bar`), the `ios` block
(`supportsTablet: false`, `usesAppleSignIn: true`, bundle id
`com.feelingmindful.simplerituals`), the `android` block, and `extra`.

Builds go through three EAS profiles in `eas.json`. `development`
(`developmentClient: true`) and `preview` are both `distribution: "internal"` and
both set `ios.simulator: false`. `production` sets `autoIncrement: true` and pins
`env.EXPO_PUBLIC_USE_SUPABASE: "false"`. All three set
`SENTRY_DISABLE_AUTO_UPLOAD: "true"`; the CLI block requires `>= 14.0.0` and
`appVersionSource: "remote"`. The Node floor is declared in `package.json`
`engines`: `"node": ">=22.13.0"`.

## Rationale
Inheriting Expo's base tsconfig means an SDK bump brings the correct compiler
settings with it; adding only `strict` keeps the local surface to the one decision
that is genuinely ours, and there is nothing else in the file to drift.

Derived native projects turn an SDK upgrade into a config change plus a regenerate
rather than a native merge. `SPEC.md` §R3 records that "SDK 57 `expo prebuild` cleans
/regenerates native projects by default", and §T3 logged the upgrade task as "run
clean prebuild without committing native output". `AGENTS.md` opens with a standing
warning — "Expo HAS CHANGED … Read the exact versioned docs … before writing any
Expo-API code" — naming Firebase v12 RN auth, the `expo-notifications` DAILY trigger
shape, and `expo-store-review` as things that broke across the upgrade. A codebase
that regenerates its native layer absorbs those changes as config edits.

Forcing `ios.simulator: false` on both internal profiles guarantees internal builds
run on a physical iPhone, which is the only place the native features can be
exercised at all. `AGENTS.md`: "Native auth/notifications/IAP need a dev build
(`eas build --profile development`) — they do NOT work in Expo Go." `SPEC.md` V21
makes physical-iPhone QA of provider link-switch, deletion/revocation, local
notifications, and lifetime purchase/restore a release invariant.

## Alternatives Considered
- **Bare workflow with committed native projects** — rejected: hand-edits to `ios/`
  and `android/` become invisible configuration drift, which is exactly what §C3
  forbids ("⊥ hand-edit/commit generated files").
- **A fully spelled-out tsconfig** — rejected: it would drift from Expo's per-SDK
  defaults, and the point of `extends: "expo/tsconfig.base"` is that the SDK owns
  those settings.
- **A single EAS profile with invocation-time overrides** — rejected: production
  would depend on the operator remembering flags. Instead the production profile
  itself pins `EXPO_PUBLIC_USE_SUPABASE: "false"` and `autoIncrement: true`.
- **Simulator dev builds** — rejected: they cannot validate the native auth,
  notification, and purchase features that the dev build exists to validate.

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: The day's ritual feed](../intent/feature-daily-ritual-feed.md)
- [Feature: Instant start without signup](../intent/feature-instant-start-without-signup.md)
- [Feature: Recoverable startup and honest save failures](../intent/feature-trustworthy-sync-and-startup.md)
- [Decision: Anonymous-first auth, persisted on device, with optional provider linking](002-anonymous-first-auth-with-optional-linking.md)
- [Decision: Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release](014-env-and-build-config-self-disable.md)
- [Decision: One test runner: Vitest in jsdom over a react-native-web alias, module mocks, and a single device smoke flow](020-vitest-jsdom-testing-strategy.md)
- [Decision: Reminders are on-device only, replaced wholesale, with a switch that reports the OS state](013-on-device-reminders.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
