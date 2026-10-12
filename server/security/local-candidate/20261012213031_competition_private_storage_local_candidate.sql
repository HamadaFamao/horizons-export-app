-- LOCAL candidate only: no automatic migration or real media import.
alter table famo_identity.avatars alter column png drop not null;
alter table famo_identity.avatars add column object_key text unique;
alter table famo_identity.avatars add column sha256 text;
alter table famo_identity.avatars add constraint identity_media_source check(
 (png is not null and object_key is null and sha256 is null) or
 (png is null and object_key is not null and sha256 is not null and object_key=user_id::text||'/'||asset_id::text||'.png' and sha256 ~ '^[0-9a-f]{64}$'));

create table famo_identity.media_heads(
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision uuid not null
);
-- No Auth FK: durable deletion work must survive account deletion.
create table famo_identity.media_commands(
 user_id uuid not null, request_key uuid not null,
 kind text not null check(kind in('upload','delete')),
 expected_revision uuid, revision uuid not null default gen_random_uuid(),
 asset_id uuid unique, input_sha256 text, sha256 text,
 state text not null check(state in('pending','active','obsolete','deleting','deleted','done')),
 created_at timestamptz not null default clock_timestamp(),
 cleanup_after timestamptz not null default clock_timestamp()+interval '10 minutes',
 receipt jsonb,
 primary key(user_id,request_key),
 check((kind='upload' and asset_id is not null and input_sha256 is not null and sha256 is not null and input_sha256 ~ '^[0-9a-f]{64}$' and sha256 ~ '^[0-9a-f]{64}$') or
 (kind='delete' and asset_id is null and input_sha256 is null and sha256 is null))
);
create index media_cleanup_queue on famo_identity.media_commands(state,cleanup_after) where kind='upload';
alter table famo_identity.media_heads enable row level security;
alter table famo_identity.media_heads force row level security;
alter table famo_identity.media_commands enable row level security;
alter table famo_identity.media_commands force row level security;
revoke all on famo_identity.media_heads,famo_identity.media_commands from public,anon,authenticated,service_role,famo_identity_host;
create role famo_identity_gc nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema famo_identity to famo_identity_gc;

create function famo_identity.media_lock() returns uuid language plpgsql security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer();
begin
 perform pg_advisory_xact_lock(hashtextextended(actor::text,1729));
 perform famo_identity.require_viewer();
 return actor;
end $f$;
create function famo_identity.my_avatar() returns jsonb language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer();
begin
 return jsonb_build_object('viewer_id',actor,
 'revision',(select revision from famo_identity.media_heads where user_id=actor),
 'asset_id',(select asset_id from famo_identity.avatars where user_id=actor and object_key is not null));
end $f$;
create function famo_identity.begin_avatar_upload(p_key uuid,p_expected uuid,p_input text,p_sha text) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=famo_identity.media_lock(); cmd famo_identity.media_commands; rev uuid;
begin
 if p_key is null or p_input is null or p_sha is null or p_input !~ '^[0-9a-f]{64}$' or p_sha !~ '^[0-9a-f]{64}$'
 then raise exception 'identity_upload_invalid' using errcode='22023';end if;
 select * into cmd from famo_identity.media_commands where user_id=actor and request_key=p_key for update;
 if found then
  if cmd.kind<>'upload' or cmd.expected_revision is distinct from p_expected or cmd.input_sha256<>p_input or cmd.sha256<>p_sha
  then raise exception 'identity_request_conflict' using errcode='40001';end if;
  if cmd.receipt is not null then return jsonb_build_object('complete',true,'receipt',cmd.receipt);end if;
  if cmd.state<>'pending' or cmd.cleanup_after<=clock_timestamp() then raise exception 'identity_upload_expired' using errcode='40001';end if;
 else
  select revision into rev from famo_identity.media_heads where user_id=actor;
  if rev is distinct from p_expected then raise exception 'identity_revision_conflict' using errcode='40001';end if;
  if (select count(*) from famo_identity.media_commands where user_id=actor and state='pending')>=3 or
     (select count(*) from famo_identity.media_commands where user_id=actor and created_at>clock_timestamp()-interval '1 hour')>=30
  then raise exception 'identity_upload_limit' using errcode='54000';end if;
  insert into famo_identity.media_commands(user_id,request_key,kind,expected_revision,asset_id,input_sha256,sha256,state)
  values(actor,p_key,'upload',p_expected,gen_random_uuid(),p_input,p_sha,'pending') returning * into cmd;
 end if;
 return jsonb_build_object('complete',false,'asset_id',cmd.asset_id,'object_key',actor::text||'/'||cmd.asset_id::text||'.png','sha256',cmd.sha256);
end $f$;
create function famo_identity.finish_avatar_upload(p_key uuid,p_asset uuid) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=famo_identity.media_lock(); cmd famo_identity.media_commands; rev uuid; result jsonb;
begin
 select * into cmd from famo_identity.media_commands where user_id=actor and request_key=p_key for update;
 if not found or p_asset is null or cmd.kind<>'upload' or cmd.asset_id<>p_asset then raise exception 'identity_upload_missing' using errcode='22023';end if;
 if cmd.receipt is not null then return cmd.receipt;end if;
 select revision into rev from famo_identity.media_heads where user_id=actor;
 if cmd.state<>'pending' or cmd.cleanup_after<=clock_timestamp() or rev is distinct from cmd.expected_revision
 then raise exception 'identity_revision_conflict' using errcode='40001';end if;
 update famo_identity.media_commands set state='obsolete',cleanup_after=clock_timestamp()
 where user_id=actor and state='active';
 insert into famo_identity.avatars(user_id,asset_id,png,object_key,sha256)
 values(actor,cmd.asset_id,null,actor::text||'/'||cmd.asset_id::text||'.png',cmd.sha256)
 on conflict(user_id) do update set asset_id=excluded.asset_id,png=null,object_key=excluded.object_key,sha256=excluded.sha256;
 insert into famo_identity.media_heads values(actor,cmd.revision) on conflict(user_id) do update set revision=excluded.revision;
 result:=jsonb_build_object('viewer_id',actor,'revision',cmd.revision,'asset_id',cmd.asset_id,'operation','upload');
 update famo_identity.media_commands set state='active',receipt=result where user_id=actor and request_key=p_key;
 return result;
