-- Private social graph, room invitations, and room-only chat.
-- Browsers never receive table grants; the authenticated Edge Function calls
-- one service-role RPC which revalidates the managed session and room state.

create table wni_private.social_friendships (
  user_low uuid not null references auth.users(id) on delete cascade,
  user_high uuid not null references auth.users(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    constraint social_friendships_status check (status in ('pending', 'accepted')),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (user_low, user_high),
  constraint social_friendships_canonical_pair check (user_low < user_high),
  constraint social_friendships_requester_in_pair
    check (requested_by = user_low or requested_by = user_high)
);

create index social_friendships_high_status_idx
  on wni_private.social_friendships (user_high, status, updated_at desc);
create index social_friendships_requester_status_idx
  on wni_private.social_friendships (requested_by, status, updated_at desc);

create table wni_private.social_room_invites (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  room_code text not null references wni_private.rooms(code) on delete cascade,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  expires_at timestamptz not null,
  constraint social_room_invites_distinct_users check (from_user <> to_user),
  constraint social_room_invites_room_code check (room_code ~ '^[A-Z0-9]{6}$'),
  constraint social_room_invites_expiry check (expires_at > created_at),
  constraint social_room_invites_unique_pending unique (from_user, to_user, room_code)
);

create index social_room_invites_recipient_expiry_idx
  on wni_private.social_room_invites (to_user, expires_at desc);
create index social_room_invites_room_code_idx
  on wni_private.social_room_invites (room_code);
create index social_room_invites_expiry_idx
  on wni_private.social_room_invites (expires_at);

create table wni_private.social_chat_messages (
  id bigint generated always as identity primary key,
  room_code text not null references wni_private.rooms(code) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null
    constraint social_chat_messages_body_length
      check (pg_catalog.char_length(body) between 1 and 500),
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);

create index social_chat_messages_room_created_idx
  on wni_private.social_chat_messages (room_code, created_at desc, id desc);
create index social_chat_messages_sender_idx
  on wni_private.social_chat_messages (sender_id);

create table wni_private.social_chat_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_sent_at timestamptz not null
);

create table wni_private.social_mutation_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null
    constraint social_mutation_rate_limits_count_positive check (request_count > 0)
);

create table wni_private.social_requests (
  actor_id uuid not null references auth.users(id) on delete cascade,
  request_id text not null
    constraint social_requests_id_length check (pg_catalog.length(request_id) between 1 and 100),
  fingerprint text not null,
  response jsonb,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (actor_id, request_id),
  constraint social_requests_fingerprint_length
    check (pg_catalog.length(fingerprint) between 1 and 4096),
  constraint social_requests_response_object
    check (response is null or pg_catalog.jsonb_typeof(response) = 'object')
);

create index social_requests_created_at_idx
  on wni_private.social_requests (created_at);

alter table wni_private.social_friendships enable row level security;
alter table wni_private.social_friendships force row level security;
alter table wni_private.social_room_invites enable row level security;
alter table wni_private.social_room_invites force row level security;
alter table wni_private.social_chat_messages enable row level security;
alter table wni_private.social_chat_messages force row level security;
alter table wni_private.social_chat_rate_limits enable row level security;
alter table wni_private.social_chat_rate_limits force row level security;
alter table wni_private.social_mutation_rate_limits enable row level security;
alter table wni_private.social_mutation_rate_limits force row level security;
alter table wni_private.social_requests enable row level security;
alter table wni_private.social_requests force row level security;

revoke all on wni_private.social_friendships,
  wni_private.social_room_invites,
  wni_private.social_chat_messages,
  wni_private.social_chat_rate_limits,
  wni_private.social_mutation_rate_limits,
  wni_private.social_requests
  from public, anon, authenticated;

grant select, insert, update, delete on wni_private.social_friendships,
  wni_private.social_room_invites,
  wni_private.social_chat_messages,
  wni_private.social_chat_rate_limits,
  wni_private.social_mutation_rate_limits,
  wni_private.social_requests
  to service_role;
revoke all on sequence wni_private.social_chat_messages_id_seq
  from public, anon, authenticated;
grant usage, select on sequence wni_private.social_chat_messages_id_seq
  to service_role;

-- Auth metadata is presentation-only here. Canonical account lookup and every
-- authorization decision use account_recovery.user_id/username instead.
create function wni_private.social_display_username(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    case
      when users.raw_user_meta_data ->> 'display_username' ~ '^[A-Za-z0-9_]{3,24}$'
        and pg_catalog.lower(users.raw_user_meta_data ->> 'display_username') = profile.username
      then users.raw_user_meta_data ->> 'display_username'
    end,
    profile.username
  )
  from wni_private.account_recovery as profile
  left join auth.users as users on users.id = profile.user_id
  where profile.user_id = p_user_id
