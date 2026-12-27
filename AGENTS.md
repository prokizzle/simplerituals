# SimpleRituals — Agent Guide

## Expo HAS CHANGED
Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before
writing any Expo-API code. (This bit us repeatedly: Firebase v12 RN auth,
expo-notifications DAILY trigger shape, expo-store-review, etc.)

## Context Files to Load
Load these BEFORE implementing anything. They are the Context Mesh: intent (what/why),
decisions (which technical choice + why), patterns (how to write the code here).

The leading `@` is the agent file-import prefix (the same one `CLAUDE.md` uses for
`@AGENTS.md`), not part of the path. On disk these live under `context/` at the repo root — open
`context/intent/project-intent.md` to read the first one directly.
- `@context/intent/project-intent.md` — **always**, first, every task.
- `@context/intent/feature-*.md` — the feature(s) your change touches (user-facing what/why;
  contains no library names, file paths or architecture by design).
- `@context/decisions/*.md` — the numbered ADRs. Read the ones your change touches before
  proposing a different approach; they carry the rationale and the rejected alternatives.
- `@context/knowledge/patterns/*.md` — reusable code shapes with real excerpts from this repo.
  Copy these instead of inventing a new shape.

## Commands
```bash
npm install         # setup — Node ^22.22.2 || ^24.15.0 (package.json engines)
npm run typecheck   # tsc --noEmit
npm test            # vitest run
npm run lint        # Biome, root biome.json (needs `npm ci` in tools/biome once)
npm start           # expo start  (npm run ios | android | web)

npm run test:watch          # vitest
npm run test:coverage       # vitest run --coverage
npm run preflight:production # node scripts/production-preflight.mjs
```
CI (`.github/workflows/simplerituals.yml`) runs the fingerprint floor check, typecheck, the
`scripts/shared` tests, lint and `test:coverage` (thresholds enforced; plain `npm test` skips them)
on every PR and push to `main` except changes only under `context/` (lint fails on errors, not
warnings). In the monorepo it was **not a required check**; confirm it is green before merging.
The GoodParts scrubber parity test in `src/observability/sentryScrub.test.ts` runs only when a
GoodParts checkout sits beside this repo at `../goodparts` (or `GOODPARTS_DIR` points at one);
otherwise it skips. Native auth/notifications/IAP
need a dev build (`eas build --profile development`) — they do NOT work in Expo Go.

Builds and release checks (not npm scripts — run directly):
```bash
eas build --profile development --platform ios   # dev client; required for native features
eas build --profile preview --platform ios
eas build --profile production --platform ios    # autoIncrement, EXPO_PUBLIC_USE_SUPABASE=false
node scripts/shared/eas-build-local-ios.mjs   # LOCAL store build; pins the EAS signing cert (decision 037, docs/ios-local-store-build.md)

npx expo prebuild --clean          # regenerate CNG native projects (/ios and /android are gitignored)
npx expo-doctor@latest             # must report 0 failed checks
npx expo export --platform ios     # export compatibility gate
npx expo export --platform android # Android export must still exit 0
maestro test maestro/enabled-path-smoke.yaml  # single enabled-path device smoke flow
```
**Local store builds** go through `scripts/shared/eas-build-local-ios.mjs`, never bare
`eas build --local`: on this Mac the bare command signs with a login-keychain certificate the EAS
profile does not include and fails in export (decision 037; `docs/ios-local-store-build.md` has the
mechanism, the SHA-1 fallback and the side effects). Each local production build consumes one
remote build number.
**Production preflight** (`scripts/production-preflight.mjs`) is wired to the
`eas-build-pre-install` hook, so EAS runs it automatically. It fails the build when an
iOS `production` build has no `EXPO_PUBLIC_RC_IOS_KEY`, an Android `production` build has no
`EXPO_PUBLIC_RC_ANDROID_KEY`, or any `production` build sets `EXPO_PUBLIC_USE_SUPABASE=true`. Locally it is a no-op unless
`EAS_BUILD_PROFILE=production` is set.

