# Supabase Backend Migration Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Move SimpleRituals off shared `goodparts-prod` Firestore onto the shared Supabase project `goodparts` (ref `leedktubqleobkmejral`, schema `app_simplerituals`) using native Supabase anonymous auth, so this app's daily ritual-completion signal becomes joinable with the sibling apps under one `auth.users.id`.

**Architecture:** A `backend` facade selects Firebase (default) or Supabase implementations per data operation, gated by `EXPO_PUBLIC_USE_SUPABASE`. Firebase stays the default until the final flip PR. The existing **pure** mappers/stats functions (`src/utils/ritualUtils.ts`, `src/utils/statsUtils.ts`) are NEVER touched — Supabase rows are mapped to the same plain models via new pure mappers, and `date` columns are mapped back to `YYYY-MM-DD` strings so the date-string-dependent stats code keeps working unchanged. No data migration (no production users); greenfield tables.

**Tech Stack:** Expo SDK 56.0.8, React Native 0.85.3, React 19, TypeScript 6, Zustand 5, `@supabase/supabase-js` (new), `@react-native-async-storage/async-storage` 2.2.0, RevenueCat (`react-native-purchases` 10), Vitest + jsdom.

---

## Conventions for the executing engineer

- **TDD always:** write the failing test, run it red, implement minimally, run it green, commit. One logical change per commit.
- **Test mocking idiom (copy exactly):** every test that touches a backend module mocks BOTH the SDK package AND the local client-config module so the real client never initializes under jsdom. Two idioms exist; **prefer `vi.hoisted`** (Style B), used by `src/firebase/accountLinking.test.ts` and `src/firebase/dataReset.test.ts`:
  ```ts
  const { fooMock } = vi.hoisted(() => ({ fooMock: vi.fn() }));
  vi.mock('@supabase/supabase-js', () => ({ /* ... */ }));
  vi.mock('./config', () => ({ supabase: { /* fake */ } }));
  import { thing } from './thing';
  ```
- **Coverage bar is low** (`vitest.config.ts`: statements 15 / branches 5 / functions 15 / lines 15) — `npm test` enforces it. New pure functions are cheap to cover; do it.
- **Config pattern:** secrets/keys use `process.env.EXPO_PUBLIC_*` with **no hardcoded fallback** and a `isXConfigured = Boolean(...)` self-disable gate (copy `src/revenuecat/config.ts:8-14`). Do NOT add fake fallback URLs/keys.
- **Commands:** `npm run typecheck` (tsc), `npm run lint` (eslint, `max-lines` = error at 200, one component/file), `npm test` (vitest run). All three must pass before each commit.
- **Per AGENTS.md:** read the exact versioned docs at https://docs.expo.dev/versions/v56.0.0/ and https://supabase.com/docs/reference/javascript before writing SDK-API code. The Supabase anon-link path (Phase 5) is the riskiest API and has a dedicated spike task.
- **Branch per phase** — each phase is one shippable PR; Firebase remains default through Phase 4.

---

## Phase 1 — Backend schema (Supabase project `goodparts`, NOT this repo)

> This phase runs against the shared Supabase project, not the app repo. Coordinate the `app_simplerituals` schema name with the goodparts backend owner first (open question §8). Apply via the Supabase MCP (`mcp__claude_ai_Supabase__apply_migration`) or the Supabase CLI against ref `leedktubqleobkmejral`.

### Task 1.1: Create the schema + three tables with RLS

**Files:**
- Create (backend repo): `supabase/migrations/<timestamp>_app_simplerituals.sql`

**Step 1: Write the migration SQL**

```sql
create schema if not exists app_simplerituals;
grant usage on schema app_simplerituals to authenticated;

-- rituals: durable definitions only (no per-day `done`)
create table app_simplerituals.rituals (
  id           text not null,
  user_id      uuid not null references auth.users(id) on delete cascade,
  title        text not null,
  subtitle     text not null default '',
  display_time text not null default '—',
  tier         text not null check (tier in ('must','should','could','wont')),
  time_of_day  text not null check (time_of_day in ('morning','afternoon','evening')),
  position     int  not null default 0,
  list_id      text not null,
  created_at   timestamptz not null default now(),
  primary key (user_id, id)
);

-- completions: one row per (day, window); presence of ids == that window kept
create table app_simplerituals.completions (
  user_id       uuid not null references auth.users(id) on delete cascade,
  date_id       date not null,
  time_of_day   text not null check (time_of_day in ('morning','afternoon','evening')),
  completed_ids text[] not null default '{}',
  updated_at    timestamptz not null default now(),
  primary key (user_id, date_id, time_of_day)
);

-- profile: active pack only (1 row per user)
create table app_simplerituals.profile (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  active_pack_id text not null default 'slow',
  updated_at     timestamptz not null default now()
);

alter table app_simplerituals.rituals     enable row level security;
alter table app_simplerituals.completions enable row level security;
alter table app_simplerituals.profile      enable row level security;

-- Owner policies: a user sees and writes only their own rows. All columns are
-- client-writable (no billing/server-only column in this app's slice).
do $$
declare t text;
begin
  foreach t in array array['rituals','completions','profile'] loop
    execute format($f$
      create policy %1$I_owner_select on app_simplerituals.%1$I
        for select using (user_id = auth.uid());
      create policy %1$I_owner_insert on app_simplerituals.%1$I
        for insert with check (user_id = auth.uid());
      create policy %1$I_owner_update on app_simplerituals.%1$I
        for update using (user_id = auth.uid()) with check (user_id = auth.uid());
      create policy %1$I_owner_delete on app_simplerituals.%1$I
        for delete using (user_id = auth.uid());
    $f$, t);
  end loop;
end $$;

grant select, insert, update, delete
  on all tables in schema app_simplerituals to authenticated;
```

