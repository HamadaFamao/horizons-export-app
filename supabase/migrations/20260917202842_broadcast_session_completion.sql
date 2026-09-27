-- Additive saved creator setup; existing sessions and grants remain unchanged.
create table famo_private.broadcast_channels(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null unique references public.profiles(id),
 title text not null check(length(btrim(title)) between 1 and 100),
 category text not null default '' check(length(category)<=60),
 visibility text not null check(visibility in ('public','private','unlisted')),
 camera_facing text not null default 'user' check(camera_facing in ('user','environment')),
 moderator_ids uuid[] not null default '{}' check(cardinality(moderator_ids)<=20),
 settings jsonb not null default '{}' check(jsonb_typeof(settings)='object'),
 updated_at timestamptz not null default clock_timestamp()
);
alter table famo_private.broadcast_channels enable row level security;
revoke all on famo_private.broadcast_channels from public,anon,authenticated,service_role;
alter table famo_private.broadcasts add column channel_id uuid references famo_private.broadcast_channels(id);
create table famo_private.broadcast_moderator_defaults(
 broadcast_id uuid references famo_private.broadcasts(id),user_id uuid references public.profiles(id),
 applied_at timestamptz,primary key(broadcast_id,user_id)
);
alter table famo_private.broadcast_moderator_defaults enable row level security;
revoke all on famo_private.broadcast_moderator_defaults from public,anon,authenticated,service_role;

