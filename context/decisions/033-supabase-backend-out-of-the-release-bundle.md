# Decision: The facades reach the Supabase backend through one guarded dynamic import

## Context
Decision 007 keeps the Supabase backend in the tree for parity work and hard-disables it in release
builds. The flag disabled the runtime path but not the bundle. Each facade in `src/backend/`
imported its `src/supabase/` implementation statically, and `useSupabaseBackend` is a constant
exported from `flags.ts`. Metro folds a constant condition only inside the module that writes it,
so the facades' ternaries never folded, and every release bundle carried `@supabase/supabase-js`,
its sub-packages, `react-native-url-polyfill` and `src/supabase` (SIM-210).

Measured with `npx expo export --source-maps` on 2026-10-31, before this change:

| | iOS | Android |
|---|---|---|
| Hermes bundle | 6,635,908 B | 6,644,668 B |
| Modules | 1,425 | 1,425 |
| Supabase-only source in the bundle | 1,028,381 B of 9,941,545 | 1,028,381 B of 9,952,244 |

## Decision
`src/backend/supabaseBackend.ts` is the only way the facades reach the Supabase implementation:

```ts
export function loadSupabaseBackend(): Promise<SupabaseBackend> {
  return process.env.NODE_ENV !== 'production'
    ? import('./supabaseModules')
    : Promise.reject(new Error('The Supabase backend is not in release builds'));
}
```

`process.env.NODE_ENV` is inlined at build time, and Metro constant-folds the condition before it
collects dependencies, so a production bundle never sees the import. `supabaseModules.ts`
re-exports every Supabase function a facade calls. Each facade's Supabase branch becomes
`loadSupabaseBackend().then((sb) => sb.op(args))`. Every one of them already returned a promise, so
no facade's signature changes. The Firebase branch is unchanged, and so is the flag.

The guard must be written inline in that one module. Importing a constant for it would ship the
tree again.

`supabaseBackend.test.ts` holds the boundary. Outside `src/supabase/`, no file may load a
`src/supabase` module at runtime except `supabaseModules.ts`, no file may statically load
`supabaseModules.ts` itself, and none may load `@supabase/*`. A static load means
`import … from`, `export … from`, a bare `import`, or `require`, in either quote style and
with or without a source extension. No file but `supabaseBackend.ts` may load one by dynamic
`import()` either, because Metro on native bundles every dynamic import it does not fold away.
Type-only imports and exports are erased and stay allowed (goodparts-2pc, goodparts-bg0). `linkingConfig.ts` stays allowed: it
reads one env var and imports nothing.

After the change, with the same command:

| | iOS | Android |
|---|---|---|
| Hermes bundle | 6,019,640 B (−616,268, −9.3%) | 6,028,140 B (−616,528, −9.3%) |
| Modules | 1,361 | 1,361 |
| Supabase-only source in the bundle | `linkingConfig.ts`, 558 B | the same |

The fingerprint did not move (iOS `9b005c23…`, Android `98c676c7…`), because only `src/` changed.

## Rationale
This is what Decision 007 meant: the alternate backend is present for development and absent from
what ships. A guard that the bundler resolves is also a fourth layer of defence for that decision.
A release build no longer contains the code it must never run.

Removing `@supabase/supabase-js` from the app was not an option, because Decision 007 keeps the
path for parity work, and the dependency still pins with the rest of the monorepo's 22 homes.

## Alternatives Considered
- **Remove the Supabase tree** — rejected by Decision 007, and the parity work still needs it.
- **Metro's experimental tree shaking** — rejected: it is still behind an unstable flag, and it
  would change how the whole bundle is built to fix one boundary.
- **A guarded `require` in each facade** — rejected: Vitest's `vi.mock` does not intercept
  `require`, so the dispatch tests could no longer mock the implementations.
- **The same guard in each of the six facades** — rejected: six copies of a rule that has to stay
  exactly right. One module holds it, and one test proves nothing goes around it.

This reverses one alternative in Decision 006, which rejected a dynamic `import()` per backend
because the cold-start chain was imported unconditionally anyway. That was true of the runtime but
not of the bundle, which the measurement above shows.

## Outcomes
Outcomes to be documented as project evolves.

## Related
- [Decision: Everything reaches persistence through a thin flag-dispatching facade](006-backend-facade-behind-flag.md)
- [Decision: Firestore remains the production backend; the alternate backend ships hard-disabled](007-firebase-ships-supabase-gated-off.md)
- [Pattern: Flag-dispatching backend facade](../knowledge/patterns/flag-dispatch-backend-facade.md)

## Status
- **Created**: 2026-10-31 (Implementation)
- **Status**: Accepted
