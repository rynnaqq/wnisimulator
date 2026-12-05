-- Continue rooms after a human host leaves or times out. The commit boundary
-- permits only an exact old-host removal and transfer to an existing human;
-- computer-seat isolation and the existing service-only grants remain.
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
  v_all_player_ids uuid[];
  v_bot_ids uuid[];
  v_old_bot_ids uuid[];
  v_current_record jsonb;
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
       or (player ? 'isBot' and jsonb_typeof(player -> 'isBot') is distinct from 'boolean')
       or (player ->> 'isBot' = 'true' and player ->> 'ready' <> 'true')
  ) then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;

  select pg_catalog.array_agg((player ->> 'id')::uuid order by (player ->> 'id')::uuid)
    into v_all_player_ids
  from pg_catalog.jsonb_array_elements(p_record -> 'players') as player;

  if v_player_count > 0 and (
    pg_catalog.cardinality(v_all_player_ids) <> (
      select count(distinct (player ->> 'id')::uuid)
      from pg_catalog.jsonb_array_elements(p_record -> 'players') as player
    )
    or not exists (
      select 1 from pg_catalog.jsonb_array_elements(p_record -> 'players') as host
      where host ->> 'id' = p_record ->> 'hostId' and coalesce(host ->> 'isBot', 'false') = 'false'
    )
  ) then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;

  -- Computer seats are server identities, never Auth users or projection owners.
  select pg_catalog.array_agg((player ->> 'id')::uuid order by (player ->> 'id')::uuid)
    into v_player_ids
  from pg_catalog.jsonb_array_elements(p_record -> 'players') as player
  where coalesce(player ->> 'isBot', 'false') = 'false';
  select pg_catalog.array_agg((player ->> 'id')::uuid order by (player ->> 'id')::uuid)
    into v_bot_ids
  from pg_catalog.jsonb_array_elements(p_record -> 'players') as player
  where player ->> 'isBot' = 'true';

  if coalesce(pg_catalog.cardinality(v_player_ids), 0) <> v_view_count
    or exists (select 1 from wni_private.members where user_id = any(coalesce(v_bot_ids, array[]::uuid[]))) then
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
      or coalesce(pg_catalog.cardinality(v_player_ids), 0) <> 1
      or v_player_ids[1] <> p_actor
      or p_record ->> 'hostId' <> p_actor::text then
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
    select r.revision, r.record
      into v_current_revision, v_current_record
    from wni_private.rooms as r
    where r.code = v_code
    for update;

    if not found or v_current_revision <> p_expected_revision then
      return pg_catalog.jsonb_build_object('status', 'conflict');
    end if;

    -- Human/bot roles are immutable. A host handoff is narrowly allowed only
    -- when a service-authorized current member removes the previous human host,
    -- elects an already-seated remaining human, and otherwise preserves the
    -- exact roster. This prevents retained-host swaps, account additions, bot
    -- promotion, and combining a handoff with unrelated seat changes.
    if v_status <> 'abandoned'
      and p_record ->> 'hostId' is distinct from v_current_record ->> 'hostId'
      and not (
        exists (
          select 1 from wni_private.members as actor_member
          where actor_member.room_code = v_code
            and actor_member.user_id = p_actor
        )
        and exists (
          select 1
          from pg_catalog.jsonb_array_elements(v_current_record -> 'players') as old_host
          where old_host ->> 'id' = v_current_record ->> 'hostId'
            and coalesce(old_host ->> 'isBot', 'false') = 'false'
        )
        and not exists (
          select 1
          from pg_catalog.jsonb_array_elements(p_record -> 'players') as retained_old_host
          where retained_old_host ->> 'id' = v_current_record ->> 'hostId'
        )
        and exists (
          select 1
          from pg_catalog.jsonb_array_elements(v_current_record -> 'players') as previous_new_host
          join pg_catalog.jsonb_array_elements(p_record -> 'players') as incoming_new_host
            on incoming_new_host ->> 'id' = previous_new_host ->> 'id'
          where previous_new_host ->> 'id' = p_record ->> 'hostId'
            and coalesce(previous_new_host ->> 'isBot', 'false') = 'false'
            and coalesce(incoming_new_host ->> 'isBot', 'false') = 'false'
        )
        and not exists (
          select 1
          from pg_catalog.jsonb_array_elements(v_current_record -> 'players') as previous
          where previous ->> 'id' <> v_current_record ->> 'hostId'
            and not exists (
              select 1
              from pg_catalog.jsonb_array_elements(p_record -> 'players') as incoming
              where incoming ->> 'id' = previous ->> 'id'
            )
        )
        and not exists (
          select 1
          from pg_catalog.jsonb_array_elements(p_record -> 'players') as incoming
          where not exists (
            select 1
            from pg_catalog.jsonb_array_elements(v_current_record -> 'players') as previous
            where previous ->> 'id' = incoming ->> 'id'
          )
        )
      ) then
      return pg_catalog.jsonb_build_object('status', 'conflict');
    end if;
    if exists (
      select 1
      from pg_catalog.jsonb_array_elements(v_current_record -> 'players') as previous
      join pg_catalog.jsonb_array_elements(p_record -> 'players') as incoming
        on incoming ->> 'id' = previous ->> 'id'
      where coalesce(incoming ->> 'isBot', 'false') is distinct from coalesce(previous ->> 'isBot', 'false')
    ) then
      return pg_catalog.jsonb_build_object('status', 'conflict');
    end if;
    select pg_catalog.array_agg((player ->> 'id')::uuid order by (player ->> 'id')::uuid)
      into v_old_bot_ids
    from pg_catalog.jsonb_array_elements(v_current_record -> 'players') as player
    where player ->> 'isBot' = 'true';
    if v_status <> 'abandoned'
      and coalesce(v_old_bot_ids, array[]::uuid[]) <> coalesce(v_bot_ids, array[]::uuid[])
      and not (p_actor::text = v_current_record ->> 'hostId'
        and v_status = 'lobby' and v_current_record ->> 'status' = 'lobby') then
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
    where coalesce(value ->> 'isBot', 'false') = 'false'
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

revoke all on function public.wni_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.wni_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb) to service_role;
