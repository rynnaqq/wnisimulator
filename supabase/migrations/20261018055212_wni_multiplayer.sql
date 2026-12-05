-- Authoritative multiplayer storage for WNI Simulator.
-- The browser can only read its own projection in public.wni_room_views.
-- Full room state, seat mappings, receipts, and rate-limit counters stay private.

create schema if not exists wni_private;

revoke all on schema wni_private from public, anon, authenticated;
grant usage on schema wni_private to service_role;

create table wni_private.rooms (
  code text primary key
    constraint rooms_code_format check (code ~ '^[A-Z0-9]{6}$'),
  revision bigint not null
    constraint rooms_revision_positive check (revision > 0),
  record jsonb not null
    constraint rooms_record_object check (jsonb_typeof(record) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp() + interval '24 hours')
);

create index rooms_expires_at_idx on wni_private.rooms (expires_at);

create table wni_private.members (
  room_code text not null references wni_private.rooms(code) on delete cascade,
  user_id uuid not null,
  joined_at timestamptz not null default clock_timestamp(),
  primary key (room_code, user_id),
  constraint members_one_active_room_per_user unique (user_id)
);

create table wni_private.requests (
  user_id uuid not null,
  request_id text not null
    constraint requests_id_length check (length(request_id) between 1 and 128),
  fingerprint text not null
    constraint requests_fingerprint_length check (length(fingerprint) between 1 and 256),
  response jsonb not null
    constraint requests_response_object check (jsonb_typeof(response) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  primary key (user_id, request_id)
);

create index requests_created_at_idx on wni_private.requests (created_at);

create table wni_private.rate_limits (
  user_id uuid primary key,
  window_started_at timestamptz not null,
  request_count integer not null
    constraint rate_limits_count_positive check (request_count > 0)
);

create table public.wni_room_views (
  user_id uuid primary key,
  room_code text not null references wni_private.rooms(code) on delete cascade,
  revision bigint not null
    constraint wni_room_views_revision_positive check (revision > 0),
  view jsonb not null
    constraint wni_room_views_view_object check (jsonb_typeof(view) = 'object')
);

create index wni_room_views_room_code_idx on public.wni_room_views (room_code);

alter table wni_private.rooms enable row level security;
alter table wni_private.rooms force row level security;
alter table wni_private.members enable row level security;
alter table wni_private.members force row level security;
alter table wni_private.requests enable row level security;
alter table wni_private.requests force row level security;
alter table wni_private.rate_limits enable row level security;
alter table wni_private.rate_limits force row level security;
alter table public.wni_room_views enable row level security;
alter table public.wni_room_views force row level security;

revoke all on all tables in schema wni_private from public, anon, authenticated;
revoke all on public.wni_room_views from public, anon, authenticated;

grant select, insert, update, delete on all tables in schema wni_private to service_role;
grant select, insert, update, delete on public.wni_room_views to service_role;
grant select on public.wni_room_views to authenticated;

create policy "Players can read only their projection"
on public.wni_room_views
for select
to authenticated
using ((select auth.uid()) = user_id);

-- Find the caller's active seat. If its room expired, this function removes only
-- that expired room and its dependent seat/projection rows before returning null.
create or replace function public.wni_find_room(p_user_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_code text;
  v_expires_at timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 0));

  select m.room_code, r.expires_at
    into v_code, v_expires_at
  from wni_private.members as m
  join wni_private.rooms as r on r.code = m.room_code
  where m.user_id = p_user_id
  for update of r;

  if not found then
    return null;
  end if;

  if v_expires_at <= pg_catalog.clock_timestamp() then
    delete from wni_private.rooms where code = v_code;
    return null;
  end if;

  return v_code;
end;
$$;

