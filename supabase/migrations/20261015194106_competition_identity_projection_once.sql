set local lock_timeout='3s';
set local statement_timeout='15s';
do $preflight$ begin
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('famo_identity.read_identities(uuid,uuid,text)')
 and md5(pg_get_functiondef(p.oid))='41b6bb1a9a858c2dd421cf305d5b3b41'
 and pg_get_userbyid(p.proowner)='postgres'
 and p.proacl::text='{postgres=X/postgres,famo_identity_host=X/postgres}'
 and p.prosecdef and p.provolatile='s' and p.proconfig=array['search_path=""'])
 then raise exception 'identity_projection_predecessor_drift';end if;
end $preflight$;
-- One evaluation per visible competitor inside EACH fresh SQL statement.
-- This is not a cross-request cache. Viewer, board, disclosure and photo checks remain.
create or replace function famo_identity.read_identities(p_series uuid,p_cycle uuid,p_mode text) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer(); result jsonb;
begin
 with visible as materialized (
  select p.id,p.name,famo_identity.profile_avatar_source(p.id) source
  from famo_identity.board_users(p_series,p_cycle,p_mode) u join public.profiles p on p.id=u.user_id
  where famo_identity.can_disclose(p.id) and nullif(btrim(p.name),'') is not null and length(p.name)<=160
 )
 select coalesce(jsonb_agg(jsonb_build_object('user_id',p.id,'visible',true,'display_name',p.name,
 'avatar_url',case when p.source->>'asset_id' is not null then
 '/competition-identity-media/'||p_cycle::text||'/'||p_mode||'/'||p.id::text||'/'||(p.source->>'asset_id')||'.png' else null end) order by p.id),'[]'::jsonb)
 into result from visible p;
 return jsonb_build_object('available',true,'viewer_id',actor,'identities',result);
end $f$;
do $postflight$ begin
 if not exists(select 1 from pg_proc p where p.oid='famo_identity.read_identities(uuid,uuid,text)'::regprocedure
 and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text='{postgres=X/postgres,famo_identity_host=X/postgres}'
 and p.prosecdef and p.provolatile='s' and p.proconfig=array['search_path=""'])
 then raise exception 'identity_projection_authority_changed';end if;
end $postflight$;
