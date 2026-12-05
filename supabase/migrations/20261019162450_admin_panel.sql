-- Private administration state and race-safe service RPCs.

create table wni_private.account_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'player'
    constraint account_access_role check (role in ('admin', 'player')),
  suspended boolean not null default false,
  updated_at timestamptz not null default pg_catalog.clock_timestamp()
);

create table wni_private.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users(id) on delete restrict,
  action text not null
    constraint admin_audit_action check (action in ('set_suspended', 'close_room', 'save_card', 'reset_card')),
  target text not null
    constraint admin_audit_target_length check (pg_catalog.length(target) between 1 and 180),
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);

create index admin_audit_log_created_at_idx
  on wni_private.admin_audit_log (created_at desc);

create table wni_private.admin_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null constraint admin_rate_limits_scope check (scope in ('read', 'mutation')),
  window_started_at timestamptz not null,
  request_count integer not null constraint admin_rate_limits_count_positive check (request_count > 0),
  primary key (user_id, scope)
);

create table wni_private.card_overrides (
  card_id text primary key
    constraint card_overrides_id_length check (pg_catalog.length(card_id) between 1 and 120),
  copy jsonb,
  revision bigint not null
    constraint card_overrides_revision_positive check (revision > 0),
  updated_by uuid not null references auth.users(id) on delete restrict,
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint card_overrides_copy_shape check (
    copy is null or (
      pg_catalog.jsonb_typeof(copy) = 'object'
      and copy ?& array['title', 'text', 'tag', 'icon', 'sourceNote']
      and copy - array['title', 'text', 'tag', 'icon', 'sourceNote'] = '{}'::jsonb
      and pg_catalog.jsonb_typeof(copy -> 'title') = 'string'
      and pg_catalog.length(pg_catalog.btrim(copy ->> 'title')) between 1 and 100
      and pg_catalog.jsonb_typeof(copy -> 'text') = 'string'
      and pg_catalog.length(pg_catalog.btrim(copy ->> 'text')) between 1 and 1200
      and pg_catalog.jsonb_typeof(copy -> 'tag') = 'string'
      and pg_catalog.length(pg_catalog.btrim(copy ->> 'tag')) between 1 and 60
      and pg_catalog.jsonb_typeof(copy -> 'icon') = 'string'
      and pg_catalog.length(pg_catalog.btrim(copy ->> 'icon')) between 1 and 120
      and pg_catalog.jsonb_typeof(copy -> 'sourceNote') = 'string'
      and pg_catalog.length(pg_catalog.btrim(copy ->> 'sourceNote')) between 0 and 600
      and copy ->> 'title' !~ '[[:cntrl:]]'
      and pg_catalog.translate(copy ->> 'text', E'\n\r\t', '') !~ '[[:cntrl:]]'
      and copy ->> 'tag' !~ '[[:cntrl:]]'
      and copy ->> 'icon' !~ '[[:cntrl:]]'
      and pg_catalog.translate(copy ->> 'sourceNote', E'\n\r\t', '') !~ '[[:cntrl:]]'
    )
  )
);

alter table wni_private.account_access enable row level security;
alter table wni_private.account_access force row level security;
alter table wni_private.admin_audit_log enable row level security;
alter table wni_private.admin_audit_log force row level security;
alter table wni_private.admin_rate_limits enable row level security;
alter table wni_private.admin_rate_limits force row level security;
alter table wni_private.card_overrides enable row level security;
alter table wni_private.card_overrides force row level security;

revoke all on wni_private.account_access from public, anon, authenticated, service_role;
revoke all on wni_private.admin_audit_log from public, anon, authenticated, service_role;
revoke all on wni_private.admin_rate_limits from public, anon, authenticated, service_role;
revoke all on wni_private.card_overrides from public, anon, authenticated, service_role;

