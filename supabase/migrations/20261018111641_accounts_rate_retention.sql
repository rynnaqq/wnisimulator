-- Bound opportunistic rate-limit retention without adding a scheduled job.
-- Each call removes a small, deterministic batch and skips rows another call
-- has already locked, keeping concurrent request lock chains short.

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

  with expired as (
    select bucket
    from wni_private.account_rate_limits
    where window_started_at < v_now - interval '24 hours'
    order by window_started_at, bucket
    limit 100
    for update skip locked
  )
  delete from wni_private.account_rate_limits as limits
  using expired
  where limits.bucket = expired.bucket;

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

revoke execute on function public.wni_accounts_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.wni_accounts_rate_limit(text, integer, integer)
  to service_role;
