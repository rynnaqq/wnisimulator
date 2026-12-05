-- Isolated, service-only persistence for the HA coordinator. This migration is
-- inert until wni_ha_control(true, ...) is called after a verified adoption.
create schema if not exists wni_ha;
revoke all on schema wni_ha from public, anon, authenticated;
grant usage on schema wni_ha to service_role;

create table wni_ha.versions (
  id bigint generated always as identity primary key,
  epoch bigint not null check (epoch >= 0),
  sequence bigint not null check (sequence >= 0),
  state_hash text not null check (length(state_hash) between 1 and 256),
  checkpoint jsonb not null check (jsonb_typeof(checkpoint) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  unique (epoch, sequence, state_hash)
);

create table wni_ha.control (
  singleton boolean primary key default true check (singleton),
  active boolean not null default false,
  version_id bigint references wni_ha.versions(id),
  epoch bigint,
  sequence bigint,
  state_hash text,
  gateway_hash text,
  updated_at timestamptz not null default clock_timestamp(),
  constraint control_complete_head check (
    (version_id is null and epoch is null and sequence is null and state_hash is null)
    or (version_id is not null and epoch >= 0 and sequence >= 0 and length(state_hash) between 1 and 256)
  ),
  constraint control_gateway_hash check (
    gateway_hash is null or gateway_hash ~ '^[0-9a-f]{64}$'
  )
);
insert into wni_ha.control (singleton) values (true);

create table wni_ha.rooms (
  version_id bigint not null references wni_ha.versions(id),
  code text not null,
  record jsonb not null check (jsonb_typeof(record) = 'object'),
  primary key (version_id, code)
);

create table wni_ha.members (
  version_id bigint not null references wni_ha.versions(id),
  user_id text not null,
  room_code text not null,
  primary key (version_id, user_id),
  foreign key (version_id, room_code) references wni_ha.rooms(version_id, code)
);
create index members_room_idx on wni_ha.members (version_id, room_code);

create table wni_ha.receipts (
  version_id bigint not null references wni_ha.versions(id),
  actor text not null,
  request_id text not null check (length(request_id) between 1 and 128),
  fingerprint text not null check (length(fingerprint) between 1 and 256),
  response jsonb not null check (jsonb_typeof(response) = 'object'),
  created_at timestamptz not null,
  primary key (version_id, actor, request_id)
);
create index receipts_created_at_idx on wni_ha.receipts (version_id, created_at);

create table wni_ha.entries (
  version_id bigint not null references wni_ha.versions(id),
  epoch bigint not null,
  sequence bigint not null,
  state_hash text not null,
  entry jsonb not null check (jsonb_typeof(entry) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  primary key (epoch, sequence)
);

create table wni_ha.probe (
  singleton boolean primary key default true check (singleton),
  counter bigint not null default 0,
  checked_at timestamptz not null default clock_timestamp()
);
insert into wni_ha.probe (singleton) values (true);

alter table wni_ha.versions enable row level security;
alter table wni_ha.versions force row level security;
alter table wni_ha.control enable row level security;
alter table wni_ha.control force row level security;
alter table wni_ha.rooms enable row level security;
alter table wni_ha.rooms force row level security;
alter table wni_ha.members enable row level security;
alter table wni_ha.members force row level security;
alter table wni_ha.receipts enable row level security;
alter table wni_ha.receipts force row level security;
alter table wni_ha.entries enable row level security;
alter table wni_ha.entries force row level security;
alter table wni_ha.probe enable row level security;
alter table wni_ha.probe force row level security;

revoke all on all tables in schema wni_ha from public, anon, authenticated, service_role;
revoke all on all sequences in schema wni_ha from public, anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema wni_ha to service_role;
grant usage, select on all sequences in schema wni_ha to service_role;

-- Derived compatibility tables remain the read model used by friends, room chat,
-- spectators and the admin dashboard. Only a fenced HA commit/checkpoint calls
-- this helper; the transaction-local publication permission is always restored.
create function wni_ha.publish_legacy(p_rooms jsonb, p_views jsonb, p_receipts jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_room jsonb;
  v_view jsonb;
  v_player jsonb;
  v_receipt jsonb;
  v_codes text[];
  v_humans integer;
  v_previous_permission text;
begin
  if current_user <> 'service_role' and current_user <> 'postgres' then
    raise exception 'HA publication requires a server role' using errcode = '42501';
  end if;
  if pg_catalog.jsonb_typeof(p_rooms) is distinct from 'array'
    or pg_catalog.jsonb_typeof(p_views) is distinct from 'array'
    or pg_catalog.jsonb_typeof(p_receipts) is distinct from 'array' then
    raise exception 'invalid HA publication' using errcode = '22023';
  end if;
  select coalesce(pg_catalog.array_agg(value ->> 'code'), array[]::text[])
    into v_codes from pg_catalog.jsonb_array_elements(p_rooms);
  select count(*) into v_humans
    from pg_catalog.jsonb_array_elements(p_rooms) as room,
      lateral pg_catalog.jsonb_array_elements(room.value -> 'players') as player
    where coalesce((player.value ->> 'isBot')::boolean, false) = false;
  if v_humans <> pg_catalog.jsonb_array_length(p_views)
    or (select count(distinct value ->> 'user_id') from pg_catalog.jsonb_array_elements(p_views)) <> v_humans then
    raise exception 'HA publication projections do not match human seats' using errcode = '22023';
  end if;
  for v_view in select value from pg_catalog.jsonb_array_elements(p_views) loop
    if not exists (
      select 1 from pg_catalog.jsonb_array_elements(p_rooms) as room,
        lateral pg_catalog.jsonb_array_elements(room.value -> 'players') as player
      where room.value ->> 'code' = v_view ->> 'room_code'
        and player.value ->> 'id' = v_view ->> 'user_id'
        and coalesce((player.value ->> 'isBot')::boolean, false) = false
        and room.value -> 'revision' = v_view -> 'revision'
        and v_view -> 'view' ->> 'code' = room.value ->> 'code'
        and v_view -> 'view' ->> 'myPlayerId' = player.value ->> 'id'
    ) then
      raise exception 'invalid HA publication projection' using errcode = '22023';
    end if;
  end loop;
  v_previous_permission := pg_catalog.current_setting('wni_ha.publication', true);
  perform pg_catalog.set_config('wni_ha.publication', 'on', true);
  begin
    -- Only the explicitly protected room set is affected; unrelated archives stay.
    for v_room in select value from pg_catalog.jsonb_array_elements(p_rooms) loop
      if exists (
        select 1 from wni_private.rooms as prior
        where prior.code = v_room ->> 'code'
          and ((prior.record ->> 'createdAt' = v_room ->> 'createdAt'
            and prior.revision > (v_room ->> 'revision')::bigint)
            or (prior.record ->> 'createdAt' is distinct from v_room ->> 'createdAt'
              and prior.expires_at > pg_catalog.clock_timestamp()
              and prior.record ->> 'status' in ('lobby', 'playing')))
      ) then
        raise exception 'HA publication would overwrite newer or unrelated room state' using errcode = '40001';
      end if;
      insert into wni_private.rooms (code, revision, record, created_at, updated_at, expires_at)
      values (
        v_room ->> 'code', (v_room ->> 'revision')::bigint, v_room,
        pg_catalog.to_timestamp((v_room ->> 'createdAt')::double precision / 1000.0),
        pg_catalog.to_timestamp((v_room ->> 'updatedAt')::double precision / 1000.0),
        pg_catalog.to_timestamp((v_room ->> 'updatedAt')::double precision / 1000.0) + interval '24 hours'
      ) on conflict (code) do update set
        revision = excluded.revision, record = excluded.record,
        created_at = excluded.created_at, updated_at = excluded.updated_at,
        expires_at = excluded.expires_at;
    end loop;

    delete from wni_private.members where room_code = any(v_codes);
    delete from public.wni_room_views where room_code = any(v_codes);
    for v_room in select value from pg_catalog.jsonb_array_elements(p_rooms) loop
      for v_player in select value from pg_catalog.jsonb_array_elements(v_room -> 'players') loop
        if coalesce((v_player ->> 'isBot')::boolean, false) = false then
          -- A newly-created protected room may reuse a user's expired/finished
          -- legacy seat, but can never steal a seat in another active match.
          delete from wni_private.members as member
          using wni_private.rooms as prior
          where member.user_id = (v_player ->> 'id')::uuid
            and prior.code = member.room_code
            and (prior.expires_at <= pg_catalog.clock_timestamp()
              or prior.record ->> 'status' in ('finished', 'abandoned'));
          delete from public.wni_room_views as projected
          where projected.user_id = (v_player ->> 'id')::uuid
            and not exists (select 1 from wni_private.members as member where member.user_id = projected.user_id);
          insert into wni_private.members (room_code, user_id)
          values (v_room ->> 'code', (v_player ->> 'id')::uuid);
        end if;
      end loop;
    end loop;
    for v_view in select value from pg_catalog.jsonb_array_elements(p_views) loop
      insert into public.wni_room_views (user_id, room_code, revision, view)
      values ((v_view ->> 'user_id')::uuid, v_view ->> 'room_code', (v_view ->> 'revision')::bigint, v_view -> 'view');
    end loop;
    for v_receipt in select value from pg_catalog.jsonb_array_elements(p_receipts) loop
      delete from wni_private.requests
      where user_id = (v_receipt ->> 'actor')::uuid
        and created_at <= pg_catalog.clock_timestamp() - interval '24 hours';
      if exists (select 1 from wni_private.requests
        where user_id = (v_receipt ->> 'actor')::uuid
          and request_id = v_receipt ->> 'requestId'
          and fingerprint <> v_receipt ->> 'fingerprint') then
        raise exception 'HA publication receipt fingerprint conflict' using errcode = '40001';
      end if;
      insert into wni_private.requests (user_id, request_id, fingerprint, response, created_at)
      values ((v_receipt ->> 'actor')::uuid, v_receipt ->> 'requestId', v_receipt ->> 'fingerprint',
        v_receipt -> 'response', pg_catalog.to_timestamp((v_receipt ->> 'createdAt')::double precision / 1000.0))
      on conflict (user_id, request_id) do nothing;
    end loop;
  exception when others then
    perform pg_catalog.set_config('wni_ha.publication', coalesce(v_previous_permission, ''), true);
    raise;
  end;
  perform pg_catalog.set_config('wni_ha.publication', coalesce(v_previous_permission, ''), true);
end;
$$;
revoke all on function wni_ha.publish_legacy(jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function wni_ha.publish_legacy(jsonb, jsonb, jsonb) to service_role;

create function public.wni_ha_head()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case when epoch is null then null else pg_catalog.jsonb_build_object(
    'epoch', epoch, 'sequence', sequence, 'stateHash', state_hash
  ) end
  from wni_ha.control where singleton
$$;

create function public.wni_ha_install(p_checkpoint jsonb, p_expected jsonb default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_control wni_ha.control%rowtype;
  v_epoch bigint;
  v_sequence bigint;
  v_hash text;
  v_version bigint;
  v_room jsonb;
  v_player jsonb;
  v_receipt jsonb;
  v_current jsonb;
begin
  if p_checkpoint is null or pg_catalog.jsonb_typeof(p_checkpoint) <> 'object' then
    raise exception 'invalid HA checkpoint' using errcode = '22023';
  end if;
  v_epoch := (p_checkpoint ->> 'epoch')::bigint;
  v_sequence := (p_checkpoint ->> 'sequence')::bigint;
  v_hash := p_checkpoint ->> 'stateHash';
  if v_epoch < 0 or v_sequence < 0 or coalesce(pg_catalog.length(v_hash), 0) not between 1 and 256
    or pg_catalog.jsonb_typeof(p_checkpoint -> 'rooms') <> 'array'
    or pg_catalog.jsonb_typeof(p_checkpoint -> 'receipts') <> 'array'
    or pg_catalog.jsonb_typeof(p_checkpoint -> 'cardCopies') <> 'object' then
    raise exception 'invalid HA checkpoint' using errcode = '22023';
  end if;

  select * into strict v_control from wni_ha.control where singleton for update;
  v_current := case when v_control.epoch is null then null else pg_catalog.jsonb_build_object(
    'epoch', v_control.epoch, 'sequence', v_control.sequence, 'stateHash', v_control.state_hash
  ) end;
  if v_control.epoch = v_epoch and v_control.sequence = v_sequence and v_control.state_hash = v_hash then
    if exists (select 1 from wni_ha.versions where id = v_control.version_id
      and checkpoint - 'legacyViews' - 'createdAt' = p_checkpoint - 'legacyViews' - 'createdAt') then
      return pg_catalog.jsonb_build_object('status', 'duplicate', 'head', v_current);
    end if;
    raise exception 'HA checkpoint hash conflict' using errcode = '40001';
  end if;
  if v_current is distinct from p_expected then
    raise exception 'HA checkpoint compare-and-set failed' using errcode = '40001';
  end if;
  if v_epoch < v_control.epoch or v_sequence < v_control.sequence then
    raise exception 'HA checkpoint authority cannot go backwards' using errcode = '40001';
  end if;
  if exists (select 1 from wni_ha.rooms as prior where prior.version_id = v_control.version_id
    and prior.record ->> 'status' in ('lobby', 'playing')
    and not exists (select 1 from pg_catalog.jsonb_array_elements(p_checkpoint -> 'rooms') as next where next.value ->> 'code' = prior.code)) then
    raise exception 'HA checkpoint omits a protected live room' using errcode = '40001';
  end if;

  insert into wni_ha.versions (epoch, sequence, state_hash, checkpoint)
  values (v_epoch, v_sequence, v_hash, p_checkpoint)
  returning id into v_version;

  for v_room in select value from pg_catalog.jsonb_array_elements(p_checkpoint -> 'rooms') loop
    if coalesce(v_room ->> 'code', '') !~ '^[A-Z0-9]{6}$'
      or pg_catalog.jsonb_typeof(v_room -> 'players') <> 'array' then
      raise exception 'invalid room in HA checkpoint' using errcode = '22023';
    end if;
    insert into wni_ha.rooms (version_id, code, record)
    values (v_version, v_room ->> 'code', v_room);
    for v_player in select value from pg_catalog.jsonb_array_elements(v_room -> 'players') loop
      if coalesce((v_player ->> 'isBot')::boolean, false) = false then
        insert into wni_ha.members (version_id, user_id, room_code)
        values (v_version, v_player ->> 'id', v_room ->> 'code');
      end if;
    end loop;
  end loop;

  for v_receipt in select value from pg_catalog.jsonb_array_elements(p_checkpoint -> 'receipts') loop
    insert into wni_ha.receipts (version_id, actor, request_id, fingerprint, response, created_at)
    values (
      v_version, v_receipt ->> 'actor', v_receipt ->> 'requestId',
      v_receipt ->> 'fingerprint', v_receipt -> 'response',
      pg_catalog.to_timestamp((v_receipt ->> 'createdAt')::double precision / 1000.0)
    );
  end loop;

  update wni_ha.control set
    version_id = v_version, epoch = v_epoch, sequence = v_sequence,
    state_hash = v_hash, updated_at = pg_catalog.clock_timestamp()
  where singleton;
  if v_control.active then
    perform wni_ha.publish_legacy(p_checkpoint -> 'rooms', coalesce(p_checkpoint -> 'legacyViews', '[]'::jsonb), p_checkpoint -> 'receipts');
  end if;
  return pg_catalog.jsonb_build_object(
    'status', 'installed',
    'head', pg_catalog.jsonb_build_object('epoch', v_epoch, 'sequence', v_sequence, 'stateHash', v_hash)
  );
exception
  when unique_violation then
    raise exception 'HA checkpoint contains duplicate rooms, members, or receipts' using errcode = '23505';
end;
$$;

create function public.wni_ha_apply(p_entry jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_control wni_ha.control%rowtype;
  v_epoch bigint;
  v_sequence bigint;
  v_hash text;
  v_existing jsonb;
  v_input jsonb;
  v_record jsonb;
  v_player jsonb;
begin
  if p_entry is null or pg_catalog.jsonb_typeof(p_entry) <> 'object' then
    raise exception 'invalid HA entry' using errcode = '22023';
  end if;
  v_epoch := (p_entry ->> 'epoch')::bigint;
  v_sequence := (p_entry ->> 'sequence')::bigint;
  v_hash := p_entry ->> 'stateHash';
  v_input := p_entry -> 'input';
  v_record := v_input -> 'record';
  if v_epoch < 0 or v_sequence < 0 or coalesce(pg_catalog.length(v_hash), 0) not between 1 and 256
    or pg_catalog.jsonb_typeof(v_input) <> 'object'
    or pg_catalog.jsonb_typeof(v_record) <> 'object'
    or coalesce(v_record ->> 'code', '') !~ '^[A-Z0-9]{6}$'
    or pg_catalog.jsonb_typeof(v_record -> 'players') <> 'array'
    or pg_catalog.jsonb_typeof(v_input -> 'response') <> 'object' then
    raise exception 'invalid HA entry' using errcode = '22023';
  end if;

  select * into strict v_control from wni_ha.control where singleton for update;
  select entry into v_existing from wni_ha.entries where epoch = v_epoch and sequence = v_sequence;
  if found then
    if v_existing = p_entry then
      return pg_catalog.jsonb_build_object('status', 'duplicate', 'head', public.wni_ha_head());
    end if;
    raise exception 'HA entry hash conflict' using errcode = '40001';
  end if;
  if v_control.epoch is null or v_epoch <> v_control.epoch or v_sequence <> v_control.sequence + 1 then
    raise exception 'HA entry epoch/sequence gap' using errcode = '40001';
  end if;

  insert into wni_ha.entries (version_id, epoch, sequence, state_hash, entry)
  values (v_control.version_id, v_epoch, v_sequence, v_hash, p_entry);
  insert into wni_ha.rooms (version_id, code, record)
  values (v_control.version_id, v_record ->> 'code', v_record)
  on conflict (version_id, code) do update set record = excluded.record;
  delete from wni_ha.members
  where version_id = v_control.version_id and room_code = v_record ->> 'code';
  for v_player in select value from pg_catalog.jsonb_array_elements(v_record -> 'players') loop
    if coalesce((v_player ->> 'isBot')::boolean, false) = false then
      insert into wni_ha.members (version_id, user_id, room_code)
      values (v_control.version_id, v_player ->> 'id', v_record ->> 'code');
    end if;
  end loop;
  delete from wni_ha.receipts
  where version_id = v_control.version_id and actor = v_input ->> 'actor'
    and created_at <= pg_catalog.clock_timestamp() - interval '24 hours';
  insert into wni_ha.receipts (version_id, actor, request_id, fingerprint, response, created_at)
  values (
    v_control.version_id, v_input ->> 'actor', v_input ->> 'requestId',
    v_input ->> 'fingerprint', v_input -> 'response',
    pg_catalog.to_timestamp((p_entry ->> 'createdAt')::double precision / 1000.0)
  );
  update wni_ha.control set sequence = v_sequence, state_hash = v_hash,
    updated_at = pg_catalog.clock_timestamp() where singleton;
  if v_control.active then
    perform wni_ha.publish_legacy(
      pg_catalog.jsonb_build_array(v_record), coalesce(v_input -> 'views', '[]'::jsonb),
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'actor', v_input ->> 'actor', 'requestId', v_input ->> 'requestId',
        'fingerprint', v_input ->> 'fingerprint', 'response', v_input -> 'response',
        'createdAt', p_entry -> 'createdAt'
      ))
    );
  end if;
  return pg_catalog.jsonb_build_object(
    'status', 'applied',
    'head', pg_catalog.jsonb_build_object('epoch', v_epoch, 'sequence', v_sequence, 'stateHash', v_hash)
  );
exception
  when unique_violation then
    raise exception 'HA membership or receipt conflict' using errcode = '40001';
end;
$$;

create function public.wni_ha_probe()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update wni_ha.probe set counter = counter + 1, checked_at = pg_catalog.clock_timestamp()
  where singleton;
  return pg_catalog.jsonb_build_object('status', 'ok', 'head', public.wni_ha_head());
end;
$$;

create function public.wni_ha_set_gateway_hash(p_hash text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid HA gateway hash' using errcode = '22023';
  end if;
  update wni_ha.control set gateway_hash = p_hash,
    updated_at = pg_catalog.clock_timestamp() where singleton;
  return pg_catalog.jsonb_build_object('status', 'ok', 'configured', true);
end;
$$;

create function public.wni_ha_gateway_authorized(p_secret text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    pg_catalog.length(p_secret) = 43
    and p_secret ~ '^[A-Za-z0-9_-]{43}$'
    and gateway_hash = pg_catalog.encode(
      pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8')),
      'hex'
    ),
    false
  )
  from wni_ha.control
  where singleton
$$;

create function public.wni_ha_export_legacy()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'rooms', coalesce((
      select pg_catalog.jsonb_agg(r.record order by r.code)
      from wni_private.rooms as r
      where r.expires_at > pg_catalog.clock_timestamp()
        and r.record ->> 'status' in ('lobby', 'playing')
    ), '[]'::jsonb),
    'receipts', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'actor', q.user_id::text, 'requestId', q.request_id,
        'fingerprint', q.fingerprint, 'response', q.response,
        'createdAt', pg_catalog.floor(extract(epoch from q.created_at) * 1000)::bigint
      ) order by q.created_at, q.user_id, q.request_id)
      from wni_private.requests as q
      where q.created_at >= pg_catalog.clock_timestamp() - interval '24 hours'
    ), '[]'::jsonb),
    'cardCopies', public.wni_card_copies(),
    'createdAt', pg_catalog.floor(extract(epoch from pg_catalog.clock_timestamp()) * 1000)::bigint
  )
