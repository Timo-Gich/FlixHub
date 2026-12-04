-- Run in Supabase SQL Editor to sync the Discover daily pick across devices.
-- Safe to re-run.

create table if not exists public.discover_daily_picks (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  selection jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.discover_daily_picks enable row level security;

drop policy if exists "discover daily picks owner" on public.discover_daily_picks;
create policy "discover daily picks owner" on public.discover_daily_picks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