**Step 2: Apply + verify with a throwaway anon session**

Run (MCP): `mcp__claude_ai_Supabase__apply_migration({ name: 'app_simplerituals', query: <sql> })`
Then verify RLS isolation: create an anon session, insert a row, confirm a second anon session cannot read it.
- `mcp__claude_ai_Supabase__get_advisors({ type: 'security' })` → expect no "RLS disabled" findings on the three tables.
- `mcp__claude_ai_Supabase__execute_sql` `select schemaname,tablename,rowsecurity from pg_tables where schemaname='app_simplerituals';` → all `rowsecurity = true`.

**Step 3: Commit (backend repo)**

```bash
git add supabase/migrations/<timestamp>_app_simplerituals.sql
git commit -m "feat(simplerituals): app_simplerituals schema + RLS owner policies"
```

> The optional `app_simplerituals.switch_pack(pack_id text, rituals jsonb)` SECURITY DEFINER RPC for atomic pack switches is a **follow-up**, not part of this phase (spec §3).

---

## Phase 2 — Supabase client + anonymous auth (app repo, behind the flag, no call sites switched)

### Task 2.1: Add the dependency

**Step 1:** `npm install @supabase/supabase-js`
**Step 2:** `npm run typecheck` → PASS (no usages yet). Commit:
```bash
git add package.json package-lock.json
git commit -m "build: add @supabase/supabase-js"
```

### Task 2.2: Supabase config gate (self-disable, no fallback)

**Files:**
- Create: `src/supabase/config.ts`
- Test: `src/supabase/config.test.ts`

**Step 1: Write the failing test** (mirror `src/revenuecat/config.test.ts` resetModules+dynamic-import pattern):

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => ({})) }));

describe('isSupabaseConfigured', () => {
  beforeEach(() => { vi.resetModules(); vi.unstubAllEnvs(); });

  it('is false when url or key is unset (no fallback)', async () => {
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_KEY', '');
    const mod = await import('./config');
    expect(mod.isSupabaseConfigured).toBe(false);
  });

  it('is true when both url and key are set', async () => {
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_KEY', 'pk_test');
    const mod = await import('./config');
    expect(mod.isSupabaseConfigured).toBe(true);
  });
});
```

**Step 2:** `npx vitest run src/supabase/config.test.ts` → FAIL (module missing).

**Step 3: Implement** `src/supabase/config.ts`:

```ts
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// No hardcoded fallback — Supabase stays disabled until both are set (the
// self-disable contract, mirroring src/revenuecat/config.ts). Static member
// access so Metro inlines the values at build time.
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? '';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

// Single client. Default schema is app_simplerituals so call sites use
// .from('rituals') etc. AsyncStorage-persisted session survives cold starts,
// auto-refresh keeps the anon JWT alive (spec §8 durability risk).
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  db: { schema: 'app_simplerituals' },
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
```

> `react-native-url-polyfill/auto` is required by supabase-js on RN. If not present: `npm install react-native-url-polyfill` (add to the Task 2.1 commit). The test mocks `@supabase/supabase-js` so `createClient` never runs for real.

**Step 4:** `npx vitest run src/supabase/config.test.ts` → PASS. `npm run typecheck` → PASS.

**Step 5: Commit**
```bash
git add src/supabase/config.ts src/supabase/config.test.ts package.json package-lock.json
git commit -m "feat(supabase): client + isSupabaseConfigured gate (self-disable)"
```

### Task 2.3: `ensureSupabaseAuth()` — anonymous sign-in with in-flight guard

**Files:**
- Create: `src/supabase/auth.ts`
- Test: `src/supabase/auth.test.ts`

This is the Supabase port of `ensureAuthenticated` (`src/firebase/config.ts:47-75`). Reuse the existing session if present, else `signInAnonymously()`, guarding concurrent callers with a single in-flight promise.

**Step 1: Write the failing test:**

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { getSession, signInAnonymously } = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInAnonymously: vi.fn(),
}));
vi.mock('./config', () => ({ supabase: { auth: { getSession, signInAnonymously } } }));

import { ensureSupabaseAuth } from './auth';

beforeEach(() => { getSession.mockReset(); signInAnonymously.mockReset(); });

it('returns the existing session uid without signing in', async () => {
  getSession.mockResolvedValue({ data: { session: { user: { id: 'u-existing' } } } });
  expect(await ensureSupabaseAuth()).toBe('u-existing');
  expect(signInAnonymously).not.toHaveBeenCalled();
});

it('signs in anonymously when there is no session', async () => {
  getSession.mockResolvedValue({ data: { session: null } });
  signInAnonymously.mockResolvedValue({ data: { user: { id: 'u-new' } }, error: null });
  expect(await ensureSupabaseAuth()).toBe('u-new');
  expect(signInAnonymously).toHaveBeenCalledOnce();
});

it('shares one in-flight sign-in across concurrent callers', async () => {
  getSession.mockResolvedValue({ data: { session: null } });
  signInAnonymously.mockResolvedValue({ data: { user: { id: 'u-new' } }, error: null });
  const [a, b] = await Promise.all([ensureSupabaseAuth(), ensureSupabaseAuth()]);
  expect(a).toBe('u-new');
  expect(b).toBe('u-new');
  expect(signInAnonymously).toHaveBeenCalledOnce(); // not twice
});

it('throws when anonymous sign-in errors', async () => {
  getSession.mockResolvedValue({ data: { session: null } });
  signInAnonymously.mockResolvedValue({ data: { user: null }, error: { message: 'nope' } });
  await expect(ensureSupabaseAuth()).rejects.toBeTruthy();
});
```

