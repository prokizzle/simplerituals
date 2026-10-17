# SimpleRituals → Shared Supabase Backend

## 1. Objective

Move SimpleRituals off the shared `goodparts-prod` Firestore onto the shared Supabase project `goodparts` (ref `leedktubqleobkmejral`), using native Supabase anonymous auth so this app's daily ritual-completion signal becomes joinable with goodparts and becomingone under one identity.

**Context:** SimpleRituals is a purely client-driven habit tracker — no server functions, no LLM work, no scheduled jobs. Today it does `signInAnonymously()` against `goodparts-prod` and writes three subcollections. It is one of three sibling apps (goodparts, becomingone, simplerituals) that currently each mint an unrelated Firebase anonymous uid against the same Firestore, so there is no join key across apps. The Supabase backend (relational Postgres, RLS owner policies, column-locked billing, pgmq queues, an external Cloud Run worker) is already built for goodparts; this app adopts a thin slice of it (tables + RLS only — no worker, no queue).

## 2. Current State

**Framework/stack.** Expo SDK 56.0.8, React Native 0.85.3, React 19.2.3, TypeScript 6.0.3 (`package.json`). State via Zustand 5 (XState removed, SIM-204). EAS builds. RevenueCat (entitlement `Simple Rituals Pro`, `src/revenuecat/config.ts:18`) and Sentry are optional, self-disabling when keys are absent.

**Auth.** Firebase anonymous auth, AsyncStorage-persisted so the uid survives cold starts. `ensureAuthenticated()` resolves the existing uid or calls `signInAnonymously()` (`src/firebase/config.ts:48-78`). Defaults point at `goodparts-prod` and are overridable via `EXPO_PUBLIC_FB_*` (`src/firebase/config.ts:15-21`). Apple/Google upgrade via `linkWithCredential`, with `switched` fallback when the credential already owns an account (`src/firebase/accountLinking.ts:36-56`).

**Exact Firestore data model** (all under `users/{uid}/…` in shared `goodparts-prod`):

| Path | Doc id | Shape | Ops |
|------|--------|-------|-----|
| `users/{uid}/rituals` | `{ritualId}` (`'x'+random`) | `RitualDTO`: `id, title, subtitle, displayTime, tier('must'\|'should'\|'could'\|'wont'), timeOfDay('morning'\|'afternoon'\|'evening'), position, listId('default-{timeOfDay}'), uid` | `setDoc`, `getDocs`, `deleteDoc` |
| `users/{uid}/completions` | `{YYYY-MM-DD}_{timeOfDay}` | `dateId, completedIds[], timeOfDay, uid` | `setDoc`, `getDocs`, `deleteDoc` |
| `users/{uid}/profile` | `data` | `{ activePackId }` (one of `slow\|deep\|wind\|startup\|grief\|sober`, `src/data/packs.ts:21-26`) | `setDoc` (merge), `getDocs` |

- `RitualDTO` defined `src/utils/ritualUtils.ts:7-17`; built by `ritualToDTO` (`:23-35`). The ritual doc is the durable definition only — `done` is never persisted; today's completion is overlaid from completion docs (`applyCompletions`, `src/utils/ritualUtils.ts:48-58`).
- Completion write/delete: `syncCompletion` writes `{dateId, completedIds, timeOfDay, uid}` when a window has any done, else deletes the doc so an emptied window reverts to no-record (`src/store/ritualStore.ts:183-207`).
- Load: `fetchCompletions` reads the whole `completions` collection and aggregates into `byDate: Record<YYYY-MM-DD,'kept'|'missed'>` (day is `kept` if ANY window has `completedIds.length>0`) plus `today` per-window ids (`src/store/completionOperations.ts:19-40`). `fetchRituals` reads `rituals`, buckets by `timeOfDay`, sorts by `position`, then best-effort reads `profile` for `activePackId` (default `slow`) (`src/store/ritualLoadOperations.ts:13-42`).
- Pack switch: write new rituals first, then `profile.data.activePackId` (merge), then delete old rituals (`src/store/packOperations.ts:7-40`).
- Deletion: `deleteAllUserData` clears `rituals`/`completions`/`profile`; `deleteAccount` then `deleteUser` best-effort (`src/firebase/dataReset.ts:6-28`).

**No backend.** No Cloud Functions, no LLM, no scheduled jobs, no Firestore→server processing. RevenueCat is read-only in-app (`Purchases.logIn(uid)`); nothing writes subscription state back.

## 3. Target Architecture

