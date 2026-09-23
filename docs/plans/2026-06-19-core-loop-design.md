# Core Loop Fix — Design

Date: 2026-06-19
Branch: `fix/core-loop`
Source: production-readiness audit (Phase 1 — core loop)

## Problem

The daily-ritual core loop is broken and the progress surfaces are fabricated:

1. **`done` is persisted permanently on the ritual document and never reset at the
   day boundary** (`ritualUtils.ts` `ritualToDTO`/`dtoToRitual`, `ritualStore.syncRitual`).
   After day 1 every ritual stays checked forever — the hero never advances, the user
   can never do their rituals again, and `completedIds` written to completion docs are
   corrupted by stale always-true `done` flags.
2. **Streaks and the entire Stats tab are hardcoded literals** (37-day streak, 87% kept,
   `HEAT_DATA`, `TIER_DATA`, `STREAK_DATA`, `SAMPLE_RITUALS`). A day-1 user sees invented
   history. The calendar grid is the only progress element wired to real completions, so
   the app contradicts itself.
3. **Onboarding replays on every cold launch** — `App.tsx` `useState(true)`, no persisted
   flag; re-running calls `switchToPack` which wipes custom rituals.
4. **`RITUALS_INITIAL` seed fallback masks empty/failed reads** — can't distinguish "new
   user" from "load failed" from "user cleared the list".

## Decisions (locked)

- **D1 — Per-day `done` derives from completions (single source of truth).** The ritual
  document holds only the durable definition (name, sub, time, tier, position). Each
  ritual's done-for-today is membership of its id in today's completion doc
  `completions/{todayId}_{window}.completedIds`. Load hydrates every ritual `done:false`,
  then overlays today's completed ids. Day rollover is automatic — yesterday's ids no
  longer match today's id, so everything resets with no explicit reset logic.
- **D2 — Streak = today-grace, gaps break.** Count back from today: a `kept` day extends
  the streak; today not-yet-completed does NOT break it (grace until the day ends); the
  first past day that is `missed` or has no record stops the count. New user = 0, did
  today = 1, 5-day run with today pending = 5.
- **D3 — Persist onboarding completion in AsyncStorage; render real empty states.** Store
  `onboardingComplete` locally (resolves before auth, survives anonymous-uid churn). Read
  it in `initialize()` to gate onboarding. Remove the `RITUALS_INITIAL` per-window
  fallback; an empty window renders an "Add your first ritual" empty state. Defaults are
  seeded only by the explicit onboarding pack write.

Out of scope for this phase (later roadmap phases): auth persistence/account linking,
RevenueCat prod keys/entitlement enforcement, notification scheduling, the backend
reminder schema bridge, Settings store-compliance rows, Sentry.

## Architecture & data flow

### Data model
- Ritual doc `users/{uid}/rituals/{id}`: `{ n, sub, t, tier, timeOfDay, position, uid }` —
  **no `done` field** (dropped from `RitualDTO`).
- Completion doc `users/{uid}/completions/{todayId}_{window}`:
  `{ dateId, completedIds, timeOfDay, uid }` — unchanged shape, now the only place
  completion lives.

### Load
1. `fetchRituals(uid)` → `{ rituals (all done:false, sorted by position), activePackId }`.
   No seed fallback; empty windows stay empty.
2. `fetchCompletions(uid)` → `{ byDate, today }` where `byDate: Record<dateId, CompletionStatus>`
   (calendar/streak) and `today: Record<TimeOfDay, string[]>` (today's completedIds per
   window, for the overlay).
3. Store `initialize`: load rituals → load completions → overlay `today` onto rituals via
   `applyCompletions(rituals, today)` setting `done` per-window by id membership.

### Mutate
- `toggleRitual(id)`: flip `done` in memory, then write only the completion doc for the
  active window (`syncCompletion`). **No `syncRitual` call** — `done` is not on the doc.
- `addRitual` / `postponeRitual` / `deleteRitual` / pack switch: persist durable fields
  via `syncRitual` (name/sub/time/tier/position) and completion docs only where relevant.
- `syncCompletion`: only persist `completedIds`; never write a `missed` status. `missed`
  is a read-time inference for past days, not a stored value.

### Derive (selectors / utils — all pure, TDD'd)
- `computeStreak(byDate, todayId)` → number (D2 rule).
- `buildRecentDays(byDate, todayId, n)` → `Array<boolean | null>` for the last `n` days
  (kept=true, missed=false, no-record/today-pending=null).
- `buildHeatmap(byDate, todayId, weeks)` → grid cells from real `byDate`.
- `keptStats(byDate, todayId)` → `{ keptDays, recordedDays, pct }`.

### Components rewired to real data
- `StreakSeedStrip`, `StreakDetailSheet`: receive `streakCount` + recent-days array from
  the store/selectors via `TodayTab`. Remove default `37` and `STREAK_DATA`.
- `StatsView`: heatmap, kept%, and counts computed from `state.completions`. Remove
  `HEAT_DATA`/`TIER_DATA` and fabricated prose. Honest empty state when no history.
- `DayDetailCard`/`DaysSheet`: stop rendering `SAMPLE_RITUALS` and invented per-row
  checkmarks; show only the verified kept/missed/unknown status (per-ritual history is
  not persisted, so we do not fake it).
- `TodayTab` / feed: render an empty-state CTA when the active window has no rituals.
- `App.tsx`: gate onboarding on the AsyncStorage flag; render loading until it resolves.

## Migration
Existing ritual docs may carry a stale `done` field; it is simply ignored on read
(`dtoToRitual` forces `done:false`). No destructive migration needed. Existing completion
docs already store `completedIds` and remain valid.

## Testing (TDD)
Write failing tests first for the pure functions, then implement:
- `computeStreak` — new user (0), today-only (1), running streak with today pending,
  gap breaks, missed breaks, no-record breaks.
- `applyCompletions` — overlays only matching ids per window; non-today untouched;
  empty completion = all false.
- `buildRecentDays` / `buildHeatmap` / `keptStats` — boundaries, empty history, today cell.
- `dtoToRitual` / `ritualToDTO` — `done` dropped on write, forced false on read.
Then store-level tests for toggle→completion-doc write (no ritual write) and load overlay.
Run `npm run typecheck && npm test && npm run lint` before commit.
