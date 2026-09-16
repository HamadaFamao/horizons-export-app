-- Phase B recovery AFTER explicit creation disable, ending all broadcasts,
-- and draining revocations with Phase B worker. Retains all history/tables.
-- Never run against active sessions. No Production execution authorized here.
do $$begin
 if exists(select 1 from famo_private.broadcast_config where creation_enabled) or exists(select 1 from famo_private.broadcasts where state<>'ended') or exists(select 1 from famo_private.broadcast_media_jobs where done_at is null) then
 raise exception 'Disable creation, end sessions and drain Phase B cleanup first';end if;
end$$;
create or replace function famo_private.broadcast_state(a uuid,p_id uuid) returns jsonb language plpgsql set search_path='' as $$
declare b famo_private.broadcasts; result jsonb;begin
 select * into b from famo_private.broadcasts where id=p_id;
 if not found or not famo_private.broadcast_allowed(a,b) then raise exception 'broadcast_unavailable';end if;
 select jsonb_build_object('broadcast',to_jsonb(b)-array['request_id','lease_id','lease_until'],
 'host',jsonb_build_object('id',p.id,'name',p.name,'avatar_url',p.avatar_url,'profile_id',p.profile_id),
 'self',(select jsonb_build_object('role',m.role,'identity',m.identity,'admitted',m.admitted) from famo_private.broadcast_members m where m.broadcast_id=b.id and m.user_id=a),
 'hostIdentity',(select identity from famo_private.broadcast_members where broadcast_id=b.id and role='host'),
 'mediaCleanupPending',exists(select 1 from famo_private.broadcast_media_jobs where broadcast_id=b.id and done_at is null),
 'access',case when a=b.host_id then (select coalesce(jsonb_agg(jsonb_build_object('user_id',x.user_id,'name',pr.name)),'[]') from famo_private.broadcast_access x join public.profiles pr on pr.id=x.user_id where x.broadcast_id=b.id and x.revoked_at is null) else '[]'::jsonb end)
 into result from public.profiles p where p.id=b.host_id;
 return result;
end$$;

create or replace function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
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
  if not exists(select 1 from famo_private.creator_profiles where user_id=p_actor) then raise exception 'broadcast_creator_required';end if;
  if not famo_private.quality_complete(p_actor) then raise exception 'profile_quality_required';end if;
  if (select count(*) from famo_private.broadcasts where host_id=p_actor and created_at>clock_timestamp()-interval '1 hour')>=12 then raise exception 'broadcast_rate_limit';end if;
  if nullif(btrim(p_body->>'title'),'') is null or length(p_body->>'title')>100 or coalesce(p_body->>'visibility','') not in ('public','private','unlisted') or p_body->>'requestId' is null then raise exception 'broadcast_invalid';end if;
  insert into famo_private.broadcasts(host_id,request_id,title,visibility) values(p_actor,(p_body->>'requestId')::uuid,btrim(p_body->>'title'),p_body->>'visibility') returning * into b;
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
  if b.state='reconnecting' and b.disconnect_deadline<=clock_timestamp() then raise exception 'broadcast_ended';end if;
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
end$$;

