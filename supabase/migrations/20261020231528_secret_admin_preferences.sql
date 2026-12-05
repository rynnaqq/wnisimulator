alter table wni_private.account_access
  add column show_admin_badge boolean not null default true;

alter table wni_private.admin_audit_log
  drop constraint admin_audit_action,
  add constraint admin_audit_action
    check (action in ('set_suspended', 'close_room', 'save_card', 'reset_card', 'set_badge_visibility'));

create or replace function wni_private.admin_access_row_with_preferences(
  p_user_id uuid,
  p_session_id uuid
)
returns table (is_admin boolean, suspended boolean, show_admin_badge boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(access.role = 'admin', false),
    coalesce(access.suspended, false),
    coalesce(access.show_admin_badge, true)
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

revoke execute on function wni_private.admin_access_row_with_preferences(uuid, uuid)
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
    'suspended', access.suspended,
    'showAdminBadge', access.show_admin_badge
  )
  from wni_private.admin_access_row_with_preferences(p_user_id, p_session_id) as access
$$;

create or replace function public.wni_admin_set_badge_visibility(
  p_actor uuid,
  p_session_id uuid,
  p_show_admin_badge boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_access record;
  v_code text;
  v_record jsonb;
  v_revision bigint;
begin
  select * into v_access
  from wni_private.admin_access_row_with_preferences(p_actor, p_session_id);
  if not found then
    return pg_catalog.jsonb_build_object('status', 'invalid_session');
  end if;
  if not v_access.is_admin or v_access.suspended then
    return pg_catalog.jsonb_build_object('status', 'forbidden');
  end if;
  if p_show_admin_badge is null then
    return pg_catalog.jsonb_build_object('status', 'validation');
  end if;

  update wni_private.account_access
  set show_admin_badge = p_show_admin_badge,
      updated_at = pg_catalog.clock_timestamp()
  where user_id = p_actor and role = 'admin' and not suspended;
  if not found then
    return pg_catalog.jsonb_build_object('status', 'forbidden');
  end if;

  -- Cosmetic changes use the same room lock/revision as game commits. An
  -- in-flight game command retries rather than restoring an outdated badge.
  select members.room_code into v_code
  from wni_private.members as members where members.user_id = p_actor;
  if v_code is not null then
    select rooms.record, rooms.revision into v_record, v_revision
    from wni_private.rooms as rooms where rooms.code = v_code for update;
    if found and v_record ->> 'status' <> 'abandoned' then
      v_revision := v_revision + 1;
      v_record := pg_catalog.jsonb_set(v_record, '{players}', (
        select pg_catalog.jsonb_agg(case when player ->> 'id' = p_actor::text
          then player || pg_catalog.jsonb_build_object('isAdmin', true, 'showAdminBadge', p_show_admin_badge)
          else player end order by ordinal)
        from pg_catalog.jsonb_array_elements(v_record -> 'players') with ordinality as players(player, ordinal)
      ));
      v_record := v_record || pg_catalog.jsonb_build_object('revision', v_revision);
      update wni_private.rooms set record = v_record, revision = v_revision where code = v_code;
      update public.wni_room_views as views
      set revision = v_revision,
          view = views.view || pg_catalog.jsonb_build_object(
            'revision', v_revision,
            'players', wni_private.public_player_badges(views.view -> 'players')
          )
      where views.room_code = v_code;
    end if;
  end if;

  insert into wni_private.admin_audit_log (actor_id, action, target)
  values (p_actor, 'set_badge_visibility', p_show_admin_badge::text);

  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'access', pg_catalog.jsonb_build_object(
      'isAdmin', true,
      'suspended', false,
      'showAdminBadge', p_show_admin_badge
    )
  );
end;
$$;