## Architecture
Expo SDK 57 + React Native 0.86 + TypeScript. State: Zustand (`src/store`). Backend:
Firebase **Firestore** (project `goodparts-prod`), anonymous auth. IAP: RevenueCat.
`src/`: `components/` (one component per file), `store/`, `data/`, `utils/`,
`notifications/`, `auth/`, `account/`, `revenuecat/`, `firebase/`, `design-tokens/`,
`hooks/`, `config/`, `haptics/`, `observability/`,
`review/`, `updates/`.

## Project Structure
```
.
├── AGENTS.md                  # this file (loaded by CLAUDE.md)
├── SPEC.md                    # release spec: goal, constraints, invariants, tasks
├── App.tsx                    # startup shell: loading | onboarding | feed | error
├── index.ts
├── context/                   # Context Mesh — load before implementing
│   ├── intent/                # project-intent.md + feature-*.md (WHAT + WHY, user-facing)
│   ├── decisions/             # NNN-*.md ADRs (technical choice + rationale + alternatives)
│   ├── knowledge/
│   │   ├── patterns/          # reusable code shapes with real repo excerpts
│   │   └── anti-patterns/     # observed hazards + what to do instead
│   ├── agents/                # agent roles / working notes
│   └── evolution/             # changelog.md
├── src/
│   ├── auth/                  # Apple + Google provider sign-in
│   ├── backend/               # flag-dispatching persistence facade (auth, reads, writes,
│   │                          #   flags, switchPack, accountLinking, dataReset)
│   ├── components/            # one component per file
│   │   ├── onboarding/
│   │   └── settings/
│   ├── config/                # featureFlags, windowAccess gate, links
│   ├── data/                  # ritual + pack definitions
│   ├── design-tokens/         # colors, spacing, typography
│   ├── firebase/              # Firestore/auth implementation behind the facade
│   ├── hooks/
│   ├── notifications/         # on-device scheduler
│   ├── revenuecat/            # lifetime-only IAP
│   ├── store/                 # zustand store, selectors, write queue, timeouts
│   ├── supabase/              # alternate backend, ships flag-off
│   └── utils/
├── scripts/production-preflight.mjs
├── maestro/enabled-path-smoke.yaml
└── docs/                      # plans + audits
```
`/ios` and `/android` are CNG-generated and gitignored — never hand-edit or commit them.

## Code Style
- **One component per file.** `src/sourceShape.test.ts` fails on a `.tsx` file that defines two
  top-level components. `types.ts` / `*.types.ts` and tests are exempt.
