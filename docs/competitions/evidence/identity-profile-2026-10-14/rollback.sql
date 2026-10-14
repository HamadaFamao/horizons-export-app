-- Restore only the three changed function bodies. New private helpers remain unexposed.
create or replace function famo_identity.can_disclose(p_target uuid) returns boolean
language sql stable security definer set search_path='' as $f$
 select famo_identity.account_ok(auth.uid()) and famo_identity.account_ok(p_target)
 and famo_private.connections_allowed(auth.uid(),p_target)
 and famo_private.quality_can_read_profile(p_target)
 and exists(select 1 from public.profiles p where p.id=p_target and
 (p.id=auth.uid() or (
 p.settings->>'profileVisibility'='public'
 and exists(select 1 from famo_identity.visibility v where v.user_id=p.id and v.display='full'
 and famo_identity.audience_ok(p.id,auth.uid(),v.audience)))))
$f$;
create or replace function famo_identity.read_identities(p_series uuid,p_cycle uuid,p_mode text) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer(); result jsonb;
begin
 select coalesce(jsonb_agg(jsonb_build_object('user_id',p.id,'visible',true,'display_name',p.name,
 'avatar_url',case when a.asset_id is not null and
 (p.id=actor or p.settings->'blurPhotosForNonMatches'='false'::jsonb)
 then '/competition-identity-media/'||p_cycle::text||'/'||p_mode||'/'||p.id::text||'/'||a.asset_id::text||'.png' else null end) order by p.id),'[]'::jsonb)
 into result from famo_identity.board_users(p_series,p_cycle,p_mode) u join public.profiles p on p.id=u.user_id
 left join famo_identity.avatars a on a.user_id=p.id
 where famo_identity.can_disclose(p.id) and nullif(btrim(p.name),'') is not null and length(p.name)<=160;
 return jsonb_build_object('available',true,'viewer_id',actor,'identities',result);
end $f$;
create or replace function famo_identity.read_avatar_object(p_series uuid,p_cycle uuid,p_mode text,p_target uuid,p_asset uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer(); result jsonb;
begin
 select jsonb_build_object('object_key',a.object_key,'sha256',a.sha256) into result
 from famo_identity.board_users(p_series,p_cycle,p_mode) u join famo_identity.avatars a on a.user_id=u.user_id
 join public.profiles p on p.id=u.user_id where p.id=p_target and a.asset_id=p_asset and a.object_key is not null
 and famo_identity.can_disclose(p.id) and (p.id=actor or p.settings->'blurPhotosForNonMatches'='false'::jsonb);
 return result;
end $f$;
