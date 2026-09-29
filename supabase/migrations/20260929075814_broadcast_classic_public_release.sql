-- Permanent Classic authority. LOCAL CANDIDATE; activation is a separate approved operation.
-- NO BLIND db push: historical local filenames differ from Cloud migration versions.
-- Never expand QA, PK or Music authority. Existing QA broadcasts retain QA-only scope.
begin;
set local lock_timeout='5s';
do $guard$
begin
 if (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='famo_private.broadcast_core_api(uuid,text,jsonb)'::regprocedure) <> 'ebf6c42c31691a6f175355f61d42ab3f'
 or (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='famo_private.broadcast_allowed(uuid,famo_private.broadcasts)'::regprocedure) <> 'b08995a1384ef2baffbb7037b5fbeea4'
 or (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='famo_private.broadcast_classic_allowed(uuid)'::regprocedure) <> 'ab370116469872329e6d4cd0bb6b9caa'
 or (select md5(replace(prosrc,chr(13),'')) from pg_proc where oid='famo_private.broadcast_classic_scope(famo_private.broadcasts)'::regprocedure) <> 'fc283c568738c719021fe65ae1d78c37'
 then raise exception 'classic_release_provenance_mismatch';end if;
end;
$guard$;

alter table famo_private.broadcast_config add column classic_public_enabled boolean not null default false;
comment on column famo_private.broadcast_config.classic_public_enabled is
 'Normal authenticated Classic capability/admission gate, false until explicit release approval. Independent of QA/PK/Music. End/Leave/targeted retirement remain available when false.';
alter table famo_private.broadcasts drop constraint broadcast_rollout_scope_check;
alter table famo_private.broadcasts add constraint broadcast_rollout_scope_check
 check((rollout_scope='qa' and qa_test) or (rollout_scope in('legacy','friends_beta','classic') and not qa_test));

create function famo_private.broadcast_normal_allowed(a uuid) returns boolean
language sql stable security definer set search_path='' as $normal$
 select exists(select 1 from public.profiles p join auth.users u on u.id=p.id
 where p.id=a and not coalesce(p.is_blocked,false) and u.deleted_at is null
 and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now()));
$normal$;
revoke all on function famo_private.broadcast_normal_allowed(uuid) from public,anon,authenticated,service_role;

create or replace function famo_private.broadcast_classic_allowed(a uuid) returns boolean
language sql stable security definer set search_path='' as $classic$
 select (famo_private.broadcast_qa_allowed(a) or famo_private.broadcast_beta_allowed(a)
 or (famo_private.broadcast_normal_allowed(a) and exists(select 1 from famo_private.broadcast_config where classic_public_enabled)))
 and exists(select 1 from public.profiles where id=a and not coalesce(is_blocked,false));
$classic$;
create or replace function famo_private.broadcast_classic_scope(b famo_private.broadcasts) returns boolean
language sql immutable set search_path='' as $scope$
 select b.qa_test or b.rollout_scope in('friends_beta','classic');
$scope$;
revoke all on function famo_private.broadcast_classic_allowed(uuid),famo_private.broadcast_classic_scope(famo_private.broadcasts)
 from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION famo_private.broadcast_allowed(a uuid, b famo_private.broadcasts)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.profiles where id=a and not coalesce(is_blocked,false))
 and (case when b.qa_test then famo_private.broadcast_qa_allowed(a) when b.rollout_scope='classic' then famo_private.broadcast_classic_allowed(a) and famo_private.broadcast_normal_allowed(b.host_id) and exists(select 1 from famo_private.broadcast_config where classic_public_enabled) when b.rollout_scope='friends_beta' then famo_private.broadcast_classic_allowed(a) and famo_private.broadcast_classic_allowed(b.host_id) else true end)
 and famo_private.collaboration_allowed(a,b.host_id) and not famo_private.channel_banned(a,b.channel_id,b.id)
 and not exists(select 1 from famo_private.broadcast_bans where broadcast_id=b.id and user_id=a and revoked_at is null)
 and (a=b.host_id or b.visibility in ('public','unlisted') or exists(select 1 from famo_private.broadcast_access where broadcast_id=b.id and user_id=a and revoked_at is null));
$function$;

