-- Read-only friend spectating. The browser never receives this raw room record:
-- the service-role Edge Function projects it through getSpectatorGameView first.

create function wni_private.spectatable_room(
  p_friend_id uuid,
  p_match_id text default null
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select rooms.record
  from wni_private.members as members
  inner join wni_private.rooms as rooms on rooms.code = members.room_code
  where members.user_id = p_friend_id
    and rooms.expires_at > pg_catalog.statement_timestamp()
    and pg_catalog.jsonb_typeof(rooms.record -> 'players') = 'array'
    and pg_catalog.jsonb_typeof(rooms.record -> 'game') = 'object'
    and pg_catalog.jsonb_typeof(rooms.record -> 'game' -> 'players') = 'array'
    and exists (
      select 1
      from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as seats(player)
      where seats.player ->> 'id' = p_friend_id::text
        and coalesce(seats.player ->> 'isBot', 'false') = 'false'
    )
    and exists (
      select 1
      from pg_catalog.jsonb_array_elements(rooms.record -> 'game' -> 'players') as players(player)
      where players.player ->> 'id' = p_friend_id::text
    )
    and exists (
      select 1
      from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as hosts(player)
      where hosts.player ->> 'id' = rooms.record ->> 'hostId'
        and coalesce(hosts.player ->> 'isBot', 'false') = 'false'
        and coalesce(hosts.player ->> 'lastSeenAt', '') ~ '^[0-9]{1,16}$'
        and (hosts.player ->> 'lastSeenAt')::bigint >=
          pg_catalog.floor(extract(epoch from pg_catalog.statement_timestamp()) * 1000)::bigint - 90000
    )
    and (
      (
        p_match_id is null
        and rooms.record ->> 'status' = 'playing'
        and rooms.record -> 'game' ->> 'status' = 'playing'
      )
      or (
        p_match_id is not null
        and (
          (rooms.record ->> 'status' = 'playing' and rooms.record -> 'game' ->> 'status' = 'playing')
          or (rooms.record ->> 'status' = 'finished' and rooms.record -> 'game' ->> 'status' = 'finished')
        )
        and coalesce(
          nullif(rooms.record -> 'game' ->> 'matchId', ''),
          rooms.record ->> 'createdAt'
        ) = p_match_id
      )
    )
  limit 1
$$;

revoke execute on function wni_private.spectatable_room(uuid, text)
  from public, anon, authenticated;
grant execute on function wni_private.spectatable_room(uuid, text)
  to service_role;

create or replace function wni_private.social_state(p_actor uuid, p_room_code text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'friends', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', pairs.friend_id,
          'username', wni_private.social_display_username(pairs.friend_id)
        ) || case when wni_private.spectatable_room(pairs.friend_id, null) is not null
          then pg_catalog.jsonb_build_object('playing', true)
          else '{}'::jsonb
        end
        order by pg_catalog.lower(wni_private.social_display_username(pairs.friend_id)), pairs.friend_id
      )
      from (
        select case when links.user_low = p_actor then links.user_high else links.user_low end as friend_id
        from wni_private.social_friendships as links
        where links.status = 'accepted'
          and (links.user_low = p_actor or links.user_high = p_actor)
      ) as pairs
    ), '[]'::jsonb),
    'incoming', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', pending.requested_by,
          'username', wni_private.social_display_username(pending.requested_by)
        ) order by pending.updated_at desc, pending.requested_by
      )
      from wni_private.social_friendships as pending
      where pending.status = 'pending'
        and pending.requested_by <> p_actor
        and (pending.user_low = p_actor or pending.user_high = p_actor)
    ), '[]'::jsonb),
    'outgoing', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', case when pending.user_low = p_actor then pending.user_high else pending.user_low end,
          'username', wni_private.social_display_username(
            case when pending.user_low = p_actor then pending.user_high else pending.user_low end
          )
        ) order by pending.updated_at desc)
      from wni_private.social_friendships as pending
      where pending.status = 'pending' and pending.requested_by = p_actor
    ), '[]'::jsonb),
    'invites', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', invites.id,
          'roomCode', invites.room_code,
          'from', pg_catalog.jsonb_build_object(
            'id', invites.from_user,
            'username', wni_private.social_display_username(invites.from_user)
          ),
          'expiresAt', pg_catalog.floor(extract(epoch from invites.expires_at) * 1000)::bigint
        ) order by invites.created_at desc, invites.id
      )
      from wni_private.social_room_invites as invites
      inner join wni_private.rooms as rooms on rooms.code = invites.room_code
      inner join wni_private.members as senders
        on senders.room_code = invites.room_code and senders.user_id = invites.from_user
      where invites.to_user = p_actor
        and invites.expires_at > pg_catalog.clock_timestamp()
        and rooms.expires_at > pg_catalog.clock_timestamp()
        and rooms.record ->> 'status' = 'lobby'
        and pg_catalog.jsonb_typeof(rooms.record -> 'players') = 'array'
        and pg_catalog.jsonb_array_length(rooms.record -> 'players') < 5
        and not exists (
          select 1 from wni_private.members as occupied where occupied.user_id = p_actor
        )
        and exists (
          select 1 from wni_private.social_friendships as friends
          where friends.user_low = least(invites.from_user, invites.to_user)
            and friends.user_high = greatest(invites.from_user, invites.to_user)
            and friends.status = 'accepted'
        )
        and exists (
          select 1 from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as seats(player)
          where seats.player ->> 'id' = invites.from_user::text
            and coalesce(seats.player ->> 'isBot', 'false') = 'false'
        )
        and exists (
          select 1 from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as hosts(player)
          where hosts.player ->> 'id' = rooms.record ->> 'hostId'
            and coalesce(hosts.player ->> 'isBot', 'false') = 'false'
            and coalesce(hosts.player ->> 'lastSeenAt', '') ~ '^[0-9]{1,16}$'
            and (hosts.player ->> 'lastSeenAt')::bigint >=
              pg_catalog.floor(extract(epoch from pg_catalog.clock_timestamp()) * 1000)::bigint - 90000
        )
    ), '[]'::jsonb),
    'messages', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', latest.id::text,
          'sender', pg_catalog.jsonb_build_object(
            'id', latest.sender_id,
            'username', wni_private.social_display_username(latest.sender_id)
          ),
          'body', latest.body,
          'createdAt', pg_catalog.floor(extract(epoch from latest.created_at) * 1000)::bigint
        ) order by latest.created_at, latest.id
      )
      from (
        select messages.id, messages.sender_id, messages.body, messages.created_at
        from wni_private.social_chat_messages as messages
        where p_room_code is not null
          and messages.room_code = p_room_code
          and exists (
            select 1
            from wni_private.members as viewer
            inner join wni_private.rooms as room on room.code = viewer.room_code
            where viewer.room_code = messages.room_code
              and viewer.user_id = p_actor
              and room.expires_at > pg_catalog.clock_timestamp()
              and room.record ->> 'status' in ('lobby', 'playing', 'finished')
              and pg_catalog.jsonb_typeof(room.record -> 'players') = 'array'
              and exists (
                select 1
                from pg_catalog.jsonb_array_elements(room.record -> 'players') as seats(player)
                where seats.player ->> 'id' = p_actor::text
                  and coalesce(seats.player ->> 'isBot', 'false') = 'false'
              )
          )
        order by messages.created_at desc, messages.id desc
        limit 50
      ) as latest
    ), '[]'::jsonb)
  )