create or replace function public.wni_load_room(p_code text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select r.record
  from wni_private.rooms as r
  where r.code = pg_catalog.upper(p_code)
    and r.expires_at > pg_catalog.statement_timestamp()
$$;

create or replace function public.wni_read_request(
  p_user_id uuid,
  p_request_id text
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'fingerprint', q.fingerprint,
    'response', q.response
  )
  from wni_private.requests as q
  where q.user_id = p_user_id
    and q.request_id = p_request_id
    and q.created_at > pg_catalog.statement_timestamp() - interval '24 hours'
$$;

-- At most 80 authenticated commands per account in a rolling fixed 10-second
-- window. The upsert takes a row lock, so concurrent requests cannot overspend
-- the same window.
create or replace function public.wni_rate_limit(p_user_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_count integer;
begin
  insert into wni_private.rate_limits as limits (
    user_id,
    window_started_at,
    request_count
  )
  values (p_user_id, v_now, 1)
  on conflict (user_id) do update
  set window_started_at = case
        when limits.window_started_at <= v_now - interval '10 seconds' then v_now
        else limits.window_started_at
      end,
      request_count = case
        when limits.window_started_at <= v_now - interval '10 seconds' then 1
        else limits.request_count + 1
      end
  returning request_count into v_count;

  return v_count <= 80;
end;
$$;

-- Commit a complete room snapshot and all per-player projections in one short
-- transaction. The actor advisory lock is always acquired before the room row
-- lock, preventing one account from racing into two rooms while keeping a
-- consistent lock order.
create or replace function public.wni_commit_room(
  p_actor uuid,
  p_request_id text,
  p_fingerprint text,
  p_expected_revision bigint,
  p_record jsonb,
  p_views jsonb,
  p_response jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_code text;
  v_status text;
  v_new_revision bigint;
  v_current_revision bigint;
  v_existing_fingerprint text;
  v_existing_response jsonb;
  v_player_count integer;
  v_view_count integer;
  v_player_ids uuid[];
  v_view_ids uuid[];
  v_other_room text;
  v_stale_room text;
  v_item jsonb;
begin
  if p_actor is null then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text, 0));

  -- Receipts are intentionally checked before revision state, so a retry gets
  -- its original response even after the room has advanced.
  select q.fingerprint, q.response
    into v_existing_fingerprint, v_existing_response
  from wni_private.requests as q
  where q.user_id = p_actor
    and q.request_id = p_request_id
    and q.created_at > pg_catalog.clock_timestamp() - interval '24 hours';

  if found then
    if v_existing_fingerprint = p_fingerprint then
      return pg_catalog.jsonb_build_object(
        'status', 'duplicate',
        'response', v_existing_response,
        'fingerprint', v_existing_fingerprint
      );
    end if;
    return pg_catalog.jsonb_build_object('status', 'request_mismatch');
  end if;

  delete from wni_private.requests
  where user_id = p_actor
    and created_at <= pg_catalog.clock_timestamp() - interval '24 hours';

  if p_expected_revision is null
    or p_expected_revision < 0
    or jsonb_typeof(p_record) is distinct from 'object'
    or jsonb_typeof(p_views) is distinct from 'array'
    or jsonb_typeof(p_response) is distinct from 'object'
    or jsonb_typeof(p_record -> 'players') is distinct from 'array'
    or coalesce(length(p_request_id), 0) not between 1 and 128
    or coalesce(length(p_fingerprint), 0) not between 1 and 256 then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;

  v_code := p_record ->> 'code';
  v_status := p_record ->> 'status';
  v_player_count := pg_catalog.jsonb_array_length(p_record -> 'players');
  v_view_count := pg_catalog.jsonb_array_length(p_views);

  if v_code is null
    or v_code !~ '^[A-Z0-9]{6}$'
    or v_status is null
    or v_status not in ('lobby', 'playing', 'finished', 'abandoned')
    or coalesce(p_record ->> 'revision', '') !~ '^[0-9]+$'
    or length(p_record ->> 'revision') > 18
    or (
      v_player_count > 0
      and coalesce(p_record ->> 'hostId', '') !~*
        '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    ) then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;

  v_new_revision := (p_record ->> 'revision')::bigint;

  if v_new_revision <> p_expected_revision + 1
    or v_player_count > 5
    or v_player_count <> v_view_count
    or (v_status = 'abandoned' and v_player_count <> 0)
    or (v_status <> 'abandoned' and v_player_count < 1) then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_record -> 'players') as player
    where jsonb_typeof(player) is distinct from 'object'
       or coalesce(player ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       or coalesce(player ->> 'name', '') = ''
       or length(player ->> 'name') > 40
       or coalesce(player ->> 'character', '') not in ('0', '1', '2', '3', '4')
       or jsonb_typeof(player -> 'ready') is distinct from 'boolean'
  ) then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;

  select pg_catalog.array_agg((player ->> 'id')::uuid order by (player ->> 'id')::uuid)
    into v_player_ids
  from pg_catalog.jsonb_array_elements(p_record -> 'players') as player;

  if v_player_count > 0 and (
    pg_catalog.cardinality(v_player_ids) <> (
      select count(distinct (player ->> 'id')::uuid)
      from pg_catalog.jsonb_array_elements(p_record -> 'players') as player
    )
    or not ((p_record ->> 'hostId')::uuid = any(v_player_ids))
  ) then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_views) as projected
    where jsonb_typeof(projected) is distinct from 'object'
       or coalesce(projected ->> 'user_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       or projected ->> 'room_code' is distinct from v_code
       or coalesce(projected ->> 'revision', '') !~ '^[0-9]+$'
       or length(projected ->> 'revision') > 18
       or projected ->> 'revision' is distinct from v_new_revision::text
       or jsonb_typeof(projected -> 'view') is distinct from 'object'
       or projected -> 'view' ->> 'code' is distinct from v_code
       or projected -> 'view' ->> 'myPlayerId' is distinct from projected ->> 'user_id'
  ) then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;

  select pg_catalog.array_agg((projected ->> 'user_id')::uuid order by (projected ->> 'user_id')::uuid)
    into v_view_ids
  from pg_catalog.jsonb_array_elements(p_views) as projected;

  if coalesce(v_player_ids, array[]::uuid[]) <> coalesce(v_view_ids, array[]::uuid[])
    or (v_view_count > 0 and pg_catalog.cardinality(v_view_ids) <> (
      select count(distinct (projected ->> 'user_id')::uuid)
      from pg_catalog.jsonb_array_elements(p_views) as projected
    )) then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;

  -- A stale seat owned by this actor is released before creation or rejoin. No
  -- active or unrelated room is touched.
  select m.room_code
    into v_stale_room
  from wni_private.members as m
  join wni_private.rooms as r on r.code = m.room_code
  where m.user_id = p_actor
    and r.expires_at <= pg_catalog.clock_timestamp()
  for update of r;

  if found then
    delete from wni_private.rooms where code = v_stale_room;
  end if;

  select m.room_code
    into v_other_room
  from wni_private.members as m
  where m.user_id = any(coalesce(v_player_ids, array[]::uuid[]))
    and m.room_code <> v_code
  limit 1;

  if found then
    return pg_catalog.jsonb_build_object('status', 'seat_conflict');
  end if;

  if p_expected_revision = 0 then
    if v_status <> 'lobby'
      or v_player_count <> 1
      or v_player_ids[1] <> p_actor then
      return pg_catalog.jsonb_build_object('status', 'conflict');
    end if;

    insert into wni_private.rooms (
      code,
      revision,
      record,
      created_at,
      updated_at,
      expires_at
    )
    values (
      v_code,
      v_new_revision,
      p_record,
      pg_catalog.clock_timestamp(),
      pg_catalog.clock_timestamp(),
      pg_catalog.clock_timestamp() + interval '24 hours'
    )
    on conflict (code) do nothing;

    if not found then
      return pg_catalog.jsonb_build_object('status', 'conflict');
    end if;
  else
    select r.revision
      into v_current_revision
    from wni_private.rooms as r
    where r.code = v_code
    for update;

    if not found or v_current_revision <> p_expected_revision then
      return pg_catalog.jsonb_build_object('status', 'conflict');
    end if;

    -- Existing members may remain; the actor may join itself. A command cannot
    -- silently add a different account that never requested the join.
    if not exists (
      select 1 from wni_private.members
      where room_code = v_code and user_id = p_actor
    ) and not (p_actor = any(coalesce(v_player_ids, array[]::uuid[]))) then
      return pg_catalog.jsonb_build_object('status', 'seat_conflict');
    end if;

    if exists (
      select 1
      from pg_catalog.unnest(coalesce(v_player_ids, array[]::uuid[])) as incoming(user_id)
      where incoming.user_id <> p_actor
        and not exists (
          select 1 from wni_private.members as current_member
          where current_member.room_code = v_code
            and current_member.user_id = incoming.user_id
        )
    ) then
      return pg_catalog.jsonb_build_object('status', 'seat_conflict');
    end if;

    update wni_private.rooms
    set revision = v_new_revision,
        record = p_record,
        updated_at = pg_catalog.clock_timestamp(),
        expires_at = pg_catalog.clock_timestamp() + interval '24 hours'
    where code = v_code;
  end if;

  delete from wni_private.members
  where room_code = v_code
    and not (user_id = any(coalesce(v_player_ids, array[]::uuid[])));

  for v_item in select value from pg_catalog.jsonb_array_elements(p_record -> 'players')
  loop
    insert into wni_private.members (room_code, user_id)
    values (v_code, (v_item ->> 'id')::uuid)
    on conflict (room_code, user_id) do nothing;
  end loop;

  delete from public.wni_room_views
  where room_code = v_code
    and not (user_id = any(coalesce(v_view_ids, array[]::uuid[])));

  for v_item in select value from pg_catalog.jsonb_array_elements(p_views)
  loop
    insert into public.wni_room_views (user_id, room_code, revision, view)
    values (
      (v_item ->> 'user_id')::uuid,
      v_code,
      v_new_revision,
      v_item -> 'view'
    )
    on conflict (user_id) do update
    set room_code = excluded.room_code,
        revision = excluded.revision,
        view = excluded.view;
  end loop;

  insert into wni_private.requests (
    user_id,
    request_id,
    fingerprint,
    response
  ) values (
    p_actor,
    p_request_id,
    p_fingerprint,
    p_response
  );

  return pg_catalog.jsonb_build_object('status', 'committed');