CREATE OR REPLACE FUNCTION famo_private.broadcast_core_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts; m famo_private.broadcast_members; bid uuid; target uuid; cfg famo_private.broadcast_config;
begin
 if p_actor is null or not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'broadcast_auth_required';end if;
 perform famo_private.broadcast_expire();
 if p_action='mine' then
  return jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x order by x.created_at desc),'[]') from
   (select id,title,state,visibility,created_at,started_at,ended_at from famo_private.broadcasts where host_id=p_actor order by created_at desc limit 20)x));
 elsif p_action='discover' then
  return jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x),'[]') from
   (select d.id,d.title,d.viewer_count,d.started_at,p.name,p.avatar_url from famo_private.broadcasts d join public.profiles p on p.id=d.host_id
    where d.state='live' and d.visibility='public' and famo_private.broadcast_allowed(p_actor,d)
    and d.observed_at>clock_timestamp()-interval '30 seconds' order by d.started_at desc limit 50)x));
 elsif p_action='create' then
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text,908));
  -- Recovery wins over new creation, including duplicate clicks and lost responses.
  select * into b from famo_private.broadcasts where host_id=p_actor and (request_id=(p_body->>'requestId')::uuid or state<>'ended') order by created_at desc limit 1;
  if found then return famo_private.broadcast_state(p_actor,b.id);end if;
  select * into cfg from famo_private.broadcast_config;
  if not cfg.creation_enabled or cfg.worker_seen_at is null or cfg.webhook_seen_at is null
   or cfg.worker_seen_at<clock_timestamp()-interval '60 seconds' then raise exception 'broadcast_disabled';end if;
  if not famo_private.broadcast_classic_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
  -- QA and historical Beta remain independent; normal creation needs explicit global release.
  if not famo_private.broadcast_qa_allowed(p_actor) and not famo_private.broadcast_beta_allowed(p_actor)
   and (not cfg.classic_public_enabled or cfg.qa_creation_only) then raise exception 'broadcast_disabled';end if;
  if not exists(select 1 from famo_private.creator_profiles where user_id=p_actor) then raise exception 'broadcast_creator_required';end if;
  if not famo_private.quality_complete(p_actor) then raise exception 'profile_quality_required';end if;
  if (select count(*) from famo_private.broadcasts where host_id=p_actor and created_at>clock_timestamp()-interval '1 hour')>=12 then raise exception 'broadcast_rate_limit';end if;
  if nullif(btrim(p_body->>'title'),'') is null or length(p_body->>'title')>100 or coalesce(p_body->>'visibility','') not in ('public','private','unlisted') or p_body->>'requestId' is null then raise exception 'broadcast_invalid';end if;
  insert into famo_private.broadcasts(host_id,request_id,title,visibility,qa_test,rollout_scope) values(p_actor,(p_body->>'requestId')::uuid,btrim(p_body->>'title'),p_body->>'visibility',famo_private.broadcast_qa_allowed(p_actor),case when famo_private.broadcast_qa_allowed(p_actor) then 'qa' when cfg.classic_public_enabled and not cfg.qa_creation_only then 'classic' else 'friends_beta' end) returning * into b;
  insert into famo_private.broadcast_members(broadcast_id,user_id,role) values(b.id,p_actor,'host');
  return famo_private.broadcast_state(p_actor,b.id);
 end if;
 bid=(p_body->>'broadcastId')::uuid;
 select * into b from famo_private.broadcasts where id=bid for update;
 if not found or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
 if p_action='read' then return famo_private.broadcast_state(p_actor,b.id);end if;
 if p_action='end' then
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  perform famo_private.broadcast_end(b.id,'host_ended');return famo_private.broadcast_state(p_actor,b.id);
 end if;
 if b.state='ended' then raise exception 'broadcast_ended';end if;
 if p_action='join' then
  if p_actor=b.host_id and not exists(select 1 from famo_private.creator_profiles where user_id=p_actor) then raise exception 'broadcast_creator_required';end if;
  if p_actor<>b.host_id and b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
  if b.state='reconnecting' and b.disconnect_deadline<=clock_timestamp() and not coalesce(b.host_navigation_until>clock_timestamp(),false) then raise exception 'broadcast_ended';end if;
  insert into famo_private.broadcast_members(broadcast_id,user_id,role) values(b.id,p_actor,case when p_actor=b.host_id then 'host' else 'viewer' end)
  on conflict(broadcast_id,user_id) do update set admitted=true;
  select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
  if m.role='guest' then raise exception 'broadcast_guest_unavailable';end if;
  update famo_private.broadcast_members set issued_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor;
 elsif p_action='start' then
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  update famo_private.broadcasts set start_requested_at=coalesce(start_requested_at,clock_timestamp()) where id=b.id;
 elsif p_action in ('allow','revoke') then
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  target=(p_body->>'userId')::uuid;
  if target=b.host_id or not famo_private.collaboration_allowed(p_actor,target) then raise exception 'broadcast_unavailable';end if;
  if p_action='allow' then
   insert into famo_private.broadcast_access(broadcast_id,user_id) values(b.id,target) on conflict(broadcast_id,user_id) do update set revoked_at=null,granted_at=clock_timestamp();
  else
   update famo_private.broadcast_access set revoked_at=clock_timestamp() where broadcast_id=b.id and user_id=target;
   select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=target;
   if found then
    insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(m.identity));
    update famo_private.broadcast_members set admitted=false,identity=gen_random_uuid()::text where broadcast_id=b.id and user_id=target;
   end if;
  end if;
 elsif p_action='leave' then
  -- Host navigation is NOT End. Trusted media absence begins grace, never client claims.
  if p_actor<>b.host_id then
   select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
   if found and m.admitted then
    insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(m.identity));
    update famo_private.broadcast_members set admitted=false,identity=gen_random_uuid()::text where broadcast_id=b.id and user_id=p_actor;
   end if;
  end if;
 else raise exception 'broadcast_invalid';end if;
 return famo_private.broadcast_state(p_actor,b.id);
end$function$;

-- No switch update, enrollment, grants, RLS changes, PK/Music change or economic mutation.
-- Existing broadcast_api/retirement_api and provider ACK/source-generation fences are unchanged.

commit;