create or replace function wni_private.admin_access_row(
  p_user_id uuid,
  p_session_id uuid
)
returns table (is_admin boolean, suspended boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(access.role = 'admin', false),
    coalesce(access.suspended, false)
  from auth.sessions as sessions
  inner join wni_private.account_recovery as recovery
    on recovery.user_id = sessions.user_id
  left join wni_private.account_access as access
    on access.user_id = sessions.user_id
  where p_user_id is not null
    and p_session_id is not null
    and sessions.user_id = p_user_id
    and sessions.id = p_session_id
$$;

revoke execute on function wni_private.admin_access_row(uuid, uuid)
  from public, anon, authenticated, service_role;

create or replace function public.wni_admin_access(
  p_user_id uuid,
  p_session_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'isAdmin', access.is_admin,
    'suspended', access.suspended
  )
  from wni_private.admin_access_row(p_user_id, p_session_id) as access
$$;

create or replace function public.wni_card_copies()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    pg_catalog.jsonb_object_agg(overrides.card_id, overrides.copy order by overrides.card_id),
    '{}'::jsonb
  )
  from wni_private.card_overrides as overrides
  where overrides.copy is not null
$$;

create or replace function public.wni_admin_rate_limit(
  p_actor uuid,
  p_session_id uuid,
  p_mutation boolean,
  p_require_admin boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_access record;
  v_scope text := case when p_mutation then 'mutation' else 'read' end;
  v_limit integer := case when p_mutation then 20 else 120 end;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_count integer;
begin
  select * into v_access
  from wni_private.admin_access_row(p_actor, p_session_id);
  if not found then
    return pg_catalog.jsonb_build_object('status', 'invalid_session');
  end if;
  if p_require_admin and (not v_access.is_admin or v_access.suspended) then
    return pg_catalog.jsonb_build_object('status', 'forbidden');
  end if;

  insert into wni_private.admin_rate_limits as limits (
    user_id, scope, window_started_at, request_count
  ) values (p_actor, v_scope, v_now, 1)
  on conflict (user_id, scope) do update
  set window_started_at = case
        when limits.window_started_at + interval '1 minute' <= v_now then v_now
        else limits.window_started_at
      end,
      request_count = case
        when limits.window_started_at + interval '1 minute' <= v_now then 1
        else limits.request_count + 1
      end
  returning request_count into v_count;

  return pg_catalog.jsonb_build_object(
    'status', case when v_count <= v_limit then 'ok' else 'limited' end
  );
end;
$$;

create or replace function public.wni_admin_dashboard(
  p_actor uuid,
  p_session_id uuid,
  p_user_query text,
  p_room_query text,
  p_users_page integer,
  p_rooms_page integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_access record;
  v_user_query text := pg_catalog.lower(coalesce(p_user_query, ''));
  v_room_query text := pg_catalog.lower(coalesce(p_room_query, ''));
  v_user_total integer;
  v_room_total integer;
  v_users jsonb;
  v_rooms jsonb;
  v_overrides jsonb;
  v_stats jsonb;
begin
  select * into v_access from wni_private.admin_access_row(p_actor, p_session_id);
  if not found then return pg_catalog.jsonb_build_object('status', 'invalid_session'); end if;
  if not v_access.is_admin or v_access.suspended then
    return pg_catalog.jsonb_build_object('status', 'forbidden');
  end if;
  if pg_catalog.length(v_user_query) > 64 or pg_catalog.length(v_room_query) > 64
    or coalesce(p_users_page, 0) < 1 or coalesce(p_rooms_page, 0) < 1 then
    return pg_catalog.jsonb_build_object('status', 'validation');
  end if;

  select pg_catalog.count(*)::integer into v_user_total
  from wni_private.account_recovery as recovery
  where v_user_query = ''
    or pg_catalog.strpos(pg_catalog.lower(recovery.username), v_user_query) > 0;

  select coalesce(pg_catalog.jsonb_agg(rows.item order by rows.username, rows.user_id), '[]'::jsonb)
    into v_users
  from (
    select recovery.username, recovery.user_id,
      pg_catalog.jsonb_build_object(
        'id', recovery.user_id,
        'username', recovery.username,
        'displayName', case
          when pg_catalog.jsonb_typeof(users.raw_user_meta_data -> 'display_username') = 'string'
            and pg_catalog.lower(users.raw_user_meta_data ->> 'display_username') = recovery.username
          then users.raw_user_meta_data ->> 'display_username'
          else recovery.username
        end,
        'createdAt', pg_catalog.floor(extract(epoch from users.created_at) * 1000)::bigint,
        'lastSignInAt', case when users.last_sign_in_at is null then null else pg_catalog.floor(extract(epoch from users.last_sign_in_at) * 1000)::bigint end,
        'isAdmin', coalesce(access.role = 'admin', false),
        'suspended', coalesce(access.suspended, false)
      ) as item
    from wni_private.account_recovery as recovery
    inner join auth.users as users on users.id = recovery.user_id
    left join wni_private.account_access as access on access.user_id = recovery.user_id
    where v_user_query = ''
      or pg_catalog.strpos(pg_catalog.lower(recovery.username), v_user_query) > 0
    order by recovery.username, recovery.user_id
    limit 20 offset (p_users_page - 1) * 20
  ) as rows;

  select pg_catalog.count(*)::integer into v_room_total
  from wni_private.rooms as rooms
  where rooms.record ->> 'status' <> 'abandoned'
    and (v_room_query = ''
      or pg_catalog.strpos(pg_catalog.lower(rooms.code), v_room_query) > 0
      or exists (
        select 1 from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as player
        where pg_catalog.strpos(pg_catalog.lower(player ->> 'name'), v_room_query) > 0
      ));

  select coalesce(pg_catalog.jsonb_agg(rows.item order by rows.updated_at desc, rows.code), '[]'::jsonb)
    into v_rooms
  from (
    select rooms.code, rooms.updated_at,
      pg_catalog.jsonb_build_object(
        'code', rooms.code,
        'hostName', (
          select player ->> 'name'
          from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as player
          where player ->> 'id' = rooms.record ->> 'hostId'
          limit 1
        ),
        'status', rooms.record ->> 'status',
        'playerCount', pg_catalog.jsonb_array_length(rooms.record -> 'players'),
        'humanCount', (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as player where coalesce(player ->> 'isBot', 'false') <> 'true'),
        'botCount', (select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as player where player ->> 'isBot' = 'true'),
        'revision', rooms.revision,
        'createdAt', pg_catalog.floor(extract(epoch from rooms.created_at) * 1000)::bigint,
        'updatedAt', pg_catalog.floor(extract(epoch from rooms.updated_at) * 1000)::bigint
      ) as item
    from wni_private.rooms as rooms
    where rooms.record ->> 'status' <> 'abandoned'
      and (v_room_query = ''
        or pg_catalog.strpos(pg_catalog.lower(rooms.code), v_room_query) > 0
        or exists (
          select 1 from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as player
          where pg_catalog.strpos(pg_catalog.lower(player ->> 'name'), v_room_query) > 0
        ))
    order by rooms.updated_at desc, rooms.code
    limit 20 offset (p_rooms_page - 1) * 20
  ) as rows;

  select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'cardId', overrides.card_id,
        'copy', overrides.copy,
        'revision', overrides.revision,
        'updatedAt', pg_catalog.floor(extract(epoch from overrides.updated_at) * 1000)::bigint
      ) order by overrides.card_id
    ), '[]'::jsonb)
    into v_overrides
  from wni_private.card_overrides as overrides;

  select pg_catalog.jsonb_build_object(
    'users', (select pg_catalog.count(*) from wni_private.account_recovery),
    'activeRooms', (select pg_catalog.count(*) from wni_private.rooms where record ->> 'status' in ('lobby', 'playing')),
    'playingRooms', (select pg_catalog.count(*) from wni_private.rooms where record ->> 'status' = 'playing'),
    'suspendedUsers', (select pg_catalog.count(*) from wni_private.account_access where suspended)
  ) into v_stats;

  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'dashboard', pg_catalog.jsonb_build_object(
      'stats', v_stats,
      'users', v_users,
      'rooms', v_rooms,
      'userPage', pg_catalog.jsonb_build_object('page', p_users_page, 'pageSize', 20, 'total', v_user_total),
      'roomPage', pg_catalog.jsonb_build_object('page', p_rooms_page, 'pageSize', 20, 'total', v_room_total),
      'cardOverrides', v_overrides
    )
  );
