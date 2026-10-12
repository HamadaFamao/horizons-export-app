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