create or replace function famo_private.broadcast_worker(p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts; lid uuid; count_now integer; host_connected boolean; host_media boolean; invalid jsonb; permitted jsonb;
begin
 perform famo_private.broadcast_expire();
 if p_action='heartbeat' then
  return jsonb_build_object('ids',(select coalesce(jsonb_agg(id),'[]') from (select id from famo_private.broadcasts where state<>'ended' order by observed_at nulls first limit 100)b));
 elsif p_action='healthy' then
  update famo_private.broadcast_config set worker_seen_at=clock_timestamp() where singleton=true;return '{}'::jsonb;
 elsif p_action='webhook' then
  update famo_private.broadcast_config set webhook_seen_at=clock_timestamp() where singleton=true;return '{}'::jsonb;
 elsif p_action='jobs' then
  return jsonb_build_object('jobs',(select coalesce(jsonb_agg(j),'[]') from (select * from famo_private.broadcast_media_jobs where done_at is null order by created_at limit 100)j));
 elsif p_action='ack' then
  update famo_private.broadcast_media_jobs set done_at=clock_timestamp(),attempts=attempts+1,last_error=null where id=(p_body->>'jobId')::uuid and done_at is null;return '{}'::jsonb;
 elsif p_action='failure' then
  update famo_private.broadcast_media_jobs set attempts=attempts+1,last_error=left(p_body->>'error',100) where id=(p_body->>'jobId')::uuid and done_at is null;return '{}'::jsonb;
 end if;
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
 if not found then return jsonb_build_object('missing',true);end if;
 if p_action='claim' then
  if b.lease_until>clock_timestamp() then return jsonb_build_object('busy',true);end if;
  if not coalesce((p_body->>'force')::boolean,false) and b.observed_at>clock_timestamp()-interval '3 seconds' then return jsonb_build_object('busy',true);end if;
  lid=gen_random_uuid();update famo_private.broadcasts set lease_id=lid,lease_until=clock_timestamp()+interval '15 seconds' where id=b.id;
  return jsonb_build_object('lease',lid,'state',b.state);
 elsif p_action='sync' then
  if b.lease_id is distinct from (p_body->>'lease')::uuid or b.lease_until<clock_timestamp() then return jsonb_build_object('stale',true);end if;
  if b.state<>'ended' and (not exists(select 1 from public.profiles where id=b.host_id and not coalesce(is_blocked,false)) or not exists(select 1 from famo_private.creator_profiles where user_id=b.host_id)) then
   perform famo_private.broadcast_end(b.id,'host_unavailable');select * into b from famo_private.broadcasts where id=b.id;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('identity',m.identity,'role',m.role)),'[]') into permitted from famo_private.broadcast_members m
   where m.broadcast_id=b.id and m.admitted and m.role in ('host','viewer') and b.state<>'ended' and famo_private.broadcast_allowed(m.user_id,b);
  select coalesce(jsonb_agg(x->>'identity'),'[]') into invalid from jsonb_array_elements(coalesce(p_body->'participants','[]'))x
   where not exists(select 1 from jsonb_array_elements(permitted)p where p->>'identity'=x->>'identity');
  if b.state='ended' then return jsonb_build_object('remove',invalid,'permissions','[]'::jsonb,'ended',true);end if;
  select exists(select 1 from jsonb_array_elements(p_body->'participants')x join famo_private.broadcast_members m on m.identity=x->>'identity'
   where m.broadcast_id=b.id and m.role='host' and x->>'active'='true'),
   exists(select 1 from jsonb_array_elements(p_body->'participants')x join famo_private.broadcast_members m on m.identity=x->>'identity'
   where m.broadcast_id=b.id and m.role='host' and x->>'active'='true' and x->>'media'='true') into host_connected,host_media;
  if b.state='preparing' and b.start_requested_at is not null and host_connected and host_media then
   update famo_private.broadcasts set state='live',started_at=clock_timestamp() where id=b.id;
  elsif b.state='live' and not host_connected then
   update famo_private.broadcasts set state='reconnecting',disconnect_deadline=clock_timestamp()+interval '90 seconds' where id=b.id;
  elsif b.state='reconnecting' and host_connected and b.disconnect_deadline>clock_timestamp() then
   update famo_private.broadcasts set state='live',disconnect_deadline=null where id=b.id;
  end if;
  update famo_private.broadcast_presence set connected=false where broadcast_id=b.id;
  insert into famo_private.broadcast_presence(broadcast_id,user_id)
  select distinct b.id,m.user_id from jsonb_array_elements(p_body->'participants')x join famo_private.broadcast_members m on m.identity=x->>'identity'
  where m.broadcast_id=b.id and m.admitted and m.role='viewer' and x->>'active'='true' and famo_private.broadcast_allowed(m.user_id,b)
  on conflict(broadcast_id,user_id) do update set connected=true,last_seen_at=clock_timestamp();
  select count(*) into count_now from famo_private.broadcast_presence where broadcast_id=b.id and connected;
  update famo_private.broadcasts set viewer_count=count_now,peak_viewers=greatest(peak_viewers,count_now),
   unique_viewers=(select count(*) from famo_private.broadcast_presence where broadcast_id=b.id),observed_at=clock_timestamp(),lease_id=null,lease_until=null where id=b.id;
  return jsonb_build_object('remove',invalid,'permissions',permitted);
 end if;
 raise exception 'broadcast_invalid';
end$$;

-- Retain broadcast_allowed with ban protection and all audit/chat/invitation rows.
