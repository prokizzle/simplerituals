# Decision: One test runner: Vitest in jsdom over a react-native-web alias, module mocks, and a single device smoke flow

## Context
The whole toolchain is Vite/Vitest (`vitest ^4.1.8`, `@vitejs/plugin-react`), but the
standard React Native component-testing library targets Jest. `AGENTS.md` records the
consequence: component tests use "`@testing-library/react` (`@testing-library/react-native`
targets Jest, not vitest)". Adopting the RN library would mean a second runner.

Store and backend logic also has to be tested for rollback, write serialization, batch
ordering and day rollover — behaviour that depends on writes succeeding, failing, or
never settling. `SPEC.md` §C10 fixes the tooling, V3 requires "§I.test commands → exit
0; lint errors 0; enabled-path tests ⊥ todo/skip", and I.e2e asks for "one enabled-path
smoke: onboarding, custom ritual CRUD, relaunch persistence, startup retry."

## Decision
**One runner, one alias.** `vitest.config.ts`:

```ts
resolve: { alias: { 'react-native': 'react-native-web' } },
define: { __DEV__: false },
test: { environment: 'jsdom', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'], globals: true, setupFiles: ['./vitest.setup.ts'] },
```

`vitest.setup.ts` imports `@testing-library/jest-dom/vitest` and registers a global
`afterEach(() => cleanup())`. Components render with `@testing-library/react` and are
queried by role and accessible name — `FeedScreen.test.tsx` uses
`screen.getByRole('button', { name: 'Open settings' })`.

**Module mocks declared before the module under test is imported.** Logic and store
tests mock `firebase/firestore` and the local config module at module scope with
`vi.hoisted` spy handles, then import:

```ts
const { batchCommit, batchSet } = vi.hoisted(() => ({ batchCommit: vi.fn(), batchSet: vi.fn() }));
vi.mock('firebase/firestore', () => ({ doc: ..., setDoc: vi.fn(), deleteDoc: vi.fn(), writeBatch: vi.fn(() => ({ set: batchSet, commit: batchCommit })) }));
vi.mock('./config', () => ({ db: {} }));

import { writeRitualOrderFirebase } from './writes';
```

That ordering is required because the store opens connections at module evaluation.
Screens that consume the store get a selector-compatible mock function carrying a
`getState` property, and heavy children are stubbed down to labelled probe buttons —
`FeedScreen.test.tsx` replaces `TodayTab` and `SettingsView` with
`<button aria-label="Open settings">` and `<button aria-label="Back to today">`.

**Module-level environment branches use `resetModules` + `stubEnv` + dynamic import.**
`flags.test.ts`, `featureFlags.test.ts`, `revenuecat/config.test.ts` and
`appleRevocation.test.ts` all follow that shape (`featureFlags.test.ts` even documents
it: "the same approach as revenuecat/config.test.ts").

**Build scripts are tested by spawning them.** `src/config/productionPreflight.test.ts`
runs `spawnSync(process.execPath, ['scripts/production-preflight.mjs'], { env: ... })`
and asserts `result.status` and `result.stderr`.

**Import safety is proved with a deliberately unmocked SDK.**
`src/backend/importSafety.test.ts` leaves `@supabase/supabase-js` unmocked "so a real
eager createClient (which throws 'supabaseUrl is required' on empty url) surfaces", and
asserts the cold-start chain imports cleanly.

**Coverage runs separately; CI runs typecheck → lint → test.** `vitest.config.ts` sets
v8 coverage thresholds of `statements: 15`, `branches: 5`, `functions: 15`,
`lines: 15` as a regression floor, reachable only via `npm run test:coverage`.
`.github/workflows/ci.yml` runs on `self-hosted`, with SHA-pinned actions
(`actions/checkout@de0fac2e…`, `actions/setup-node@48b55a01…`), a
`cancel-in-progress: true` concurrency group, a 20-minute timeout, and steps
Checkout → Setup Node 22 → `npm ci` → `npm run typecheck` → `npm run lint` →
`npm test`.

**No `it.todo` or `it.skip` anywhere.** A repository-wide search across the 77 test
files finds none.

**Exactly one Maestro flow.** `maestro/enabled-path-smoke.yaml` launches with cleared
state and notifications denied, completes setup with a custom ritual, renames it,
`stopApp` + `launchApp` to prove persistence across process death, deletes it, and —
on Android only — clears state, launches in airplane mode, asserts "Couldn't load your
rituals", disables airplane mode and taps "Try again". The file explains the platform
split: "iOS simulators cannot toggle airplane mode; unit/integration coverage owns it."

## Rationale
One runner for the whole repo avoids maintaining two toolchains. And because the
components already declare accessibility props (Decision 018), the web alias maps them
onto real ARIA — so the same attributes that make the app usable with a screen reader
are what the tests query and what the device flow taps.

Module mocks do things an emulator cannot: reject one specific call, or return a
promise that never settles, which is exactly the offline behaviour that motivated
`withWriteTimeout` (Decision 005).

A `todo` stub reads as coverage while asserting nothing, which is how a release path
ships untested. **The invariant: no `it.todo` or `it.skip` on an enabled path.** It holds
today — zero occurrences anywhere under `src/`. The store- and firebase-heavy components
(FeedScreen, OnboardingView, TodayTab, Calendar*, DayDetailCard, CurrentSetCard,
DaysSheet) were the last stubs standing; `SPEC.md` T17 ("replace enabled-path
`it.todo`") and V3's "⊥ todo/skip" are what forced the mocking work to get done.

One broad smoke flow is cheap to keep green where a full E2E suite is not; I.e2e asks
for exactly one.

## Alternatives Considered
- **Jest plus `@testing-library/react-native`** — rejected: a second runner alongside the
  Vite/Vitest toolchain already in place.
- **Snapshot tests** — rejected: brittle and low-signal for a heavily styled UI whose
  `StyleSheet` blocks change often.
- **A Firestore emulator in CI** — rejected: it adds a service dependency to a self-hosted
  runner and cannot simulate a never-settling write.
- **A hand-written fake backend behind an interface** — rejected: more code to keep in sync
  than per-test module mocks.
- **Enforcing the house 80% coverage minimum** — rejected: unreachable for native-heavy
  surfaces without mass low-value tests; the configured thresholds are 15/5/15/15 and
  function as a floor, not a target.
- **A full device E2E suite** — rejected: disproportionate maintenance for a solo-maintained
  app; one smoke flow plus device QA (V21) covers the release path.

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: Assistive-technology-navigable interface](../intent/feature-accessible-interface.md)
- [Feature: Recoverable startup and honest save failures](../intent/feature-trustworthy-sync-and-startup.md)
- [Feature: Guided first-run setup](../intent/feature-guided-first-run-setup.md)
- [Decision: Every touchable declares its role, label and state inline](018-explicit-accessibility-on-every-touchable.md)
- [Decision: A hard 200-line file cap, one component per file, and growth behind hooks](019-eslint-size-limits-and-extraction.md)
- [Decision: Expo SDK 57 / React Native / TypeScript stack with generated native projects](001-expo-react-native-typescript-stack.md)
- [Pattern: Component test through the react-native-web alias](../knowledge/patterns/rn-web-component-test.md)
- [Pattern: Hoisted module mocks for backends, native modules, hooks and build scripts](../knowledge/patterns/hoisted-module-mock-test.md)
- [Pattern: Accessible touchable declaration, doubling as the test selector](../knowledge/patterns/accessible-touchable.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