-- Preserve actual movement without exposing the source of an override. These
-- helpers also protect rows written by an older Edge deployment during rollout.
create or replace function wni_private.redact_admin_abuse_view(p_view jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_game jsonb := p_view -> 'game';
  v_events jsonb;
  v_players jsonb;
  v_map jsonb;
  v_last_blocked boolean;
begin
  if pg_catalog.jsonb_typeof(v_game) is distinct from 'object' then return p_view; end if;
  v_events := case when pg_catalog.jsonb_typeof(v_game -> 'events') = 'array' then v_game -> 'events' else '[]'::jsonb end;
  v_players := case when pg_catalog.jsonb_typeof(v_game -> 'players') = 'array' then v_game -> 'players' else '[]'::jsonb end;
  if pg_catalog.jsonb_typeof(v_game -> 'players') = 'array' then
    select coalesce(pg_catalog.jsonb_object_agg(player ->> 'id', case
      when v_game #>> array['movementDirections', player ->> 'id'] in ('1', '-1')
        then (v_game #>> array['movementDirections', player ->> 'id'])::integer
      when v_game #>> '{adminAbuse,enabled}' = 'true' and player ->> 'status' = 'active'
        and pg_catalog.jsonb_typeof(v_game #> array['adminAbuse','effects',player ->> 'id','cardsUntilLap']) = 'number'
        and (v_game #>> array['adminAbuse','effects',player ->> 'id','cardsUntilLap'])::numeric > coalesce((player ->> 'laps')::numeric, 0)
        then 1
      when v_game ->> 'direction' = '-1' then -1 else 1 end), '{}'::jsonb)
    into v_map from pg_catalog.jsonb_array_elements(v_players) as players(player)
    where player ->> 'id' is not null;
    v_game := pg_catalog.jsonb_set(v_game, '{movementDirections}', v_map);
  end if;

  select coalesce(event ->> 'blockedByAdmin' = 'true', false) into v_last_blocked
  from pg_catalog.jsonb_array_elements(v_events) with ordinality as events(event, ordinal)
  where event ->> 'kind' = 'card_drawn'
    and event ->> 'playerId' = v_game #>> '{lastCard,playerId}'
    and event ->> 'cardId' = v_game #>> '{lastCard,cardId}'
  order by ordinal desc limit 1;
  if v_game #>> '{lastCard,blockedByAdmin}' = 'true' or coalesce(v_last_blocked, false) then
    v_game := pg_catalog.jsonb_set(v_game, '{lastCard}', 'null'::jsonb);
  elsif pg_catalog.jsonb_typeof(v_game -> 'lastCard') = 'object' then
    v_game := pg_catalog.jsonb_set(v_game, '{lastCard}', (v_game -> 'lastCard') - 'blockedByAdmin');
  end if;

  if pg_catalog.jsonb_typeof(v_game -> 'log') = 'array' then
    v_game := pg_catalog.jsonb_set(v_game, '{log}', (
      select coalesce(pg_catalog.jsonb_agg(entry - 'adminOnly' order by ordinal), '[]'::jsonb)
      from pg_catalog.jsonb_array_elements(v_game -> 'log') with ordinality as logs(entry, ordinal)
      where coalesce(entry ->> 'adminOnly', 'false') <> 'true'
        and coalesce(entry ->> 'text', '') !~* 'admin abuse'
        and not exists (
          select 1 from pg_catalog.jsonb_array_elements(v_events) as events(event)
          inner join pg_catalog.jsonb_array_elements(v_players) as players(player)
            on player ->> 'id' = event ->> 'playerId'
          where event ->> 'kind' = 'card_drawn' and event ->> 'blockedByAdmin' = 'true'
            and entry ->> 'turn' = event ->> 'turn'
            and pg_catalog.left(entry ->> 'text', pg_catalog.length(player ->> 'name') + 9) = (player ->> 'name') || ' menarik '
        )
    ));
  end if;
  if pg_catalog.jsonb_typeof(v_game -> 'events') = 'array' then
    v_game := pg_catalog.jsonb_set(v_game, '{events}', (
      select coalesce(pg_catalog.jsonb_agg(event - 'blockedByAdmin' - 'adminOnly' order by ordinal), '[]'::jsonb)
      from pg_catalog.jsonb_array_elements(v_events) with ordinality as events(event, ordinal)
      where not (event ->> 'kind' = 'card_drawn' and coalesce(event ->> 'blockedByAdmin', 'false') = 'true')
        and coalesce(event ->> 'adminOnly', 'false') <> 'true'
    ));
  end if;
  return pg_catalog.jsonb_set(p_view, '{game}', v_game - 'adminAbuse');
end;
$$;

create or replace function wni_private.public_player_badges(p_players jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_agg(
    (player - 'isAdmin' - 'showAdminBadge') || case
      when access.role = 'admin' and not access.suspended and access.show_admin_badge
        and coalesce(player ->> 'isBot', 'false') <> 'true'
      then '{"isAdmin":true}'::jsonb else '{}'::jsonb end order by ordinal
  ), '[]'::jsonb)
  from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_players) = 'array' then p_players else '[]'::jsonb end)
    with ordinality as players(player, ordinal)
  left join wni_private.account_access as access on access.user_id = case
    when player ->> 'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then (player ->> 'id')::uuid else null end
$$;

create or replace function wni_private.projection_has_admin_secrets(p_view jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_view #> '{game,adminAbuse}' is not null
    or (p_view #> '{game,lastCard}') ? 'blockedByAdmin'
    or exists (
      select 1 from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_view #> '{game,log}') = 'array' then p_view #> '{game,log}' else '[]'::jsonb end) as logs(entry)
      where entry ? 'adminOnly' or entry ->> 'text' ~* 'admin abuse'
    ) or exists (
      select 1 from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(p_view #> '{game,events}') = 'array' then p_view #> '{game,events}' else '[]'::jsonb end) as events(event)
      where event ? 'blockedByAdmin' or event ? 'adminOnly'
    ), false)
$$;

create or replace function wni_private.guard_room_admin_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_catalog.jsonb_typeof(new.record -> 'players') = 'array' then
    new.record := pg_catalog.jsonb_set(new.record, '{players}', (
      select coalesce(pg_catalog.jsonb_agg(
        (player - 'isAdmin' - 'showAdminBadge') || case
          when access.role = 'admin' and not access.suspended and coalesce(player ->> 'isBot', 'false') <> 'true'
          then pg_catalog.jsonb_build_object('isAdmin', true, 'showAdminBadge', access.show_admin_badge)
          else '{}'::jsonb end order by ordinal
      ), '[]'::jsonb)
      from pg_catalog.jsonb_array_elements(new.record -> 'players') with ordinality as players(player, ordinal)
      left join wni_private.account_access as access on access.user_id = case
        when player ->> 'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then (player ->> 'id')::uuid else null end
    ));
  end if;
  return new;
end;
$$;

revoke execute on function wni_private.redact_admin_abuse_view(jsonb),
  wni_private.public_player_badges(jsonb), wni_private.projection_has_admin_secrets(jsonb), wni_private.guard_room_admin_access()
  from public, anon, authenticated, service_role;

create trigger guard_room_admin_access before insert or update on wni_private.rooms
for each row execute function wni_private.guard_room_admin_access();
update wni_private.rooms set record = record;

-- This predicate uses the table's room_code and the canonical membership/state,
-- never identity or participation claims supplied inside a projection JSON.
create or replace function wni_private.active_admin_participant(p_user_id uuid, p_room_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from wni_private.account_access as access
    inner join wni_private.members as members
      on members.user_id = access.user_id and members.room_code = p_room_code
    inner join wni_private.rooms as rooms on rooms.code = members.room_code
    where access.user_id = p_user_id and access.role = 'admin' and not access.suspended
      and rooms.record ->> 'status' = 'playing'
      and rooms.record #>> '{game,status}' = 'playing'
      and exists (
        select 1 from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(rooms.record -> 'players') = 'array' then rooms.record -> 'players' else '[]'::jsonb end) as seats(player)
        where player ->> 'id' = p_user_id::text and coalesce(player ->> 'isBot', 'false') <> 'true'
      )
      and exists (
        select 1 from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(rooms.record #> '{game,players}') = 'array' then rooms.record #> '{game,players}' else '[]'::jsonb end) as participants(player)
        where player ->> 'id' = p_user_id::text and player ->> 'status' = 'active'
      )
  )
$$;

revoke execute on function wni_private.active_admin_participant(uuid, text)
  from public, anon, authenticated, service_role;

create or replace function wni_private.guard_room_projection()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not wni_private.active_admin_participant(new.user_id, new.room_code) then
    new.view := wni_private.redact_admin_abuse_view(new.view);
  end if;
  if pg_catalog.jsonb_typeof(new.view -> 'players') = 'array' then
    new.view := pg_catalog.jsonb_set(new.view, '{players}', wni_private.public_player_badges(new.view -> 'players'));
  end if;
  return new;
end;
$$;

revoke execute on function wni_private.guard_room_projection() from public, anon, authenticated, service_role;
create trigger guard_room_projection before insert or update on public.wni_room_views
for each row execute function wni_private.guard_room_projection();

-- Sanitize already persisted public rows in this transaction, before clients
-- reconnect. Private canonical state and receipts keep their original data.
update public.wni_room_views set view = view;

create or replace function wni_private.account_projection_with_secrets_allowed(
  p_user_id uuid,
  p_room_code text,
  p_view jsonb
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select wni_private.account_projection_allowed(p_user_id)
    and (
      not wni_private.projection_has_admin_secrets(p_view)
      or wni_private.active_admin_participant(p_user_id, p_room_code)
    )
$$;

revoke execute on function wni_private.account_projection_with_secrets_allowed(uuid, text, jsonb)
  from public, anon, service_role;
grant execute on function wni_private.account_projection_with_secrets_allowed(uuid, text, jsonb)
  to authenticated;

drop policy if exists "Players can read only their active projection" on public.wni_room_views;
create policy "Players can read only their active safe projection"
on public.wni_room_views
for select
to authenticated
using (wni_private.account_projection_with_secrets_allowed(user_id, room_code, view));

revoke execute on function public.wni_admin_set_badge_visibility(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.wni_admin_set_badge_visibility(uuid, uuid, boolean)
  to service_role;
