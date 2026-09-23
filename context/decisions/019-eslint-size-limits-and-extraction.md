# Decision: A hard 200-line file cap, one component per file, and growth behind hooks

## Context
React Native screens accumulate JSX, styles and handlers and drift toward
thousand-line files. This codebase also takes a high volume of agent-authored changes,
which will happily append to an existing file. `SPEC.md` §C10 makes the limit a
constraint: "ESLint `max-lines`; one component/file; tests use Vitest + React Native
Web aliases."

## Decision
`eslint.config.mjs` enforces three rules over `src/**/*.{ts,tsx}`:

```js
// One component per file — the core modularity rule.
'react/no-multi-comp': ['error', { ignoreStateless: false }],

// Files over 200 real lines error; component functions over 80 warn.
'max-lines': ['error', { max: 200, skipBlankLines: true, skipComments: true }],
'max-lines-per-function': ['warn', { max: 80, skipBlankLines: true, skipComments: true, IIFEs: false }],
```

Test files (`src/**/*.test.{ts,tsx}`) are exempt from all three — "describe blocks and
fixture tables legitimately run long" — and type modules (`src/**/types.ts`,
`src/**/*.types.ts`) are exempt from `react/no-multi-comp` only.

Lint is a CI gate: `.github/workflows/ci.yml` runs `npm run lint` (`eslint src`) after
typecheck, and `AGENTS.md` notes CI "fails on errors, not warnings."

A hand-picked `unicorn` subset sits alongside, split by intent: correctness rules as
errors (`prefer-includes`, `no-instanceof-array`, `throw-new-error`,
`no-typeof-undefined`) and style rules as warnings (`prefer-ternary`, `no-lonely-if`,
`prefer-array-flat-map`, `prefer-number-properties`, `prefer-optional-catch-binding`,
`prefer-string-slice`, `prefer-logical-operator-over-ternary`, plus core
`prefer-object-spread`). Four React-Native-hostile rules are written out as explicit
`'off'` entries with reasons:

```js
'unicorn/prevent-abbreviations': 'off',    // props/ref/nav/etc all fine in RN
'unicorn/no-array-for-each': 'off',        // forEach idiomatic in RN callbacks
'unicorn/prefer-module': 'off',            // conflicts with Metro bundler
'unicorn/no-nested-ternary': 'off',        // StyleSheet patterns use them
```

prefaced by "explicitly off so enabling unicorn/recommended later won't silently
activate them."

**The pressure is absorbed by extraction, not exemption.** Screen logic moves into
named hooks returning a flat object — `useTodayFeed`, `useRitualEditorActions`,
`useSettingsActions`, `useDeleteData`, `useNudgesToggle`, `useAndroidBackToToday`.
Visual chunks move into sibling components — `settings/SettingsHeader`,
`settings/SettingsDaysRow`, `settings/Row`, `settings/SectionGroup`,
`settings/PremiumCard`, `onboarding/OnboardingFooter`, `onboarding/onboardingPreview`.
The store domain splits across `ritualStore.ts` (actions), `ritualStore.types.ts`
(state interface), `ritualStore.helpers.ts` (pure helpers returning
`Pick<RitualState, ...>` slices), `ritualSelectors.ts` and `feedSelectors.ts`
(read model), `completionWriteQueue.ts` and `writeTimeout.ts` (write infrastructure),
and `ritualLoadOperations.ts` / `completionOperations.ts` / `packOperations.ts`
(per-operation I/O).

## Rationale
A hard error at 200 real lines forces extraction at the moment a file grows rather than
at a cleanup that never happens, which is why the four largest screens shed hooks and
subcomponents instead of growing. `AGENTS.md` states the expected response directly:
"Extract hooks/subcomponents instead of growing a file."

Skipping blanks and comments means the budget is spent on code, so explanatory comments
— of which this codebase has many, and several of which encode the non-obvious
invariants documented in Decisions 003, 005 and 008 — are never a reason to delete
documentation.

Extraction makes the logic testable without rendering: `TodayTab.test.tsx` mocks
`../hooks/useTodayFeed` wholesale, which is only possible because the hook is a seam,
and the pure store helpers in `ritualStore.helpers.ts` need no store at all.

## Alternatives Considered
- **Warn instead of error** — rejected: warnings do not fail CI (which "fails on errors,
  not warnings") and get ignored.
- **A larger 400–800 line cap** — rejected: too permissive for React Native screens, where
  JSX plus a `StyleSheet` block fills that quickly.
- **Review-time convention** — rejected: it does not hold under pressure or under
  agent-authored change volume.
- **Erroring on the per-function limit too** — rejected: a single screen's JSX return
  legitimately exceeds 80 lines, so it stays a warning.
- **Container/presentational pairs or view-model classes** — rejected: heavier ceremony for
  the same benefit that a named hook already delivers.

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Project Intent](../intent/project-intent.md)
- [Feature: The day's ritual feed](../intent/feature-daily-ritual-feed.md)
- [Feature: Quiet settings, legal and support](../intent/feature-quiet-settings-and-support.md)
- [Feature: Create, edit, move and delete rituals](../intent/feature-personal-ritual-editor.md)
- [Decision: Optimistic store state with merge-aware rollback, and derived reads through memoized selectors](004-optimistic-store-state-and-derived-reads.md)
- [Decision: One test runner: Vitest in jsdom over a react-native-web alias, module mocks, and a single device smoke flow](020-vitest-jsdom-testing-strategy.md)
- [Decision: Hand-rolled design tokens, one light theme, and hand-drawn controls instead of libraries](017-design-tokens-and-single-light-theme.md)
- [Decision: One Today hero, chosen by us](021-one-today-hero-no-picker.md)
- [Pattern: Hooks that own screen state, busy state, and effect-following toggles](../knowledge/patterns/async-state-hook.md)
- [Pattern: Design-token imports, a bottom StyleSheet block, and the house typographic motifs](../knowledge/patterns/design-token-styling.md)

## Status
- **Created**: 2026-08-04 (Phase: Intent)
- **Status**: Accepted
- **Note**: Documented from existing implementation
