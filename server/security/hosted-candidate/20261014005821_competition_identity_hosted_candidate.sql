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


create role famo_identity_login nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 4;
create role famo_media_cleanup_login nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit 2;
alter role famo_identity_login set search_path=pg_catalog;
alter role famo_media_cleanup_login set search_path=pg_catalog;
alter role famo_identity_login set statement_timeout='10s';
alter role famo_media_cleanup_login set statement_timeout='10s';
alter role famo_identity_login set idle_in_transaction_session_timeout='15s';
alter role famo_media_cleanup_login set idle_in_transaction_session_timeout='15s';
create schema famo_member_api authorization postgres;
revoke all on schema famo_member_api from public,anon,authenticated,service_role;
create table famo_member_api.commit_checks(id uuid primary key default gen_random_uuid(),login text not null,actor uuid,session_id uuid,expires_at timestamptz);
alter table famo_member_api.commit_checks enable row level security;
revoke all on famo_member_api.commit_checks from public,anon,authenticated,service_role;
create function famo_member_api.check_access(p_login text,p_actor uuid,p_session uuid,p_exp timestamptz,p_seal boolean default false) returns void
language plpgsql volatile security definer set search_path='' as $$
declare entry text;
begin
 if p_login is null or session_user<>p_login or p_login not in('famo_identity_login','famo_media_cleanup_login')
 or current_setting('transaction_isolation')<>'read committed' then raise exception 'member_connection_denied' using errcode='42501';end if;
 entry:=case when p_login='famo_media_cleanup_login' then 'famo_member_api.cleanup(text,uuid)' else 'famo_member_api.request(uuid,uuid,timestamp with time zone,uuid,text,jsonb)' end;
 if not exists(select 1 from pg_roles where rolname=p_login and rolcanlogin and not rolsuper and not rolinherit and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolreplication)
 or not has_schema_privilege(p_login,'famo_member_api','USAGE') or not has_function_privilege(p_login,entry,'EXECUTE')
 then raise exception 'member_connection_denied' using errcode='42501';end if;
 if p_login='famo_media_cleanup_login' then return;end if;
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
create function famo_member_api.commit_check() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform famo_member_api.check_access(new.login,new.actor,new.session_id,new.expires_at,true);
 delete from famo_member_api.commit_checks where id=new.id;return new;
end$$;

create function famo_member_api.request(p_actor uuid,p_session uuid,p_exp timestamptz,p_series uuid,p_op text,p_input jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $$
declare result jsonb; allowed text[];
begin
 if session_user<>'famo_identity_login' then raise exception 'member_connection_denied' using errcode='42501';end if;
 if p_op is null or p_input is null or jsonb_typeof(p_input)<>'object' or p_series is null then raise exception 'member_request_invalid' using errcode='22023';end if;
 allowed:=case p_op when 'identities' then array['cycle','mode'] when 'avatar_object' then array['cycle','mode','target','asset'] when 'owner_avatar_object' then array['asset'] when 'visibility' then array[]::text[] when 'set_visibility' then array['audience','display'] when 'avatar' then array[]::text[] when 'begin_upload' then array['key','expected','inputSha','sha'] when 'finish_upload' then array['key','asset'] when 'delete_avatar' then array['key','expected'] else null end;
 if allowed is null then raise exception 'member_operation_denied' using errcode='42501';end if;
 if p_input-allowed<>'{}'::jsonb then raise exception 'member_request_invalid' using errcode='22023';end if;
 perform famo_member_api.check_access(session_user,p_actor,p_session,p_exp);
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
 insert into famo_member_api.commit_checks(login,actor,session_id,expires_at) values(session_user,p_actor,p_session,p_exp);
 return result;
end$$;
create function famo_member_api.cleanup(p_op text,p_asset uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform famo_member_api.check_access('famo_media_cleanup_login',null,null,null);
 if p_op='claim' and p_asset is null then result:=famo_identity.claim_media_cleanup();
 elsif p_op='ack' and p_asset is not null then perform famo_identity.finish_media_cleanup(p_asset);result:='{"acknowledged":true}';
 else raise exception 'member_request_invalid' using errcode='22023';end if;
 insert into famo_member_api.commit_checks(login) values(session_user);return result;
end$$;

create constraint trigger member_commit_check after insert on famo_member_api.commit_checks deferrable initially deferred for each row execute function famo_member_api.commit_check();
revoke all on all functions in schema famo_member_api from public,anon,authenticated,service_role,famo_identity_login,famo_media_cleanup_login;
grant usage on schema famo_member_api to famo_identity_login,famo_media_cleanup_login;
grant execute on function famo_member_api.request(uuid,uuid,timestamptz,uuid,text,jsonb) to famo_identity_login;
grant execute on function famo_member_api.cleanup(text,uuid) to famo_media_cleanup_login;