Three relational tables in the shared `goodparts` project, all keyed on `user_id uuid references auth.users(id)`, all under RLS owner policies (`user_id = auth.uid()`). No worker, no pgmq, no RPC gate — these are plain authenticated client writes (there is no quota/trial gate and no async work to atomically enqueue, unlike goodparts' `submit_entry`). Realtime is optional and not required (single-device habit tracker; no live cross-client progress to watch).

```sql
-- rituals: durable definitions only (no per-day `done`)
create table app_simplerituals.rituals (
  id          text not null,                 -- client-generated 'x'+random
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null,
  subtitle    text not null default '',
  display_time text not null default '—',
  tier        text not null check (tier in ('must','should','could','wont')),
  time_of_day text not null check (time_of_day in ('morning','afternoon','evening')),
  position    int  not null default 0,
  list_id     text not null,                 -- 'default-{time_of_day}'
  created_at  timestamptz not null default now(),
  primary key (user_id, id)
);

-- completions: one row per (day, window); presence of ids == that window kept
create table app_simplerituals.completions (
  user_id      uuid not null references auth.users(id) on delete cascade,
  date_id      date not null,                -- YYYY-MM-DD
  time_of_day  text not null check (time_of_day in ('morning','afternoon','evening')),
  completed_ids text[] not null default '{}',
  updated_at   timestamptz not null default now(),
  primary key (user_id, date_id, time_of_day) -- mirrors '{date}_{timeOfDay}' doc id
);

-- profile: active pack only (1 row per user)
create table app_simplerituals.profile (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  active_pack_id text not null default 'slow',
  updated_at    timestamptz not null default now()
);
```

**RLS / column rules.**
- Enable RLS on all three; policy `using (user_id = auth.uid()) with check (user_id = auth.uid())` for select/insert/update/delete.
- **All columns here are client-writable** — there is no billing/server-only column in this app's slice (the column-lock pattern on `profiles.subscription_status`/`trial_entries_used` lives in goodparts' core tables, which this app does not touch). RevenueCat entitlement stays client-read-only as today.
- The Firestore "delete doc to clear a window" behavior maps to: `delete` the completions row when `completed_ids` becomes empty, or upsert with `completed_ids='{}'` — keep the delete semantics so an emptied window is no-record, never a false `missed` (preserves `src/store/ritualStore.ts:200-204` logic).

**Idempotency.** The composite PKs (`(user_id,id)` for rituals, `(user_id,date_id,time_of_day)` for completions) make every write a natural upsert via `on conflict … do update`, replacing Firestore's deterministic doc ids. No UNIQUE-constraint job table needed.

**Pack switch atomicity.** Today it is best-effort sequential writes. On Supabase, optionally wrap the new-rituals-insert + profile-upsert + old-rituals-delete in a single `app_simplerituals.switch_pack(pack_id text, rituals jsonb)` SECURITY DEFINER RPC for atomicity. This is a nicety, not a gate — acceptable to ship as plain client transactions first and add the RPC later if partial-switch states are observed.

**Worker/pgmq: NOT needed.** No async or LLM stages. Skip the Cloud Run worker and queue entirely for this app.

## 4. Identity + Cross-App

Adopt **Supabase native anonymous auth**: `supabase.auth.signInAnonymously()` on first launch, AsyncStorage-persisted session, in-flight-guarded `ensureSupabaseAuth()` (mirrors `ensureAuthenticated`, `src/firebase/config.ts:48-78`). Account upgrade uses `supabase.auth.linkIdentity({ provider: 'apple' | 'google' })` instead of Firebase `linkWithCredential` (`src/firebase/accountLinking.ts:42`).

**The join key is `auth.users.id` (one Supabase uuid per human across all three apps).** Today each app calls its own Firebase `signInAnonymously()` against the same Firestore and gets three unrelated uids with no join column — so SimpleRituals' completions can't be joined to goodparts entries or becomingone's meditation minutes. With one shared `auth.users`, this app's signal becomes joinable directly:

- **Signal:** day-level `kept` status, derived as `kept` when any `completions` row for that `(user_id, date_id)` has `array_length(completed_ids,1) > 0` (the exact aggregation in `src/store/completionOperations.ts:30-35`). This is **binary ritual-adherence per day — not a duration/minutes metric** (rituals carry no time-spent field; completion is count-based).
- **Cross-modal join:** `goodparts.entries` (or any sibling table) join `app_simplerituals.completions` on `user_id`, bucketed by `date_id` — e.g. "did journaling correlate with kept ritual days?" — impossible under the current 3-uid Firebase model.

## 5. Data Migration

**None.** There are no production users to preserve (the explicit rationale for choosing native Supabase auth over Firebase third-party auth or a Firestore export). Create the three `app_simplerituals.*` tables greenfield; first launch on a Supabase build mints a fresh anonymous uuid and writes forward. No Firestore→Supabase backfill, no dual-write window required.

Firebase FDW is **not relevant** here — it would only matter if existing Firestore rows needed live mirroring, which they don't.

## 6. Frontend Changes

Mirror the goodparts FE pattern, all flag-gated behind `EXPO_PUBLIC_USE_SUPABASE` (Firebase stays the default until flipped):