end;
$$;

-- Optional maintenance entry point for a scheduled job. It deletes only rooms
-- already inactive for 24 hours and idempotency/rate rows outside their bounds.
create or replace function public.wni_cleanup()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_rooms integer;
  v_requests integer;
  v_limits integer;
begin
  delete from wni_private.rooms
  where expires_at <= pg_catalog.clock_timestamp();
  get diagnostics v_rooms = row_count;

  delete from wni_private.requests
  where created_at <= pg_catalog.clock_timestamp() - interval '24 hours';
  get diagnostics v_requests = row_count;

  delete from wni_private.rate_limits
  where window_started_at <= pg_catalog.clock_timestamp() - interval '24 hours';
  get diagnostics v_limits = row_count;

  return pg_catalog.jsonb_build_object(
    'rooms', v_rooms,
    'requests', v_requests,
    'rateLimits', v_limits
  );
end;
$$;

revoke execute on function public.wni_find_room(uuid) from public, anon, authenticated;
revoke execute on function public.wni_load_room(text) from public, anon, authenticated;
revoke execute on function public.wni_read_request(uuid, text) from public, anon, authenticated;
revoke execute on function public.wni_rate_limit(uuid) from public, anon, authenticated;
revoke execute on function public.wni_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.wni_cleanup() from public, anon, authenticated;

grant execute on function public.wni_find_room(uuid) to service_role;
grant execute on function public.wni_load_room(text) to service_role;
grant execute on function public.wni_read_request(uuid, text) to service_role;
grant execute on function public.wni_rate_limit(uuid) to service_role;
grant execute on function public.wni_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.wni_cleanup() to service_role;

do $$
begin
  if exists (
    select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'wni_room_views'
  ) then
    alter publication supabase_realtime add table public.wni_room_views;
  end if;
end;
$$;