-- Preserve the previous implementation as an internal recovery reference only.
alter function famo_private.broadcast_api(uuid,text,jsonb) rename to broadcast_session_api;
revoke all on function famo_private.broadcast_session_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare c famo_private.broadcast_channels;b famo_private.broadcasts;result jsonb;mods uuid[];u uuid;previous_id uuid;
begin
 if p_action in ('setup_read','setup_save') then
  if not famo_private.broadcast_qa_allowed(p_actor) or not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'broadcast_unavailable';end if;
  if p_action='setup_save' then
   if not famo_private.quality_complete(p_actor) then raise exception 'profile_quality_required';end if;
   if nullif(btrim(p_body->>'title'),'') is null or length(p_body->>'title')>100 or length(coalesce(p_body->>'category',''))>60
    or coalesce(p_body->>'visibility','') not in ('public','private','unlisted') or coalesce(p_body->>'cameraFacing','user') not in ('user','environment')
    or jsonb_typeof(coalesce(p_body->'moderatorIds','[]'))<>'array' or jsonb_array_length(coalesce(p_body->'moderatorIds','[]'))>20 then raise exception 'broadcast_invalid';end if;
   select coalesce(array_agg(distinct value::uuid),'{}') into mods from jsonb_array_elements_text(coalesce(p_body->'moderatorIds','[]'));
   foreach u in array mods loop
    if u=p_actor or not famo_private.broadcast_qa_allowed(u) or not famo_private.collaboration_allowed(p_actor,u) then raise exception 'broadcast_unavailable';end if;
   end loop;
   perform pg_advisory_xact_lock(hashtextextended(p_actor::text,908));
   insert into famo_private.broadcast_channels(owner_id,title,category,visibility,camera_facing,moderator_ids)
   values(p_actor,btrim(p_body->>'title'),btrim(coalesce(p_body->>'category','')),p_body->>'visibility',coalesce(p_body->>'cameraFacing','user'),mods)
   on conflict(owner_id) do update set title=excluded.title,category=excluded.category,visibility=excluded.visibility,camera_facing=excluded.camera_facing,moderator_ids=excluded.moderator_ids,updated_at=clock_timestamp();
  end if;
  select * into c from famo_private.broadcast_channels where owner_id=p_actor;
  return jsonb_build_object('setup',case when c.id is null then null else to_jsonb(c)||jsonb_build_object('moderators',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'avatar_url',p.avatar_url)),'[]') from public.profiles p where p.id=any(c.moderator_ids) and famo_private.collaboration_allowed(p_actor,p.id))) end);
 end if;
 if p_action='create' then
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text,908));
  select id into previous_id from famo_private.broadcasts where host_id=p_actor and (request_id=(p_body->>'requestId')::uuid or state<>'ended') order by created_at desc limit 1;
  result=famo_private.broadcast_session_api(p_actor,p_action,p_body);
  if previous_id is null then
   select * into c from famo_private.broadcast_channels where owner_id=p_actor;
   if c.id is not null then
    update famo_private.broadcasts set channel_id=c.id where id=(result#>>'{broadcast,id}')::uuid and host_id=p_actor and state='preparing';
    insert into famo_private.broadcast_moderator_defaults(broadcast_id,user_id)
    select (result#>>'{broadcast,id}')::uuid,default_mod.user_id from unnest(c.moderator_ids) as default_mod(user_id) where famo_private.broadcast_qa_allowed(default_mod.user_id) and famo_private.collaboration_allowed(p_actor,default_mod.user_id);
   end if;
  end if;
  return famo_private.broadcast_state(p_actor,(result#>>'{broadcast,id}')::uuid);
 end if;
 result=famo_private.broadcast_session_api(p_actor,p_action,p_body);
 if p_action='join_audience' then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  -- Defaults do not admit users, bypass Private access, or grant media rights.
  -- Apply once per session only, so a Host removal cannot be undone by reconnect.
  if b.qa_test and b.state<>'ended' and famo_private.broadcast_allowed(p_actor,b)
   and exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor and admitted and joined_at is not null)
   and exists(select 1 from famo_private.broadcast_moderator_defaults where broadcast_id=b.id and user_id=p_actor and applied_at is null) then
   update famo_private.broadcast_moderator_defaults set applied_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor;
   update famo_private.broadcast_members set moderator=true where broadcast_id=b.id and user_id=p_actor;
   insert into famo_private.broadcast_social_audit(broadcast_id,actor_id,target_id,action) values(b.id,b.host_id,p_actor,'saved_moderator_applied');
   result=famo_private.broadcast_state(p_actor,b.id);
  end if;
 end if;
 return result;
end$$;
revoke all on function famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
-- Rebind SQL gateway after function rename (PostgreSQL may retain dependencies).
create or replace function public.broadcast_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb language sql set search_path='' as $$select famo_private.broadcast_api(p_actor,p_action,p_body);$$;

-- Fail fast if the reviewed baseline does not match; never silently weaken rules.
do $migration$
declare d text;n text;
begin
 d=pg_get_functiondef('famo_private.broadcast_session_api(uuid,text,jsonb)'::regprocedure);
 n='update famo_private.broadcast_members set joined_at=null,moderator=false,role=''viewer'',seat=null,mic_blocked=false where broadcast_id=b.id and user_id=target;';
 if strpos(d,n)=0 then raise exception 'Unexpected leave baseline';end if;
 d=replace(d,n,n||'
 update famo_private.broadcast_guest_requests set status=''cancelled'',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=target and status=''pending'';');
 n='if p_action=''guest_accept'' then';
 if strpos(d,n)=0 then raise exception 'Unexpected accept baseline';end if;
 d=replace(d,n,n||'
 if r.kind=''request'' and not exists(select 1 from famo_private.broadcast_members mm join famo_private.broadcast_presence pp using(broadcast_id,user_id) where mm.broadcast_id=b.id and mm.user_id=r.user_id and mm.admitted and mm.joined_at is not null and mm.role=''viewer'' and pp.connected and pp.last_seen_at>clock_timestamp()-interval ''30 seconds'') then raise exception ''broadcast_invitation_changed'';end if;');
 execute d;
 d=pg_get_functiondef('famo_private.broadcast_worker(text,jsonb)'::regprocedure);
 n='select count(*) into count_now from famo_private.broadcast_presence';
 if strpos(d,n)=0 then raise exception 'Unexpected observation baseline';end if;
 d=replace(d,n,$patch$-- Cancel only incoming requests after authoritative observation; invitations remain deliverable.
  with cancelled as (
   update famo_private.broadcast_guest_requests r set status='cancelled',answered_at=clock_timestamp()
   where r.broadcast_id=b.id and r.kind='request' and r.status='pending' and not exists(
    select 1 from famo_private.broadcast_members mm join famo_private.broadcast_presence pp using(broadcast_id,user_id)
    where mm.broadcast_id=b.id and mm.user_id=r.user_id and mm.admitted and mm.joined_at is not null and mm.role='viewer' and pp.connected)
   returning r.user_id
  ) insert into famo_private.broadcast_social_audit(broadcast_id,target_id,action) select b.id,user_id,'guest_request_presence_cancelled' from cancelled;
  select count(*) into count_now from famo_private.broadcast_presence$patch$);
 execute d;
 d=pg_get_functiondef('famo_private.broadcast_state(uuid,uuid)'::regprocedure);
 n='''hostIdentity'',';
 if strpos(d,n)=0 then raise exception 'Unexpected state baseline';end if;
 d=replace(d,n,$patch$'setup',case when a=b.host_id then (select jsonb_build_object('camera_facing',c.camera_facing,'category',c.category) from famo_private.broadcast_channels c where c.id=b.channel_id) else null end,
 'hostIdentity',$patch$);
 execute d;
end $migration$;
comment on table famo_private.broadcast_channels is 'Owner-managed defaults only. Each new broadcast has a new session; no historical backfill. settings reserved and not client-writable.';