**Step 2:** Run → FAIL.

**Step 3: Implement** `src/supabase/auth.ts`:

```ts
import { supabase } from './config';

// Port of ensureAuthenticated (src/firebase/config.ts:47-75): resolve the
// existing anon session or sign in once, with an in-flight promise so concurrent
// callers (e.g. store.initialize + RevenueCat) don't mint two anon users.
let inflight: Promise<string> | null = null;

export async function ensureSupabaseAuth(): Promise<string> {
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user) return session.user.id;
  if (inflight) return inflight;
  inflight = supabase.auth
    .signInAnonymously()
    .then(({ data, error }) => {
      if (error || !data.user) throw error ?? new Error('Anonymous sign-in failed');
      return data.user.id;
    })
    .finally(() => { inflight = null; });
  return inflight;
}
```

**Step 4:** Run → PASS. `npm run typecheck` + `npm test` → PASS.

**Step 5: Commit**
```bash
git add src/supabase/auth.ts src/supabase/auth.test.ts
git commit -m "feat(supabase): ensureSupabaseAuth anonymous sign-in with in-flight guard"
```

### Task 2.4: Document env vars

**Files:** Modify `.env.example` (create if absent) and the "Before a store build" block in `AGENTS.md`.
Add `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`, `EXPO_PUBLIC_USE_SUPABASE`. Commit `docs: document Supabase env vars`.

---

## Phase 3 — Mappers + read layer (behind the flag; app can READ from Supabase when flagged)

### Task 3.1: The backend flag selector

**Files:**
- Create: `src/backend/flags.ts`
- Test: `src/backend/flags.test.ts`

**Step 1: Test** (resetModules + stubEnv, like featureFlags.test.ts):

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
describe('useSupabaseBackend', () => {
  beforeEach(() => { vi.resetModules(); vi.unstubAllEnvs(); });
  it('defaults to false (Firebase) when unset', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
    expect((await import('./flags')).useSupabaseBackend).toBe(false);
  });
  it('is true only for the literal string "true"', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
    expect((await import('./flags')).useSupabaseBackend).toBe(true);
  });
  it('treats other truthy strings as false', async () => {
    vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '1');
    expect((await import('./flags')).useSupabaseBackend).toBe(false);
  });
});
```

**Step 3: Implement** `src/backend/flags.ts`:
```ts
// Selects the data backend. Firebase is the default until the flip PR sets
// EXPO_PUBLIC_USE_SUPABASE=true in the EAS production profile.
export const useSupabaseBackend = process.env.EXPO_PUBLIC_USE_SUPABASE === 'true';
```

**Step 5: Commit** `feat(backend): useSupabaseBackend flag (default Firebase)`.

### Task 3.2: Pure row↔model mappers (new; do NOT touch ritualUtils.ts)

**Files:**
- Create: `src/supabase/mappers.ts`
- Test: `src/supabase/mappers.test.ts`

Snake_case rows ↔ the existing plain models. Mirror `ritualToDTO`/`dtoToRitual` (`src/utils/ritualUtils.ts:23-47`) field renames (`n→title`, `sub→subtitle`, `t→display_time`), `done` always false on read (overlaid later). **`rowToCompletion` maps `date` → `YYYY-MM-DD` string** so `statsUtils` (`shiftDateId`, `firstRecordedDay`, lexicographic sort) stays untouched (spec §8 risk).

**Step 1: Test** (pure, no mocks):

```ts
import { describe, it, expect } from 'vitest';
import { rowToRitual, ritualToRow, rowToCompletion } from './mappers';

it('ritualToRow renames model fields to snake_case columns', () => {
  const row = ritualToRow({ id: 'x1', n: 'Stretch', sub: 'gently', t: '7:00', tier: 'must', done: true }, 'morning', 2, 'u1');
  expect(row).toEqual({
    id: 'x1', user_id: 'u1', title: 'Stretch', subtitle: 'gently',
    display_time: '7:00', tier: 'must', time_of_day: 'morning', position: 2,
    list_id: 'default-morning',
  });
});