end;
$$;

create or replace function public.wni_admin_set_suspended(
  p_actor uuid,
  p_session_id uuid,
  p_target uuid,
  p_suspended boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_access record;
  v_target_role text;
begin
  select * into v_access from wni_private.admin_access_row(p_actor, p_session_id);
  if not found then return pg_catalog.jsonb_build_object('status', 'invalid_session'); end if;
  if not v_access.is_admin or v_access.suspended then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  if p_target is null or p_target = p_actor or p_suspended is null
    or not exists (select 1 from wni_private.account_recovery where user_id = p_target) then
    return pg_catalog.jsonb_build_object('status', 'validation');
  end if;

  insert into wni_private.account_access (user_id) values (p_target)
  on conflict (user_id) do nothing;
  select role into v_target_role from wni_private.account_access where user_id = p_target for update;
  if v_target_role = 'admin' then return pg_catalog.jsonb_build_object('status', 'validation'); end if;

  update wni_private.account_access
  set suspended = p_suspended, updated_at = pg_catalog.clock_timestamp()
  where user_id = p_target;
  insert into wni_private.admin_audit_log (actor_id, action, target)
  values (p_actor, 'set_suspended', p_target::text || ':' || p_suspended::text);
  return pg_catalog.jsonb_build_object('status', 'ok');
end;
$$;

create or replace function public.wni_admin_close_room(
  p_actor uuid,
  p_session_id uuid,
  p_code text,
  p_revision bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_access record;
  v_record jsonb;
  v_revision bigint;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  select * into v_access from wni_private.admin_access_row(p_actor, p_session_id);
  if not found then return pg_catalog.jsonb_build_object('status', 'invalid_session'); end if;
  if not v_access.is_admin or v_access.suspended then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  if coalesce(p_code, '') !~ '^[A-Z0-9]{6}$' or coalesce(p_revision, 0) < 1 then
    return pg_catalog.jsonb_build_object('status', 'validation');
  end if;

  select record, revision into v_record, v_revision
  from wni_private.rooms where code = p_code for update;
  if not found or v_revision <> p_revision or v_record ->> 'status' not in ('lobby', 'playing') then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;
  v_revision := v_revision + 1;
  v_record := v_record - 'nextBotActionAt' || pg_catalog.jsonb_build_object(
    'hostId', '', 'players', '[]'::jsonb, 'game', null,
    'status', 'abandoned', 'closedReason', 'admin_closed',
    'revision', v_revision,
    'updatedAt', pg_catalog.floor(extract(epoch from v_now) * 1000)::bigint
  );
  update wni_private.rooms
  set revision = v_revision, record = v_record, updated_at = v_now
  where code = p_code;
  delete from wni_private.members where room_code = p_code;
  delete from public.wni_room_views where room_code = p_code;
  insert into wni_private.admin_audit_log (actor_id, action, target)
  values (p_actor, 'close_room', p_code || ':' || v_revision::text);
  return pg_catalog.jsonb_build_object('status', 'ok', 'revision', v_revision);
end;
$$;

create or replace function public.wni_admin_save_card(
  p_actor uuid,
  p_session_id uuid,
  p_card_id text,
  p_copy jsonb,
  p_revision bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_access record;
  v_current bigint;
  v_new_revision bigint;
  v_updated_at timestamptz := pg_catalog.clock_timestamp();
begin
  select * into v_access from wni_private.admin_access_row(p_actor, p_session_id);
  if not found then return pg_catalog.jsonb_build_object('status', 'invalid_session'); end if;
  if not v_access.is_admin or v_access.suspended then return pg_catalog.jsonb_build_object('status', 'forbidden'); end if;
  if coalesce(pg_catalog.length(p_card_id), 0) not between 1 and 120 or coalesce(p_revision, -1) < 0 then
    return pg_catalog.jsonb_build_object('status', 'validation');
  end if;

  select revision into v_current from wni_private.card_overrides where card_id = p_card_id for update;
  if found then
    if v_current <> p_revision then return pg_catalog.jsonb_build_object('status', 'conflict'); end if;
    v_new_revision := v_current + 1;
    update wni_private.card_overrides
    set copy = p_copy, revision = v_new_revision, updated_by = p_actor, updated_at = v_updated_at
    where card_id = p_card_id;
  else
    if p_revision <> 0 then return pg_catalog.jsonb_build_object('status', 'conflict'); end if;
    if (select pg_catalog.count(*) from wni_private.card_overrides) >= 220 then
      return pg_catalog.jsonb_build_object('status', 'validation');
    end if;
    v_new_revision := 1;
    insert into wni_private.card_overrides (card_id, copy, revision, updated_by, updated_at)
    values (p_card_id, p_copy, v_new_revision, p_actor, v_updated_at);
  end if;

  insert into wni_private.admin_audit_log (actor_id, action, target)
  values (p_actor, case when p_copy is null then 'reset_card' else 'save_card' end, p_card_id || ':' || v_new_revision::text);
  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'cardOverride', pg_catalog.jsonb_build_object(
      'cardId', p_card_id, 'copy', p_copy, 'revision', v_new_revision,
      'updatedAt', pg_catalog.floor(extract(epoch from v_updated_at) * 1000)::bigint
    )
  );
exception
  when unique_violation then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  when check_violation then
    return pg_catalog.jsonb_build_object('status', 'validation');
end;
$$;

-- Game actions and room projections reject suspended managed accounts immediately.
create or replace function public.wni_accounts_session_active(
  p_user_id uuid,
  p_session_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null
    and p_session_id is not null
    and exists (
      select 1
      from auth.sessions as sessions
      inner join wni_private.account_recovery as recovery on recovery.user_id = sessions.user_id
      left join wni_private.account_access as access on access.user_id = sessions.user_id
      where sessions.user_id = p_user_id
        and sessions.id = p_session_id
        and not coalesce(access.suspended, false)
    )
$$;

create or replace function wni_private.account_projection_allowed(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) = p_user_id
    and case
      when (select auth.jwt() ->> 'session_id') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.wni_accounts_session_active(p_user_id, (select auth.jwt() ->> 'session_id')::uuid)
      else false
    end
$$;

revoke execute on function wni_private.account_projection_allowed(uuid)
  from public, anon, service_role;
grant execute on function wni_private.account_projection_allowed(uuid)
  to authenticated;

drop policy if exists "Players can read only their projection" on public.wni_room_views;
create policy "Players can read only their active projection"
on public.wni_room_views
for select
to authenticated
using (wni_private.account_projection_allowed(user_id));

revoke execute on function public.wni_admin_access(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.wni_card_copies() from public, anon, authenticated;
revoke execute on function public.wni_admin_rate_limit(uuid, uuid, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.wni_admin_dashboard(uuid, uuid, text, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.wni_admin_set_suspended(uuid, uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.wni_admin_close_room(uuid, uuid, text, bigint) from public, anon, authenticated;
revoke execute on function public.wni_admin_save_card(uuid, uuid, text, jsonb, bigint) from public, anon, authenticated;

grant execute on function public.wni_admin_access(uuid, uuid) to service_role;
grant execute on function public.wni_card_copies() to service_role;
grant execute on function public.wni_admin_rate_limit(uuid, uuid, boolean, boolean) to service_role;
grant execute on function public.wni_admin_dashboard(uuid, uuid, text, text, integer, integer) to service_role;
grant execute on function public.wni_admin_set_suspended(uuid, uuid, uuid, boolean) to service_role;
grant execute on function public.wni_admin_close_room(uuid, uuid, text, bigint) to service_role;
grant execute on function public.wni_admin_save_card(uuid, uuid, text, jsonb, bigint) to service_role;
