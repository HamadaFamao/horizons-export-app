set local lock_timeout='3s';set local statement_timeout='15s';
do $guard$ begin
 if (select md5(pg_get_functiondef('famo_identity.read_identities(uuid,uuid,text)'::regprocedure)))<>'487d105e71a552905de2b2aaf9eadfb3' then raise exception 'identity_projection_rollback_drift';end if;
end $guard$;
create or replace function famo_identity.read_identities(p_series uuid,p_cycle uuid,p_mode text) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer(); result jsonb;
begin
 select coalesce(jsonb_agg(jsonb_build_object('user_id',p.id,'visible',true,'display_name',p.name,
 'avatar_url',case when a.source->>'asset_id' is not null then
 '/competition-identity-media/'||p_cycle::text||'/'||p_mode||'/'||p.id::text||'/'||(a.source->>'asset_id')||'.png' else null end) order by p.id),'[]'::jsonb)
 into result from famo_identity.board_users(p_series,p_cycle,p_mode) u join public.profiles p on p.id=u.user_id
 left join lateral (select famo_identity.profile_avatar_source(p.id) source) a on true
 where famo_identity.can_disclose(p.id) and nullif(btrim(p.name),'') is not null and length(p.name)<=160;
 return jsonb_build_object('available',true,'viewer_id',actor,'identities',result);
end $f$;