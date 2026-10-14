set local lock_timeout='3s';set local statement_timeout='15s';
do $preflight$
declare item record;
begin
 for item in select * from (values
 ('famo_identity.can_disclose(uuid)','c316cfd7385ab570db3304be09973ef2','{postgres=X/postgres}'),
 ('famo_identity.read_avatar_object(uuid,uuid,text,uuid,uuid)','c8f30f883dbd4d7078d683867066c12b','{postgres=X/postgres,famo_identity_host=X/postgres}'),
 ('famo_identity.read_identities(uuid,uuid,text)','214f5e8cef567b39580dd86f2cbcb91b','{postgres=X/postgres,famo_identity_host=X/postgres}')
 ) v(signature,body_hash,acl) loop
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure(item.signature)
 and pg_get_userbyid(p.proowner)='postgres' and p.proacl::text=item.acl
 and md5(pg_get_functiondef(p.oid))=item.body_hash) then raise exception 'shared_profile_preflight_drift: %',item.signature;end if;
 end loop;
end $preflight$;
-- Accepted Product: Competition reuses the current profile identity; no separate opt-in/photo.
-- No participant/settings/photo backfill, buckets, credentials, roles or public-schema grants.
create or replace function famo_identity.can_disclose(p_target uuid) returns boolean
language sql stable security definer set search_path='' as $f$
 select famo_identity.account_ok(auth.uid()) and famo_identity.account_ok(p_target)
 and famo_private.connections_allowed(auth.uid(),p_target)
 and famo_private.quality_can_read_profile(p_target)
 and exists(select 1 from public.profiles p where p.id=p_target
 and (p.id=auth.uid() or coalesce(p.settings->>'profileVisibility','public')='public'))
$f$;
create function famo_identity.profile_photo_visible(p_target uuid) returns boolean
language sql stable security definer set search_path='' as $f$
 select famo_identity.can_disclose(p_target) and exists(select 1 from public.profiles p where p.id=p_target
 and (p.id=auth.uid() or (coalesce(p.settings->'blurPhotosForNonMatches','false'::jsonb)='false'::jsonb
 and coalesce(p.settings->>'photoVisibility','public')='public')))
$f$;
create function famo_identity.profile_avatar_source(p_target uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare ref text; result jsonb;
begin
 if not famo_identity.profile_photo_visible(p_target) then return null;end if;
 select nullif(btrim(p.avatar_url),'') into ref from public.profiles p where p.id=p_target;
 if length(ref)<=2048 and ref ~ '^https://wymywyrdahtahkfxxkkt[.]supabase[.]co/storage/v1/object/public/profile-photos/[a-zA-Z0-9_/.~-]+[.](png|jpg|jpeg|webp)([?](t|v|cacheBuster)=[0-9]+)?$'
 and ref !~ '/[.]{1,2}(/|[?]|$)' and exists(select 1 from storage.buckets where id='profile-photos' and public)
 then return jsonb_build_object('kind','profile','asset_id',md5('profile:'||ref)::uuid,'reference',ref);end if;
 -- Existing canonical private image still works when the profile has no legacy avatar.
 if ref is null and famo_identity.has_current_private_avatar(p_target) then
 select jsonb_build_object('kind','private','asset_id',a.asset_id,'object_key',a.object_key,'sha256',a.sha256)
 into result from famo_identity.avatars a where a.user_id=p_target;end if;
 return result;
end $f$;
revoke all on function famo_identity.profile_photo_visible(uuid),famo_identity.profile_avatar_source(uuid)
 from public,anon,authenticated,service_role,famo_identity_host,famo_identity_gc,famo_media_worker;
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
create or replace function famo_identity.read_avatar_object(p_series uuid,p_cycle uuid,p_mode text,p_target uuid,p_asset uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer(); result jsonb;
begin
 if not exists(select 1 from famo_identity.board_users(p_series,p_cycle,p_mode) where user_id=p_target)
 then return null;end if;
 result:=famo_identity.profile_avatar_source(p_target);
 if (result->>'asset_id')::uuid is distinct from p_asset then return null;end if;
 return result;
end $f$;
-- Existing function owners/ACL, member and worker seals are retained; no new RPC operation.
