-- Admin global broadcast announcements with Realtime delivery and strict server-side authorization.

create table public.wni_broadcasts (
  id bigint generated always as identity primary key,
  title text not null
    constraint wni_broadcasts_title_length check (pg_catalog.length(pg_catalog.btrim(title)) between 1 and 90)
    constraint wni_broadcasts_title_clean check (title !~ '[[:cntrl:]]'),
  message text not null
    constraint wni_broadcasts_message_length check (pg_catalog.length(pg_catalog.btrim(message)) between 1 and 600)
    constraint wni_broadcasts_message_clean check (pg_catalog.translate(message, E'\n\r\t', '') !~ '[[:cntrl:]]'),
  tone text not null default 'info'
    constraint wni_broadcasts_tone check (tone in ('info', 'highlight', 'warning')),
  sender_name text not null
    constraint wni_broadcasts_sender_length check (pg_catalog.length(pg_catalog.btrim(sender_name)) between 1 and 40),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  expires_at timestamptz not null,
  cancelled_at timestamptz,
  constraint wni_broadcasts_expiry_after_create check (expires_at > created_at)
);

create index wni_broadcasts_active_idx
  on public.wni_broadcasts (created_at desc, id desc);

alter table public.wni_broadcasts enable row level security;
alter table public.wni_broadcasts force row level security;

revoke all on public.wni_broadcasts from public, anon, authenticated, service_role;
grant select on public.wni_broadcasts to anon, authenticated, service_role;
grant insert, update, delete on public.wni_broadcasts to service_role;
grant usage, select on sequence public.wni_broadcasts_id_seq to service_role;

create policy wni_broadcasts_public_read
  on public.wni_broadcasts
  for select
  to anon, authenticated
  using (true);

-- Extend admin audit log to record broadcast sends and cancellations.
alter table wni_private.admin_audit_log
  drop constraint if exists admin_audit_action;

alter table wni_private.admin_audit_log
  add constraint admin_audit_action
  check (action in ('set_suspended', 'close_room', 'save_card', 'reset_card', 'set_badge_visibility', 'send_broadcast', 'cancel_broadcast'));

create or replace function public.wni_admin_send_broadcast(
  p_actor uuid,
  p_session_id uuid,
  p_title text,
  p_message text,
  p_tone text default 'info',
  p_duration_minutes integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_access record;
  v_title text := pg_catalog.btrim(coalesce(p_title, ''));
  v_message text := pg_catalog.btrim(coalesce(p_message, ''));
  v_tone text := coalesce(p_tone, 'info');
  v_duration integer := coalesce(p_duration_minutes, 30);
  v_sender text;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_row public.wni_broadcasts%rowtype;
begin
  select * into v_access
  from wni_private.admin_access_row(p_actor, p_session_id);
  if not found then
    return pg_catalog.jsonb_build_object('status', 'invalid_session');
  end if;
  if not v_access.is_admin or v_access.suspended then
    return pg_catalog.jsonb_build_object('status', 'forbidden');
  end if;

  if pg_catalog.length(v_title) not between 1 and 90
    or v_title ~ '[[:cntrl:]]'
    or pg_catalog.length(v_message) not between 1 and 600
    or pg_catalog.translate(v_message, E'\n\r\t', '') ~ '[[:cntrl:]]'
    or v_tone not in ('info', 'highlight', 'warning')
    or v_duration not between 1 and 1440 then
    return pg_catalog.jsonb_build_object('status', 'validation');
  end if;

  select case
    when pg_catalog.jsonb_typeof(users.raw_user_meta_data -> 'display_username') = 'string'
      and pg_catalog.lower(users.raw_user_meta_data ->> 'display_username') = recovery.username
    then users.raw_user_meta_data ->> 'display_username'
    else recovery.username
  end
    into v_sender
  from wni_private.account_recovery as recovery
  inner join auth.users as users on users.id = recovery.user_id
  where recovery.user_id = p_actor;

  v_sender := coalesce(nullif(pg_catalog.btrim(v_sender), ''), 'Admin');

  insert into public.wni_broadcasts (
    title, message, tone, sender_name, created_at, expires_at
  ) values (
    v_title, v_message, v_tone, v_sender, v_now, v_now + pg_catalog.make_interval(mins => v_duration)
  )
  returning * into v_row;

  insert into wni_private.admin_audit_log (actor_id, action, target)
  values (p_actor, 'send_broadcast', 'broadcast:' || v_row.id::text);

  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'broadcast', pg_catalog.jsonb_build_object(
      'id', v_row.id,
      'title', v_row.title,
      'message', v_row.message,
      'tone', v_row.tone,
      'senderName', v_row.sender_name,
      'createdAt', pg_catalog.floor(extract(epoch from v_row.created_at) * 1000)::bigint,
      'expiresAt', pg_catalog.floor(extract(epoch from v_row.expires_at) * 1000)::bigint,
      'cancelledAt', null
    )
  );