- **File size is a hard gate.** The same test fails any source file over **200 lines of code**
  (blanks and comments don't count, so documentation is never the thing to cut). Biome's
  `noExcessiveLinesPerFunction` **warns at 80**. Tests are exempt from both. Extract a hook or a
  subcomponent instead of growing a file.
- **TypeScript strict.** `tsconfig.json` extends `expo/tsconfig.base` with `strict: true`.
  Type public/exported surfaces explicitly; avoid `any`.
- **Design tokens over literal colors.** Import `Colors`, `Typography`, `Spacing` from
  `src/design-tokens/` rather than hardcoding palette or type values; keep the
  `StyleSheet.create({...})` block at the bottom of the component file.
- **Immutable store updates.** Zustand `set` always receives fresh objects/arrays
  (spread or rebuild); never mutate the previous state, a ritual, or a completion list
  in place — rollback paths depend on the old value still being intact.
- **Explicit accessibility on every touchable.** Declare `accessibilityRole`,
  `accessibilityLabel` and `accessibilityState` inline (see `src/components/settings/Row.tsx`);
  these double as the test selectors.
- **Lint rules worth knowing** (root `biome.json`, Simple Rituals override): `useIncludes`,
  `useIsArray` and `useThrowNewError` are errors, and `sourceShape.test.ts` bans
  `typeof x === 'undefined'`. `useObjectSpread`, `useFlatMap`, `useNumberNamespace`,
  `noUselessCatchBinding`, `noSubstr` and `useCollapsedElseIf` are warnings. Abbreviations,
  `forEach`, CommonJS-for-Metro and nested ternaries are allowed; Biome has no rules against
  them to switch off.

Follow patterns from `@context/knowledge/patterns/`.

## Gotchas (non-obvious — read before touching these areas)
- **Firebase v12 + RN auth:** `getReactNativePersistence` ships only in firebase's
  RN build (Metro-resolved) and is **absent from the default `firebase/auth`
  types** → the import in `src/firebase/config.ts` carries a scoped
  `@ts-expect-error`. Don't "fix" it by removing the import.
- **Two separate products, one Firebase project:** `~/repos/feeling-mindful-backend`
  is a different app (IFS journaling) sharing `goodparts-prod`. Its ritual-reminder
  Cloud Functions (not deployed) read a schema this app does NOT write. **Decision:
  reminders are 100% on-device local notifications (`src/notifications/scheduler.ts`),
  not backend push.** Don't wire this app to that backend. The two server pieces this
  app does use, `simpleRitualsAppleRevoke` and `firestore.rules`, lived in the monorepo's
  `backend/firebase/` (decision 028) and moved to the `goodparts-backend` repo with it. The function's name and region are compiled into
  shipped builds.
- **Per-day `done` derives from completions** (single source of truth). The ritual
  doc holds only the durable definition; `done` is NEVER persisted on it — it's
  overlaid from today's completion doc on load. `src/store/ritualStore.ts`:
  `initialize` loads completions FIRST, then `loadRituals` does the single overlay
  (`applyCompletions`); `toggleRitual` writes the completion doc only, one tap at a time
  (`recordCompletionChange` in `src/store/completionOps.ts`, SIM-238), never a whole set.
- **Anonymous-only auth** with optional account linking (Apple/Google in
  `src/auth/`). Bind RevenueCat to the Firebase uid via `Purchases.logIn(uid)`.
  RC/Google/legal config come from `EXPO_PUBLIC_*` env + `app.json` `extra` — no
  hardcoded fallbacks; features self-disable when unset (`isRevenueCatConfigured`).
- **Size and shape gate (`src/sourceShape.test.ts`):** a file over 200 lines of code fails,
  and so does a second component in one file; Biome warns on functions over 80 lines. Extract hooks/subcomponents instead of growing a file.
- **Local `expo run:ios` needs `SENTRY_DISABLE_AUTO_UPLOAD=true`.** The `development`
  and `preview` `eas.json` profiles set it, but a local build inherits nothing from
  EAS, so the "Upload Debug Symbols to Sentry" phase runs, finds no auth token, and
  fails the whole build with `xcodebuild` exit 65 — after compiling everything, so it
  looks like a code error rather than config. Prefix it:
  `SENTRY_DISABLE_AUTO_UPLOAD=true npx expo run:ios --device <udid>`.
  **`production` deliberately does NOT set it** — that profile uploads source maps, which
  is the only way a release-build stack trace is readable. It needs `SENTRY_AUTH_TOKEN`
  (account-scoped EAS secret) plus `SENTRY_ORG` / `SENTRY_PROJECT`. Do not "fix" a local
  build by adding the flag back to `production`; prefix your local command instead.
- **`metro.config.js` must stay on `getSentryExpoConfig`.** Uploading source maps is only
  half of symbolication: the bundle also needs a **debug ID** stamped into it, and that comes
  from Sentry's Metro serializer. Swap the config back to Expo's plain `getDefaultConfig` and
  builds keep succeeding, events keep arriving, and every release stack trace silently stays
  minified — nothing reports an error. Verify with a local export rather than trusting the
  build to complain:
  `npx expo export --platform ios && grep -ao 'sentry-dbid-[0-9a-f-]*' dist/_expo/static/js/ios/*.hbc`
  That must print exactly one id. Build 21 shipped with zero because the file did not exist.
- **Changing an icon or splash asset requires `npx expo prebuild --clean`.** Both are
  baked into the native project at prebuild time (`Images.xcassets/SplashScreenLogo`,
  `app-icon.icon`), and `expo run:ios` reuses an existing `ios/` rather than
  regenerating it. So a new `assets/splash.png` or `app.json` icon change builds,
  installs, and launches **showing the old art, with no warning** — it looks like the
  asset is wrong when the binary simply never received it. EAS is unaffected (clean
  checkout, always prebuilds). Verify against a real launch/home screen, not a preview.
- **Tests:** vitest + jsdom. Component tests render via a `react-native` →
  `react-native-web` alias (`vitest.config.ts`) + `@testing-library/react`
  (`@testing-library/react-native` targets Jest, not vitest) — see
  `src/components/FeatureRow.test.tsx` for the pattern. Logic tests mock `firebase/*`;
  store/firebase/RC-heavy components mock those modules and are genuinely covered —
  `FeedScreen`, `OnboardingView`, `TodayTab`, `CalendarGrid`, `DayDetailCard`,
  `CurrentSetCard` and `DaysSheet` all have real test files. There are **no**
  `it.todo` stubs left in `src/`; if you are adding a component test, do not assume
  one is intentionally absent.
- **`@sentry/react-native` is stubbed globally** in `vitest.setup.ts`. It pulls in
  native modules that do not resolve under jsdom, and anything calling
  `src/utils/reportHandledError.ts` imports it transitively — so the stub lives in setup
  rather than in each suite that happens to touch a catch path.
- **`@expo/vector-icons` is stubbed too, and the stub must not return `null`.** The library
  resolves `createIconSet` without a file extension, which only Metro follows; under Node
  ESM it throws at *import* time and takes the whole suite file down — you see "7 files
  failed" and a missing-test count, not an assertion error. The stub renders a hidden
  `<span data-icon={name} aria-hidden>`: `data-icon` lets a test assert an icon **is**
  rendered (TopBar's premium locks do), while `aria-hidden` keeps it out of accessible
  names (what the `Row` tests assert). A `null` stub passes the suite while silently
  deleting the lock coverage.
- **Icons are Feather, never emoji.** `Row.icon` and `TabDef.icon` are typed as Feather
  glyph names so a typo fails the build instead of rendering blank. Colour emoji cannot be
  tinted and clash with the wordmark — see
  `@context/decisions/024-feather-icons-over-emoji.md`. The monochrome text glyphs that
  remain (`✕` `✓` `●`) are deliberate and fine.
- **Never pass `style` to a `<Feather>`. Use `size` and `color` props only.** vector-icons
  renders `style={[{ fontSize: size, color }, style]}`, so anything in `style` **wins over
  the props** — silently. Two ways this bites, both shipped here before being caught:
  a style `color` makes the `color` prop dead (TabBar's active tab icon stayed grey), and a
  style `opacity` *compounds* with a token that already carries alpha
  (`textMuted` 0.45 × 0.55 ≈ 0.25 — the lock was nearly invisible). Converting a
  `<Text>` glyph to `<Feather>` is exactly when this happens, because the old text style
  legitimately carried `fontSize`/`opacity`. Delete the style; do not port it. Check with:
  `grep -rn '<Feather' src/ -A4 | grep style=`

## Graphite stacked PRs (merge hazard)
Do NOT squash-merge a Graphite stack PR-by-PR via `gh` + `--delete-branch` — it
rewrites ancestry and auto-closes child PRs (cost us PR #12 once). Merge the stack
in the **Graphite app**, or `gh` bottom-up **with `gt sync` between each** PR.

## Before a store build (external, not in-repo)
Set `EXPO_PUBLIC_RC_*` + `EXPO_PUBLIC_GOOGLE_*` client IDs and
`app.json extra.legal.{privacyUrl,termsUrl}`; provision Apple Sign In; run a
native dev build; device-QA auth/notifications/purchases.
For the Supabase backend (off by default): set `EXPO_PUBLIC_SUPABASE_URL`,
`EXPO_PUBLIC_SUPABASE_KEY`, and `EXPO_PUBLIC_USE_SUPABASE=true` (see `.env.example`).

**The PostHog usage funnel (decision 035) has an order.** Its SDK is pure JS, so it does not move
the fingerprint: an `eas update` from `main` reaches builds that predate it. What keeps those builds
silent is the key. Set `EXPO_PUBLIC_POSTHOG_KEY` (and `EXPO_PUBLIC_POSTHOG_HOST` if the project is
not on US cloud) on an EAS environment only **after** the App Store privacy label declares "Usage
Data, not linked to you" and the privacy policy names PostHog. Once the key is set, any build or
update on that environment sends the funnel.

## OTA updates (EAS Update)
```bash
eas update --branch production --environment production --message "…"   # publish to the `production` BRANCH; without --environment the bundle lacks EXPO_PUBLIC_RC_* and purchases break
eas update:list --branch production            # what has been published to it
eas channel:view production                    # which branch that channel points at
npx expo-updates fingerprint:generate --platform ios   # what a build will accept
node scripts/shared/check-fingerprint.mjs simplerituals  # both platforms, held to scripts/shared/fingerprint-floors.json
```
**Branches and channels are not the same thing**, and conflating them is how an update gets
published somewhere no build is listening. A build is stamped with a **channel** at build time
(`eas.json` → `channel`); `eas update` publishes to a **branch**; a channel points at a branch.
They happen to share names here — profile `production` → channel `production` → branch
`production` — which makes the distinction easy to miss until it bites. `eas channel:view`
tells you the actual mapping.
- **`runtimeVersion` is `{ "policy": "fingerprint" }` and must stay that way.** It is what
  makes it impossible to ship JS to a binary whose native code differs — the failure mode is
  crash-on-launch for everyone who receives it, fixable only by another store release. See
  `@context/decisions/025-eas-update-fingerprint-runtime.md`.
- **`eas update:configure` silently resets the policy to `appVersion`.** It did that here and
  had to be corrected by hand. Re-check `app.json` after ever running it.
- **`expo.version` is a fingerprint input.** Bumping it (now 1.0.2) changes the runtime, so an
  OTA from `main` silently misses older versions. Base a backport on that runtime's **latest
  update group** commit (`eas update:view <group> --json` → `gitCommitHash`), not the build
  commit, and check `npx expo-updates runtimeversion:resolve --platform ios` before publishing.
- A native change (new module, changed `ios`/`android` config, Expo SDK bump) moves the
  fingerprint, so it needs a **new store build** — an OTA cannot cover it. That is correct
  behaviour, not a limitation.
- **Never use OTA to ship features or change what the app does.** App Review permits
  interpreted-code updates that do not change the app's primary purpose; going further is a
  Guideline 3.3.2 problem that risks the account. Rule of thumb: if it would need new
  screenshots or a "What's New", it goes through review.

## AI Agent Rules

### Always
- Load `@context/intent/project-intent.md` first, then the `feature-*.md` files for the
  surface you are touching, before writing any code.
- Read the `@context/decisions/*.md` ADRs that cover the area you are changing, and
  **implement inside those decisions** — they already record the alternatives that lost.
- Use the documented shapes in `@context/knowledge/patterns/*.md` rather than inventing a
  new one (backend facade dispatch, completion overlay, optimistic write + rollback, keyed
  write queue, write-new-before-delete-old, injected-steps state machine, accessible
  touchable, design-token styling, RN-web component test, hoisted module mocks).
- Read the exact Expo SDK 57 docs (https://docs.expo.dev/versions/v57.0.0/) before touching
  any Expo API — see "Expo HAS CHANGED" above.
- Keep the strict separation: user-facing what/why goes in a **feature** file, a technical
  choice goes in a **decision** file, a copyable code shape goes in a **pattern** file.
- Write an ADR in `@context/decisions/` **before** implementing any new technical choice
  (new library, new architecture, new persistence shape, new gate).
- Update the context after the change lands (see "After Any Changes" below).

### Never
- Never implement a technical choice that contradicts an existing ADR without first
  superseding it with a new ADR that states why.
- Never put library names, file paths, code, or architecture into a `feature-*.md` file;
  never put user-facing rationale-free "what it does" into a decision file.
- Never persist per-day `done` on a ritual doc — it is always derived from completions.
- Never wire this app to the `feeling-mindful-backend` ritual-reminder Cloud Functions;
  reminders are on-device only.
- Never grow a file past 200 lines of code or put two components in one file (`sourceShape.test.ts`).
- Never flip `EXPO_PUBLIC_USE_SUPABASE=true` for a production build — the preflight rejects it.
- Never hand-edit or commit `/ios` or `/android`; regenerate with `npx expo prebuild --clean`.
- Never remove the scoped `@ts-expect-error` on the RN persistence import in
  `src/firebase/config.ts`.
- Never squash-merge a Graphite stack PR-by-PR via `gh` + `--delete-branch`.

### After Any Changes (Critical)
1. **Feature intent** — if user-visible behaviour changed, update the matching
   `@context/intent/feature-*.md` (and `project-intent.md` if scope moved).
2. **Decision outcomes** — record the outcome/consequences on the ADR you implemented, or
   add a new `@context/decisions/NNN-*.md` for a choice made during the work; mark any ADR
   you replaced as superseded.
3. **Patterns** — if you introduced or changed a reusable code shape, update
   `@context/knowledge/patterns/*.md` with a real excerpt and the list of files using it.
4. **Changelog** — append the change to `@context/evolution/`.
5. **Learnings** — capture a significant, non-obvious insight as
   `@context/knowledge/anti-patterns/<hazard>.md` (and promote it into the Gotchas section
   above if a future agent would otherwise repeat the mistake).

## Definition of Done (Build Phase)
A change is done only when **all** of these hold:
- [ ] An ADR exists in `@context/decisions/` for the technical choice, written **before**
      the implementation.
- [ ] The code follows the documented patterns in `@context/knowledge/patterns/`.
- [ ] Existing decisions are respected (or explicitly superseded by a new ADR).
- [ ] Tests exist and pass for the changed behaviour; enabled paths are not `it.todo`/skipped.
- [ ] Context is updated: feature intent, decision outcomes, patterns.
- [ ] Changelog updated in `@context/evolution/changelog.md` (plus an
      `@context/knowledge/anti-patterns/*.md` file for anything learned the hard way).
- [ ] `npm run typecheck` — green.
- [ ] `npm run lint` — green (0 Biome errors; warnings are the ratchet).
- [ ] `npm test` — green.
- [ ] For release-affecting work: `npm run preflight:production`, `npx expo-doctor@latest`,
      and `npx expo export --platform ios|android` all pass.
- [ ] For release-affecting work, the device paths too: `npm run test:e2e` (simulator
      onboarding flow) and `npm run test:smoke` (Maestro enabled-path). Both need a booted
      simulator and a **Release** build, so they are deliberately not in PR CI — a build per
      push would cost minutes of wall-clock on every commit. They are a release gate, and
      nothing runs them for you.

> **`npm run preflight:production` proves nothing outside EAS.** `scripts/production-preflight.mjs`
> returns early unless `EAS_BUILD_PROFILE=production` is set, so a local run exits 0 no matter
> what. It is a real gate only via the `eas-build-pre-install` hook. Do not read a local green
> as a passed check.