$$;

create function public.wni_spectate_friend(
  p_actor uuid,
  p_session_id uuid,
  p_friend_id uuid,
  p_match_id text default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_record jsonb;
begin
  if not public.wni_accounts_session_active(p_actor, p_session_id) then
    return pg_catalog.jsonb_build_object(
      'ok', false, 'code', 'INVALID_SESSION',
      'error', 'Sesi akun sudah berakhir. Masuk lagi.'
    );
  end if;

  if p_friend_id is null or p_friend_id = p_actor
    or (p_match_id is not null and p_match_id !~ '^[A-Za-z0-9._:-]{1,100}$') then
    return pg_catalog.jsonb_build_object(
      'ok', false, 'code', 'VALIDATION', 'error', 'Permintaan tontonan tidak valid.'
    );
  end if;

  if not exists (
    select 1
    from wni_private.social_friendships as friends
    where friends.user_low = least(p_actor, p_friend_id)
      and friends.user_high = greatest(p_actor, p_friend_id)
      and friends.status = 'accepted'
  ) then
    return pg_catalog.jsonb_build_object('ok', true, 'record', null);
  end if;

  v_record := wni_private.spectatable_room(p_friend_id, p_match_id);
  if v_record is null then
    return pg_catalog.jsonb_build_object('ok', true, 'record', null);
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'record', v_record,
    'friend', pg_catalog.jsonb_build_object(
      'id', p_friend_id,
      'username', wni_private.social_display_username(p_friend_id)
    )
  );
end;
$$;

revoke execute on function public.wni_spectate_friend(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.wni_spectate_friend(uuid, uuid, uuid, text)
  to service_role;