it('rowToRitual maps back to the model with done=false', () => {
  expect(rowToRitual({
    id: 'x1', user_id: 'u1', title: 'Stretch', subtitle: 'gently',
    display_time: '7:00', tier: 'must', time_of_day: 'morning', position: 2,
    list_id: 'default-morning', created_at: '2026-06-22T00:00:00Z',
  })).toEqual({ id: 'x1', n: 'Stretch', sub: 'gently', t: '7:00', tier: 'must', done: false });
});

it('rowToCompletion normalizes a Date/ISO date_id to YYYY-MM-DD', () => {
  expect(rowToCompletion({ user_id: 'u1', date_id: '2026-06-22', time_of_day: 'evening', completed_ids: ['x1'], updated_at: '' }))
    .toEqual({ dateId: '2026-06-22', timeOfDay: 'evening', completedIds: ['x1'] });
  // Postgres may serialize as full timestamp — still must yield the date only.
  expect(rowToCompletion({ user_id: 'u1', date_id: '2026-06-22T00:00:00+00:00', time_of_day: 'evening', completed_ids: [], updated_at: '' }).dateId)
    .toBe('2026-06-22');
});
```

**Step 3: Implement** `src/supabase/mappers.ts`:

```ts
import type { Ritual, Tier, TimeOfDay } from '../data/rituals';

export interface RitualRow {
  id: string;
  user_id: string;
  title: string;
  subtitle: string;
  display_time: string;
  tier: Tier;
  time_of_day: TimeOfDay;
  position: number;
  list_id: string;
  created_at?: string;
}

export interface CompletionRow {
  user_id: string;
  date_id: string;
  time_of_day: TimeOfDay;
  completed_ids: string[] | null;
  updated_at?: string;
}

export function ritualToRow(ritual: Ritual, timeOfDay: TimeOfDay, position: number, uid: string): Omit<RitualRow, 'created_at'> {
  return {
    id: ritual.id,
    user_id: uid,
    title: ritual.n,
    subtitle: ritual.sub,
    display_time: ritual.t,
    tier: ritual.tier,
    time_of_day: timeOfDay,
    position,
    list_id: `default-${timeOfDay}`,
  };
}

export function rowToRitual(row: RitualRow): Ritual {
  return { id: row.id, n: row.title, sub: row.subtitle, t: row.display_time, tier: row.tier, done: false };
}

export function rowToCompletion(row: CompletionRow): { dateId: string; timeOfDay: TimeOfDay; completedIds: string[] } {
  // Postgres `date` usually serializes as 'YYYY-MM-DD' but can arrive as a full
  // timestamp; slice to the date so statsUtils' string math is untouched.
  return { dateId: String(row.date_id).slice(0, 10), timeOfDay: row.time_of_day, completedIds: row.completed_ids ?? [] };
}
```

> Confirm the exact `Ritual`/`Tier` field names against `src/data/rituals.ts` before implementing — the model is `{ id, n, sub, t, tier, done }`.

**Step 4-5:** Run green, typecheck, commit `feat(supabase): pure row↔model mappers`.

### Task 3.3: Supabase read operations

**Files:**
- Create: `src/supabase/reads.ts`
- Test: `src/supabase/reads.test.ts`

Ports of `fetchRituals` (`src/store/ritualLoadOperations.ts:13-42`) and `fetchCompletions` (`src/store/completionOperations.ts:19-40`). Return the **exact same** `RitualLoadResult` / `CompletionsResult` shapes (import those types) so the store is agnostic. Preserve: bucket-by-`time_of_day`, sort by `position`, default `activePackId='slow'`, kept-if-ANY sticky aggregation, today-window overlay.

**Step 1: Test** (mock the supabase client's chainable query builder):

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('./config', () => ({ supabase: { from } }));
// getTodayDateId is real (pure) — import path ../utils/dateUtils stays unmocked.

import { fetchRitualsSupabase, fetchCompletionsSupabase } from './reads';

// Helper: a thenable query builder returning fixed rows.
function builder(rows: unknown[], single?: unknown) {
  const b: Record<string, unknown> = {};
  b.select = () => b; b.eq = () => b;
  b.maybeSingle = async () => ({ data: single ?? null, error: null });
  b.then = (res: (v: unknown) => void) => res({ data: rows, error: null });
  return b;
}

beforeEach(() => from.mockReset());

it('fetchRitualsSupabase buckets by window, sorts by position, defaults pack slow', async () => {
  from.mockImplementation((table: string) =>
    table === 'rituals'
      ? builder([
          { id: 'a', user_id: 'u', title: 'B', subtitle: '', display_time: '', tier: 'must', time_of_day: 'morning', position: 1, list_id: 'default-morning' },
          { id: 'b', user_id: 'u', title: 'A', subtitle: '', display_time: '', tier: 'must', time_of_day: 'morning', position: 0, list_id: 'default-morning' },
        ])
      : builder([], null)); // profile empty
  const res = await fetchRitualsSupabase('u');
  expect(res.rituals.morning.map((r) => r.id)).toEqual(['b', 'a']); // sorted by position
  expect(res.activePackId).toBe('slow');
});

it('fetchCompletionsSupabase: kept-if-any is sticky; today overlay per window', async () => {
  // NOTE: pin "today" — see the getTodayDateId seam note below.
  // ... rows for today (one window with ids, one empty) + a past missed day.
  // Assert byDate[today]==='kept' even if an empty window row is processed after.
});
```

