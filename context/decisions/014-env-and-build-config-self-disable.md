# Decision: Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release

## Context
Several integrations need public client-side values supplied per build: the RevenueCat
SDK key, Google OAuth client ids, a Sentry DSN, an alternate backend URL and key. The
tempting shortcut — a sandbox or placeholder default in source — means a build that
forgot the real value still runs, just against the wrong project, and the failure
surfaces as corrupt data or lost purchases rather than as missing config.

Some values, though, are neither secret nor per-environment: legal URLs, the support
address, and which unfinished surfaces are on.

And a missing purchase key that is harmless in development is catastrophic in a store
submission. `SPEC.md` §C9: "iOS production ! `EXPO_PUBLIC_RC_IOS_KEY`; Google + Sentry
optional/self-disable; Firebase public prod config fallback allowed; private secrets ⊥
client." V20 restates it as an invariant.

## Decision
**Credential-ish values: env, static access, no fallback, presence-derived boolean.**

| Module | Reads | Exports |
|---|---|---|
| `src/revenuecat/config.ts` | `EXPO_PUBLIC_RC_IOS_KEY` / `_ANDROID_KEY` via `Platform.select` | `isRevenueCatConfigured` |
| `src/auth/googleConfig.ts` | `EXPO_PUBLIC_GOOGLE_{IOS,ANDROID,WEB}_CLIENT_ID` via `Platform.select` | `isGoogleConfigured` |
| `src/supabase/config.ts` | `EXPO_PUBLIC_SUPABASE_URL` / `_KEY` | `isSupabaseConfigured` |
| `src/supabase/linkingConfig.ts` | `EXPO_PUBLIC_SUPABASE_MANUAL_LINKING` | `isLinkingEnabled` |
| `src/backend/flags.ts` | `EXPO_PUBLIC_USE_SUPABASE` + `NODE_ENV` | `useSupabaseBackend` |
| `App.tsx` | `EXPO_PUBLIC_SENTRY_DSN` | (guards `Sentry.init`) |

Flags compare strictly with `=== 'true'` because Expo inlines env vars as strings.
`googleConfig.ts` states the contract: "There are intentionally NO fallback values:
Google sign-in stays disabled until these are configured rather than failing at
runtime with a fake client id." `revenuecat/config.ts` says the same for money: "if the
key is missing, RevenueCat is left unconfigured and the paywall reports itself
unavailable rather than silently running against a sandbox/test project in
production."

**Consumers branch on the boolean and the feature disappears.** `SettingsView` renders
the premium card and the "Restore lifetime purchase" row only under
`isRevenueCatConfigured`; `isWindowUnlocked` opens every window when it is false;
`SignInSheet` computes `googleEnabled = isGoogleConfigured && linkingActive` and shows
"Sign-in isn't available in this build yet." when no provider survives;
`useDeleteData` refuses the Google deletion path with an explanatory alert when
`!isGoogleConfigured`; `Sentry.init` simply never runs without a DSN
("Sentry.wrap is a no-op until Sentry.init runs").

**A hook that throws during render lives in its own leaf component.**
`GoogleSignInButton` owns `useGoogleSignIn` precisely because
"useIdTokenAuthRequest throws during render when the platform client id is unset, so
isolating the hook here keeps it from ever running in a build that hasn't set
EXPO_PUBLIC_GOOGLE_*". `SignInSheet.test.tsx` has the regression: "does not crash at
render when Google is unconfigured."

**Non-secret build config lives in `app.json` `extra`, read through `expo-constants`.**
`src/config/links.ts` reads `extra.legal.{privacyUrl,termsUrl}` defaulting to `''` and
`extra.supportEmail`, and exposes a guarded opener:

```ts
export async function openExternal(url: string, missingMessage: string): Promise<void> {
  if (!url) { Alert.alert('Not available', missingMessage); return; }
  ...
}
```

called as `openExternal(LINKS.privacy, 'The privacy policy link isn't configured
yet.')`. `src/config/featureFlags.ts` reads `extra.features` and coerces with strict
`=== true`:

```ts
export const isPacksEnabled = features.packs === true;
export const isStatsEnabled = features.stats === true;
export const isTabBarEnabled = features.tabBar === true;
```

