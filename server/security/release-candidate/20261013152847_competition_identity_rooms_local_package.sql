do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet then
 raise exception 'competition_release_local_only';end if;
end$$;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '14eec477de636cb09b3df0c3a245b9a8' then raise exception 'competition_release_identity_rooms_predecessor_drift'; end if;
end $release_check$;
-- identity
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '14eec477de636cb09b3df0c3a245b9a8' then raise exception 'competition_release_identity_rooms_identity_predecessor_drift'; end if;
end $release_check$;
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

do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'a81369388c418e0b943d5a0f6fe9d250' then raise exception 'competition_release_identity_rooms_identity_postcondition_drift'; end if;
end $release_check$;
-- private_storage_reference
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'a81369388c418e0b943d5a0f6fe9d250' then raise exception 'competition_release_identity_rooms_private_storage_reference_predecessor_drift'; end if;
end $release_check$;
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

do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'a1b0bb28e3d3f3d6ffed26c527a22be0' then raise exception 'competition_release_identity_rooms_private_storage_reference_postcondition_drift'; end if;
end $release_check$;
-- private_quality
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'a1b0bb28e3d3f3d6ffed26c527a22be0' then raise exception 'competition_release_identity_rooms_private_quality_predecessor_drift'; end if;
end $release_check$;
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

do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '940d34867877282a020b527dbe48cd81' then raise exception 'competition_release_identity_rooms_private_quality_postcondition_drift'; end if;
end $release_check$;
-- wizard_owner_read
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '940d34867877282a020b527dbe48cd81' then raise exception 'competition_release_identity_rooms_wizard_owner_read_predecessor_drift'; end if;
end $release_check$;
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

do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '7fabd38792f7cc2697585aebc4fc00f1' then raise exception 'competition_release_identity_rooms_wizard_owner_read_postcondition_drift'; end if;
end $release_check$;
-- gift_activity
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '7fabd38792f7cc2697585aebc4fc00f1' then raise exception 'competition_release_identity_rooms_gift_activity_predecessor_drift'; end if;
end $release_check$;
-- LOCAL ONLY: candidate excluded from deployable migrations.
-- Existing Gift settlement bodies, wallet mutations and competition cutoff are unchanged.
create schema famo_activity;
revoke all on schema famo_activity from public,anon,authenticated,service_role;
grant usage on schema famo_activity to authenticated;

-- No identity or room information travels in this Realtime row.
create table public.approved_gift_activity(
 id uuid primary key default gen_random_uuid(),
 recorded_at timestamptz not null default clock_timestamp()
);
create index approved_gift_activity_recent on public.approved_gift_activity(recorded_at desc,id desc);
create table famo_activity.provenance(
 id uuid primary key references public.approved_gift_activity(id),
 kind text not null check(kind in('room','broadcast')),
 source_id bigint not null,
 room_id uuid,
 broadcast_id uuid,
 sent_gift_id bigint not null,
 sender_id uuid not null,
 recipient_id uuid not null,
 gift_id bigint not null,
 coins_spent integer not null check(coins_spent>=5000),
 unique(kind,source_id),
 unique(sent_gift_id),
 check((kind='room' and room_id is not null and broadcast_id is null)
    or (kind='broadcast' and broadcast_id is not null and room_id is null))
);
alter table public.approved_gift_activity enable row level security;
alter table public.approved_gift_activity force row level security;
alter table famo_activity.provenance enable row level security;
alter table famo_activity.provenance force row level security;
revoke all on public.approved_gift_activity from public,anon,authenticated,service_role;
revoke all on famo_activity.provenance from public,anon,authenticated,service_role;
grant select on public.approved_gift_activity to authenticated;

create function famo_activity.session_ok() returns boolean
language plpgsql stable security definer set search_path='' as $f$
declare claims jsonb;
begin
 claims:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;
 if claims->>'role' is distinct from 'authenticated' or claims->>'exp' is null
 or (claims->>'exp')::numeric<=extract(epoch from statement_timestamp()) then return false;end if;
 perform famo_identity.require_viewer();
 return true;
exception when others then return false;
end $f$;