> **Seam note:** `getTodayDateId()` reads the real clock. To assert the today-overlay deterministically, either (a) build rows whose `date_id` equals `getTodayDateId()` computed in the test, or (b) inject `todayId` as an optional param defaulting to `getTodayDateId()`. Prefer (a) to keep the signature identical to the Firebase op.

**Step 3: Implement** `src/supabase/reads.ts`:

```ts
import { supabase } from './config';
import { TimeOfDay } from '../data/rituals';
import type { RitualLoadResult } from '../store/ritualLoadOperations';
import type { CompletionsResult } from '../store/completionOperations';
import { getTodayDateId, type CompletionStatus } from '../utils/dateUtils';
import { rowToRitual, rowToCompletion, type RitualRow, type CompletionRow } from './mappers';

const WINDOWS: TimeOfDay[] = ['morning', 'afternoon', 'evening'];

export async function fetchRitualsSupabase(uid: string): Promise<RitualLoadResult> {
  const { data, error } = await supabase.from('rituals').select('*').eq('user_id', uid);
  if (error) throw error;

  const buckets: Record<TimeOfDay, RitualRow[]> = { morning: [], afternoon: [], evening: [] };
  (data ?? []).forEach((row) => {
    const r = row as RitualRow;
    if (buckets[r.time_of_day]) buckets[r.time_of_day].push(r);
  });

  const loaded: RitualLoadResult['rituals'] = { morning: [], afternoon: [], evening: [] };
  for (const key of WINDOWS) {
    loaded[key] = buckets[key].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map(rowToRitual);
  }

  let activePackId = 'slow';
  const { data: prof } = await supabase.from('profile').select('active_pack_id').eq('user_id', uid).maybeSingle();
  if (prof?.active_pack_id) activePackId = prof.active_pack_id;

  return { rituals: loaded, activePackId };
}

export async function fetchCompletionsSupabase(uid: string): Promise<CompletionsResult> {
  const { data, error } = await supabase.from('completions').select('*').eq('user_id', uid);
  if (error) throw error;

  const todayId = getTodayDateId();
  const byDate: Record<string, CompletionStatus> = {};
  const today: Record<TimeOfDay, string[]> = { morning: [], afternoon: [], evening: [] };

  (data ?? []).forEach((row) => {
    const c = rowToCompletion(row as CompletionRow);
    if (c.completedIds.length > 0) byDate[c.dateId] = 'kept';
    else if (byDate[c.dateId] !== 'kept') byDate[c.dateId] = 'missed';
    if (c.dateId === todayId && c.timeOfDay && today[c.timeOfDay]) today[c.timeOfDay] = c.completedIds;
  });

  return { byDate, today };
}
```

**Step 5: Commit** `feat(supabase): read ops (fetchRituals/fetchCompletions parity)`.

### Task 3.4: Read facade + wire into the store load path

**Files:**
- Create: `src/backend/reads.ts`
- Modify: `src/store/ritualStore.ts` load actions (`loadCompletions`/`loadRituals`) to call the facade instead of importing the Firebase ops directly.
- Test: `src/backend/reads.test.ts`

**Step 1: Facade test** — mock both impls + the flag, assert selection:

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
const { fbRituals, sbRituals } = vi.hoisted(() => ({ fbRituals: vi.fn(), sbRituals: vi.fn() }));
vi.mock('../store/ritualLoadOperations', () => ({ fetchRituals: fbRituals }));
vi.mock('../supabase/reads', () => ({ fetchRitualsSupabase: sbRituals, fetchCompletionsSupabase: vi.fn() }));
vi.mock('../store/completionOperations', () => ({ fetchCompletions: vi.fn() }));

beforeEach(() => { vi.resetModules(); vi.unstubAllEnvs(); fbRituals.mockReset(); sbRituals.mockReset(); });

it('uses Firebase when the flag is off', async () => {
  vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', '');
  const { loadRituals } = await import('./reads');
  await loadRituals('u');
  expect(fbRituals).toHaveBeenCalledWith('u');
  expect(sbRituals).not.toHaveBeenCalled();
});

it('uses Supabase when the flag is on', async () => {
  vi.stubEnv('EXPO_PUBLIC_USE_SUPABASE', 'true');
  const { loadRituals } = await import('./reads');
  await loadRituals('u');
  expect(sbRituals).toHaveBeenCalledWith('u');
});
```

**Step 3: Implement** `src/backend/reads.ts`:

```ts
import { useSupabaseBackend } from './flags';
import { fetchRituals } from '../store/ritualLoadOperations';
import { fetchCompletions } from '../store/completionOperations';
import { fetchRitualsSupabase, fetchCompletionsSupabase } from '../supabase/reads';

export const loadRituals = (uid: string) =>
  useSupabaseBackend ? fetchRitualsSupabase(uid) : fetchRituals(uid);

export const loadCompletions = (uid: string) =>
  useSupabaseBackend ? fetchCompletionsSupabase(uid) : fetchCompletions(uid);