$$;

revoke execute on function wni_private.social_display_username(uuid)
  from public, anon, authenticated;
grant execute on function wni_private.social_display_username(uuid)
  to service_role;

create function wni_private.social_state(p_actor uuid, p_room_code text)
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
        ) order by pg_catalog.lower(wni_private.social_display_username(pairs.friend_id)), pairs.friend_id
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

revoke execute on function wni_private.social_state(uuid, text)
  from public, anon, authenticated;
grant execute on function wni_private.social_state(uuid, text)
  to service_role;

create function public.wni_social_execute(
  p_actor uuid,
  p_session_id uuid,
  p_request_id text,
  p_event text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
  v_fingerprint text;
  v_saved record;
  v_response jsonb;
  v_room_code text;
  v_username text;
  v_friend_id uuid;
  v_invite_id uuid;
  v_low uuid;
  v_high uuid;
  v_body text;
  v_rate_count integer;
begin
  if not public.wni_accounts_session_active(p_actor, p_session_id) then
    return pg_catalog.jsonb_build_object(
      'ok', false, 'code', 'INVALID_SESSION',
      'error', 'Sesi akun sudah berakhir. Masuk lagi.'
    );
  end if;

  if p_request_id is null or p_request_id !~ '^[A-Za-z0-9._:-]{1,100}$'
    or p_event is null
    or p_event not in ('state', 'friend_request', 'friend_respond', 'friend_remove', 'room_invite', 'invite_dismiss', 'chat_send')
    or pg_catalog.jsonb_typeof(v_payload) is distinct from 'object' then
    return pg_catalog.jsonb_build_object(
      'ok', false, 'code', 'VALIDATION', 'error', 'Perintah sosial tidak valid.'
    );
  end if;

  if v_payload ? 'roomCode' then
    v_room_code := pg_catalog.upper(pg_catalog.btrim(v_payload ->> 'roomCode'));
    if v_room_code !~ '^[A-Z0-9]{6}$' then
      return pg_catalog.jsonb_build_object(
        'ok', false, 'code', 'VALIDATION', 'error', 'Room chat tidak tersedia.'
      );
    end if;
    if not exists (
      select 1
      from wni_private.members as members
      inner join wni_private.rooms as rooms on rooms.code = members.room_code
      where members.user_id = p_actor
        and members.room_code = v_room_code
        and rooms.expires_at > pg_catalog.clock_timestamp()
        and rooms.record ->> 'status' in ('lobby', 'playing', 'finished')
        and pg_catalog.jsonb_typeof(rooms.record -> 'players') = 'array'
        and exists (
          select 1
          from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as seats(player)
          where seats.player ->> 'id' = p_actor::text
            and coalesce(seats.player ->> 'isBot', 'false') = 'false'
        )
    ) then
      -- A stale UI room code must not hide the user's friends and invitations.
      -- Clearing it keeps room messages private while returning usable state.
      v_room_code := null;
    end if;
  end if;

  if p_event = 'state' then
    if v_payload - 'roomCode' <> '{}'::jsonb then
      return pg_catalog.jsonb_build_object(
        'ok', false, 'code', 'VALIDATION', 'error', 'Perintah sosial tidak valid.'
      );
    end if;
    return pg_catalog.jsonb_build_object(
      'ok', true, 'state', wni_private.social_state(p_actor, v_room_code)
    );
  end if;

  v_fingerprint := p_event || ':' || v_payload::text;
  insert into wni_private.social_requests (actor_id, request_id, fingerprint)
  values (p_actor, p_request_id, v_fingerprint)
  on conflict (actor_id, request_id) do nothing;

  if not found then
    select requests.fingerprint, requests.response
      into v_saved
    from wni_private.social_requests as requests
    where requests.actor_id = p_actor and requests.request_id = p_request_id;

    if not found or v_saved.fingerprint is distinct from v_fingerprint then
      return pg_catalog.jsonb_build_object(
        'ok', false, 'code', 'VALIDATION',
        'error', 'ID permintaan sudah dipakai untuk perintah lain.'
      );
    end if;
    if v_saved.response ->> 'ok' = 'true' then
      return pg_catalog.jsonb_build_object(
        'ok', true, 'state', wni_private.social_state(p_actor, v_room_code)
      );
    end if;
    return coalesce(v_saved.response, pg_catalog.jsonb_build_object(
      'ok', false, 'code', 'RETRYABLE', 'error', 'Permintaan sedang diproses.'
    ));
  end if;

  delete from wni_private.social_room_invites
  where expires_at <= pg_catalog.clock_timestamp();

  <<social_command>>
  begin
    if p_event <> 'chat_send' then
      insert into wni_private.social_mutation_rate_limits as limits (
        user_id, window_started_at, request_count
      ) values (p_actor, pg_catalog.clock_timestamp(), 1)
      on conflict (user_id) do update
      set window_started_at = case
            when limits.window_started_at + interval '1 minute' <= pg_catalog.clock_timestamp()
            then pg_catalog.clock_timestamp() else limits.window_started_at end,
          request_count = case
            when limits.window_started_at + interval '1 minute' <= pg_catalog.clock_timestamp()
            then 1 else limits.request_count + 1 end
      returning request_count into v_rate_count;
      if v_rate_count > 20 then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'RATE_LIMITED',
          'error', 'Terlalu banyak tindakan sosial. Tunggu satu menit.'
        );
        exit social_command;
      end if;
    end if;

    if p_event = 'friend_request' then
      v_username := pg_catalog.lower(pg_catalog.btrim(coalesce(v_payload ->> 'username', '')));
      if v_payload - 'username' - 'roomCode' <> '{}'::jsonb
        or v_username !~ '^[a-z0-9_]{3,24}$' then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Username teman tidak valid.'
        );
        exit social_command;
      end if;
      select profile.user_id into v_friend_id
      from wni_private.account_recovery as profile
      where profile.username = v_username;
      if not found or v_friend_id = p_actor then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Akun teman tidak ditemukan.'
        );
        exit social_command;
      end if;
      v_low := least(p_actor, v_friend_id);
      v_high := greatest(p_actor, v_friend_id);
      insert into wni_private.social_friendships (
        user_low, user_high, requested_by, status
      ) values (v_low, v_high, p_actor, 'pending')
      on conflict (user_low, user_high) do nothing;

    elsif p_event = 'friend_respond' then
      if v_payload - 'friendId' - 'accept' - 'roomCode' <> '{}'::jsonb
        or coalesce(v_payload ->> 'friendId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        or pg_catalog.jsonb_typeof(v_payload -> 'accept') is distinct from 'boolean' then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Jawaban pertemanan tidak valid.'
        );
        exit social_command;
      end if;
      v_friend_id := (v_payload ->> 'friendId')::uuid;
      v_low := least(p_actor, v_friend_id);
      v_high := greatest(p_actor, v_friend_id);
      if (v_payload ->> 'accept')::boolean then
        update wni_private.social_friendships
        set status = 'accepted', updated_at = pg_catalog.clock_timestamp()
        where user_low = v_low and user_high = v_high
          and status = 'pending' and requested_by = v_friend_id;
      else
        delete from wni_private.social_friendships
        where user_low = v_low and user_high = v_high
          and status = 'pending' and requested_by = v_friend_id;
      end if;
      if not found then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Permintaan pertemanan sudah tidak tersedia.'
        );
        exit social_command;
      end if;

    elsif p_event = 'friend_remove' then
      if v_payload - 'friendId' - 'roomCode' <> '{}'::jsonb
        or coalesce(v_payload ->> 'friendId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Teman tidak valid.'
        );
        exit social_command;
      end if;
      v_friend_id := (v_payload ->> 'friendId')::uuid;
      delete from wni_private.social_friendships
      where user_low = least(p_actor, v_friend_id)
        and user_high = greatest(p_actor, v_friend_id)
        and status = 'accepted';
      if not found then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Pertemanan sudah tidak tersedia.'
        );
        exit social_command;
      end if;
      delete from wni_private.social_room_invites
      where (from_user = p_actor and to_user = v_friend_id)
         or (from_user = v_friend_id and to_user = p_actor);

    elsif p_event = 'room_invite' then
      if v_payload - 'friendId' - 'roomCode' <> '{}'::jsonb
        or v_room_code is null
        or coalesce(v_payload ->> 'friendId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Undangan room tidak valid.'
        );
        exit social_command;
      end if;
      v_friend_id := (v_payload ->> 'friendId')::uuid;
      if not exists (
        select 1 from wni_private.social_friendships as friends
        where friends.user_low = least(p_actor, v_friend_id)
          and friends.user_high = greatest(p_actor, v_friend_id)
          and friends.status = 'accepted'
      ) then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Undangan hanya dapat dikirim kepada teman.'
        );
        exit social_command;
      end if;
      if exists (select 1 from wni_private.members where user_id = v_friend_id) then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Teman sedang berada di room lain.'
        );
        exit social_command;
      end if;
      if not exists (
        select 1
        from wni_private.rooms as rooms
        inner join wni_private.members as members
          on members.room_code = rooms.code and members.user_id = p_actor
        where rooms.code = v_room_code
          and rooms.expires_at > pg_catalog.clock_timestamp()
          and rooms.record ->> 'status' = 'lobby'
          and pg_catalog.jsonb_typeof(rooms.record -> 'players') = 'array'
          and pg_catalog.jsonb_array_length(rooms.record -> 'players') < 5
          and exists (
            select 1
            from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as seats(player)
            where seats.player ->> 'id' = p_actor::text
              and coalesce(seats.player ->> 'isBot', 'false') = 'false'
          )
          and exists (
            select 1
            from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as hosts(player)
            where hosts.player ->> 'id' = rooms.record ->> 'hostId'
              and coalesce(hosts.player ->> 'isBot', 'false') = 'false'
              and coalesce(hosts.player ->> 'lastSeenAt', '') ~ '^[0-9]{1,16}$'
              and (hosts.player ->> 'lastSeenAt')::bigint >=
                pg_catalog.floor(extract(epoch from pg_catalog.clock_timestamp()) * 1000)::bigint - 90000
          )
      ) then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Room tidak dapat menerima undangan.'
        );
        exit social_command;
      end if;
      insert into wni_private.social_room_invites (
        from_user, to_user, room_code, created_at, expires_at
      ) values (
        p_actor, v_friend_id, v_room_code,
        pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp() + interval '10 minutes'
      )
      on conflict (from_user, to_user, room_code) do update
      set created_at = excluded.created_at, expires_at = excluded.expires_at;

    elsif p_event = 'invite_dismiss' then
      if v_payload - 'inviteId' - 'roomCode' <> '{}'::jsonb
        or coalesce(v_payload ->> 'inviteId', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Undangan tidak valid.'
        );
        exit social_command;
      end if;
      v_invite_id := (v_payload ->> 'inviteId')::uuid;
      delete from wni_private.social_room_invites
      where id = v_invite_id and to_user = p_actor;

    elsif p_event = 'chat_send' then
      if v_payload - 'roomCode' - 'body' <> '{}'::jsonb
        or v_room_code is null or pg_catalog.jsonb_typeof(v_payload -> 'body') is distinct from 'string' then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Pesan chat tidak valid.'
        );
        exit social_command;
      end if;
      v_body := pg_catalog.btrim(v_payload ->> 'body');
      if pg_catalog.char_length(v_body) not between 1 and 500 then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Pesan chat harus berisi 1–500 karakter.'
        );
        exit social_command;
      end if;
      if not exists (
        select 1
        from wni_private.members as members
        inner join wni_private.rooms as rooms on rooms.code = members.room_code
        where members.user_id = p_actor and members.room_code = v_room_code
          and rooms.expires_at > pg_catalog.clock_timestamp()
          and rooms.record ->> 'status' in ('lobby', 'playing', 'finished')
          and exists (
            select 1 from pg_catalog.jsonb_array_elements(rooms.record -> 'players') as seats(player)
            where seats.player ->> 'id' = p_actor::text
              and coalesce(seats.player ->> 'isBot', 'false') = 'false'
          )
      ) then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'VALIDATION', 'error', 'Chat room sudah ditutup.'
        );
        exit social_command;
      end if;
      insert into wni_private.social_chat_rate_limits as limits (user_id, last_sent_at)
      values (p_actor, pg_catalog.clock_timestamp())
      on conflict (user_id) do update
      set last_sent_at = excluded.last_sent_at
      where limits.last_sent_at <= excluded.last_sent_at - interval '1 second';
      if not found then
        v_response := pg_catalog.jsonb_build_object(
          'ok', false, 'code', 'RATE_LIMITED', 'error', 'Tunggu satu detik sebelum mengirim pesan lagi.'
        );
        exit social_command;
      end if;
      insert into wni_private.social_chat_messages (room_code, sender_id, body)
      values (v_room_code, p_actor, v_body);
      delete from wni_private.social_chat_messages as messages
      where messages.room_code = v_room_code
        and messages.id in (
          select old.id
          from wni_private.social_chat_messages as old
          where old.room_code = v_room_code
          order by old.created_at desc, old.id desc
          offset 200
        );
    end if;
  end social_command;

  if v_response is null then
    v_response := pg_catalog.jsonb_build_object(
      'ok', true, 'state', wni_private.social_state(p_actor, v_room_code)
    );
  end if;

  update wni_private.social_requests
  set response = v_response - 'state'
  where actor_id = p_actor and request_id = p_request_id;

  delete from wni_private.social_requests
  where actor_id = p_actor
    and created_at <= pg_catalog.clock_timestamp() - interval '24 hours';

  return v_response;
end;
$$;

revoke execute on function public.wni_social_execute(uuid, uuid, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.wni_social_execute(uuid, uuid, text, text, jsonb)
  to service_role;