$$;

create function public.wni_ha_control(p_active boolean, p_expected jsonb default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_control wni_ha.control%rowtype;
  v_head jsonb;
begin
  select * into strict v_control from wni_ha.control where singleton for update;
  v_head := case when v_control.epoch is null then null else pg_catalog.jsonb_build_object(
    'epoch', v_control.epoch, 'sequence', v_control.sequence, 'stateHash', v_control.state_hash
  ) end;
  if v_control.active = coalesce(p_active, false) then
    return pg_catalog.jsonb_build_object(
      'status', 'duplicate', 'active', v_control.active, 'head', v_head
    );
  end if;
  if p_expected is null or v_head is distinct from p_expected then
    raise exception 'HA control compare-and-set failed' using errcode = '40001';
  end if;
  if coalesce(p_active, false) and v_head is null then
    raise exception 'cannot activate HA without a checkpoint' using errcode = '55000';
  end if;
  update wni_ha.control set active = coalesce(p_active, false),
    updated_at = pg_catalog.clock_timestamp() where singleton;
  return pg_catalog.jsonb_build_object(
    'status', 'ok', 'active', coalesce(p_active, false), 'head', v_head
  );
end;
$$;

-- Preserve legacy signatures while hiding their implementations in the
-- non-exposed schema. The wrappers are inert until control.active is true.
alter function public.wni_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb) set schema wni_ha;
alter function wni_ha.wni_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb) rename to legacy_commit_room;