end $f$;
create function famo_identity.delete_avatar(p_key uuid,p_expected uuid) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=famo_identity.media_lock(); cmd famo_identity.media_commands; rev uuid; result jsonb;
begin
 if p_key is null then raise exception 'identity_delete_invalid' using errcode='22023';end if;
 select * into cmd from famo_identity.media_commands where user_id=actor and request_key=p_key for update;
 if found then
  if cmd.kind<>'delete' or cmd.expected_revision is distinct from p_expected then raise exception 'identity_request_conflict' using errcode='40001';end if;
  return cmd.receipt;
 end if;
 select revision into rev from famo_identity.media_heads where user_id=actor;
 if rev is distinct from p_expected then raise exception 'identity_revision_conflict' using errcode='40001';end if;
 if (select count(*) from famo_identity.media_commands where user_id=actor and created_at>clock_timestamp()-interval '1 hour')>=30
 then raise exception 'identity_upload_limit' using errcode='54000';end if;
 insert into famo_identity.media_commands(user_id,request_key,kind,expected_revision,state) values(actor,p_key,'delete',p_expected,'done') returning * into cmd;
 update famo_identity.media_commands set state='obsolete',cleanup_after=clock_timestamp() where user_id=actor and state='active';
 delete from famo_identity.avatars where user_id=actor;
 insert into famo_identity.media_heads values(actor,cmd.revision) on conflict(user_id) do update set revision=excluded.revision;
 result:=jsonb_build_object('viewer_id',actor,'revision',cmd.revision,'asset_id',null,'operation','delete');
 update famo_identity.media_commands set receipt=result where user_id=actor and request_key=p_key;
 return result;
end $f$;
create function famo_identity.read_avatar_object(p_series uuid,p_cycle uuid,p_mode text,p_target uuid,p_asset uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer(); result jsonb;
begin
 select jsonb_build_object('object_key',a.object_key,'sha256',a.sha256) into result
 from famo_identity.board_users(p_series,p_cycle,p_mode) u join famo_identity.avatars a on a.user_id=u.user_id
 join public.profiles p on p.id=u.user_id where p.id=p_target and a.asset_id=p_asset and a.object_key is not null
 and famo_identity.can_disclose(p.id) and (p.id=actor or p.settings->'blurPhotosForNonMatches'='false'::jsonb);
 return result;
end $f$;
-- Claim makes an abandoned upload unpublishable before deleting bytes. Retried leases are safe.
create function famo_identity.claim_media_cleanup() returns jsonb
language plpgsql security definer set search_path='' as $f$
declare cmd famo_identity.media_commands; result jsonb:='[]';
begin
 for cmd in select c.* from famo_identity.media_commands c
 where c.kind='upload' and
 ((c.state in('pending','obsolete','deleting','deleted') and c.cleanup_after<=clock_timestamp()) or
  (c.state in('pending','active','obsolete') and not exists(select 1 from public.profiles p join auth.users a on a.id=p.id where p.id=c.user_id and a.deleted_at is null)))
 order by case when c.state='deleted' then 1 else 0 end,c.cleanup_after,c.created_at limit 50 for update of c skip locked
 loop
  delete from famo_identity.avatars where user_id=cmd.user_id and asset_id=cmd.asset_id;
  update famo_identity.media_commands set state='deleting',cleanup_after=clock_timestamp()+interval '1 minute'
  where user_id=cmd.user_id and request_key=cmd.request_key;
  result:=result||jsonb_build_array(jsonb_build_object('object_key',cmd.user_id::text||'/'||cmd.asset_id::text||'.png','asset_id',cmd.asset_id));
 end loop;
 return result;
end $f$;
create function famo_identity.finish_media_cleanup(p_asset uuid) returns void
language sql security definer set search_path='' as $f$
 update famo_identity.media_commands set state='deleted',cleanup_after=clock_timestamp()+interval '1 minute' where asset_id=p_asset and state='deleting'
$f$;
revoke all on function famo_identity.media_lock(),famo_identity.my_avatar(),famo_identity.begin_avatar_upload(uuid,uuid,text,text),
 famo_identity.finish_avatar_upload(uuid,uuid),famo_identity.delete_avatar(uuid,uuid),
 famo_identity.read_avatar_object(uuid,uuid,text,uuid,uuid),famo_identity.claim_media_cleanup(),famo_identity.finish_media_cleanup(uuid)
 from public,anon,authenticated,service_role,famo_identity_host,famo_identity_gc;
grant execute on function famo_identity.my_avatar(),famo_identity.begin_avatar_upload(uuid,uuid,text,text),
 famo_identity.finish_avatar_upload(uuid,uuid),famo_identity.delete_avatar(uuid,uuid),
 famo_identity.read_avatar_object(uuid,uuid,text,uuid,uuid) to famo_identity_host;
grant execute on function famo_identity.claim_media_cleanup(),famo_identity.finish_media_cleanup(uuid) to famo_identity_gc;
