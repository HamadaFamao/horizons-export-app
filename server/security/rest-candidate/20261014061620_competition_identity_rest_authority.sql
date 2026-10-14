-- Supported Data API candidate. No pg_net ACL changes; no SQL LOGIN worker.
-- PUBLIC usage on public is replaced with equivalent access for all existing roles.
do $boundary$
declare r record;
begin
 if to_regnamespace('famo_identity_api') is not null or to_regnamespace('famo_identity_server') is not null
 or exists(select 1 from pg_roles where rolname in('famo_media_worker','famo_identity_login','famo_media_cleanup_login'))
 then raise exception 'identity_rest_predecessor_conflict';end if;
 if exists(select 1 from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
 where n.nspname not like 'pg_%' and n.nspname not in('information_schema','public','net') and a.grantee=0 and a.privilege_type='USAGE')
 then raise exception 'identity_rest_unexpected_public_schema';end if;
 if exists(select 1 from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
 where n.nspname='public' and a.grantee=0 and a.privilege_type='USAGE') then
  for r in select rolname from pg_roles loop execute format('grant usage on schema public to %I',r.rolname);end loop;
  revoke usage on schema public from public;
  if exists(select 1 from pg_roles where not has_schema_privilege(oid,'public','USAGE')) then raise exception 'identity_rest_existing_access_changed';end if;
 end if;
end $boundary$;
-- Candidate only: no buckets, credentials, users, profile backfill or lifecycle changes.
do $preflight$ begin
 if to_regnamespace('famo_identity') is not null or to_regnamespace('famo_member_api') is not null then raise exception 'identity_namespace_conflict';end if;
 if exists(select 1 from pg_roles where rolname in('famo_identity_host','famo_identity_gc','famo_identity_login','famo_media_cleanup_login')) then raise exception 'identity_role_conflict';end if;
 if not exists(select 1 from pg_proc where oid='famo_private.quality_complete(uuid)'::regprocedure and md5(pg_get_functiondef(oid))='841d2322fd57f28e9cee1e8fe323d879' and pg_get_userbyid(proowner)='postgres' and proacl::text='{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}') then raise exception 'identity_quality_predecessor_drift';end if;
end $preflight$;
-- LOCAL SECURITY CANDIDATE ONLY. Generated via Supabase CLI, excluded from migrations.
-- Additive source: no existing function, ACL, policy, trigger or profile setting is changed.
create schema famo_identity;
revoke all on schema famo_identity from public,anon,authenticated,service_role;
create role famo_identity_host nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema famo_identity to famo_identity_host;

create table famo_identity.visibility(
 user_id uuid primary key references auth.users(id) on delete cascade,
 audience text not null check(audience in('everyone','friends','mutual','nobody')),
 display text not null check(display in('full','hidden')),
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default clock_timestamp()
);
create table famo_identity.avatars(
 user_id uuid primary key references auth.users(id) on delete cascade,
 asset_id uuid not null unique default gen_random_uuid(),
 png bytea not null check(octet_length(png) between 8 and 65536 and substring(png from 1 for 8)=decode('89504e470d0a1a0a','hex'))
);
alter table famo_identity.visibility enable row level security;
alter table famo_identity.visibility force row level security;
alter table famo_identity.avatars enable row level security;
alter table famo_identity.avatars force row level security;
revoke all on all tables in schema famo_identity from public,anon,authenticated,service_role,famo_identity_host;