create function public.wni_commit_room(
  p_actor uuid, p_request_id text, p_fingerprint text, p_expected_revision bigint,
  p_record jsonb, p_views jsonb, p_response jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Activation must wait for the entire legacy writer transaction, including
  -- writers that entered just before the fence was enabled.
  perform 1 from wni_ha.control where singleton for share;
  if (select active from wni_ha.control where singleton) then
    return pg_catalog.jsonb_build_object('status', 'ha_fenced');
  end if;
  return wni_ha.legacy_commit_room(
    p_actor, p_request_id, p_fingerprint, p_expected_revision, p_record, p_views, p_response
  );
end;
$$;

alter function public.wni_admin_close_room(uuid, uuid, text, bigint) set schema wni_ha;
alter function wni_ha.wni_admin_close_room(uuid, uuid, text, bigint) rename to legacy_admin_close_room;

create function public.wni_admin_close_room(
  p_actor uuid, p_session_id uuid, p_code text, p_revision bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from wni_ha.control where singleton for share;
  if (select active from wni_ha.control where singleton) then
    return pg_catalog.jsonb_build_object('status', 'ha_fenced');
  end if;
  return wni_ha.legacy_admin_close_room(p_actor, p_session_id, p_code, p_revision);
end;
$$;

-- Defense in depth for any older service code that mutates the legacy room
-- table indirectly (for example stale-room cleanup).
create function wni_ha.reject_legacy_room_write()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1 from wni_ha.control where singleton for share;
  if (select active from wni_ha.control where singleton)
    and not (current_user in ('service_role', 'postgres')
      and coalesce(pg_catalog.current_setting('wni_ha.publication', true), '') = 'on') then
    raise exception 'legacy room writes are fenced by HA' using errcode = '55000';
  end if;
  return null;
end;
$$;
create trigger wni_ha_legacy_room_fence
before insert or update or delete on wni_private.rooms
for each statement execute function wni_ha.reject_legacy_room_write();

revoke all on function wni_ha.legacy_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
revoke all on function wni_ha.legacy_admin_close_room(uuid, uuid, text, bigint)
  from public, anon, authenticated;
revoke all on function wni_ha.reject_legacy_room_write()
  from public, anon, authenticated, service_role;
grant execute on function wni_ha.legacy_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb)
  to service_role;
grant execute on function wni_ha.legacy_admin_close_room(uuid, uuid, text, bigint)
  to service_role;

revoke all on function public.wni_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
revoke all on function public.wni_admin_close_room(uuid, uuid, text, bigint)
  from public, anon, authenticated;
grant execute on function public.wni_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb)
  to service_role;
grant execute on function public.wni_admin_close_room(uuid, uuid, text, bigint)
  to service_role;

revoke all on function public.wni_ha_head() from public, anon, authenticated;
revoke all on function public.wni_ha_install(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.wni_ha_apply(jsonb) from public, anon, authenticated;
revoke all on function public.wni_ha_probe() from public, anon, authenticated;
revoke all on function public.wni_ha_set_gateway_hash(text) from public, anon, authenticated;
revoke all on function public.wni_ha_gateway_authorized(text) from public, anon, authenticated;
revoke all on function public.wni_ha_export_legacy() from public, anon, authenticated;
revoke all on function public.wni_ha_control(boolean, jsonb) from public, anon, authenticated;
grant execute on function public.wni_ha_head() to service_role;
grant execute on function public.wni_ha_install(jsonb, jsonb) to service_role;
grant execute on function public.wni_ha_apply(jsonb) to service_role;
grant execute on function public.wni_ha_probe() to service_role;
grant execute on function public.wni_ha_set_gateway_hash(text) to service_role;
grant execute on function public.wni_ha_gateway_authorized(text) to service_role;
grant execute on function public.wni_ha_export_legacy() to service_role;
grant execute on function public.wni_ha_control(boolean, jsonb) to service_role;