create function famo_activity.can_read(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $f$
 select famo_activity.session_ok() and exists(
 select 1 from famo_activity.provenance p
 join public.approved_gift_activity a using(id)
 join public.gift_catalog g on g.id=p.gift_id
 where p.id=p_id and a.recorded_at>statement_timestamp()-interval '15 seconds'
 and g.is_active and g.show_in_global_ticker
 and famo_identity.account_ok(p.sender_id) and famo_identity.account_ok(p.recipient_id)
 and famo_private.connections_allowed(auth.uid(),p.sender_id)
 and famo_private.connections_allowed(auth.uid(),p.recipient_id)
 and ((p.kind='room' and exists(select 1 from public.live_rooms r where r.id=p.room_id
      and r.status='active' and r.is_active and r.visibility='public' and not r.is_locked
      and not exists(select 1 from public.live_room_bans b where b.room_id=r.id and b.user_id=auth.uid()
       and b.is_active and b.revoked_at is null and (b.banned_until is null or b.banned_until>statement_timestamp()))))
   or (p.kind='broadcast' and exists(select 1 from famo_private.broadcasts b
      where b.id=p.broadcast_id and b.visibility='public' and b.state in('live','reconnecting')
      and famo_private.broadcast_allowed(auth.uid(),b))))
 )
$f$;
create policy approved_activity_read on public.approved_gift_activity
 for select to authenticated using(famo_activity.can_read(id));

-- Extra restriction also protects direct Postgres Changes subscriptions to the original table.
create policy approved_room_gift_session on public.live_room_gift_events
 as restrictive for select to authenticated using(famo_activity.session_ok());

-- Capture only canonical, cross-checked server rows, never a client publication.
-- A rollback removes both records; replaying an existing Gift request does not reinsert them.
create function famo_activity.capture() returns trigger
language plpgsql security invoker set search_path='' as $f$
declare g public.sent_gifts; catalog public.gift_catalog; event_uuid uuid;
 rid uuid; bid uuid; receiver uuid; source_kind text;
begin
 if current_user<>'postgres' then raise exception 'gift_activity_trusted_writer_required' using errcode='42501';end if;
 if tg_table_schema='public' and tg_table_name='live_room_gift_events' then
  source_kind:='room';rid:=new.room_id;receiver:=new.receiver_id;
  if not exists(select 1 from public.live_rooms r where r.id=rid and r.status='active'
    and r.is_active and r.visibility='public' and not r.is_locked) then return new;end if;
 elsif tg_table_schema='famo_private' and tg_table_name='broadcast_gift_events' then
  source_kind:='broadcast';bid:=new.broadcast_id;receiver:=new.recipient_id;
  if not exists(select 1 from famo_private.broadcasts b where b.id=bid
    and b.visibility='public' and b.state in('live','reconnecting')) then return new;end if;
 else raise exception 'gift_activity_invalid_source';end if;
 select * into g from public.sent_gifts where id=new.sent_gift_id;
 if not found or g.sender_id is distinct from new.sender_id or g.recipient_id is distinct from receiver
   or g.broadcast_id is distinct from bid or g.coins_spent<5000 then return new;end if;
 if source_kind='room' then
  if g.gift_id is distinct from new.gift_id or g.coins_spent is distinct from new.coins_spent then return new;end if;
 end if;
 select * into catalog from public.gift_catalog where id=g.gift_id and is_active and show_in_global_ticker;
 if not found then return new;end if;
 if exists(select 1 from famo_activity.provenance where kind=source_kind and source_id=new.id) then return new;end if;
 insert into public.approved_gift_activity default values returning id into event_uuid;
 insert into famo_activity.provenance(id,kind,source_id,room_id,broadcast_id,sent_gift_id,sender_id,recipient_id,gift_id,coins_spent)
 values(event_uuid,source_kind,new.id,rid,bid,g.id,g.sender_id,g.recipient_id,g.gift_id,g.coins_spent);
 return new;
end $f$;
create trigger approved_room_gift_capture after insert on public.live_room_gift_events
 for each row execute function famo_activity.capture();
create trigger approved_broadcast_gift_capture after insert on famo_private.broadcast_gift_events
 for each row execute function famo_activity.capture();

-- Current privacy is resolved at read time. Raw/legacy avatar URLs never leave this adapter.
create function famo_activity.read(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare result jsonb;
begin
 if not famo_activity.session_ok() then raise exception 'gift_activity_session_denied' using errcode='42501';end if;
 select coalesce(jsonb_agg(x.payload order by x.recorded_at,x.id),'[]'::jsonb) into result from(
 select a.id,a.recorded_at,jsonb_build_object(
 'event_id','approved:'||a.id::text,'source','server-approved-gift-v1',
 'room_id',p.room_id,'broadcast_id',p.broadcast_id,
 'sender_name',case when famo_identity.can_disclose(p.sender_id) then s.name else 'User' end,
 'receiver_name',case when famo_identity.can_disclose(p.recipient_id) then r.name else 'User' end,
 'sender_avatar',null,'receiver_avatar',null,
 'gift_id',g.id,'gift_name',g.name_en,'gift_icon',g.icon_url,
 'animation_url',coalesce(g.animation_asset_url,g.icon_url),
 'animation_duration_ms',g.animation_duration_ms,
 'quantity',1,'coins_spent',p.coins_spent,'is_global',p.coins_spent>=50000,'is_to_all',false,
 'ts',floor(extract(epoch from a.recorded_at)*1000)) payload
 from public.approved_gift_activity a join famo_activity.provenance p using(id)
 join public.gift_catalog g on g.id=p.gift_id
 join public.profiles s on s.id=p.sender_id join public.profiles r on r.id=p.recipient_id
 where (p_id is null or a.id=p_id) and a.recorded_at>statement_timestamp()-interval '15 seconds' and famo_activity.can_read(a.id)
 order by a.recorded_at desc,a.id desc limit 20
 ) x;
 return result;
end $f$;
create function public.read_approved_gift_activity(p_id uuid default null) returns jsonb
language sql stable security invoker set search_path='' as $f$
 select famo_activity.read(p_id)
$f$;
revoke all on all functions in schema famo_activity from public,anon,authenticated,service_role;
grant execute on function famo_activity.session_ok(),famo_activity.can_read(uuid),famo_activity.read(uuid) to authenticated;
revoke all on function public.read_approved_gift_activity(uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_approved_gift_activity(uuid) to authenticated;
-- Delivered only on commit; the real PostgREST process must discover the new RPC.
notify pgrst,'reload schema';

do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'a84ea01d9388ecde80a158d50fd09948' then raise exception 'competition_release_identity_rooms_gift_activity_postcondition_drift'; end if;
end $release_check$;
-- room_events
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> 'a84ea01d9388ecde80a158d50fd09948' then raise exception 'competition_release_identity_rooms_room_events_predecessor_drift'; end if;
end $release_check$;
-- LOCAL ONLY. Requires accepted Identity and approved Gift activity candidates.
create schema famo_room_stream;
revoke all on schema famo_room_stream from public,anon,authenticated,service_role;
grant usage on schema famo_room_stream to authenticated;
create table public.approved_room_events(id uuid primary key default gen_random_uuid(),recorded_at timestamptz not null default clock_timestamp());
alter table public.approved_room_events enable row level security;
alter table public.approved_room_events force row level security;
revoke all on public.approved_room_events from public,anon,authenticated,service_role;
grant select on public.approved_room_events to authenticated;
create table famo_room_stream.events(
 id uuid primary key references public.approved_room_events(id) on delete cascade,
 room_id uuid not null, source text not null, operation text not null, row_key jsonb not null,
 actor_id uuid, command jsonb, recorded_at timestamptz not null default clock_timestamp());
create index room_stream_recent on famo_room_stream.events(room_id,recorded_at desc,id);
alter table famo_room_stream.events enable row level security;
create table famo_room_stream.receipts(actor_id uuid not null,request_id uuid not null,room_id uuid not null,
 input jsonb not null,result jsonb not null,created_at timestamptz not null default clock_timestamp(),primary key(actor_id,request_id));
alter table famo_room_stream.receipts enable row level security;
create table public.room_music_state(room_id uuid primary key references public.live_rooms(id) on delete cascade,
 song_id uuid references public.room_songs(id) on delete set null,started_by uuid,playing boolean not null default false,updated_at timestamptz not null default clock_timestamp());
alter table public.room_music_state enable row level security;
revoke all on public.room_music_state from public,anon,authenticated,service_role;
grant select on public.room_music_state to authenticated;
create function famo_room_stream.allowed(p_room uuid) returns boolean language sql stable security definer set search_path='' as $$
 select famo_activity.session_ok() and public.room_admission_access(p_room);
$$;
create function famo_room_stream.event_allowed(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_room_stream.events e where e.id=p_id and famo_room_stream.allowed(e.room_id));
$$;
create policy approved_room_read on public.approved_room_events for select to authenticated using(famo_room_stream.event_allowed(id));
create policy approved_room_music_read on public.room_music_state for select to authenticated using(famo_room_stream.allowed(room_id));
create function famo_room_stream.emit(p_room uuid,p_source text,p_op text,p_key jsonb,p_actor uuid default null,p_command jsonb default null)
 returns uuid language plpgsql security invoker set search_path='' as $$
declare eid uuid:=gen_random_uuid();
begin
 insert into public.approved_room_events(id) values(eid);
 insert into famo_room_stream.events(id,room_id,source,operation,row_key,actor_id,command)
 values(eid,p_room,p_source,p_op,p_key,p_actor,p_command);
 return eid;
end $$;
-- A trigger runs only after the existing RPC/ACL/RLS/guard accepted its source mutation.
create function famo_room_stream.capture() returns trigger language plpgsql security definer set search_path='' as $$
declare rowdata jsonb; rid uuid; keydata jsonb;
begin
 if tg_op='DELETE' then rowdata:=to_jsonb(old);else rowdata:=to_jsonb(new);end if;
 if tg_op='UPDATE' and (to_jsonb(new)-array['last_seen_at','last_seen','updated_at'])=(to_jsonb(old)-array['last_seen_at','last_seen','updated_at']) then return new;end if;
 if tg_argv[0]='id' then rid:=(rowdata->>'id')::uuid;
 elsif tg_argv[0]='room_id' then rid:=(rowdata->>'room_id')::uuid;
 else
  execute format('select room_id from public.%I where id=$1',tg_argv[0]) into rid using (rowdata->>tg_argv[1])::uuid;
 end if;
 if rid is null then return null;end if;
 select jsonb_object_agg(k,rowdata->k) into keydata from unnest(string_to_array(tg_argv[2],',')) k;
 perform famo_room_stream.emit(rid,tg_table_name,tg_op,keydata);
 return null;
end $$;
create function famo_room_stream.manifest(p_room uuid,p_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not famo_room_stream.allowed(p_room) then raise exception 'room_admission_or_session_required' using errcode='42501';end if;
 select coalesce(jsonb_agg(to_jsonb(e) order by e.recorded_at,e.id),'[]'::jsonb) into result from (
  select id,source,operation,row_key,command,recorded_at from famo_room_stream.events e
  where e.room_id=p_room and (p_id is null or e.id=p_id) and e.recorded_at>statement_timestamp()-interval '5 minutes'
    and (e.actor_id is null or famo_private.connections_allowed(auth.uid(),e.actor_id))
  order by e.recorded_at desc,e.id desc limit 200
 ) e;
 return result;
end $$;
create function public.read_approved_room_events(p_room_id uuid,p_id uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$
 select famo_room_stream.manifest(p_room_id,p_id);
$$;
create function public.approved_room_access(p_room_id uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select famo_room_stream.allowed(p_room_id);
$$;
create table famo_room_stream.emoji_catalog(id text primary key);
alter table famo_room_stream.emoji_catalog enable row level security;
create function famo_room_stream.command(p_room uuid,p_request uuid,p_kind text,p_data jsonb)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); prior famo_room_stream.receipts; value jsonb; song public.room_songs; targets jsonb; eid uuid;
begin
 if actor is null or p_request is null or not famo_room_stream.allowed(p_room) then raise exception 'room_admission_or_session_required' using errcode='42501';end if;
 -- Actor serialization bounds spam and prevents concurrent key re-use. No economy locks.
 perform pg_advisory_xact_lock(hashtextextended(actor::text,4621));
 select * into prior from famo_room_stream.receipts where actor_id=actor and request_id=p_request;
 if found then
  if prior.room_id<>p_room or prior.input<>jsonb_build_object('kind',p_kind,'data',p_data) then raise exception 'room_command_key_conflict' using errcode='22023';end if;
  return prior.result;
 end if;
 if (select count(*) from famo_room_stream.receipts where actor_id=actor and created_at>clock_timestamp()-interval '10 seconds')>=20 then raise exception 'room_command_rate_limit';end if;
 if p_kind='music_playing' then
  if not coalesce(public.can_manage_live_room(p_room,actor),false) then raise exception 'room_music_manager_required' using errcode='42501';end if;
  if p_data->>'action'='play' then
   select * into song from public.room_songs where room_id=p_room and id=(p_data->>'song_id')::uuid;
   if not found then raise exception 'room_song_not_found';end if;
  elsif p_data->>'action'<>'stop' or p_data->>'action' is null then raise exception 'invalid_music_action';end if;
  insert into public.room_music_state(room_id,song_id,started_by,playing)
    values(p_room,song.id,actor,p_data->>'action'='play')
    on conflict(room_id) do update set song_id=excluded.song_id,started_by=excluded.started_by,playing=excluded.playing,updated_at=clock_timestamp();
  value:=jsonb_build_object('accepted',true);
 elsif p_kind in('room_emoji','ludo_emoji') then
  if not exists(select 1 from famo_room_stream.emoji_catalog where id=p_data->>'emoji_id') then raise exception 'invalid_room_emoji';end if;
  value:=jsonb_build_object('room_id',p_room,'user_id',actor,'sender_id',actor,'sender_user_id',actor,'emoji_id',p_data->>'emoji_id','emoji',p_data->>'emoji_id',
    'is_on_seat',exists(select 1 from public.live_room_mic_seats where room_id=p_room and user_id=actor),'ts',extract(epoch from clock_timestamp())*1000);
  if p_kind='ludo_emoji' then
   select jsonb_agg(p.user_id) into targets from public.room_ludo_players p join public.room_ludo_sessions s on s.id=p.session_id
   where s.room_id=p_room and s.status in('waiting','playing') and p.left_at is null and p.refunded_at is null and p.user_id<>actor
   and (p_data->>'target_user_id'='all' or p.user_id::text=p_data->>'target_user_id')
   and exists(select 1 from public.room_ludo_players me where me.session_id=s.id and me.user_id=actor and me.left_at is null and me.refunded_at is null);
   if targets is null then raise exception 'invalid_ludo_target';end if;
   value:=value||jsonb_build_object('target_user_ids',targets,'target_user_id',p_data->>'target_user_id');
  end if;
  eid:=famo_room_stream.emit(p_room,p_kind,'INSERT','{}',actor,value);
  value:=jsonb_build_object('accepted',true,'event_id',eid);
 else raise exception 'unsupported_room_command' using errcode='42501';end if;
 insert into famo_room_stream.receipts(actor_id,request_id,room_id,input,result)
 values(actor,p_request,p_room,jsonb_build_object('kind',p_kind,'data',p_data),value);
 return value;
end $$;
create function public.approved_room_command(p_room_id uuid,p_request_id uuid,p_kind text,p_data jsonb)
 returns jsonb language sql security invoker set search_path='' as $$
 select famo_room_stream.command(p_room_id,p_request_id,p_kind,p_data);
$$;

create trigger approved_stream_capture after insert or update or delete on public.live_rooms for each row execute function famo_room_stream.capture('id','','id');

create trigger approved_stream_capture after insert or update or delete on public.live_room_bans for each row execute function famo_room_stream.capture('room_id','','room_id,user_id');
create policy approved_stream_admission on public.live_room_bans as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_follows for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_follows as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_gift_events for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_gift_events as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_messages for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_messages as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_mic_requests for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_mic_requests as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_mic_seats for each row execute function famo_room_stream.capture('room_id','','room_id,seat_no');
create policy approved_stream_admission on public.live_room_mic_seats as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_mutes for each row execute function famo_room_stream.capture('room_id','','room_id,user_id');
create policy approved_stream_admission on public.live_room_mutes as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_participants for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_participants as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_pk_sessions for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_pk_sessions as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_presence for each row execute function famo_room_stream.capture('room_id','','room_id,user_id');
create policy approved_stream_admission on public.live_room_presence as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_roles for each row execute function famo_room_stream.capture('room_id','','room_id,user_id');
create policy approved_stream_admission on public.live_room_roles as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_songs for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.room_songs as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_spin_sessions for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.room_spin_sessions as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_race_sessions for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.room_race_sessions as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_ludo_sessions for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.room_ludo_sessions as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_trivia_sessions for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.room_trivia_sessions as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.slot_spins for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.slot_spins as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_music_state for each row execute function famo_room_stream.capture('room_id','','room_id');

create trigger approved_stream_capture after insert or update or delete on public.room_spin_players for each row execute function famo_room_stream.capture('room_spin_sessions','session_id','id');
create policy approved_stream_admission on public.room_spin_players as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_spin_sessions where id=room_spin_players.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.room_race_players for each row execute function famo_room_stream.capture('room_race_sessions','session_id','id');
create policy approved_stream_admission on public.room_race_players as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_race_sessions where id=room_race_players.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.room_ludo_players for each row execute function famo_room_stream.capture('room_ludo_sessions','session_id','id');
create policy approved_stream_admission on public.room_ludo_players as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_ludo_sessions where id=room_ludo_players.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.room_trivia_players for each row execute function famo_room_stream.capture('room_trivia_sessions','session_id','id');
create policy approved_stream_admission on public.room_trivia_players as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_trivia_sessions where id=room_trivia_players.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.room_trivia_teams for each row execute function famo_room_stream.capture('room_trivia_sessions','session_id','id');
create policy approved_stream_admission on public.room_trivia_teams as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_trivia_sessions where id=room_trivia_teams.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.room_trivia_questions for each row execute function famo_room_stream.capture('room_trivia_sessions','session_id','id');
create policy approved_stream_admission on public.room_trivia_questions as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_trivia_sessions where id=room_trivia_questions.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.live_room_pk_participants for each row execute function famo_room_stream.capture('live_room_pk_sessions','pk_session_id','id');
create policy approved_stream_admission on public.live_room_pk_participants as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.live_room_pk_sessions where id=live_room_pk_participants.pk_session_id)));

revoke all on all tables in schema famo_room_stream from public,anon,authenticated,service_role;
revoke all on all functions in schema famo_room_stream from public,anon,authenticated,service_role;
grant execute on function famo_room_stream.allowed(uuid),famo_room_stream.event_allowed(uuid),famo_room_stream.manifest(uuid,uuid),famo_room_stream.command(uuid,uuid,text,jsonb) to authenticated;
revoke all on function public.read_approved_room_events(uuid,uuid),public.approved_room_access(uuid),public.approved_room_command(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.read_approved_room_events(uuid,uuid),public.approved_room_access(uuid),public.approved_room_command(uuid,uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';

-- Only aggregate counts cross this read boundary; never chosen options or answer keys.
create function famo_room_stream.trivia_counts(p_session uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare rid uuid; result jsonb;
begin
 select room_id into rid from public.room_trivia_sessions where id=p_session;
 if rid is null or not famo_room_stream.allowed(rid) then raise exception 'room_admission_or_session_required' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,
  'correct',(select count(*) from jsonb_array_elements(coalesce(p.answers,'[]'::jsonb)) a where a->'correct'='true'::jsonb),
  'wrong',(select count(*) from jsonb_array_elements(coalesce(p.answers,'[]'::jsonb)) a where a->'correct'='false'::jsonb))),'[]'::jsonb)
 into result from public.room_trivia_players p where p.session_id=p_session and p.refunded_at is null
 and famo_private.connections_allowed(auth.uid(),p.user_id);
 return result;
end $$;
create function public.approved_trivia_counts(p_session_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select famo_room_stream.trivia_counts(p_session_id);
$$;
revoke all on function famo_room_stream.trivia_counts(uuid),public.approved_trivia_counts(uuid) from public,anon,authenticated,service_role;
grant execute on function famo_room_stream.trivia_counts(uuid),public.approved_trivia_counts(uuid) to authenticated;
create index room_music_song_idx on public.room_music_state(song_id);
notify pgrst,'reload schema';

-- Frozen approved reference IDs; no user or fixture records.
insert into famo_room_stream.emoji_catalog(id) values ('fist'),('imp_smile'),('kissing_cl'),('kissing_he'),('biting_lip'),('blush'),('clap'),('dancer'),('donkey'),('grin_sweat'),('grinning'),('happy_cry'),('heart_eye'),('heart_eyes'),('heart_face'),('heart_hand'),('joy'),('kiss'),('kissing'),('laughing'),('loudly'),('money_face'),('partying_fa'),('peeking'),('pensive'),('rage'),('rofl'),('rose'),('salute'),('see_no_e'),('shushing'),('sleep'),('smile'),('sneeze'),('star_struck'),('sunglass'),('thermom'),('thinking'),('revolving_heart'),('wink'),('yawn'),('yum'),('zany_face'),('zipper_face'),('clinking_short'),('running'),('alarm_clock'),('bomb'),('bottle'),('clinking');

do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '6b93dabb1a11793a5271f3a2b9764399' then raise exception 'competition_release_identity_rooms_room_events_postcondition_drift'; end if;
end $release_check$;
do $release_check$ begin
 if (select md5(value::text) hash from (select jsonb_build_object(
 'database',(select jsonb_build_array(datname,pg_get_userbyid(datdba),array(select a::text from unnest(datacl) a order by a::text)) from pg_database where datname=current_database()),
 'defaults',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype,array(select a::text from unnest(defaclacl) a order by a::text)) order by pg_get_userbyid(defaclrole),coalesce(n.nspname,''),defaclobjtype) from pg_default_acl d left join pg_namespace n on n.oid=d.defaclnamespace),
 'indexes',(select jsonb_agg(to_jsonb(i) order by schemaname,tablename,indexname) from pg_indexes i where schemaname not like 'pg_%'),
 'views',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,pg_get_viewdef(c.oid),c.reloptions) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('v','m')),
 'roles',(select jsonb_agg(jsonb_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,rolconnlimit,rolconfig) order by rolname) from pg_roles),
 'memberships',(select jsonb_agg(jsonb_build_array(pg_get_userbyid(roleid),pg_get_userbyid(member),admin_option,inherit_option,set_option) order by roleid::regrole::text,member::regrole::text) from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),array(select a::text from unnest(nspacl) a order by a::text)) order by nspname) from pg_namespace where nspname not like 'pg_%' and nspname<>'information_schema'),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),pg_get_userbyid(p.proowner),array(select a::text from unnest(p.proacl) a order by a::text)) order by n.nspname,p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and p.prokind in('f','p')),
 'relations',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,pg_get_userbyid(c.relowner),array(select a::text from unnest(c.relacl) a order by a::text),c.relrowsecurity,c.relforcerowsecurity,
 (select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attidentity,a.attgenerated,a.attacl::text,(select pg_get_expr(d.adbin,d.adrelid) from pg_attrdef d where d.adrelid=a.attrelid and d.adnum=a.attnum)) order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 (select jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by t.tgname) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 (select jsonb_agg(jsonb_build_array(con.conname,pg_get_constraintdef(con.oid)) order by con.conname) from pg_constraint con where con.conrelid=c.oid)
 ) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%' and n.nspname<>'information_schema' and c.relkind in('r','p','v','m','S')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname not like 'pg_%')
) value) catalog) <> '6b93dabb1a11793a5271f3a2b9764399' then raise exception 'competition_release_identity_rooms_postcondition_drift'; end if;
end $release_check$;
