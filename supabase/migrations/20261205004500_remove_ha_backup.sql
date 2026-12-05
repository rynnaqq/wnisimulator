-- Remove the Firebase/HA failover fence, helper RPCs, and wni_ha schema,
-- restoring direct Supabase primary writes on public.wni_commit_room and
-- public.wni_admin_close_room.

drop trigger if exists wni_ha_legacy_room_fence on wni_private.rooms;

drop function if exists public.wni_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb);
alter function wni_ha.legacy_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb) set schema public;
alter function public.legacy_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb) rename to wni_commit_room;

drop function if exists public.wni_admin_close_room(uuid, uuid, text, bigint);
alter function wni_ha.legacy_admin_close_room(uuid, uuid, text, bigint) set schema public;
alter function public.legacy_admin_close_room(uuid, uuid, text, bigint) rename to wni_admin_close_room;

revoke all on function public.wni_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.wni_commit_room(uuid, text, text, bigint, jsonb, jsonb, jsonb)
  to service_role;

revoke all on function public.wni_admin_close_room(uuid, uuid, text, bigint)
  from public, anon, authenticated;
grant execute on function public.wni_admin_close_room(uuid, uuid, text, bigint)
  to service_role;

drop function if exists public.wni_ha_head();
drop function if exists public.wni_ha_install(jsonb, jsonb);
drop function if exists public.wni_ha_apply(jsonb);
drop function if exists public.wni_ha_probe();
drop function if exists public.wni_ha_set_gateway_hash(text);
drop function if exists public.wni_ha_gateway_authorized(text);
drop function if exists public.wni_ha_export_legacy();
drop function if exists public.wni_ha_control(boolean, jsonb);

drop schema if exists wni_ha cascade;
