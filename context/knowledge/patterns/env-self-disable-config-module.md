# Pattern: Self-disabling config and pure gate modules

## Description

A tiny module reads one integration's public configuration with no fallback value and exports a
boolean saying whether the feature is usable. Consumers branch on the boolean, and the feature
disappears rather than degrading.

The same shape covers non-secret build config read from the app manifest with strict `=== true`
coercion, pure rule functions that shape the UI without importing React, and a guarded opener that
refuses an unset destination with a message naming what is missing.

## When to Use

- Every optional integration whose absence should disable a feature rather than crash it.
- Every surface that must be hideable per build.
- Every rendering decision that is a pure function of inputs — which tabs exist, whether a part of
  the day is unlocked, what the setup preview should say.

Extract the pure module *before* writing the JSX, not after the file hits the line limit.

## Pattern

- **Static access only.** `process.env.EXPO_PUBLIC_X` must be written literally; a dynamic key is
  not inlined by the bundler.
- **Strict `=== 'true'` for toggles.** Values arrive as strings, so `'false'` is truthy.
- **Presence checks for ids, and never a placeholder value.**
- Export a single `isXConfigured` / `isXEnabled` boolean.
- Read build config as `Constants.expoConfig?.extra?.<key> ?? {}` into a typed all-optional shape,
  then coerce each flag with `=== true`.
- A hook that throws during render under missing config must live inside a leaf component the
  parent only renders after checking the boolean.
- Test module-load-time constants with `vi.resetModules()` + `vi.stubEnv` / `vi.doMock` + a dynamic
  import, including a truthy-but-not-`true` case.

## Example

```typescript
// src/auth/googleConfig.ts
// Google OAuth client IDs from the Firebase / Google Cloud console, supplied via
// EXPO_PUBLIC_* env vars (app config). There are intentionally NO fallback
// values: Google sign-in stays disabled until these are configured rather than
// failing at runtime with a fake client id.
export const googleClientIds = {
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
};

export const isGoogleConfigured = Boolean(
  Platform.select({
    ios: googleClientIds.iosClientId,
    android: googleClientIds.androidClientId,
    default: googleClientIds.webClientId,
  }),
);

// src/backend/flags.ts — a second condition so it cannot be true in a release
export const useSupabaseBackend =
  process.env.NODE_ENV !== 'production'
  && process.env.EXPO_PUBLIC_USE_SUPABASE === 'true';

// src/supabase/linkingConfig.ts — strict === 'true', default OFF
export const isLinkingEnabled = process.env.EXPO_PUBLIC_SUPABASE_MANUAL_LINKING === 'true';

// src/config/featureFlags.ts — non-secret build config, default off
const features = (Constants.expoConfig?.extra?.features ?? {}) as FeaturesExtra;

export const isPacksEnabled = features.packs === true;
export const isStatsEnabled = features.stats === true;
export const isTabBarEnabled = features.tabBar === true;

// src/config/windowAccess.ts — the pure rule, restrictive by default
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

// src/components/tabs.ts — a pure rule with no react-native import at all
export function buildTabs(opts: { packs: boolean; stats: boolean }): TabDef[] {
  return [
    { id: 'today', label: 'Today', icon: '☀' },
    ...(opts.stats ? [{ id: 'stats' as const, label: 'Stats', icon: '▤' }] : []),
    ...(opts.packs ? [{ id: 'packs' as const, label: 'Packs', icon: '📖' }] : []),
    { id: 'you', label: 'You', icon: '⚙' },
  ];
}

// src/components/GoogleSignInButton.tsx — the throwing hook, isolated
/**
 * Google sign-in button. Owns the expo-auth-session hook so it mounts ONLY when
 * the caller has confirmed Google is configured: useIdTokenAuthRequest throws
 * during render when the platform client id is unset, so isolating the hook here
 * keeps it from ever running in a build that hasn't set EXPO_PUBLIC_GOOGLE_*
 * (the self-disable contract — see AGENTS.md).
 */
export function GoogleSignInButton({ signIn }: GoogleSignInButtonProps) { /* … */ }

// src/components/SignInSheet.tsx — the gate that keeps the hook from mounting
  const linkingActive = !useSupabaseBackend || isLinkingEnabled;
  const googleEnabled = isGoogleConfigured && linkingActive;
  /* … */
  {googleEnabled && <GoogleSignInButton signIn={providerSignIn} />}

// src/config/links.ts — empty default plus a guarded opener
export async function openExternal(url: string, missingMessage: string): Promise<void> {
  if (!url) {
    Alert.alert('Not available', missingMessage);
    return;
  }
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Could not open link', 'Please try again later.');
  }
}
```

## Files Using This Pattern

- `src/auth/googleConfig.ts` — presence-derived, current-platform `isGoogleConfigured`, no fallback ids.
- `src/auth/googleConfig.test.ts` — verifies another platform's id cannot enable Google sign-in.
- `src/revenuecat/config.ts` — `isRevenueCatConfigured` from the platform-selected public SDK key;
  `configureRevenueCat()` returns `false` and no-ops when unset.
- `src/revenuecat/config.test.ts` — module-load-time constant tested by reset + re-import.
- `src/backend/flags.ts` — two conditions so the flag cannot be true in a production bundle.
- `src/backend/flags.test.ts` — covers the truthy-but-not-`'true'` case.
- `src/supabase/linkingConfig.ts` — mirrors the contract for a dashboard toggle the client cannot
  read.
- `src/config/featureFlags.ts` — build config from `app.json extra.features`, each flag `=== true`.
- `src/config/featureFlags.test.ts` — `vi.doMock('expo-constants')` per case + `resetModules`.
- `src/config/windowAccess.ts` — the pure window gate plus the onboarding pack filter built on it.
- `src/config/windowAccess.test.ts` — exercises the unconfigured-purchasing escape hatch.
- `src/config/links.ts` — empty-string defaults and the guarded `openExternal`.
- `src/components/tabs.ts` — pure tab list, unit-testable without rendering.
- `src/components/GoogleSignInButton.tsx` — isolates the hook that throws under missing config.
- `src/components/SignInSheet.tsx` — the gate; hides providers entirely rather than failing on tap.
- `src/components/SignInSheet.test.tsx` — asserts the disabled build shows the unavailable note.
- `src/components/settings/useSettingsActions.ts` — routes every legal/support row through
  `openExternal` with a specific missing message.
- `.env.example` — names every `EXPO_PUBLIC_*` key without values.
- `app.json` — carries `extra.features` and `extra.legal` as non-secret build config.

## Related

- [Configuration self-disables its feature, and a build-time preflight blocks a misconfigured release](../../decisions/014-env-and-build-config-self-disable.md)
- [One pure function decides which parts of the day are unlocked](../../decisions/012-window-gate-single-source-of-truth.md)
- [RevenueCat for purchases, allowlisted to one lifetime product, bound to the account uid](../../decisions/011-revenuecat-lifetime-only-and-uid-bound.md)
- [Optional account linking](../../intent/feature-optional-account-linking.md)
- [One-time full-day unlock](../../intent/feature-full-day-unlock.md)
- [Quiet settings, legal and support](../../intent/feature-quiet-settings-and-support.md)
- [Curated ritual sets](../../intent/feature-ritual-packs.md)
- [Morning, afternoon and evening windows](../../intent/feature-time-of-day-windows.md)

## Status

- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Active
- **Note**: Extracted from the repository during Context Mesh seeding; every code excerpt was
  copied from the current source files after reading them.
