-- Keep the private identity table and every existing username/user_id pair,
-- but remove the discontinued security-question recovery surface.

revoke execute on function public.wni_accounts_get_recovery(text)
  from public, anon, authenticated, service_role;
revoke execute on function public.wni_accounts_save_recovery(text, uuid, text, text, integer)
  from public, anon, authenticated, service_role;
revoke execute on function public.wni_accounts_claim_recovery(uuid, bigint)
  from public, anon, authenticated, service_role;

drop function public.wni_accounts_get_recovery(text);
drop function public.wni_accounts_save_recovery(text, uuid, text, text, integer);
drop function public.wni_accounts_claim_recovery(uuid, bigint);

alter table wni_private.account_recovery
  drop column answer_salt,
  drop column answer_hash,
  drop column iterations,
  drop column generation;

comment on table wni_private.account_recovery is
  'Private username-to-auth-user profile retained under its compatibility table name; recovery questions are discontinued.';

create function public.wni_accounts_get_profile(p_username text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'username', profile.username,
    'userId', profile.user_id
  )
  from wni_private.account_recovery as profile
  where profile.username = p_username
$$;

create function public.wni_accounts_save_profile(
  p_username text,
  p_user_id uuid
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_inserted boolean;
begin
  insert into wni_private.account_recovery (username, user_id)
  values (p_username, p_user_id)
  on conflict do nothing
  returning true into v_inserted;

  return coalesce(v_inserted, false);
end;
$$;

revoke execute on function public.wni_accounts_get_profile(text)
  from public, anon, authenticated;
revoke execute on function public.wni_accounts_save_profile(text, uuid)
  from public, anon, authenticated;

grant execute on function public.wni_accounts_get_profile(text)
  to service_role;
grant execute on function public.wni_accounts_save_profile(text, uuid)
  to service_role;