```

**Step 4: Rewire the store** — in `src/store/ritualStore.ts`, change the load actions to import `loadRituals`/`loadCompletions` from `../backend/reads` instead of the Firebase modules. The store's existing `ritualStore.test.ts` (which stubs `firebase/firestore` + `../firebase/config`) must stay green — with the flag off the facade still calls the Firebase ops, so behavior is unchanged. Run `npm test` to confirm.

**Step 5: Commit** `feat(backend): read facade + route store loads through it`.

> **End of Phase 3 PR.** With `EXPO_PUBLIC_USE_SUPABASE=true` in a dev build the app now READS from Supabase; writes still go to Firebase (so don't flip it in prod yet).

---

## Phase 4 — Write layer (full read+write parity behind the flag)

The Firebase writes are currently **inlined** inside `ritualStore.ts` (`syncCompletion` at :183-207; ritual `setDoc`/`deleteDoc` in `addRitual`/`deleteRitual`/`postponeRitual`/`syncRitual`) and in `packOperations.ts` / `dataReset.ts`. Strategy: extract each inline write into a named Firebase op, add the Supabase sibling, put a facade in front, and point the store at the facade. Behavior-preserving — `ritualStore.test.ts` stays green with the flag off.

### Task 4.1: Extract + port completion write

**Files:**
- Create: `src/firebase/writes.ts` (`writeCompletionFirebase(uid, dateId, timeOfDay, completedIds)` — the `setDoc`-or-`deleteDoc` body from `ritualStore.ts:199-204`)
- Create: `src/supabase/writes.ts` (`writeCompletionSupabase` — `upsert` on conflict `user_id,date_id,time_of_day` when ids non-empty, else `delete` matching the composite key)
- Create: `src/backend/writes.ts` (`writeCompletion` facade)
- Modify: `src/store/ritualStore.ts:183-207` — keep the local-state recompute; replace the inline Firestore block with `await writeCompletion(uid, today, timeKey, completedIds)`
- Test: `src/supabase/writes.test.ts`, `src/backend/writes.test.ts`

**Supabase impl (the critical delete-on-empty semantics, spec §8):**
```ts
export async function writeCompletionSupabase(uid: string, dateId: string, timeOfDay: TimeOfDay, completedIds: string[]): Promise<void> {
  if (completedIds.length > 0) {
    const { error } = await supabase.from('completions').upsert(
      { user_id: uid, date_id: dateId, time_of_day: timeOfDay, completed_ids: completedIds, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,date_id,time_of_day' },
    );
    if (error) throw error;
  } else {
    // Delete (never upsert '{}') so an emptied window reverts to no-record,
    // never a false 'missed' — preserves streak math (statsUtils).
    const { error } = await supabase.from('completions').delete()
      .eq('user_id', uid).eq('date_id', dateId).eq('time_of_day', timeOfDay);
    if (error) throw error;
  }
}
```
**Test the empty case explicitly:** assert `delete()` (not `upsert`) is called when `completedIds` is empty — this is the highest-value test in the whole migration.

Commit `feat(backend): completion write facade (delete-on-empty preserved)`.

### Task 4.2: Extract + port ritual upsert/delete

**Files:** add `writeRitualFirebase`/`deleteRitualFirebase` (from the inline `setDoc(doc(...rituals/id), ritualToDTO(...))` / `deleteDoc`), Supabase siblings (`upsert` with `ritualToRow`, `delete().eq('user_id',uid).eq('id',id)`), facade `writeRitual`/`deleteRitual`. Rewire `addRitual`/`deleteRitual`/`postponeRitual`/`syncRitual` in the store. Tests for the Supabase ops + facade selection. Commit `feat(backend): ritual upsert/delete facade`.

### Task 4.3: Port pack switch

**Files:**
- Create: `src/supabase/switchPack.ts` (`executeSwitchToPackSupabase(pack, uid, currentRituals)` — same ordering as `packOperations.ts:7-40`: insert/upsert new rituals first, upsert `profile.active_pack_id`, then delete old ids not in the new set; return `{ rituals, activePackId }`)
- Create/extend: `src/backend/switchPack.ts` facade
- Modify: `src/store/ritualStore.ts:209-219` `switchToPack` to call the facade
- Test: `src/supabase/switchPack.test.ts`

Keep the write-new-before-delete-old ordering (crash safety). Commit `feat(backend): pack-switch facade`. (Optional atomic `switch_pack` RPC is a later follow-up.)

### Task 4.4: Port account/data deletion

**Files:**
- Create: `src/supabase/dataReset.ts` — `deleteAllUserDataSupabase(uid)` deletes rows from all three tables `where user_id = uid` (RLS also scopes it); `deleteAccountSupabase(uid)` deletes data then `supabase.auth.signOut()` (client SDK can't delete the auth user; `auth.admin` is server-only — note this difference from Firebase `deleteUser`, spec §6).
- Create: `src/backend/dataReset.ts` facade; rewire the Settings "Delete my data" call site (`useDeleteData`) to the facade.
- Test: `src/supabase/dataReset.test.ts`.

> Open question for the human (spec §6): with no server, the Supabase anon *auth user* row isn't deleted on "delete my data" (only its data + sign-out). Confirm that's acceptable, or add a backend RPC later. Flag in the PR description.

Commit `feat(backend): data-deletion facade`.

**End of Phase 4 PR:** full read+write parity behind the flag; Firebase still default.

---

## Phase 5 — Account linking + RevenueCat repoint + flip (Supabase becomes default)

### Task 5.1: SPIKE — confirm the native anonymous-link API ✅ RESOLVED (2026-06-23)

**Decision: Path A — `linkIdentity()` with the NATIVE id-token overload.** The original worry (that `linkIdentity` is redirect-only and can't take a native token) was WRONG. Verified directly against the installed `@supabase/auth-js` 2.108.2 source: `linkIdentity` is overloaded — `GoTrueClient.js:3756` does `if ('token' in credentials) return linkIdentityIdToken(...) else linkIdentityOAuth(...)`. The id-token overload (`linkIdentityIdToken`, :3797) POSTs `/token?grant_type=id_token` with the **current anonymous session's JWT** as auth + body `link_identity: true` (:3813), then emits `USER_UPDATED` (:3830) — an **in-place upgrade that PRESERVES `auth.users.id`** and flips `is_anonymous=false` server-side. This is the exact analog of Firebase `linkWithCredential`. (`signInWithIdToken` instead sends no JWT / no link flag and emits `SIGNED_IN` → a NEW uid → wrong for the upgrade; it is only the collision fallback.)

**Exact API (Task 5.2 implements against this):**
- **Apple:** `supabase.auth.linkIdentity({ provider: 'apple', token: appleIdentityToken, nonce: rawNonce })` — pass the **RAW** (unhashed) nonce; the SHA-256 hash goes to Apple, GoTrue re-hashes the raw nonce and compares to the id_token `nonce` claim. Reuse the exact raw/hashed pairing the current Firebase Apple flow already uses (`src/auth/appleSignIn.ts`).
- **Google:** `supabase.auth.linkIdentity({ provider: 'google', token: googleIdToken })` — omit `access_token`/`nonce` unless the Google id_token actually carries an `at_hash` (expo-auth-session tokens usually don't). Verify on-device.
- **Types:** `SignInWithIdTokenCredentials = { provider; token: string; access_token?: string; nonce?: string }`; returns `AuthTokenResponse { data: { user, session }, error }`.

**`linked` vs `switched` mapping (keep the existing `LinkOutcome` shape):**
- **`linked`** — `linkIdentity` succeeds: same uid, `is_anonymous→false`, all anon rituals/completions stay under the (now permanent) uid. **No data migration.** Happy path. RevenueCat needs no change (uid unchanged).
- **`switched`** — `linkIdentity` fails atomically with `error.code === 'identity_already_exists'` (HTTP 422; match on `error.code`, NOT message/status). The anon session is left intact. Capture the anon uid, then `signInWithIdToken({ provider, token, nonce })` to sign into the pre-existing account (**different uid**), and re-run `Purchases.logIn(newUid)`.

**Blocking prereqs / risks for Task 5.2 (verified-from-source, NOT yet round-tripped live):**
1. **Manual Linking must be ENABLED** on the Supabase project (Auth settings → "Enable Manual Linking"; self-host `GOTRUE_SECURITY_MANUAL_LINKING_ENABLED=true`). It's BETA. If OFF, `linkIdentity` fails outright. Gate the feature with an `isLinkingEnabled`-style flag (mirror `isRevenueCatConfigured`) so it self-disables.
2. **Collision row-migration is NOT automatic.** On `switched`, anon-local rituals/completions stay orphaned under the old anon uid — Supabase never merges two `auth.users`. Needs a deliberate server-side merge (RPC/Edge Function under service role: `update ... set user_id = :existing where user_id = :oldAnon`) + a PRODUCT decision (merge / keep-newest / discard). Same gap as today's Firebase `switched`. **Human decision required before this ships.**
3. **Version floor:** native `linkIdentity` needs `@supabase/auth-js >= 2.74.0` (repo is on 2.108.2 ✓). Don't downgrade `@supabase/supabase-js` below that.
4. **Must device-test** (link, then collision) before relying on it — behavior is verified from JS+GoTrue source, not a live round-trip against this project.

**Resolved follow-ups (2026-06-23):**
- **Manual Linking toggle — owner action (NOT MCP-reachable).** Confirmed the Supabase MCP exposes no auth-config tool (`get_project` returns only project metadata; no get/update auth config). The "Enable Manual Linking" setting must be toggled in the Supabase dashboard (Auth → Sign In / Providers → Manual Linking) by the project owner. Task 5.2 ships an `isLinkingEnabled` flag (env/config, mirroring `isRevenueCatConfigured`) so the Apple/Google buttons self-disable until it's on; device-QA the link path only after the toggle.
- **Collision merge = newest-wins, implemented CLIENT-SIDE (no service-role RPC).** A SECURITY DEFINER `merge(oldUid,newUid)` was rejected — it can't safely prove the caller owned the anon uid and is a data-theft footgun. Instead, on the `switched` branch: (1) while still anon, snapshot the anon rituals+completions (the store already holds them); (2) `signInWithIdToken` into the existing account; (3) fetch the existing account's rituals+completions; (4) merge in JS — **rituals = union** (ids are `'x'+random`, so anon ids never collide with the existing account's), **completions = newest-wins per `(date_id,time_of_day)` by `updated_at`** (this is why completions carry a client-set `updated_at`); (5) upsert the merged set as the now-existing user via the Phase 4 write facade (RLS-allowed — the session IS that user). The old anon rows are abandoned (cascade-cleaned if the anon user is later removed). No new backend artifact; the merge is a pure function + facade writes, fully unit-testable.

Output committed. Task 5.2 implements `src/supabase/accountLinking.ts` (+ a pure `mergeAccountData` function) against this decision.

### Task 5.2: Port account linking (TDD against the SPIKE decision)

**Files:**
- Create: `src/supabase/accountLinking.ts` — keep the **same `LinkOutcome`** shape (`{ status: 'linked' | 'switched'; uid: string }`) as `src/firebase/accountLinking.ts:11-13` so callers (`useAccountSignIn`, `useGoogleSignIn`, `appleSignIn`) are unchanged.
- Create: `src/backend/accountLinking.ts` facade selecting Firebase vs Supabase `linkAccount`.
- Modify the sign-in call sites to import `linkAccount`/credential builders from the facade.
- Test: `src/supabase/accountLinking.test.ts` (Style B `vi.hoisted` mock of the supabase auth client, mirroring `src/firebase/accountLinking.test.ts:3-32`).

Commit `feat(supabase): account-linking port (LinkOutcome parity)`.

### Task 5.3: Repoint RevenueCat to the Supabase uuid

**Files:**
- Modify: `src/store/ritualStore.ts` `initialize` — when `useSupabaseBackend`, set `uid` from `ensureSupabaseAuth()` instead of `ensureAuthenticated()` (route through a `src/backend/auth.ts` facade: `ensureAuth()` selecting by flag).
- Verify: `src/revenuecat/provider.tsx:60` already passes the store's `s.uid` into `useRevenueCatIdentity` → `Purchases.logIn(uid)` (`useRevenueCatIdentity.ts:17`). Because the uuid now flows through `s.uid`, **no change is needed in the RevenueCat files** — but add a test asserting `Purchases.logIn` receives the store uid. Keep the `isRevenueCatConfigured ? uid : null` guard.

**Files:**
- Create: `src/backend/auth.ts` (`ensureAuth = () => useSupabaseBackend ? ensureSupabaseAuth() : ensureAuthenticated()`)
- Modify: `src/store/ritualStore.ts:70` to call `ensureAuth()` from the facade.
- Test: `src/backend/auth.test.ts` (flag selection).

Commit `feat(backend): auth facade routes uid (RevenueCat follows store uid)`.

### Task 5.4: Flip the flag

**Files:** Modify `eas.json` — add `EXPO_PUBLIC_USE_SUPABASE=true` (+ `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`) to the EAS `production` (and `preview`/`development`) `env`, OR set them in the EAS dashboard "production" environment. Keep them OFF in any profile you want to stay on Firebase.

**Step: full verification before flip commit**
- `npm run typecheck` · `npm run lint` · `npm test` all green.
- Device QA on a dev build with the flag on: cold-start mints an anon uuid; add/toggle/delete a ritual; switch packs; kill+relaunch (session survives — spec §8); sign in with Apple/Google (per SPIKE path); "delete my data".

Commit `feat: default to Supabase backend (flip EXPO_PUBLIC_USE_SUPABASE)`.

---

## Risks carried from spec §8 (verify during execution)

- **`date_id` string math** — handled by `rowToCompletion` slicing to `YYYY-MM-DD`; never pass a raw `Date` into `statsUtils`. (Task 3.2 test guards it.)
- **Empty-window = delete, not upsert `'{}'`** — Task 4.1 test asserts `delete()` on empty. A regression here silently breaks streaks.
- **Schema ownership** — confirm `app_simplerituals` with the goodparts backend owner before Task 1.1.
- **Pack-switch atomicity** — plain sequential writes can half-switch on network failure (same as today). Optional `switch_pack` RPC closes it later.
- **Anon-link UX** — Task 5.1 SPIKE; the `switched` path leaves anon-local rituals unmigrated (same gap as Firebase today). Human decides merge-vs-discard.
- **Anon-session durability** — verify Supabase anon JWT refresh under AsyncStorage survives cold start as well as Firebase did (Task 5.4 device QA).

---

## Test inventory (new files this plan adds)

`src/supabase/config.test.ts`, `src/supabase/auth.test.ts`, `src/supabase/mappers.test.ts`, `src/supabase/reads.test.ts`, `src/supabase/writes.test.ts`, `src/supabase/switchPack.test.ts`, `src/supabase/dataReset.test.ts`, `src/supabase/accountLinking.test.ts`, `src/backend/flags.test.ts`, `src/backend/reads.test.ts`, `src/backend/writes.test.ts`, `src/backend/auth.test.ts`. The existing Firebase/store tests must stay green throughout (flag-off = unchanged behavior).
