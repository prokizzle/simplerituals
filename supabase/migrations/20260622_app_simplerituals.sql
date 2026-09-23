-- SimpleRituals' slice of the shared Supabase project `goodparts`
-- (ref leedktubqleobkmejral). Applied 2026-06-22 via the Supabase MCP as
-- migration `app_simplerituals`. Tracked here as the source-of-record for this
-- app; the goodparts core schema (public.*) is owned by the backend, untouched.
--
-- Three tables keyed on user_id = auth.users(id), all RLS owner-scoped. No
-- worker/queue/RPC — plain authenticated client writes (spec §3). Per-day `done`
-- is never stored; it derives from `completions` (spec §2).

create schema if not exists app_simplerituals;
grant usage on schema app_simplerituals to authenticated;

-- rituals: durable definitions only (no per-day `done`)
create table if not exists app_simplerituals.rituals (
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
create table if not exists app_simplerituals.completions (
  user_id       uuid not null references auth.users(id) on delete cascade,
  date_id       date not null,
  time_of_day   text not null check (time_of_day in ('morning','afternoon','evening')),
  completed_ids text[] not null default '{}',
  updated_at    timestamptz not null default now(),
  primary key (user_id, date_id, time_of_day)
);

-- profile: active pack only (1 row per user)
create table if not exists app_simplerituals.profile (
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
    -- drop-then-create so the migration is idempotent / replay-safe (create
    -- policy has no IF NOT EXISTS).
    execute format($f$
      drop policy if exists %1$I_owner_select on app_simplerituals.%1$I;
      create policy %1$I_owner_select on app_simplerituals.%1$I
        for select using (user_id = auth.uid());
      drop policy if exists %1$I_owner_insert on app_simplerituals.%1$I;
      create policy %1$I_owner_insert on app_simplerituals.%1$I
        for insert with check (user_id = auth.uid());
      drop policy if exists %1$I_owner_update on app_simplerituals.%1$I;
      create policy %1$I_owner_update on app_simplerituals.%1$I
        for update using (user_id = auth.uid()) with check (user_id = auth.uid());
      drop policy if exists %1$I_owner_delete on app_simplerituals.%1$I;
      create policy %1$I_owner_delete on app_simplerituals.%1$I
        for delete using (user_id = auth.uid());
    $f$, t);
  end loop;
end $$;

grant select, insert, update, delete
  on all tables in schema app_simplerituals to authenticated;