- `src/supabase/config.ts` — `@supabase/supabase-js` client, `AsyncStorage` session, `autoRefreshToken`. Keys from `EXPO_PUBLIC_SUPABASE_URL` + `EXPO_PUBLIC_SUPABASE_KEY` (publishable), paralleling the existing `EXPO_PUBLIC_FB_*` override pattern.
- `ensureSupabaseAuth()` — anonymous sign-in with an in-flight promise guard (port of `src/firebase/config.ts:48-78`).
- `src/supabase/accountLinking.ts` — `linkIdentity` port of `linkAccount` (`src/firebase/accountLinking.ts:36-56`); keep the `linked` vs `switched` outcome shape.
- **Pure mappers split from network calls.** Keep the existing pure functions (`ritualToDTO`/`dtoToRitual`/`applyCompletions`/`collectCompletedIds` in `src/utils/ritualUtils.ts`) untouched — they already operate on plain objects. Add `rowToRitual` / `ritualToRow` and `rowToCompletion` mappers (snake_case row ↔ model) as new pure functions; the only changes are field renames (`displayTime`→`display_time`, etc.).
- **Network layer** behind the flag. Each store op gets a Supabase sibling, selected by `EXPO_PUBLIC_USE_SUPABASE`:
  - `fetchRituals`/`fetchCompletions`/profile read → `select … eq('user_id', uid)` (`src/store/ritualLoadOperations.ts`, `completionOperations.ts`).
  - `syncCompletion` → `upsert` on `(user_id,date_id,time_of_day)` or `delete` when empty (`src/store/ritualStore.ts:183-207`).
  - ritual add/delete/postpone → `upsert`/`delete` on rituals.
  - `executeSwitchToPack` → insert-new / upsert-profile / delete-old, or the optional `switch_pack` RPC (`src/store/packOperations.ts:7-40`).
  - `deleteAllUserData`/`deleteAccount` → delete rows + `supabase.auth.admin`-free client deletion / sign-out (`src/firebase/dataReset.ts`).
- RevenueCat: swap `Purchases.logIn(firebaseUid)` to the Supabase uuid; no other change (`src/revenuecat/`).
- Test parity: existing pure-function tests stay green; add mapper + network-layer tests to hold the 100%-on-`.ts` coverage bar.

## 7. Phased Plan

Each phase is a shippable PR; Firebase remains default throughout until Phase 5 flips the flag.

1. **Schema PR (backend repo).** Create `app_simplerituals.{rituals,completions,profile}`, RLS owner policies, composite PKs, grants. No app code. Verify with a throwaway anon session.
2. **Client + auth PR.** Add `@supabase/supabase-js`, `src/supabase/config.ts`, `ensureSupabaseAuth()`, env vars. Behind `EXPO_PUBLIC_USE_SUPABASE`, no call sites switched yet. Tests for the auth guard.
3. **Mappers + read PR.** Add row↔model mappers and Supabase `fetchRituals`/`fetchCompletions`/profile-read; flag-select in load operations. App can read from Supabase when flagged.
4. **Write PR.** Supabase `syncCompletion`, ritual add/delete/postpone, `executeSwitchToPack`, `deleteAllUserData`/`deleteAccount`. Full read+write parity behind the flag.
5. **Account-linking + flip PR.** Port `linkIdentity`; repoint RevenueCat to the Supabase uuid; set `EXPO_PUBLIC_USE_SUPABASE=true` in EAS profiles. Supabase becomes default. (Optional follow-up: `switch_pack` RPC for atomic pack switches.)

## 8. Risks / Open Questions

- **`date_id` typed as `date`** drops the string compares used in stats (`shiftDateId`/`firstRecordedDay`, `src/utils/statsUtils.ts`). Either map `date` → `YYYY-MM-DD` string in `rowToCompletion` (zero stats changes) or keep the column as `text`. Prefer the mapper approach so the pure stats code is untouched.
- **Empty-window semantics:** must keep delete-on-empty (not upsert `'{}'`) to avoid a false `missed`; an upsert-only implementation would silently break streak math (`src/store/ritualStore.ts:200-204`, `statsUtils.ts`).
- **Cross-app schema ownership:** confirm the `app_simplerituals` schema (vs `public`) and naming with the goodparts backend owner so the three apps don't collide; RLS is per-table regardless.
- **Pack-switch atomicity:** plain sequential client writes can leave a half-switched state on network failure (same risk as today). RPC in Phase 5/follow-up closes it.
- **Linking-collision UX:** `linkIdentity` `switched` path (credential already owns an account) leaves the anonymous user's local rituals unmigrated — same gap as the current Firebase `switched` outcome; decide whether to merge or discard.
- **Anonymous-session durability:** verify Supabase anon JWT refresh under AsyncStorage matches Firebase's cold-start survival; a lost session orphans data exactly as the Firebase comment warns (`src/firebase/config.ts:24-29`).
