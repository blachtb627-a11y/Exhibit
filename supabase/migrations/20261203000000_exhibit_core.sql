-- Exhibit core schema.
-- Only the game server (secret key) touches these tables. Browsers get no
-- access at all: RLS is on with no policies, and privileges are revoked.

create table public.players (
  id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  lifeline_balance integer not null default 0 check (lifeline_balance >= 0),
  last_free_grant_date date,
  is_subscriber boolean not null default false,
  current_streak integer not null default 0,
  best_streak integer not null default 0,
  last_played_date date
);

create table public.plays (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players (id) on delete cascade,
  case_id text not null,
  is_archive boolean not null default false,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'in_progress' check (status in ('in_progress', 'closed', 'cold')),
  hearts integer not null,
  extra_hearts integer not null default 0,
  current integer not null default 0,
  questions jsonb not null,
  lifelines_used integer not null default 0,
  score integer not null default 0,
  solved_count integer not null default 0,
  version integer not null default 0
);

-- One counted (non-archive) play per player per case.
create unique index plays_one_daily on public.plays (player_id, case_id) where not is_archive;
create index plays_case on public.plays (case_id) where not is_archive;
create index plays_player on public.plays (player_id);

create table public.play_events (
  id bigint generated always as identity primary key,
  play_id uuid not null references public.plays (id) on delete cascade,
  type text not null,
  question integer not null,
  value text not null default '',
  correct boolean,
  created_at timestamptz not null default now()
);
create index play_events_play on public.play_events (play_id);

create table public.purchases (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.players (id) on delete cascade,
  stripe_id text not null unique,
  product text not null,
  amount_cents integer not null,
  lifelines_added integer not null default 0,
  created_at timestamptz not null default now()
);
create index purchases_player on public.purchases (player_id);

alter table public.players enable row level security;
alter table public.plays enable row level security;
alter table public.play_events enable row level security;
alter table public.purchases enable row level security;

revoke all on public.players, public.plays, public.play_events, public.purchases from anon, authenticated;

-- Free daily lifelines: top up once per game day, never stacking free ones past the cap.
create function public.grant_daily_lifelines(p_player uuid, p_today date, p_grant integer, p_cap integer)
returns public.players
language sql
set search_path = ''
as $$
  update public.players
  set lifeline_balance = case
        when lifeline_balance < p_cap then least(p_cap, lifeline_balance + p_grant)
        else lifeline_balance end,
      last_free_grant_date = p_today
  where id = p_player and last_free_grant_date is distinct from p_today
  returning *;
$$;

-- Atomic lifeline change. Returns the new balance, or null if it would go below zero.
create function public.adjust_lifelines(p_player uuid, p_delta integer)
returns integer
language sql
set search_path = ''
as $$
  update public.players
  set lifeline_balance = lifeline_balance + p_delta
  where id = p_player and lifeline_balance + p_delta >= 0
  returning lifeline_balance;
$$;

-- Funnel counts and a score histogram for one case. Real plays only.
create function public.case_stats(p_case_id text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with p as (
    select status, score, solved_count, lifelines_used
    from public.plays
    where case_id = p_case_id and not is_archive
  ),
  hist as (
    select coalesce(jsonb_object_agg(score::text, n), '{}'::jsonb) as h
    from (select score, count(*) as n from p where status <> 'in_progress' group by score) s
  )
  select jsonb_build_object(
    'started', (select count(*) from p),
    'solved', jsonb_build_array(
      (select count(*) from p where solved_count >= 1),
      (select count(*) from p where solved_count >= 2),
      (select count(*) from p where solved_count >= 3),
      (select count(*) from p where solved_count >= 4),
      (select count(*) from p where solved_count >= 5)),
    'closed', (select count(*) from p where status = 'closed'),
    'clean', (select count(*) from p where status = 'closed' and lifelines_used = 0),
    'finished', (select count(*) from p where status <> 'in_progress'),
    'histogram', (select h from hist)
  );
$$;

-- Signing in on a device that played anonymously: move the anonymous
-- player's plays to the account, except for cases the account already played.
-- Returns how many plays moved.
create function public.merge_players(p_from uuid, p_to uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  moved integer;
begin
  if p_from = p_to then
    return 0;
  end if;
  update public.plays f
  set player_id = p_to
  where f.player_id = p_from
    and (f.is_archive or not exists (
      select 1 from public.plays t
      where t.player_id = p_to and t.case_id = f.case_id and not t.is_archive));
  get diagnostics moved = row_count;
  return moved;
end;
$$;

revoke execute on function public.grant_daily_lifelines(uuid, date, integer, integer) from public, anon, authenticated;
revoke execute on function public.adjust_lifelines(uuid, integer) from public, anon, authenticated;
revoke execute on function public.case_stats(text) from public, anon, authenticated;
revoke execute on function public.merge_players(uuid, uuid) from public, anon, authenticated;

grant execute on function public.grant_daily_lifelines(uuid, date, integer, integer) to service_role;
grant execute on function public.adjust_lifelines(uuid, integer) to service_role;
grant execute on function public.case_stats(text) to service_role;
grant execute on function public.merge_players(uuid, uuid) to service_role;
grant all on public.players, public.plays, public.play_events, public.purchases to service_role;