end;
$$;

create or replace function public.wni_admin_cancel_broadcast(
  p_actor uuid,
  p_session_id uuid,
  p_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_access record;
  v_row public.wni_broadcasts%rowtype;
begin
  select * into v_access
  from wni_private.admin_access_row(p_actor, p_session_id);
  if not found then
    return pg_catalog.jsonb_build_object('status', 'invalid_session');
  end if;
  if not v_access.is_admin or v_access.suspended then
    return pg_catalog.jsonb_build_object('status', 'forbidden');
  end if;

  if p_id is null or p_id < 1 then
    return pg_catalog.jsonb_build_object('status', 'validation');
  end if;

  update public.wni_broadcasts
  set cancelled_at = pg_catalog.clock_timestamp()
  where id = p_id
    and cancelled_at is null
  returning * into v_row;

  if not found then
    return pg_catalog.jsonb_build_object('status', 'conflict');
  end if;

  insert into wni_private.admin_audit_log (actor_id, action, target)
  values (p_actor, 'cancel_broadcast', 'broadcast:' || v_row.id::text);

  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'broadcast', pg_catalog.jsonb_build_object(
      'id', v_row.id,
      'title', v_row.title,
      'message', v_row.message,
      'tone', v_row.tone,
      'senderName', v_row.sender_name,
      'createdAt', pg_catalog.floor(extract(epoch from v_row.created_at) * 1000)::bigint,
      'expiresAt', pg_catalog.floor(extract(epoch from v_row.expires_at) * 1000)::bigint,
      'cancelledAt', pg_catalog.floor(extract(epoch from v_row.cancelled_at) * 1000)::bigint
    )
  );
end;
$$;

create or replace function public.wni_admin_list_broadcasts(
  p_actor uuid,
  p_session_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_access record;
  v_items jsonb;
begin
  select * into v_access
  from wni_private.admin_access_row(p_actor, p_session_id);
  if not found then
    return pg_catalog.jsonb_build_object('status', 'invalid_session');
  end if;
  if not v_access.is_admin or v_access.suspended then
    return pg_catalog.jsonb_build_object('status', 'forbidden');
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(rows.item order by rows.created_at desc, rows.id desc),
    '[]'::jsonb
  )
    into v_items
  from (
    select
      b.id,
      b.created_at,
      pg_catalog.jsonb_build_object(
        'id', b.id,
        'title', b.title,
        'message', b.message,
        'tone', b.tone,
        'senderName', b.sender_name,
        'createdAt', pg_catalog.floor(extract(epoch from b.created_at) * 1000)::bigint,
        'expiresAt', pg_catalog.floor(extract(epoch from b.expires_at) * 1000)::bigint,
        'cancelledAt', case when b.cancelled_at is null then null else pg_catalog.floor(extract(epoch from b.cancelled_at) * 1000)::bigint end
      ) as item
    from public.wni_broadcasts as b
    order by b.created_at desc, b.id desc
    limit 20
  ) as rows;

  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'broadcasts', v_items
  );
end;
$$;

revoke execute on function public.wni_admin_send_broadcast(uuid, uuid, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.wni_admin_send_broadcast(uuid, uuid, text, text, text, integer)
  to service_role;

revoke execute on function public.wni_admin_cancel_broadcast(uuid, uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.wni_admin_cancel_broadcast(uuid, uuid, bigint)
  to service_role;

revoke execute on function public.wni_admin_list_broadcasts(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.wni_admin_list_broadcasts(uuid, uuid)
  to service_role;

do $$
begin
  if exists (
    select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'wni_broadcasts'
  ) then
    alter publication supabase_realtime add table public.wni_broadcasts;
  end if;
end;
$$;
