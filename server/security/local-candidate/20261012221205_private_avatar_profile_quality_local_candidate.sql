-- LOCAL ONLY. Apply through install-private-quality.mjs after predecessor verification.
-- A private image counts only after trusted Storage upload AND durable reference acceptance.
create function famo_identity.has_current_private_avatar(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $f$
 select exists(
  select 1 from famo_identity.avatars a
  join famo_identity.media_heads h on h.user_id=a.user_id
  join famo_identity.media_commands c on c.user_id=a.user_id and c.asset_id=a.asset_id
  join auth.users u on u.id=a.user_id
  where a.user_id=p_user and u.deleted_at is null and a.png is null
   and a.object_key=a.user_id::text||'/'||a.asset_id::text||'.png'
   and a.sha256=c.sha256 and c.kind='upload' and c.state='active'
   and c.revision=h.revision
   and c.receipt=jsonb_build_object('viewer_id',a.user_id,'revision',c.revision,'asset_id',a.asset_id,'operation','upload')
 );
$f$;
revoke all on function famo_identity.has_current_private_avatar(uuid)
 from public,anon,authenticated,service_role,famo_identity_host,famo_identity_gc;

-- Keep name requirement, legacy image behavior, ACL and all callers unchanged.
create or replace function famo_private.quality_complete(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles p where p.id=p_user
    and nullif(btrim(p.name),'') is not null
    and (nullif(btrim(p.avatar_url),'') is not null or famo_identity.has_current_private_avatar(p.id)));
$$;
-- Session-scoped status only; no Storage key, URL or receipt data added.
create or replace function famo_identity.my_avatar() returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer();
begin
 return jsonb_build_object('viewer_id',actor,
 'revision',(select revision from famo_identity.media_heads where user_id=actor),
 'asset_id',(select asset_id from famo_identity.avatars where user_id=actor and object_key is not null),
 'profile_complete',famo_private.quality_complete(actor));
end $f$;
