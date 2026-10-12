-- LOCAL ONLY, after accepted identity/storage/quality candidates.
create function famo_identity.read_my_avatar_object(p_asset uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer();
begin
 return (select jsonb_build_object('object_key',a.object_key,'sha256',a.sha256)
 from famo_identity.avatars a where a.user_id=actor and a.asset_id=p_asset
 and famo_identity.has_current_private_avatar(actor));
end $f$;
revoke all on function famo_identity.read_my_avatar_object(uuid) from public,anon,authenticated,service_role,famo_identity_gc;
grant execute on function famo_identity.read_my_avatar_object(uuid) to famo_identity_host;