`featureFlags.test.ts` covers the strictness case ("treats truthy-but-not-true values
as off"). In `app.json` today all three are `false`, and the legal URLs and
`supportEmail` are populated.

**`.env.example` lists every variable with no values**, annotated per-variable
("Required for iOS production purchases", "Optional … The feature self-disables when
unset").

**The counterweight: a build-time preflight.** `scripts/production-preflight.mjs` is
wired via `package.json`'s `"eas-build-pre-install": "npm run preflight:production"`
and exits non-zero when an iOS or Android production build lacks a non-blank purchase key
for its platform, or when any production build enables the alternate backend:

```js
if (iosProduction && !process.env.EXPO_PUBLIC_RC_IOS_KEY?.trim()) { ... }
if (androidProduction && !process.env.EXPO_PUBLIC_RC_ANDROID_KEY?.trim()) { ... }
if (production && process.env.EXPO_PUBLIC_USE_SUPABASE === 'true') { ... }
```

`src/config/productionPreflight.test.ts` spawns the script and asserts exit status and
stderr for each case. The Android key check was added for the Android launch (SIM-229): an
Android binary built without it would ship with purchases off, and adding the key later
by OTA would lock windows early users had been given for free.

The one deliberate exception to the no-fallback rule is the public Firebase production
config in `src/firebase/config.ts`, permitted by §C9 and V20.

## Rationale
A missing key should produce an obviously absent feature, not a silently wrong one. A
sandbox purchase key shipped to the App Store would take real purchases against a test
project; a placeholder OAuth client id would fail at redirect with an opaque error.

Presence-derived booleans make "is this build capable of X" a first-class testable
value that composes with the window gate — `isWindowUnlocked(window, isPro,
isRevenueCatConfigured)` in Decision 012 is that composition.

Google configuration is platform-specific: an ID for another platform does not
make the provider usable on this device, because `useIdTokenAuthRequest` requires
the current platform's client ID during render.

Self-disabling config then needs a counterweight at exactly one point, the release
boundary, or a forgotten variable becomes a shipped defect. A pre-install hook fails in
seconds, before compilation, naming the exact variable — `SPEC.md` V20: "iOS production
missing `EXPO_PUBLIC_RC_IOS_KEY` → preflight/build failure."

Splitting config by secrecy rather than by mechanism keeps reviewable values in a
reviewable file: legal URLs and feature flags belong in `app.json` where they show up
in a diff, while keys belong in the environment.

## Alternatives Considered
- **Sandbox or placeholder defaults in source** — rejected: a forgotten variable ships a
  wrong-project build that looks healthy.
- **Throwing at startup on a missing key** — rejected: it turns an optional integration
  into a hard launch failure and makes local development require every credential.
- **A remote-config service** — rejected: it needs its own key, so the bootstrap problem
  recurs one level down.
- **Feature flags in env** — rejected: they are not secret, and they would be missing
  from a plain `npm start`; `app.json extra` gives them a committed default.
- **A runtime assertion instead of a preflight** — rejected: it fails after submission, on
  a user's device.
- **Relying on a release checklist** — rejected: `AGENTS.md` still carries a manual
  "Before a store build" list, and `SPEC.md` §T19 records adding the preflight as
  remediation.

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Optional account linking](../intent/feature-optional-account-linking.md)
- [Feature: One-time full-day unlock](../intent/feature-full-day-unlock.md)
- [Feature: Quiet settings, legal and support](../intent/feature-quiet-settings-and-support.md)
- [Feature: Curated ritual sets](../intent/feature-ritual-packs.md)
- [Decision: RevenueCat for purchases, allowlisted to one lifetime product, bound to the account uid](011-revenuecat-lifetime-only-and-uid-bound.md)
- [Decision: One pure function decides which parts of the day are unlocked](012-window-gate-single-source-of-truth.md)
- [Decision: Firestore remains the production backend; the alternate backend ships hard-disabled](007-firebase-ships-supabase-gated-off.md)
- [Decision: A one-useState navigation shell over five explicit startup states](016-local-state-shell-and-startup-states.md)
- [Decision: Expo SDK 57 / React Native / TypeScript stack with generated native projects](001-expo-react-native-typescript-stack.md)
- [Decision: Anonymous-first auth, persisted on device, with optional provider linking](002-anonymous-first-auth-with-optional-linking.md)
- [Decision: Account deletion as an ordered state machine with injected side effects](009-provider-aware-deletion-state-machine.md)
- [Decision: Setup leads with the person's own ritual, and guards the destructive starter-list write twice](015-onboarding-custom-first-with-destructive-guard.md)
- [Pattern: Self-disabling config and pure gate modules](../knowledge/patterns/env-self-disable-config-module.md)
- [Pattern: Flag-dispatching backend facade](../knowledge/patterns/flag-dispatch-backend-facade.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