create function famo_identity.account_ok(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $f$
 select exists(select 1 from public.profiles p join auth.users a on a.id=p.id
 where p.id=p_user and not coalesce(p.is_blocked,false) and a.deleted_at is null and not coalesce(a.is_anonymous,false)
 and (a.banned_until is null or a.banned_until<=statement_timestamp())
 and not exists(select 1 from public.user_bans b where b.user_id=p.id and b.is_active
 and (b.banned_until is null or b.banned_until>statement_timestamp())))
$f$;
create function famo_identity.require_viewer() returns uuid
language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=auth.uid(); sid uuid;
begin
 if actor is null or not famo_identity.account_ok(actor) then raise exception 'identity_account_denied' using errcode='42501';end if;
 sid:=nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id';
 if sid is null or not exists(select 1 from auth.sessions s where s.id=sid and s.user_id=actor
  and (s.not_after is null or s.not_after>statement_timestamp())
  and exists(select 1 from auth.refresh_tokens r where r.session_id=s.id and r.revoked=false))
 then raise exception 'identity_session_denied' using errcode='42501';end if;
 return actor;
end $f$;
-- Product accepted: friendship is mutual follows; mutual audience has a third friend of both.
create function famo_identity.audience_ok(p_owner uuid,p_viewer uuid,p_audience text) returns boolean
language sql stable security definer set search_path='' as $f$
 select p_owner=p_viewer or p_audience='everyone'
 or (p_audience='friends' and famo_private.connections_mutual(p_owner,p_viewer))
 or (p_audience='mutual' and exists(select 1 from public.user_follows f
 where f.follower_id=p_owner and f.following_id not in(p_owner,p_viewer)
 and famo_private.connections_mutual(p_owner,f.following_id)
 and famo_private.connections_mutual(p_viewer,f.following_id)
 and famo_identity.account_ok(f.following_id)
 and famo_private.connections_allowed(p_owner,f.following_id)
 and famo_private.connections_allowed(p_viewer,f.following_id)))
$f$;
create function famo_identity.can_disclose(p_target uuid) returns boolean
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
create function famo_identity.board_users(p_series uuid,p_cycle uuid,p_mode text) returns table(user_id uuid)
language plpgsql stable security definer set search_path='' as $f$
declare board jsonb;
begin
 perform famo_identity.require_viewer();
 if p_mode not in('sender','receiver') or not exists(
 select 1 from famo_competitions.cycles c join famo_competitions.acceptance_windows w on w.competition_id=c.id
 where c.id=p_cycle and c.series_id=p_series and c.state in('scheduled','active','settlement_pending','settled','archived')
 and c.cancellation_reason is null and w.contract_version='gift_acceptance_v1')
 then raise exception 'identity_context_missing' using errcode='P0002';end if;
 board:=famo_competitions.accepted_leaderboard(p_cycle,p_mode,auth.uid());
 return query select distinct (r->>'user_id')::uuid
 from jsonb_array_elements(coalesce(board->'rows','[]') || case when board->'my_entry' is null or board->'my_entry'='null'::jsonb then '[]'::jsonb else jsonb_build_array(board->'my_entry') end) r;
end $f$;
create function famo_identity.read_identities(p_series uuid,p_cycle uuid,p_mode text) returns jsonb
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
create function famo_identity.read_avatar(p_series uuid,p_cycle uuid,p_mode text,p_target uuid,p_asset uuid) returns bytea
language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer(); result bytea;
begin
 select a.png into result from famo_identity.board_users(p_series,p_cycle,p_mode) u
 join famo_identity.avatars a on a.user_id=u.user_id join public.profiles p on p.id=u.user_id
 where p.id=p_target and a.asset_id=p_asset and famo_identity.can_disclose(p.id)
 and (p.id=actor or p.settings->'blurPhotosForNonMatches'='false'::jsonb);
 return result;
end $f$;
create function famo_identity.my_visibility() returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer(); result jsonb;
begin
 select jsonb_build_object('audience',v.audience,'display',v.display,'revision',v.revision) into result
 from famo_identity.visibility v where v.user_id=actor;
 return jsonb_build_object('scope','competition_identity_only','viewer_id',actor,
 'settings',coalesce(result,'{"audience":"nobody","display":"hidden","revision":null}'::jsonb),
 'relationship_contract','connections_mutual_follows_v1');
end $f$;
create function famo_identity.set_visibility(p_audience text,p_display text) returns jsonb
language plpgsql security definer set search_path='' as $f$
declare actor uuid:=famo_identity.require_viewer();
begin
 if p_audience is null or p_display is null or p_audience not in('everyone','friends','mutual','nobody') or p_display not in('full','hidden')
 then raise exception 'identity_policy_invalid' using errcode='22023';end if;
 insert into famo_identity.visibility(user_id,audience,display) values(actor,p_audience,p_display)
 on conflict(user_id) do update set audience=excluded.audience,display=excluded.display,revision=gen_random_uuid(),updated_at=clock_timestamp();
 return famo_identity.my_visibility();
end $f$;
revoke all on all functions in schema famo_identity from public,anon,authenticated,service_role,famo_identity_host;
grant execute on function famo_identity.read_identities(uuid,uuid,text),famo_identity.read_avatar(uuid,uuid,text,uuid,uuid),
 famo_identity.my_visibility(),famo_identity.set_visibility(text,text) to famo_identity_host;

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


-- Review-only candidate. Apply atomically AFTER creating the empty private bucket via Storage API.
-- Never write Storage object metadata directly; upload/delete use the provider API.
do $$begin
 if exists(select 1 from pg_roles where rolname='famo_media_worker') then raise exception 'identity_storage_role_conflict';end if;
 if not exists(select 1 from storage.buckets where id='competition-private-avatars' and name=id and not public and file_size_limit=65536 and allowed_mime_types=array['image/png']) then raise exception 'identity_private_bucket_configuration_required';end if;
 if exists(select 1 from storage.objects where bucket_id='competition-private-avatars') then raise exception 'identity_private_bucket_must_be_empty';end if;
 if not exists(select 1 from pg_roles where rolname='authenticator') then raise exception 'identity_storage_authenticator_required';end if;
 if exists(select 1 from pg_class where oid in ('storage.objects'::regclass,'storage.buckets'::regclass) and not relrowsecurity) then raise exception 'identity_storage_rls_required';end if;
end$$;
create role famo_media_worker nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant famo_media_worker to authenticator;
grant usage on schema storage to famo_media_worker;
grant select,insert,delete on storage.objects to famo_media_worker;
grant select on storage.buckets to famo_media_worker;
create policy competition_identity_worker_objects on storage.objects for all to famo_media_worker
 using(bucket_id='competition-private-avatars') with check(bucket_id='competition-private-avatars');
-- A broader pre-existing PUBLIC policy must not expand the worker's scope.
create policy competition_identity_worker_scope on storage.objects as restrictive for all to famo_media_worker
 using(bucket_id='competition-private-avatars') with check(bucket_id='competition-private-avatars');
-- Existing client policies retain their behavior for every other bucket.
create policy competition_identity_private_fence on storage.objects as restrictive for all to public
 using(bucket_id<>'competition-private-avatars' or current_user='famo_media_worker')
 with check(bucket_id<>'competition-private-avatars' or current_user='famo_media_worker');
create policy competition_identity_worker_bucket on storage.buckets for select to famo_media_worker
 using(id='competition-private-avatars');
create policy competition_identity_worker_bucket_scope on storage.buckets as restrictive for all to famo_media_worker
 using(id='competition-private-avatars') with check(false);
do $$begin
 if has_table_privilege('famo_media_worker','storage.objects','UPDATE,TRUNCATE,REFERENCES,TRIGGER')
 or has_table_privilege('famo_media_worker','storage.buckets','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
 or pg_has_role('anon','famo_media_worker','MEMBER') or pg_has_role('authenticated','famo_media_worker','MEMBER')
 then raise exception 'identity_storage_inherited_authority_conflict';end if;
end$$;
-- REVIEW ONLY. No account, secret or bucket is provisioned by this migration.
-- Apply atomically after the isolated identity and private Storage policy candidates.
do $$begin
 if to_regnamespace('famo_media_auth') is not null then raise exception 'media_auth_namespace_conflict';end if;
 if not exists(select 1 from pg_roles where rolname='famo_media_worker' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolinherit and not rolcreaterole)
 then raise exception 'media_auth_worker_role_required';end if;
 if exists(select 1 from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema' and nspname not in('storage','net') and has_schema_privilege('famo_media_worker',oid,'USAGE'))
 then raise exception 'media_auth_unexpected_schema_authority';end if;
 if not exists(select 1 from pg_proc where oid='public.handle_new_user()'::regprocedure and md5(pg_get_functiondef(oid))='451bb1230baa7a986b1b8245f99971de' and pg_get_userbyid(proowner)='postgres' and proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 or not exists(select 1 from pg_proc where oid='public.on_auth_user_created()'::regprocedure and md5(pg_get_functiondef(oid))='43199afa9f466250e4796fafc3d3627a' and pg_get_userbyid(proowner)='postgres' and proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 then raise exception 'media_auth_signup_function_drift';end if;
 if (select count(*) from pg_trigger where tgrelid='auth.users'::regclass and not tgisinternal)<>2
 or not exists(select 1 from pg_trigger where tgrelid='auth.users'::regclass and tgname='on_auth_user_created' and tgenabled='O' and tgtype=5 and tgqual is null and tgfoid='public.handle_new_user()'::regprocedure)
 or not exists(select 1 from pg_trigger where tgrelid='auth.users'::regclass and tgname='on_auth_user_created_trigger' and tgenabled='O' and tgtype=5 and tgqual is null and tgfoid='public.on_auth_user_created()'::regprocedure)
 then raise exception 'media_auth_signup_trigger_drift';end if;
 if not exists(select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='competition_identity_worker_scope' and permissive='RESTRICTIVE')
 then raise exception 'media_auth_storage_policy_required';end if;
end$$;
create schema famo_media_auth authorization postgres;
revoke all on schema famo_media_auth from public,anon,authenticated,service_role;
-- An owner reserves a NEW random UUID before Admin Auth creation. Keep permanent tombstones.
create table famo_media_auth.workers(
 id uuid primary key, purpose text not null default 'media' check(purpose in('media','identity','cleanup')), enabled boolean not null default false,
 valid_until timestamptz not null check(isfinite(valid_until)),
 sessions_valid_after timestamptz not null default clock_timestamp(),
 created_at timestamptz not null default clock_timestamp()
);
alter table famo_media_auth.workers enable row level security;
revoke all on famo_media_auth.workers from public,anon,authenticated,service_role,famo_media_worker;
create function famo_media_auth.guard_registration() returns trigger
language plpgsql security definer set search_path='' as $$begin
 if tg_op='DELETE' then raise exception 'media_worker_tombstone_required';end if;
 if tg_op='UPDATE' then
  if new.purpose<>old.purpose or new.id<>old.id or new.created_at<>old.created_at or new.sessions_valid_after<old.sessions_valid_after
  then raise exception 'media_worker_identity_immutable';end if;
 else
  if new.enabled or exists(select 1 from auth.users where id=new.id) or exists(select 1 from public.profiles where id=new.id)
  then raise exception 'media_worker_fresh_reservation_required';end if;
 end if;return new;
end$$;
create trigger media_worker_registration before insert or update or delete on famo_media_auth.workers for each row execute function famo_media_auth.guard_registration();
create function famo_media_auth.is_reserved(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$select exists(select 1 from famo_media_auth.workers where id=p_id)$$;
-- Both original function bodies/ACLs stay intact; only reserved worker UUIDs skip them.
drop trigger on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row
 when (not famo_media_auth.is_reserved(new.id)) execute function public.handle_new_user();
drop trigger on_auth_user_created_trigger on auth.users;
create trigger on_auth_user_created_trigger after insert on auth.users for each row
 when (not famo_media_auth.is_reserved(new.id)) execute function public.on_auth_user_created();
-- GoTrue assigns role later in its Admin-create transaction. Check the FINAL row at commit.
create function famo_media_auth.guard_auth_identity() returns trigger
language plpgsql security definer set search_path='' as $$begin
 if exists(select 1 from famo_media_auth.workers where id=new.id) then
  if exists(select 1 from auth.users where id=new.id and (role is distinct from 'famo_media_worker' or coalesce(is_anonymous,false)))
  or exists(select 1 from public.profiles where id=new.id)
  then raise exception 'media_worker_auth_identity_invalid' using errcode='42501';end if;
 elsif exists(select 1 from auth.users where id=new.id and role='famo_media_worker') then
  raise exception 'media_worker_reservation_required' using errcode='42501';
 end if;return null;
end$$;
create constraint trigger media_worker_auth_identity after insert or update on auth.users
 deferrable initially deferred for each row execute function famo_media_auth.guard_auth_identity();
create function famo_media_auth.guard_profile_identity() returns trigger
language plpgsql security definer set search_path='' as $$begin
 if exists(select 1 from famo_media_auth.workers where id=new.id) then raise exception 'media_worker_cannot_have_profile' using errcode='42501';end if;return new;
end$$;
create trigger media_worker_profile_fence before insert or update of id on public.profiles for each row execute function famo_media_auth.guard_profile_identity();
-- Raise on withdrawn authority: filtering to zero rows can make a failed DELETE look successful.
create function famo_media_auth.require_worker(p_purpose text,p_claims jsonb,p_seal boolean default false) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare claims jsonb; actor uuid; sid uuid; expiry timestamptz; issued timestamptz; allowed boolean;
begin
 if current_setting('role',true) is distinct from 'famo_media_worker' then raise exception 'media_worker_session_denied' using errcode='42501';end if;
 claims:=p_claims;
 if not exists(select 1 from pg_roles where rolname='famo_media_worker' and not rolcanlogin and not rolsuper and not rolbypassrls and not rolinherit and not rolcreaterole and not rolcreatedb and not rolreplication)
 or has_schema_privilege('famo_media_worker','public','USAGE')
 then raise exception 'media_worker_role_drift' using errcode='42501';end if;
 if p_purpose in('identity','cleanup') and (
 not has_schema_privilege('famo_media_worker','famo_identity_api','USAGE') or
 not has_function_privilege('famo_media_worker',case when p_purpose='identity' then 'famo_identity_api.request(uuid,uuid,timestamptz,uuid,text,jsonb)' else 'famo_identity_api.cleanup(text,uuid)' end,'EXECUTE'))
 then raise exception 'media_worker_authority_withdrawn' using errcode='42501';end if;
 if claims->>'role' is distinct from 'famo_media_worker' or claims->>'iss' is distinct from 'https://wymywyrdahtahkfxxkkt.supabase.co/auth/v1'
 or claims->>'aud' is distinct from 'authenticated' or coalesce((claims->>'is_anonymous')::boolean,true) then raise exception 'media_worker_session_denied' using errcode='42501';end if;
 actor:=(claims->>'sub')::uuid;sid:=(claims->>'session_id')::uuid;
 issued:=to_timestamp((claims->>'iat')::bigint);expiry:=to_timestamp((claims->>'exp')::bigint);
 if issued is null or expiry is null or issued>clock_timestamp()+interval '5 seconds' or expiry<=clock_timestamp() or expiry<=issued or expiry-issued>interval '1 hour' then raise exception 'media_worker_session_denied' using errcode='42501';end if;
 if p_seal then
  perform 1 from famo_media_auth.workers where id=actor for share;
  perform 1 from auth.users where id=actor for share;
  perform 1 from auth.sessions where id=sid for share;
  perform 1 from auth.refresh_tokens where session_id=sid and not revoked order by id for share;
 end if;
 select exists(select 1 from famo_media_auth.workers w join auth.users u on u.id=w.id join auth.sessions s on s.user_id=u.id
  where w.id=actor and w.purpose=p_purpose and w.enabled and w.valid_until>clock_timestamp() and s.id=sid
  and s.created_at>=w.sessions_valid_after and (s.not_after is null or s.not_after>clock_timestamp())
  and u.role='famo_media_worker' and u.deleted_at is null and not coalesce(u.is_anonymous,false)
  and (u.banned_until is null or u.banned_until<=clock_timestamp())
  and exists(select 1 from auth.refresh_tokens r where r.session_id=s.id and not r.revoked)
  and not exists(select 1 from public.profiles p where p.id=w.id)) into allowed;
 if not allowed then raise exception 'media_worker_session_denied' using errcode='42501';end if;return true;
exception when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow then raise exception 'media_worker_session_denied' using errcode='42501';
end$$;
create function famo_media_auth.session_allowed() returns boolean
language sql volatile security definer set search_path='' as $$
 select famo_media_auth.require_worker('media',nullif(current_setting('request.jwt.claims',true),'')::jsonb)
$$;
revoke all on all functions in schema famo_media_auth from public,anon,authenticated,service_role,famo_media_worker;
grant usage on schema famo_media_auth to supabase_auth_admin,famo_media_worker;
grant execute on function famo_media_auth.is_reserved(uuid) to supabase_auth_admin;
grant execute on function famo_media_auth.session_allowed() to famo_media_worker;
create policy competition_identity_native_session on storage.objects as restrictive for all to famo_media_worker
 using((select famo_media_auth.session_allowed())) with check((select famo_media_auth.session_allowed()));
create policy competition_identity_native_bucket_session on storage.buckets as restrictive for select to famo_media_worker
 using((select famo_media_auth.session_allowed()));

create schema famo_identity_server authorization postgres;
create schema famo_identity_api authorization postgres;
revoke all on schema famo_identity_server,famo_identity_api from public,anon,authenticated,service_role;
create table famo_identity_server.commit_checks(id uuid primary key default gen_random_uuid(),purpose text not null,worker_claims jsonb not null,actor uuid,session_id uuid,expires_at timestamptz);
alter table famo_identity_server.commit_checks enable row level security;
revoke all on famo_identity_server.commit_checks from public,anon,authenticated,service_role,famo_media_worker;
create function famo_identity_server.check_member(p_actor uuid,p_session uuid,p_exp timestamptz,p_seal boolean default false) returns void
language plpgsql volatile security definer set search_path='' as $$begin
 if p_actor is null or p_session is null or p_exp is null or not isfinite(p_exp) or p_exp<=clock_timestamp()
 then raise exception 'competition_session_invalid' using errcode='28000';end if;
 if p_seal then
  lock table public.user_bans in share mode;
  perform 1 from public.profiles where id=p_actor for share;
  perform 1 from auth.users where id=p_actor for share;
  perform 1 from auth.sessions where id=p_session for share;
  perform 1 from auth.refresh_tokens where session_id=p_session and not revoked order by id for share;
 end if;
 if not exists(select 1 from auth.sessions s join auth.users a on a.id=s.user_id join public.profiles p on p.id=a.id
  where s.id=p_session and s.user_id=p_actor and (s.not_after is null or s.not_after>clock_timestamp())
  and a.deleted_at is null and not coalesce(a.is_anonymous,false)
  and exists(select 1 from auth.refresh_tokens r where r.session_id=s.id and not r.revoked)) or p_exp<=clock_timestamp()
 then raise exception 'competition_session_invalid' using errcode='28000';end if;
 if exists(select 1 from public.profiles p join auth.users a on a.id=p.id where p.id=p_actor and
 (coalesce(p.is_blocked,false) or a.banned_until>clock_timestamp() or exists(select 1 from public.user_bans b where b.user_id=p_actor and b.is_active and (b.banned_until is null or b.banned_until>clock_timestamp()))))
 then raise exception 'competition_account_ineligible' using errcode='42501';end if;
 perform set_config('request.jwt.claim.sub',p_actor::text,true);
 perform set_config('request.jwt.claim.role','authenticated',true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p_actor,'session_id',p_session,'role','authenticated','exp',extract(epoch from p_exp))::text,true);
end$$;
create function famo_identity_server.commit_check() returns trigger
language plpgsql volatile security definer set search_path='' as $$begin
 perform famo_media_auth.require_worker(new.purpose,new.worker_claims,true);
 if new.purpose='identity' then perform famo_identity_server.check_member(new.actor,new.session_id,new.expires_at,true);end if;
 delete from famo_identity_server.commit_checks where id=new.id;return null;
end$$;
create constraint trigger identity_commit_check after insert on famo_identity_server.commit_checks deferrable initially deferred for each row execute function famo_identity_server.commit_check();
create function famo_identity_api.request(p_actor uuid,p_session uuid,p_exp timestamptz,p_series uuid,p_op text,p_input jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare result jsonb; allowed text[]; worker_claims jsonb:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;
begin
 if session_user<>'authenticator' then raise exception 'member_connection_denied' using errcode='42501';end if;
 if p_op is null or p_input is null or jsonb_typeof(p_input)<>'object' or p_series is null then raise exception 'member_request_invalid' using errcode='22023';end if;
 allowed:=case p_op when 'identities' then array['cycle','mode'] when 'avatar_object' then array['cycle','mode','target','asset'] when 'owner_avatar_object' then array['asset'] when 'visibility' then array[]::text[] when 'set_visibility' then array['audience','display'] when 'avatar' then array[]::text[] when 'begin_upload' then array['key','expected','inputSha','sha'] when 'finish_upload' then array['key','asset'] when 'delete_avatar' then array['key','expected'] else null end;
 if allowed is null then raise exception 'member_operation_denied' using errcode='42501';end if;
 if p_input-allowed<>'{}'::jsonb then raise exception 'member_request_invalid' using errcode='22023';end if;
 perform famo_media_auth.require_worker('identity',worker_claims);
 perform famo_identity_server.check_member(p_actor,p_session,p_exp);
 if p_op='identities' then result:=famo_identity.read_identities(p_series,(p_input->>'cycle')::uuid,p_input->>'mode');
 elsif p_op='avatar_object' then result:=famo_identity.read_avatar_object(p_series,(p_input->>'cycle')::uuid,p_input->>'mode',(p_input->>'target')::uuid,(p_input->>'asset')::uuid);
 elsif p_op='owner_avatar_object' then result:=famo_identity.read_my_avatar_object((p_input->>'asset')::uuid);
 elsif p_op='visibility' then result:=famo_identity.my_visibility();
 elsif p_op='set_visibility' then result:=famo_identity.set_visibility(p_input->>'audience',p_input->>'display');
 elsif p_op='avatar' then result:=famo_identity.my_avatar();
 elsif p_op='begin_upload' then result:=famo_identity.begin_avatar_upload((p_input->>'key')::uuid,(p_input->>'expected')::uuid,p_input->>'inputSha',p_input->>'sha');
 elsif p_op='finish_upload' then result:=famo_identity.finish_avatar_upload((p_input->>'key')::uuid,(p_input->>'asset')::uuid);
 elsif p_op='delete_avatar' then result:=famo_identity.delete_avatar((p_input->>'key')::uuid,(p_input->>'expected')::uuid);
 end if;
 if p_op in('avatar','visibility','set_visibility') then result:=result||jsonb_build_object('session_id',p_session);end if;
 insert into famo_identity_server.commit_checks(purpose,worker_claims,actor,session_id,expires_at) values('identity',worker_claims,p_actor,p_session,p_exp);
 return result;
exception when serialization_failure then raise sqlstate 'PT409' using message='identity_conflict_reload';
end$$;
create function famo_identity_api.cleanup(p_op text,p_asset uuid default null) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare result jsonb; worker_claims jsonb:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;
begin
 if session_user<>'authenticator' then raise exception 'identity_connection_denied' using errcode='42501';end if;
 perform famo_media_auth.require_worker('cleanup',worker_claims);
 if p_op='claim' and p_asset is null then result:=famo_identity.claim_media_cleanup();
 elsif p_op='ack' and p_asset is not null then perform famo_identity.finish_media_cleanup(p_asset);result:='{"acknowledged":true}';
 else raise exception 'identity_operation_denied' using errcode='42501';end if;
 insert into famo_identity_server.commit_checks(purpose,worker_claims) values('cleanup',worker_claims);
 return result;
end$$;
revoke all on all functions in schema famo_identity_server,famo_identity_api from public,anon,authenticated,service_role,famo_media_worker;
grant usage on schema famo_identity_api to famo_media_worker;
grant execute on function famo_identity_api.request(uuid,uuid,timestamptz,uuid,text,jsonb),famo_identity_api.cleanup(text,uuid) to famo_media_worker;
-- Expose ONLY famo_identity_api through Data API settings after review.
-- net, famo_identity, famo_identity_server and famo_media_auth MUST remain unexposed.
