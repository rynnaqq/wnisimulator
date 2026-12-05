-- Private username recovery and abuse-prevention storage.
-- Recovery answers are combined and derived by the server; only the derived
-- hash and its per-account salt are stored here.

create table wni_private.account_recovery (
  username text primary key
    constraint account_recovery_username_format
      check (username ~ '^[a-z0-9_]{3,24}$'),
  user_id uuid not null unique
    references auth.users(id) on delete cascade,
  answer_salt text not null
    constraint account_recovery_salt_format
      check (answer_salt ~ '^[0-9a-f]{32}$'),
  answer_hash text not null
    constraint account_recovery_hash_format
      check (answer_hash ~ '^[0-9a-f]{64}$'),
  iterations integer not null
    constraint account_recovery_iterations_range
      check (iterations between 600000 and 2000000),
  generation bigint not null default 0
    constraint account_recovery_generation_nonnegative
      check (generation >= 0),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp()
);

create table wni_private.account_rate_limits (
  bucket text primary key
    constraint account_rate_limits_bucket_length
      check (pg_catalog.length(bucket) between 1 and 160),
  window_started_at timestamptz not null,
  request_count integer not null
    constraint account_rate_limits_count_positive
      check (request_count > 0)
);

create index account_rate_limits_started_at_idx
  on wni_private.account_rate_limits (window_started_at);

alter table wni_private.account_recovery enable row level security;
alter table wni_private.account_recovery force row level security;
alter table wni_private.account_rate_limits enable row level security;
alter table wni_private.account_rate_limits force row level security;

revoke all on wni_private.account_recovery from public, anon, authenticated;
revoke all on wni_private.account_rate_limits from public, anon, authenticated;

grant select, insert, update, delete
  on wni_private.account_recovery
  to service_role;
grant select, insert, update, delete
  on wni_private.account_rate_limits
  to service_role;

create or replace function public.wni_accounts_get_recovery(p_username text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'username', recovery.username,
    'userId', recovery.user_id,
    'salt', recovery.answer_salt,
    'hash', recovery.answer_hash,
    'iterations', recovery.iterations,
    'generation', recovery.generation
  )
  from wni_private.account_recovery as recovery
  where recovery.username = p_username
$$;

create or replace function public.wni_accounts_save_recovery(
  p_username text,
  p_user_id uuid,
  p_salt text,
  p_hash text,
  p_iterations integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_inserted boolean;
begin
  insert into wni_private.account_recovery (
    username,
    user_id,
    answer_salt,
    answer_hash,
    iterations
  ) values (
    p_username,
    p_user_id,
    p_salt,
    p_hash,
    p_iterations
  )
  on conflict do nothing
  returning true into v_inserted;

  return coalesce(v_inserted, false);
end;
$$;

create or replace function public.wni_accounts_claim_recovery(
  p_user_id uuid,
  p_expected_generation bigint
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_claimed boolean;
begin
  update wni_private.account_recovery
  set generation = generation + 1,
      updated_at = pg_catalog.clock_timestamp()
  where user_id = p_user_id
    and generation = p_expected_generation
  returning true into v_claimed;

  return coalesce(v_claimed, false);
end;
$$;

create or replace function public.wni_accounts_rate_limit(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_window interval;
  v_window_started_at timestamptz;
  v_request_count integer;
  v_allowed boolean;
  v_retry_after integer;
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'p_limit must be between 1 and 1000'
      using errcode = '22023';
  end if;

  if p_window_seconds is null or p_window_seconds not between 60 and 86400 then
    raise exception 'p_window_seconds must be between 60 and 86400'
      using errcode = '22023';
  end if;

  v_window := p_window_seconds * interval '1 second';

  insert into wni_private.account_rate_limits as limits (
    bucket,
    window_started_at,
    request_count
  ) values (
    p_bucket,
    v_now,
    1
  )
  on conflict (bucket) do update
  set window_started_at = case
        when limits.window_started_at + v_window <= v_now then v_now
        else limits.window_started_at
      end,
      request_count = case
        when limits.window_started_at + v_window <= v_now then 1
        else limits.request_count + 1
      end
  returning window_started_at, request_count
    into v_window_started_at, v_request_count;

  v_allowed := v_request_count <= p_limit;
  v_retry_after := case
    when v_allowed then 0
    else greatest(
      1,
      pg_catalog.ceil(
        pg_catalog.date_part('epoch', (
          v_window_started_at + v_window - v_now
        ))
      )::integer
    )
  end;

  return pg_catalog.jsonb_build_object(
    'allowed', v_allowed,
    'retryAfterSeconds', v_retry_after
  );
end;
$$;

-- Hosted service_role does not have SELECT on auth.sessions. SECURITY DEFINER
-- is therefore limited to this exact boolean lookup, and EXECUTE is granted
-- only to service_role below.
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
      inner join wni_private.account_recovery as recovery
        on recovery.user_id = sessions.user_id
      where sessions.user_id = p_user_id
        and sessions.id = p_session_id
    )
$$;

comment on function public.wni_accounts_session_active(uuid, uuid) is
  'SECURITY DEFINER is required because hosted service_role lacks SELECT on auth.sessions; restricted to service_role and returns only an exact-match boolean.';

revoke execute on function public.wni_accounts_get_recovery(text)
  from public, anon, authenticated;
revoke execute on function public.wni_accounts_save_recovery(text, uuid, text, text, integer)
  from public, anon, authenticated;
revoke execute on function public.wni_accounts_claim_recovery(uuid, bigint)
  from public, anon, authenticated;
revoke execute on function public.wni_accounts_rate_limit(text, integer, integer)
  from public, anon, authenticated;
revoke execute on function public.wni_accounts_session_active(uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.wni_accounts_get_recovery(text)
  to service_role;
grant execute on function public.wni_accounts_save_recovery(text, uuid, text, text, integer)
  to service_role;
grant execute on function public.wni_accounts_claim_recovery(uuid, bigint)
  to service_role;
grant execute on function public.wni_accounts_rate_limit(text, integer, integer)
  to service_role;
grant execute on function public.wni_accounts_session_active(uuid, uuid)
  to service_role;
