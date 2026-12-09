-- Smart PK opponent discovery (engagement/level proximity + random fallback + decline deprioritization)
-- and fast Team PK post-Ready startup (direct media_pending transition, heartbeat wakeRequired, accurate verify response).

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_base_advance(p uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin
 perform pg_advisory_xact_lock(7220922,1);
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_sides where pk_id=p) order by id for update;
 if exists(select 1 from famo_private.live_pk_sessions where id=p and state in('setup','countdown') and result is null) then
  perform famo_private.broadcast_require_solo(broadcast_id) from famo_private.live_pk_sides where pk_id=p;
 end if;

 -- A gathering is an ongoing meeting; its lobby wait deadline is not a round deadline.
 update famo_private.live_pk_sessions z set setup_until=clock_timestamp()+interval '5 minutes'
 where z.id=p and z.unified_lobby and z.result is null
  and z.state in('assembling','assembled','setup') and z.setup_until<clock_timestamp()+interval '60 seconds'
  and exists(select 1 from famo_private.live_pk_gatherings g
   where g.current_pk=p and not g.closed
    and (select count(*) from famo_private.live_pk_gathering_members gm where gm.gathering_id=g.id and gm.present)>=2
    and not exists(select 1 from famo_private.live_pk_gathering_members gm
     left join famo_private.broadcasts b on b.id=gm.broadcast_id
     left join famo_private.broadcast_contexts c on c.actor_id=gm.actor_id and c.broadcast_id=gm.broadcast_id
     left join famo_private.broadcast_members m on m.broadcast_id=gm.broadcast_id and m.user_id=gm.actor_id
     where gm.gathering_id=g.id and gm.present and not coalesce(
      b.state='live' and b.visibility in ('public','unlisted') and b.host_id=gm.actor_id and b.host_connected and not b.host_away
      and b.observed_at>clock_timestamp()-interval '60 seconds'
      and c.phase='active' and m.role='host' and m.admitted and not m.media_suspended
      and famo_private.live_pk_enabled(gm.actor_id)
      and not exists(select 1 from famo_private.live_pk_gathering_members other
       join famo_private.broadcasts ob on ob.id=other.broadcast_id
       where other.gathering_id=g.id and other.present and not famo_private.broadcast_allowed(gm.actor_id,ob)),false)));

 perform famo_private.live_pk_topology_base_advance(p);
end $function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_stage_a_command(a uuid, action text, body jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare bid uuid=(body->>'broadcastId')::uuid;p uuid=(body->>'pkId')::uuid;req uuid=(body->>'requestId')::uuid;
 b famo_private.broadcasts;s famo_private.live_pk_sessions;q famo_private.live_pk_team_slots;prior famo_private.live_pk_commands;
 target uuid;slotname text=body->>'slot';x record;y record;answer jsonb;
 v_caller_level int;v_caller_viewers int;v_caller_engagement numeric;
begin
 if not famo_private.live_pk_team_enabled(a) then raise exception 'pk_unavailable';end if;
 perform pg_advisory_xact_lock(7220922,1);
 perform famo_private.live_pk_expire();
 select * into b from famo_private.broadcasts where id=bid;
 if b.host_id is distinct from a or not famo_private.broadcast_allowed(a,b) then raise exception 'pk_host_required';end if;
 if action='team_read' then return famo_private.live_pk_team_snapshot(a,bid);end if;
 if not coalesce(famo_private.live_pk_team_eligible(a,bid),false) and action<>'team_cancel' then raise exception 'pk_host_unavailable';end if;
 if action='team_discover' then
  if p is not null and not exists(select 1 from famo_private.live_pk_sessions where id=p and mode='team2v2' and (invited_by=a or unified_lobby and famo_private.live_pk_lobby_controller(a,id)) and state='assembling' and result is null) then raise exception 'pk_unavailable';end if;
  select coalesce(w.level,0) into v_caller_level from public.wallets w where w.user_id=a;
  v_caller_level=coalesce(v_caller_level,0);
  select count(*) into v_caller_viewers from famo_private.broadcast_members m where m.broadcast_id=bid and m.admitted and m.role='viewer';
  v_caller_engagement=(v_caller_viewers*10.0)+(least(coalesce(b.like_count,0),5000)/5.0)+(v_caller_level*2.0);
  return jsonb_build_object('candidates',coalesce((
   with scored as (
    select r.id broadcast_id,r.host_id,h.name,h.avatar_url,coalesce(w.level,0) level,
     (select count(*) from famo_private.broadcast_members m where m.broadcast_id=r.id and m.admitted and m.role='viewer') viewer_count,
     coalesce(r.like_count,0) like_count,
     (
      exists(select 1 from famo_private.live_pk_sessions ls join famo_private.live_pk_sides sd on sd.pk_id=ls.id where ls.invited_by=a and ls.state='cancelled' and ls.reason='decline' and ls.closed_at>clock_timestamp()-interval '3 minutes' and sd.host_id=r.host_id)
      or exists(select 1 from famo_private.live_pk_team_slots ts join famo_private.live_pk_sessions ls on ls.id=ts.pk_id where ts.host_id=r.host_id and ts.status='declined' and (ts.pk_id=p or (ls.invited_by=a and ls.created_at>clock_timestamp()-interval '5 minutes')))
     ) recently_declined
    from famo_private.broadcasts r join public.profiles h on h.id=r.host_id left join public.wallets w on w.user_id=r.host_id
    where r.host_id<>a and famo_private.live_pk_team_eligible(a,r.id) and famo_private.live_pk_team_eligible(r.host_id,bid)
    and not exists(select 1 from famo_private.live_pk_reservations rr join famo_private.broadcasts rb on rb.id=rr.broadcast_id where rb.host_id=r.host_id)
    and not exists(select 1 from famo_private.live_pk_team_slots t where t.pk_id=p and t.host_id=r.host_id and t.status in('pending','accepted'))
    and not exists(select 1 from famo_private.live_pk_team_slots t where t.pk_id=p and t.status in('pending','accepted') and
     (not coalesce(famo_private.live_pk_team_eligible(t.host_id,r.id),false) or not coalesce(famo_private.live_pk_team_eligible(r.host_id,t.broadcast_id),false)))
   ),
   ranked as (
    select sc.broadcast_id,sc.host_id,sc.name,sc.avatar_url,sc.level,sc.viewer_count,sc.like_count,sc.recently_declined,
     abs(((sc.viewer_count*10.0)+(least(sc.like_count,5000)/5.0)+(sc.level*2.0))-v_caller_engagement) as engagement_distance,
     (abs(((sc.viewer_count*10.0)+(least(sc.like_count,5000)/5.0)+(sc.level*2.0))-v_caller_engagement)<=greatest(25.0,v_caller_engagement*0.45) and abs(sc.level-v_caller_level)<=15) as is_close_match
    from scored sc
   ),
   ordered as (
    select rk.*,row_number() over (order by rk.recently_declined asc,rk.is_close_match desc,case when rk.is_close_match then rk.engagement_distance else 999999999 end asc,random()) as ord
    from ranked rk
    order by ord
    limit 30
   )
   select jsonb_agg(jsonb_build_object(
    'broadcast_id',z.broadcast_id,
    'host_id',z.host_id,
    'name',z.name,
    'avatar_url',z.avatar_url,
    'level',z.level,
    'viewer_count',z.viewer_count,
    'like_count',z.like_count,
    'recently_declined',z.recently_declined,
    'match_tier',case when z.is_close_match then 'close' else 'random' end
   ) order by z.ord) from ordered z),'[]'::jsonb));
 end if;
 if req is null then raise exception 'pk_request_required';end if;
 select * into prior from famo_private.live_pk_commands where actor_id=a and request_id=req;
 if found then if prior.command<>action or prior.payload<>body then raise exception 'pk_request_conflict';end if;return prior.response;end if;
 if action='team_create' then
  if exists(select 1 from famo_private.live_pk_reservations r join famo_private.broadcasts rb on rb.id=r.broadcast_id where rb.host_id=a) then raise exception 'pk_reserved';end if;
  insert into famo_private.live_pk_sessions(state,mode,invited_by,duration_seconds,setup_until) values('assembling','team2v2',a,60,clock_timestamp()+interval '5 minutes') returning id into p;
  insert into famo_private.live_pk_team_slots(pk_id,slot) values(p,'A1'),(p,'A2'),(p,'B1'),(p,'B2');
  update famo_private.live_pk_team_slots set host_id=a,broadcast_id=bid,status='accepted',accepted_at=clock_timestamp() where pk_id=p and slot='A1';
  insert into famo_private.live_pk_reservations values(bid,p);
 else
  select * into s from famo_private.live_pk_sessions where id=p and mode='team2v2' for update;
  if not found or s.result is not null then raise exception 'pk_closed';end if;
  if action not in('team_accept','team_decline') and (body->>'revision')::bigint is distinct from s.revision then raise exception 'pk_changed';end if;
  if action='team_cancel' then
   if not exists(select 1 from famo_private.live_pk_team_slots where pk_id=p and broadcast_id=bid and host_id=a and status='accepted') then raise exception 'pk_unavailable';end if;
   perform famo_private.live_pk_team_cancel(p,'cancel');
  elsif action='team_invite' then
   if s.state<>'assembling' or (s.invited_by<>a and not famo_private.live_pk_lobby_controller(a,p)) or s.unified_lobby and not s.lobby_expanded and not exists(
    select 1 from famo_private.live_pk_gatherings g
    join famo_private.live_pk_gathering_sessions gs on gs.gathering_id=g.id and gs.pk_id=p
    join famo_private.live_pk_gathering_members gm on gm.gathering_id=g.id and gm.actor_id=a and gm.broadcast_id=bid and gm.present
    where g.current_pk=p and not g.closed and g.desired_mode='1v1'
     and (select count(*) from famo_private.live_pk_team_slots where pk_id=p and status='accepted')=1
     and not exists(select 1 from famo_private.live_pk_team_slots where pk_id=p and status='pending')
   ) or slotname not in('A1','A2','B1','B2') or slotname='A1' and not s.unified_lobby then raise exception 'pk_invalid';end if;
   select * into q from famo_private.live_pk_team_slots where pk_id=p and slot=slotname;
   if q.status not in('empty','declined','expired') then raise exception 'pk_slot_occupied';end if;
   target=(body->>'rivalId')::uuid;
   if target=bid or not coalesce(famo_private.live_pk_team_eligible(a,target),false) then raise exception 'pk_rival_unavailable';end if;
   for x in select host_id,broadcast_id from famo_private.live_pk_team_slots where pk_id=p and status in('accepted','pending') loop
    if x.broadcast_id=target or x.host_id=(select host_id from famo_private.broadcasts where id=target) or not coalesce(famo_private.live_pk_team_eligible(x.host_id,target),false)
    or not coalesce(famo_private.live_pk_team_eligible((select host_id from famo_private.broadcasts where id=target),x.broadcast_id),false) then raise exception 'pk_rival_unavailable';end if;
   end loop;
   if exists(select 1 from famo_private.live_pk_reservations rr join famo_private.broadcasts rb on rb.id=rr.broadcast_id where rb.host_id=(select host_id from famo_private.broadcasts where id=target)) then raise exception 'pk_reserved';end if;
   update famo_private.live_pk_team_slots set host_id=(select host_id from famo_private.broadcasts where id=target),broadcast_id=target,status='pending',invitation_id=gen_random_uuid(),expires_at=clock_timestamp()+interval '60 seconds',accepted_at=null where pk_id=p and slot=slotname;
   perform famo_private.live_pk_team_revise(p);
  elsif action in('team_accept','team_decline') then
   select * into q from famo_private.live_pk_team_slots where pk_id=p and slot=slotname and invitation_id=(body->>'invitationId')::uuid;
   if s.state<>'assembling' or q.host_id is distinct from a or q.broadcast_id is distinct from bid or q.status<>'pending' or q.expires_at<=clock_timestamp() then raise exception 'pk_invitation_changed';end if;
   if action='team_accept' then
    for x in select * from famo_private.live_pk_team_slots where pk_id=p and status in('pending','accepted') loop
     perform famo_private.broadcast_require_solo(x.broadcast_id);
     for y in select host_id from famo_private.live_pk_team_slots where pk_id=p and status in('pending','accepted') loop
      if not coalesce(famo_private.live_pk_team_eligible(y.host_id,x.broadcast_id),false) then raise exception 'pk_rival_unavailable';end if;
     end loop;
    end loop;
    insert into famo_private.live_pk_reservations values(bid,p);
    update famo_private.live_pk_team_slots set status='accepted',accepted_at=clock_timestamp() where pk_id=p and slot=slotname;
    if s.unified_lobby then perform famo_private.live_pk_lobby_reseat(p);end if;
   else update famo_private.live_pk_team_slots set status='declined' where pk_id=p and slot=slotname;end if;
   perform famo_private.live_pk_team_revise(p);
   if not s.unified_lobby and (select count(*) from famo_private.live_pk_team_slots where pk_id=p and status='accepted')=4 then update famo_private.live_pk_sessions set state='assembled' where id=p;end if;
  else raise exception 'pk_invalid';end if;
 end if;
 answer=famo_private.live_pk_team_snapshot(a,bid);
 insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response) values(a,req,action,body,answer);
 return answer;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_topology_base_gateway(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts;s famo_private.live_pk_sessions; prior famo_private.live_pk_commands; bid uuid;p uuid;rid uuid;req uuid;duration int; answer jsonb;candidate record;start_time timestamptz;
 v_caller_level int;v_caller_viewers int;v_caller_engagement numeric;
begin
 if p_actor is null or not famo_private.live_pk_enabled(p_actor) then raise exception 'pk_unavailable' using errcode='42501';end if;
 if jsonb_typeof(p_body)<>'object' or length(p_body::text)>4096 then raise exception 'pk_invalid';end if;
 bid=(p_body->>'broadcastId')::uuid;
 if p_action not in('read','discover','preference','invite','accept','decline','cancel','duration','ready','quick','quick_cancel') then raise exception 'pk_invalid';end if;
 perform pg_advisory_xact_lock(7220922,1);
 perform famo_private.live_pk_expire();
 select * into b from famo_private.broadcasts where id=bid;
 if not found or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'pk_unavailable';end if;
 if p_action='read' then return famo_private.live_pk_snapshot(p_actor,bid);end if;
 if b.host_id<>p_actor then raise exception 'pk_host_required' using errcode='42501';end if;
 if not famo_private.live_pk_eligible(p_actor,b) then raise exception 'pk_host_unavailable';end if;
 if p_action='discover' then
  select coalesce(w.level,0) into v_caller_level from public.wallets w where w.user_id=p_actor;
  v_caller_level=coalesce(v_caller_level,0);
  select count(*) into v_caller_viewers from famo_private.broadcast_members m where m.broadcast_id=bid and m.admitted and m.role='viewer';
  v_caller_engagement=(v_caller_viewers*10.0)+(least(coalesce(b.like_count,0),5000)/5.0)+(v_caller_level*2.0);
  return jsonb_build_object('rivals',coalesce((
   with scored as (
    select r.id broadcast_id,r.host_id,r.channel_id,r.title,h.name,h.avatar_url,coalesce(w.level,0) level,
     (select count(*) from famo_private.broadcast_members m where m.broadcast_id=r.id and m.admitted and m.role='viewer') viewer_count,
     coalesce(r.like_count,0) like_count,
     (
      exists(select 1 from famo_private.live_pk_sessions ls join famo_private.live_pk_sides sd on sd.pk_id=ls.id where ls.invited_by=p_actor and ls.state='cancelled' and ls.reason='decline' and ls.closed_at>clock_timestamp()-interval '3 minutes' and sd.host_id=r.host_id)
      or exists(select 1 from famo_private.live_pk_team_slots ts join famo_private.live_pk_sessions ls on ls.id=ts.pk_id where ts.host_id=r.host_id and ts.status='declined' and ls.invited_by=p_actor and ls.created_at>clock_timestamp()-interval '5 minutes')
     ) recently_declined
    from famo_private.broadcasts r join public.profiles h on h.id=r.host_id join famo_private.live_pk_preferences pr on pr.host_id=r.host_id and pr.accept_challenges
    left join public.wallets w on w.user_id=r.host_id
    where r.host_id<>p_actor and famo_private.live_pk_eligible(p_actor,r) and famo_private.live_pk_eligible(r.host_id,b)
    and not exists(select 1 from famo_private.live_pk_reservations where broadcast_id=r.id)
   ),
   ranked as (
    select sc.broadcast_id,sc.host_id,sc.channel_id,sc.title,sc.name,sc.avatar_url,sc.level,sc.viewer_count,sc.like_count,sc.recently_declined,
     abs(((sc.viewer_count*10.0)+(least(sc.like_count,5000)/5.0)+(sc.level*2.0))-v_caller_engagement) as engagement_distance,
     (abs(((sc.viewer_count*10.0)+(least(sc.like_count,5000)/5.0)+(sc.level*2.0))-v_caller_engagement)<=greatest(25.0,v_caller_engagement*0.45) and abs(sc.level-v_caller_level)<=15) as is_close_match
    from scored sc
   ),
   ordered as (
    select rk.*,row_number() over (order by rk.recently_declined asc,rk.is_close_match desc,case when rk.is_close_match then rk.engagement_distance else 999999999 end asc,random()) as ord
    from ranked rk
    order by ord
    limit 30
   )
   select jsonb_agg(jsonb_build_object(
    'broadcast_id',x.broadcast_id,
    'host_id',x.host_id,
    'channel_id',x.channel_id,
    'title',x.title,
    'name',x.name,
    'avatar_url',x.avatar_url,
    'level',x.level,
    'viewer_count',x.viewer_count,
    'like_count',x.like_count,
    'recently_declined',x.recently_declined,
    'match_tier',case when x.is_close_match then 'close' else 'random' end
   ) order by x.ord) from ordered x),'[]'::jsonb));
 end if;
 req=(p_body->>'requestId')::uuid;if req is null then raise exception 'pk_request_required';end if;
 select * into prior from famo_private.live_pk_commands where actor_id=p_actor and request_id=req;
 if found then if prior.command<>p_action or prior.payload<>p_body then raise exception 'pk_request_conflict';end if;return prior.response;end if;
 if (select count(*) from famo_private.live_pk_commands where actor_id=p_actor and created_at>clock_timestamp()-interval '1 minute')>=60 then raise exception 'pk_rate_limit';end if;
 if p_action='preference' then
 if jsonb_typeof(p_body->'enabled') is distinct from 'boolean' then raise exception 'pk_invalid';end if;
 insert into famo_private.live_pk_preferences values(p_actor,(p_body->>'enabled')::boolean) on conflict(host_id) do update set accept_challenges=excluded.accept_challenges;
 if not (p_body->>'enabled')::boolean then delete from famo_private.live_pk_queue where host_id=p_actor;perform famo_private.live_pk_expire();end if;
 elsif p_action='quick_cancel' then delete from famo_private.live_pk_queue where broadcast_id=bid;
 elsif p_action in('invite','quick') then
 duration=(p_body->>'duration')::int;if duration is null or duration not in(60,180,300) then raise exception 'pk_invalid';end if;
 if p_action='invite' then p=famo_private.live_pk_pair(p_actor,bid,(p_body->>'rivalId')::uuid,duration);
 else
 if not coalesce((select accept_challenges from famo_private.live_pk_preferences where host_id=p_actor),false) or exists(select 1 from famo_private.live_pk_reservations where broadcast_id=bid) then raise exception 'pk_unavailable';end if;
 insert into famo_private.live_pk_queue values(bid,p_actor,duration,clock_timestamp()+interval '30 seconds') on conflict(broadcast_id) do update set expires_at=excluded.expires_at,duration_seconds=excluded.duration_seconds;
 for candidate in select q.broadcast_id from famo_private.live_pk_queue q join famo_private.broadcasts r on r.id=q.broadcast_id where q.broadcast_id<>bid and q.expires_at>clock_timestamp() and q.duration_seconds=duration and famo_private.live_pk_eligible(p_actor,r) and famo_private.live_pk_eligible(r.host_id,b) order by q.expires_at loop
 begin p=famo_private.live_pk_pair(p_actor,bid,candidate.broadcast_id,duration,true);exit;exception when raise_exception then if sqlerrm not in('pk_rival_unavailable','pk_reserved','pk_intent_expired') then raise;end if;end;
 end loop;
 end if;
 else
 p=(p_body->>'pkId')::uuid;
 select * into s from famo_private.live_pk_sessions where id=p for update;
 if not found or not exists(select 1 from famo_private.live_pk_sides where pk_id=p and broadcast_id=bid and host_id=p_actor) or not famo_private.live_pk_access(p_actor,p,false) then raise exception 'pk_unavailable';end if;
 if s.result is not null then raise exception 'pk_closed';end if;
 if p_action='accept' then
 if s.state<>'invited' or s.invited_by=p_actor or s.invite_until<=clock_timestamp() or not famo_private.live_pk_access(p_actor,p,true) then raise exception 'pk_invitation_changed';end if;
 update famo_private.live_pk_sessions set state='setup',setup_until=clock_timestamp()+interval '120 seconds',revision=revision+1 where id=p;
 elsif p_action in('decline','cancel') then
 if p_action='decline' and (s.state<>'invited' or s.invited_by=p_actor) then raise exception 'pk_invalid';end if;
 perform famo_private.live_pk_finish(p,'cancelled',p_action);
 elsif p_action='duration' then
 duration=(p_body->>'duration')::int;if s.state<>'setup' or duration is null or duration not in(60,180,300) then raise exception 'pk_invalid';end if;
 update famo_private.live_pk_sessions set duration_seconds=duration,revision=revision+1 where id=p;
 update famo_private.live_pk_sides set ready=false where pk_id=p;
 elsif p_action='ready' then
 if s.state<>'setup' or (p_body->>'revision')::bigint is distinct from s.revision or not famo_private.live_pk_access(p_actor,p,true) then raise exception 'pk_setup_changed';end if;
 if (select count(*) from famo_private.live_pk_exports where pk_id=p and state='READY' and observed_at>clock_timestamp()-interval '20 seconds')<>2 then raise exception 'pk_media_pending';end if;
 update famo_private.live_pk_sides set ready=true where pk_id=p and host_id=p_actor;
 if (select count(*) from famo_private.live_pk_sides where pk_id=p and ready)=2 then
 start_time=clock_timestamp()+interval '3 seconds';
 update famo_private.live_pk_sessions set state='countdown',starts_at=start_time,ends_at=start_time+make_interval(secs=>duration_seconds),revision=revision+1 where id=p;
 end if;
 end if;
 end if;
 answer=famo_private.live_pk_snapshot(p_actor,bid);
 insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response) values(p_actor,req,p_action,p_body,answer);
 return answer;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_command(a uuid, action text, body jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare bid uuid=(body->>'broadcastId')::uuid;p uuid=(body->>'pkId')::uuid;req uuid=(body->>'requestId')::uuid;
 s famo_private.live_pk_sessions;q famo_private.live_pk_team_slots;prior famo_private.live_pk_commands;x jsonb;m famo_private.broadcast_members;c famo_private.broadcast_contexts;
 at_time timestamptz;answer jsonb;pool jsonb;target jsonb;contract jsonb;clean jsonb=body-'authority';
begin
 if not famo_private.live_pk_team_enabled(a) then raise exception 'pk_unavailable';end if;
 perform pg_advisory_xact_lock(7220922,1);
 if req is not null then
  select * into prior from famo_private.live_pk_commands where actor_id=a and request_id=req;
  if found then if prior.command<>action or prior.payload<>clean then raise exception 'pk_request_conflict';end if;return prior.response;end if;
 end if;
 if not exists(select 1 from famo_private.broadcasts b where b.id=bid and b.host_id=a and famo_private.broadcast_allowed(a,b)) then raise exception 'pk_host_required';end if;
 if action='team_probe' then return famo_private.live_pk_team_probe(a,bid,p);end if;
 if action in('team_read','team_ready','team_duration') then
  at_time=(body->'authority'->>'at')::timestamptz;
  if at_time is null or at_time<clock_timestamp()-interval '5 seconds' or at_time>clock_timestamp()+interval '1 second' or jsonb_typeof(body->'authority'->'sources')<>'array' then raise exception 'pk_source_unverified';end if;
  for x in select value from jsonb_array_elements(body->'authority'->'sources') loop
   select * into m from famo_private.broadcast_members where broadcast_id=(x->>'broadcastId')::uuid and user_id=(x->>'actorId')::uuid and role='host' and admitted for update;
   select * into c from famo_private.broadcast_contexts where actor_id=m.user_id and broadcast_id=m.broadcast_id and phase='active' for update;
   if m.broadcast_id is null or c.actor_id is null or m.identity is distinct from x->>'identity' or c.generation is distinct from (x->>'contextGeneration')::bigint then raise exception 'pk_source_changed';end if;
   if exists(select 1 from famo_private.live_pk_team_slots where broadcast_id=m.broadcast_id and host_id=m.user_id and status='accepted' and pk_id in(select pk_id from famo_private.live_pk_team_slots where host_id=a and broadcast_id=bid) and source_observed_at>at_time) then continue;end if;
   update famo_private.live_pk_team_slots set ready_contract=case when host_sid is distinct from x->>'hostSid' or host_identity is distinct from m.identity or context_generation is distinct from c.generation then null else ready_contract end,
    ready_at=case when host_sid is distinct from x->>'hostSid' or host_identity is distinct from m.identity or context_generation is distinct from c.generation then null else ready_at end,
    host_sid=x->>'hostSid',host_identity=m.identity,context_generation=c.generation,source_observed_at=at_time,waiting_reason=case when x->>'hostSid' is null then 'host_waiting' else null end
   where host_id=m.user_id and broadcast_id=m.broadcast_id and status='accepted' and pk_id in(select pk_id from famo_private.live_pk_team_slots where host_id=a and broadcast_id=bid and status in('accepted','pending'));
  end loop;
 end if;
 perform famo_private.live_pk_expire();
 if action='team_discover' then
  answer=famo_private.live_pk_team_stage_a_command(a,action,clean);
  return jsonb_build_object('candidates',coalesce((select jsonb_agg(t.v||jsonb_build_object('friend',famo_private.connections_mutual(a,(t.v->>'host_id')::uuid)) order by t.ord) from jsonb_array_elements(answer->'candidates') with ordinality as t(v,ord)),'[]'::jsonb));
 end if;
 if action='team_random' then
  if req is null then raise exception 'pk_request_required';end if;
  pool=famo_private.live_pk_team_stage_a_command(a,'team_discover',clean)->'candidates';
  select v into target from jsonb_array_elements(pool) v order by exists(select 1 from famo_private.live_pk_team_random_history h where h.pk_id=p and h.host_id=(v->>'host_id')::uuid),coalesce((v->>'recently_declined')::boolean,false),random() limit 1;
  if target is null then raise exception 'pk_rival_unavailable';end if;
  answer=famo_private.live_pk_team_stage_a_command(a,'team_invite',(clean-'requestId')||jsonb_build_object('rivalId',target->>'broadcast_id','requestId',req));
  update famo_private.live_pk_commands set command=action,payload=clean where actor_id=a and request_id=req;
  insert into famo_private.live_pk_team_random_history values(p,(target->>'host_id')::uuid) on conflict do nothing;
  return answer;
 end if;
 if action not in('team_ready','team_duration') then return famo_private.live_pk_team_stage_a_command(a,action,clean);end if;
 if req is null then raise exception 'pk_request_required';end if;
 select * into s from famo_private.live_pk_sessions where id=p and mode='team2v2' for update;
 if not found or s.result is not null then raise exception 'pk_closed';end if;
 if s.revision is distinct from (body->>'revision')::bigint or s.team_config_revision is distinct from (body->>'configRevision')::bigint then raise exception 'pk_changed';end if;
 if s.state<>'assembled' then raise exception 'pk_changed';end if;
 select * into q from famo_private.live_pk_team_slots where pk_id=p and host_id=a and broadcast_id=bid and status='accepted';
 if not found then raise exception 'pk_host_required';end if;
 if action='team_duration' then
  if s.invited_by<>a or (body->>'duration')::int not in(60,180,300) then raise exception 'pk_invalid';end if;
  if s.duration_seconds<>(body->>'duration')::int then
   update famo_private.live_pk_sessions set duration_seconds=(body->>'duration')::int,team_config_revision=team_config_revision+1 where id=p;
   perform famo_private.live_pk_team_revise(p);
  end if;
 else
  perform famo_private.broadcast_require_solo(bid);
  if not coalesce(famo_private.live_pk_team_eligible(a,bid),false) then raise exception 'pk_host_unavailable';end if;
  if q.slot is distinct from body->>'slot' or q.host_sid is distinct from body->>'hostSid' or q.context_generation is distinct from (body->>'contextGeneration')::bigint or q.host_sid is null or q.waiting_reason is not null then raise exception 'pk_source_changed';end if;
  contract=jsonb_build_object('revision',s.revision,'configRevision',s.team_config_revision,'hostSid',q.host_sid,'identity',q.host_identity,'contextGeneration',q.context_generation);
  update famo_private.live_pk_team_slots set ready_contract=contract,ready_at=coalesce(ready_at,clock_timestamp()),waiting_reason=null where pk_id=p and slot=q.slot;
  perform famo_private.live_pk_team_advance(p);
  if (select count(*)=4 and bool_and(ready_contract is not null and waiting_reason is null and host_sid is not null and source_observed_at>clock_timestamp()-interval '5 seconds' and (ready_contract->>'revision')::bigint=s.revision and (ready_contract->>'configRevision')::bigint=s.team_config_revision) from famo_private.live_pk_team_slots where pk_id=p and status='accepted') then
   update famo_private.live_pk_sessions set state='media_pending',team_countdown_id=gen_random_uuid(),team_countdown_until=clock_timestamp(),revision=revision+1 where id=p and state='assembled' and revision=s.revision;
  end if;
 end if;
 answer=famo_private.live_pk_team_snapshot(a,bid);
 insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response) values(a,req,action,clean,answer);
 return answer;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_advance(p uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s famo_private.live_pk_sessions;x record;y record;invalid boolean=false;authority_changed boolean=false;begin
 perform pg_advisory_xact_lock(7220922,1);
 -- Lock original authority rows before final validation, without mutating them.
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_team_slots where pk_id=p) order by id for update;
 perform 1 from famo_private.broadcast_members where (broadcast_id,user_id) in(select broadcast_id,host_id from famo_private.live_pk_team_slots where pk_id=p) order by broadcast_id,user_id for update;
 perform 1 from famo_private.broadcast_contexts where actor_id in(select host_id from famo_private.live_pk_team_slots where pk_id=p) order by actor_id for update;
 select * into s from famo_private.live_pk_sessions where id=p and mode='team2v2' for update;
 if not found then return;end if;

 -- A gathering is an ongoing meeting; its lobby wait deadline is not a round deadline.
 update famo_private.live_pk_sessions z set setup_until=clock_timestamp()+interval '5 minutes'
 where z.id=p and z.unified_lobby and z.result is null
  and z.state in('assembling','assembled','setup') and z.setup_until<clock_timestamp()+interval '60 seconds'
  and exists(select 1 from famo_private.live_pk_gatherings g
   where g.current_pk=p and not g.closed
    and (select count(*) from famo_private.live_pk_gathering_members gm where gm.gathering_id=g.id and gm.present)>=2
    and not exists(select 1 from famo_private.live_pk_gathering_members gm
     left join famo_private.broadcasts b on b.id=gm.broadcast_id
     left join famo_private.broadcast_contexts c on c.actor_id=gm.actor_id and c.broadcast_id=gm.broadcast_id
     left join famo_private.broadcast_members m on m.broadcast_id=gm.broadcast_id and m.user_id=gm.actor_id
     where gm.gathering_id=g.id and gm.present and not coalesce(
      b.state='live' and b.visibility in ('public','unlisted') and b.host_id=gm.actor_id and b.host_connected and not b.host_away
      and b.observed_at>clock_timestamp()-interval '60 seconds'
      and c.phase='active' and m.role='host' and m.admitted and not m.media_suspended
      and famo_private.live_pk_enabled(gm.actor_id)
      and not exists(select 1 from famo_private.live_pk_gathering_members other
       join famo_private.broadcasts ob on ob.id=other.broadcast_id
       where other.gathering_id=g.id and other.present and not famo_private.broadcast_allowed(gm.actor_id,ob)),false)));

 select * into s from famo_private.live_pk_sessions where id=p;
 if s.result is not null then perform famo_private.live_pk_team_replay_tick(p);return;end if;
 -- A definitive departure during preparation removes one slot. Temporary
 -- transport observations still use the existing authority and expiry rules.
 if s.unified_lobby and s.state='media_pending' then
  for x in select q.broadcast_id from famo_private.live_pk_team_slots q
   join famo_private.broadcasts b on b.id=q.broadcast_id
   where q.pk_id=p and q.status='accepted' and (b.state='ended' or not exists(
    select 1 from famo_private.broadcast_contexts c join famo_private.broadcast_members m
     on m.broadcast_id=c.broadcast_id and m.user_id=c.actor_id
    where c.actor_id=q.host_id and c.broadcast_id=q.broadcast_id and c.phase='active'
     and m.role='host' and m.admitted and not m.media_suspended))
  loop perform famo_private.live_pk_lobby_vacate(p,x.broadcast_id);end loop;
  select * into s from famo_private.live_pk_sessions where id=p;
  if s.state<>'media_pending' or s.result is not null then return;end if;
 end if;
 if s.state='media_pending' and exists(select 1 from famo_private.live_pk_team_runtime rt
   join famo_private.live_pk_media_preparations i on i.pk_id=rt.pk_id and i.export_id=rt.export_id
   where rt.pk_id=p and i.state<>'PREPARED') then
  -- A replacement roster may finish Ready while the old room is retiring.
  -- Let the worker close that generation; do not cancel the new consent.
  return;
 end if;
 if s.state='media_pending' and exists(select 1 from famo_private.live_pk_team_runtime where pk_id=p) then
  if s.setup_until<=clock_timestamp() or not exists(select 1 from famo_private.live_pk_team_runtime rt where rt.pk_id=p
    and famo_private.pk_shared_team_allowed(rt.export_id,null,true)) then
   perform famo_private.live_pk_team_cancel(p,'media_unavailable');
  end if;return;
 end if;
 if s.state='battle' then
  if not exists(select 1 from famo_private.live_pk_team_runtime r where r.pk_id=p and r.room_state='READY'
    -- An expired observation closes media admission/leases in the gateway;
    -- it is not evidence that an otherwise authorized competition ended.
    -- Keep its fixed deadline. Identity/access/source revocation still cancels.
    and famo_private.pk_shared_team_allowed(r.export_id,null,true)) then
   perform famo_private.live_pk_team_cancel(p,'media_unavailable');return;
  end if;
  if s.ends_at<=clock_timestamp() then
   update famo_private.live_pk_sessions set result=(select famo_private.live_pk_team_score_finish(p,b.battle_id,b.battle_revision,'result','duration_complete') from famo_private.live_pk_team_battles b where b.pk_id=p),
    state='result',closed_at=clock_timestamp() where id=p;
   -- Scoring is final; transport continues under its original authority checks.
   update famo_private.live_pk_team_runtime set gathering=true where pk_id=p and room_state='READY';
  end if;return;
 end if;
 if s.setup_until<=clock_timestamp() or not famo_private.live_pk_team_enabled(s.invited_by) then perform famo_private.live_pk_team_cancel(p,'setup_expired');return;end if;
 for x in select q.*,b.state,b.visibility,m.identity current_identity,c.generation current_generation from famo_private.live_pk_team_slots q join famo_private.broadcasts b on b.id=q.broadcast_id
 left join famo_private.broadcast_members m on m.broadcast_id=b.id and m.user_id=q.host_id
 left join famo_private.broadcast_contexts c on c.actor_id=q.host_id and c.broadcast_id=b.id and c.phase='active' where q.pk_id=p and q.status='accepted' loop
  if x.state='ended' or x.visibility not in ('public','unlisted') or not famo_private.live_pk_team_enabled(x.host_id) or not coalesce((select accept_challenges from famo_private.live_pk_preferences where host_id=x.host_id),false) then
   if s.unified_lobby and s.state in('assembling','assembled','team_countdown') then perform famo_private.live_pk_lobby_vacate(p,x.broadcast_id);
   else perform famo_private.live_pk_team_cancel(p,'participant_unavailable');end if;return;
  end if;
  for y in select broadcast_id from famo_private.live_pk_team_slots where pk_id=p and status in('accepted','pending') loop
   if not coalesce(famo_private.broadcast_allowed(x.host_id,(select b from famo_private.broadcasts b where id=y.broadcast_id)),false) then perform famo_private.live_pk_team_cancel(p,'access_revoked');return;end if;
  end loop;
  if not exists(select 1 from famo_private.live_pk_reservations where pk_id=p and broadcast_id=x.broadcast_id) then perform famo_private.live_pk_team_cancel(p,'reservation_lost');return;end if;
  if not coalesce(famo_private.live_pk_team_eligible(x.host_id,x.broadcast_id),false) or x.host_identity is distinct from x.current_identity or x.context_generation is distinct from x.current_generation
   or x.host_sid is null or s.state in('team_countdown','media_pending') and x.ready_contract is null then
   invalid=true;authority_changed=true;
   update famo_private.live_pk_team_slots set ready_contract=null,ready_at=null,waiting_reason='host_waiting' where pk_id=p and slot=x.slot and (ready_contract is not null or ready_at is not null or waiting_reason is distinct from 'host_waiting');
  elsif x.source_observed_at is null or x.source_observed_at<clock_timestamp()-interval '5 seconds' then
   -- An expired observation blocks the round, but is not a new Host/session or a withdrawal of consent.
   invalid=true;
   update famo_private.live_pk_team_slots set waiting_reason='host_waiting' where pk_id=p and slot=x.slot and waiting_reason is distinct from 'host_waiting';
  end if;
 end loop;
 update famo_private.live_pk_team_slots set status='expired' where pk_id=p and status='pending' and expires_at<=clock_timestamp();
 if found then perform famo_private.live_pk_team_revise(p);end if;
 if s.state in('team_countdown','media_pending') and invalid then
  if authority_changed then
  update famo_private.live_pk_sessions set state='assembled',team_countdown_id=null,team_countdown_until=null,revision=revision+1 where id=p;
  update famo_private.live_pk_team_slots set ready_contract=null,ready_at=null where pk_id=p;
  else
   if s.state='team_countdown' then
    -- Stale proof blocks admission, but does not withdraw unchanged consent or
    -- restart the elapsed countdown. A fresh provider observation is still
    -- required before the existing transition below can enter media_pending.
    return;
   end if;
   -- media_pending advances only the transport revision. If proof expires before
   -- an arena exists, retain exact consent for the unchanged original sources.
   -- Rebind only the immediately preceding contract after all authority-change
   -- checks above passed. Membership/identity/generation/config changes never
   -- enter this branch, and all fresh-proof/media admission checks remain.
   if s.state='media_pending' then
    update famo_private.live_pk_team_slots set ready_contract=jsonb_set(ready_contract,'{revision}',to_jsonb(s.revision))
    where pk_id=p and status='accepted' and ready_contract is not null
     and (ready_contract->>'revision')::bigint=s.revision-1
     and (ready_contract->>'configRevision')::bigint=s.team_config_revision
     and ready_contract->>'hostSid'=host_sid
     and ready_contract->>'identity'=host_identity
     and (ready_contract->>'contextGeneration')::bigint=context_generation;
   end if;
   update famo_private.live_pk_sessions set state='assembled',team_countdown_id=null,team_countdown_until=null where id=p;
  end if;
 elsif s.state='assembled' and not invalid and
  (select count(*)=4 and bool_and(ready_contract is not null and waiting_reason is null
   and (ready_contract->>'revision')::bigint=s.revision and (ready_contract->>'configRevision')::bigint=s.team_config_revision
   and ready_contract->>'hostSid'=host_sid and ready_contract->>'identity'=host_identity
   and (ready_contract->>'contextGeneration')::bigint=context_generation)
   from famo_private.live_pk_team_slots where pk_id=p and status='accepted') then
  -- All four previously consented to this unchanged contract; move directly to media_pending.
  update famo_private.live_pk_sessions set state='media_pending',team_countdown_id=gen_random_uuid(),team_countdown_until=clock_timestamp(),revision=revision+1 where id=p;
 elsif s.state='team_countdown' and s.team_countdown_until<=clock_timestamp() then
  if (select count(*)=4 and count(distinct host_id)=4 and count(distinct broadcast_id)=4 and bool_and(ready_contract is not null) from famo_private.live_pk_team_slots where pk_id=p and status='accepted') then
   update famo_private.live_pk_sessions set state='media_pending',revision=revision+1 where id=p;
  end if;
 end if;
end$function$;

CREATE OR REPLACE FUNCTION public.live_pk_team_media_gateway(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p uuid=(p_body->>'pkId')::uuid; w uuid=(p_body->>'owner')::uuid;
 r famo_private.live_pk_team_runtime;e famo_private.pk_shared_exports;s famo_private.live_pk_sessions;
 l famo_private.pk_shared_observers;c famo_private.broadcast_contexts;
 scope jsonb;answer jsonb;v jsonb;bid uuid=(p_body->>'primaryId')::uuid;stamp timestamptz;starts timestamptz;hosts_allowed boolean;
 v_started boolean=false;
begin
 -- Display polling grants no lease or media token. Keep its authorization
 -- checks, but do not make it queue behind worker/admission mutation locks.
 if p_action='claim' then
  if p_actor is not null or w is null or p is null then raise exception 'pk_auth_required';end if;
  -- Elect one short transaction per gathering to wait for the existing locks.
  -- A global try-lock can starve forever behind continuous heartbeat traffic.
  -- Duplicate wakes still fail immediately; durable ownership is rechecked below.
  if not pg_try_advisory_xact_lock(7271028,hashtext(p::text)) then raise exception 'pk_worker_busy';end if;
  if exists(select 1 from famo_private.live_pk_team_runtime rt where rt.pk_id=p
    and rt.owner is not null and rt.owner<>w and rt.owner_until>clock_timestamp()) then raise exception 'pk_worker_busy';end if;
  -- Bound each lock wait below the existing HTTP deadline. Restore the caller's
  -- setting on success; the exception subtransaction restores it on failure.
  declare previous_lock_timeout text=current_setting('lock_timeout');
  begin
   perform set_config('lock_timeout','750ms',true);
   perform pg_advisory_xact_lock(7220922,1);perform pg_advisory_xact_lock(7270927,1);
   perform set_config('lock_timeout',previous_lock_timeout,true);
  exception when lock_not_available then raise exception 'pk_worker_busy';
  end;
 elsif p_action is distinct from 'read' then
  perform pg_advisory_xact_lock(7220922,1);perform pg_advisory_xact_lock(7270927,1);
 end if;
 if p_action='close_gathering' then raise exception 'pk_action_unavailable';end if;
 if p_action in('round_request','round_ready','leave_gathering','replace_player','switch_duel') then return famo_private.live_pk_team_gathering_command(p_actor,p_action,p_body);end if;
 if p_action in('start_claim','start_release') then
  if p_actor is not null then raise exception 'pk_auth_required';end if;
  return famo_private.live_pk_team_start_claim(p,w,p_action='start_release');
 end if;
 if p_action='discover' then
  if p_actor is null or bid is null or not famo_private.live_pk_enabled(p_actor) then raise exception 'pk_unavailable';end if;
  select z.* into s from famo_private.live_pk_reservations rr join famo_private.live_pk_sessions z on z.id=rr.pk_id
   where rr.broadcast_id=bid and z.mode='team2v2' and ((z.state in('media_pending','battle') and z.result is null) or (z.state='result' and exists(select 1 from famo_private.live_pk_team_runtime rt where rt.pk_id=z.id and rt.gathering)));
  if s.id is null then
   select z.* into s from famo_private.live_pk_sessions z join famo_private.live_pk_team_runtime t on t.pk_id=z.id
   where z.mode='team2v2' and z.result is not null and z.closed_at>clock_timestamp()-interval '2 minutes'
    and exists(select 1 from famo_private.pk_shared_observers o join famo_private.broadcast_contexts ctx on ctx.actor_id=o.actor_id
      where o.export_id=t.export_id and o.actor_id=p_actor and ctx.broadcast_id=bid and ctx.phase='active' and ctx.generation=o.context_generation)
   order by z.closed_at desc limit 1;
  end if;
  if s.id is null then return jsonb_build_object('pkId',null);end if;
  if not exists(select 1 from famo_private.broadcast_contexts ctx join famo_private.broadcast_members m on m.broadcast_id=ctx.broadcast_id and m.user_id=ctx.actor_id
    where ctx.actor_id=p_actor and ctx.broadcast_id=bid and ctx.phase='active' and m.admitted and not m.media_suspended and m.role in('host','viewer'))
   or exists(select 1 from famo_private.live_pk_team_slots q join famo_private.broadcasts b on b.id=q.broadcast_id where q.pk_id=s.id and not famo_private.broadcast_allowed(p_actor,b)) then raise exception 'pk_unavailable';end if;
  return jsonb_build_object('pkId',s.id,'state',s.state);
 end if;
 if p_action='candidates' then
  if p_actor is not null then raise exception 'pk_auth_required';end if;
  return coalesce((select jsonb_agg(to_jsonb(t)) from (
   select z.id as "pkId",z.invited_by as "actorId",q.broadcast_id as "broadcastId",z.revision,z.team_config_revision as "configRevision",
    case when t.pk_id is not null then i.export_id end as "exportId",z.state,
    coalesce((select jsonb_agg(old.pk_id order by old.pk_id)
     from famo_private.live_pk_gathering_sessions current_group
     join famo_private.live_pk_gathering_sessions prior_group on prior_group.gathering_id=current_group.gathering_id
     join famo_private.live_pk_team_runtime old on old.pk_id=prior_group.pk_id
     join famo_private.live_pk_sessions prior on prior.id=old.pk_id
     where current_group.pk_id=z.id and old.pk_id<>z.id and not old.gathering
      and prior.result is not null and old.room_state<>'CLOSED'
      and not exists(select 1 from famo_private.live_pk_team_battles active_round where active_round.pk_id=old.pk_id and active_round.state='active')),'[]'::jsonb) as "cleanupPkIds"
   from famo_private.live_pk_sessions z join famo_private.live_pk_team_slots q on q.pk_id=z.id and q.host_id=z.invited_by
   left join famo_private.live_pk_media_preparations i on i.pk_id=z.id
   left join famo_private.live_pk_team_runtime t on t.pk_id=z.id
   where z.mode='team2v2' and (
    z.result is null and (z.state in('media_pending','battle') or
     z.unified_lobby and z.state in('assembled','team_countdown')
     and (select count(*)=4 and bool_and(q.status='accepted' and q.ready_contract is not null)
       from famo_private.live_pk_team_slots q where q.pk_id=z.id))
    or t.room_state<>'CLOSED')
   order by coalesce(t.last_attempt_at,z.created_at) limit 24)t),'[]'::jsonb);
 end if;
 if p_action='read' then select * into s from famo_private.live_pk_sessions where id=p and mode='team2v2';
 else select * into s from famo_private.live_pk_sessions where id=p and mode='team2v2' for update;end if;
 if s.id is null then raise exception 'pk_unavailable';end if;
 if p_action='claim' then
  if p_actor is not null or w is null then raise exception 'pk_auth_required';end if;
  insert into famo_private.live_pk_team_runtime(pk_id,export_id)
  select i.pk_id,i.export_id from famo_private.live_pk_media_preparations i
  where i.pk_id=p and i.state='PREPARED' and i.expires_at>clock_timestamp()
   and s.state='media_pending' and s.result is null on conflict(pk_id) do nothing;
  update famo_private.live_pk_team_runtime set owner=w,owner_until=clock_timestamp()+interval '30 seconds',last_attempt_at=clock_timestamp()
   where pk_id=p and (owner is null or owner=w or owner_until<=clock_timestamp());
  if not found then raise exception 'pk_worker_busy';end if;
 end if;
 if p_action='read' then select * into r from famo_private.live_pk_team_runtime where pk_id=p;
 else select * into r from famo_private.live_pk_team_runtime where pk_id=p for update;end if;
 if r.pk_id is null then raise exception 'pk_media_pending';end if;
 if p_action='read' then select * into e from famo_private.pk_shared_exports where id=r.export_id;
 else select * into e from famo_private.pk_shared_exports where id=r.export_id for update;end if;
 scope=jsonb_build_object('pkId',p,'exportId',e.id,'generation',e.generation,'rosterRevision',e.roster_revision);
 if p_action='close_gathering' then
  if p_actor is null or not famo_private.live_pk_enabled(p_actor) or not exists(select 1 from famo_private.live_pk_team_slots q join famo_private.broadcast_contexts ctx on ctx.actor_id=q.host_id and ctx.broadcast_id=q.broadcast_id join famo_private.broadcast_members m on m.user_id=q.host_id and m.broadcast_id=q.broadcast_id where q.pk_id=p and q.host_id=p_actor and q.broadcast_id=bid and q.status='accepted' and ctx.phase='active' and ctx.generation=q.context_generation and m.identity=q.host_identity and m.admitted and not m.media_suspended and m.role='host') then raise exception 'pk_unavailable';end if;
  if s.state<>'result' or s.result is null then raise exception 'pk_changed';end if;
  update famo_private.live_pk_team_runtime set gathering=false where pk_id=p;
  delete from famo_private.live_pk_reservations where pk_id=p;
  return jsonb_build_object('closed',true);
 end if;
 if p_action in('read','admit','commit','heartbeat','detach') then
  if p_actor is null then raise exception 'pk_auth_required';end if;
  if p_action in('commit','heartbeat','detach') then
   select * into l from famo_private.pk_shared_observers where id=(p_body->>'observerId')::uuid and actor_id=p_actor and export_id=e.id for update;
   if not found then raise exception 'pk_stale_lease';end if;
   select * into c from famo_private.broadcast_contexts where actor_id=p_actor;
   bid=c.broadcast_id;
   if p_action='detach' then
    if l.state not in('RETIRING','CLOSED') then
     update famo_private.pk_shared_observers set state='RETIRING',retirement_id=gen_random_uuid(),team_valid_until=null where id=l.id;
    end if;return '{}';
   end if;
   if c.generation is distinct from l.context_generation or l.state not in('RESERVED','ACTIVE') then raise exception 'pk_stale_lease';end if;
  else select * into c from famo_private.broadcast_contexts where actor_id=p_actor and broadcast_id=bid;end if;
  if p_action='read' and s.result is not null and not r.gathering then
   if s.closed_at<clock_timestamp()-interval '2 minutes' or not famo_private.live_pk_enabled(p_actor)
    or not exists(select 1 from famo_private.pk_shared_observers o where o.export_id=e.id and o.actor_id=p_actor and o.context_generation=c.generation)
    or c.phase is distinct from 'active' or not exists(select 1 from famo_private.broadcast_members m join famo_private.pk_shared_sources src on src.broadcast_id=m.broadcast_id and src.export_id=e.id
      where m.broadcast_id=bid and m.user_id=p_actor and m.admitted and not m.media_suspended and m.role in('host','viewer'))
    or exists(select 1 from famo_private.pk_shared_sources src join famo_private.broadcasts b on b.id=src.broadcast_id where src.export_id=e.id and not famo_private.broadcast_allowed(p_actor,b)) then raise exception 'pk_unavailable';end if;
  elsif not famo_private.team_runtime_access(p_actor,p,bid) then raise exception 'pk_unavailable';end if;
  if p_action='read' then
   return famo_private.live_pk_team_round_view(p,p_actor,jsonb_build_object('pkId',p,'state',s.state,'revision',s.revision,'serverTime',clock_timestamp(),'startsAt',s.starts_at,'endsAt',s.ends_at,
    'canCancel',s.result is null and exists(select 1 from famo_private.live_pk_team_slots q where q.pk_id=p and q.host_id=p_actor and q.broadcast_id=bid and q.status='accepted'),
    'hosts',famo_private.team_runtime_hosts(p),'result',s.result,'gathering',r.gathering,'canCloseGathering',r.gathering and exists(select 1 from famo_private.live_pk_team_slots q where q.pk_id=p and q.host_id=p_actor and q.broadcast_id=bid and q.status='accepted'),'mediaReady',((s.state in('media_pending','battle') and s.result is null) or (s.state='result' and s.result is not null and r.gathering)) and r.room_state='READY' and r.verified_at>clock_timestamp()-interval '15 seconds',
    'scores',(select coalesce(b.result,famo_private.live_pk_team_score_snapshot(p,b.battle_id)) from famo_private.live_pk_team_battles b where b.pk_id=p order by battle_revision desc limit 1)));
  end if;
  if r.room_state<>'READY' or r.verified_at is null or r.verified_at<clock_timestamp()-interval '15 seconds'
   or not ((s.state in('media_pending','battle') and s.result is null) or (s.state='result' and s.result is not null and r.gathering)) then raise exception 'pk_media_pending';end if;
  if p_action='admit' then
   v=famo_private.pk_shared_preparation_base('reserve',scope||jsonb_build_object('actorId',p_actor,'contextGeneration',c.generation));
   select * into l from famo_private.pk_shared_observers where id=(v->>'id')::uuid;
   -- A previously expired lease must be removed before its identity is reused.
   if l.team_valid_until is not null and l.team_valid_until<=clock_timestamp() then raise exception 'pk_observer_cleanup_required';end if;
  end if;
  update famo_private.pk_shared_observers set team_valid_until=clock_timestamp()+interval '10 seconds',
   state=case when p_action='admit' then state else 'ACTIVE' end where id=l.id;
  return jsonb_build_object('pkId',p,'primaryId',bid,'observerId',l.id,'identity',l.identity,'room',e.room_name,
   'generation',e.generation,'validForMs',10000,
   'wakeRequired',(
    (p_action='commit' and l.state='RESERVED')
    or (p_action='heartbeat' and s.state='media_pending')
    or (p_action='heartbeat' and s.state='result' and r.gathering and exists(
      select 1 from famo_private.live_pk_team_replays rr
      where rr.pk_id=p and rr.state='countdown' and rr.countdown_until<=clock_timestamp()
    ))
   ) and (
    select count(distinct o.actor_id)=4
    from famo_private.pk_shared_observers o
    where o.export_id=e.id and o.role='HOST' and o.state='ACTIVE' and o.team_valid_until>clock_timestamp()
   ),
   'hosts',famo_private.team_runtime_hosts(p));
 end if;
 if p_actor is not null or r.owner is distinct from w or r.owner_until<=clock_timestamp() then raise exception 'pk_stale_owner';end if;
 if p_action='release' then update famo_private.live_pk_team_runtime set owner=null,owner_until=null where pk_id=p;return '{}';end if;
 -- Renew only a still-owned lease. A late owner cannot revive its authority.
 update famo_private.live_pk_team_runtime set owner_until=clock_timestamp()+interval '30 seconds' where pk_id=p;
 if p_action='guard' then
  if p_body->>'kind' not in('CreateRoom','ForwardParticipant','GetParticipant','ListParticipants','RemoveParticipant','DeleteRoom') then raise exception 'pk_invalid';end if;
  -- Cleanup remains possible after revocation. New forwarding requires all four authorities.
  if p_body->>'kind' in('CreateRoom','ForwardParticipant','GetParticipant','ListParticipants') and
    (not ((s.state in('media_pending','battle') and s.result is null) or (s.state='result' and s.result is not null and r.gathering)) or e.state<>'OPEN'
     or not famo_private.pk_shared_team_allowed(e.id,null,true)) then
   raise exception 'pk_source_changed';
  end if;
  return '{}';
 end if;
 if p_action in('claim','fence') then
  perform famo_private.live_pk_team_advance(p);
  select * into r from famo_private.live_pk_team_runtime where pk_id=p;
  select * into s from famo_private.live_pk_sessions where id=p;
  hosts_allowed=famo_private.pk_shared_team_allowed(e.id,null,true);
  return jsonb_build_object('runtime',to_jsonb(r),'export',to_jsonb(e),
   'active',((s.state in('media_pending','battle') and s.result is null) or (s.state='result' and s.result is not null and r.gathering)) and e.state='OPEN'
    and hosts_allowed,
   'sources',(select jsonb_agg(to_jsonb(x)||jsonb_build_object('departed',exists(select 1 from famo_private.live_pk_team_departures where pk_id=p and actor_id=x.host_id)) order by slot) from famo_private.pk_shared_sources x where x.export_id=e.id),
   'observers',coalesce((select jsonb_agg(to_jsonb(o)||jsonb_build_object('allowed',
     (o.team_valid_until>clock_timestamp() or o.team_valid_until is null and o.role='HOST' and o.state='RESERVED')
     and hosts_allowed and famo_private.live_pk_enabled(o.actor_id) and famo_private.pk_shared_allowed(o.actor_id,e.id)
     and ctx.phase='active' and exists(select 1 from famo_private.broadcast_members m
       join famo_private.pk_shared_sources src on src.broadcast_id=m.broadcast_id and src.export_id=e.id
       where m.broadcast_id=ctx.broadcast_id and m.user_id=o.actor_id and m.admitted and not m.media_suspended and m.role in('host','viewer'))
     and ctx.generation=o.context_generation)) from famo_private.pk_shared_observers o
     left join famo_private.broadcast_contexts ctx on ctx.actor_id=o.actor_id where o.export_id=e.id and o.state<>'CLOSED'),'[]'));
 elsif p_action='room_dispatch' then
  if r.room_state<>'NEW' or s.state<>'media_pending' or not famo_private.pk_shared_allowed(s.invited_by,e.id) then raise exception 'pk_source_changed';end if;
  update famo_private.live_pk_team_runtime set room_state='DISPATCHED' where pk_id=p;return '{}';
 elsif p_action='room_ack' then
  if r.room_state<>'DISPATCHED' or p_body->>'room' is distinct from e.room_name then raise exception 'pk_export_unverified';end if;
  update famo_private.live_pk_team_runtime set room_state='READY' where pk_id=p;return '{}';
 elsif p_action='room_unknown' then
  update famo_private.live_pk_team_runtime set room_state='UNKNOWN',verified_at=null where pk_id=p and room_state='DISPATCHED';return '{}';
 elsif p_action='control' then
  if p_body->>'operation' not in('authorize_source','prepare','abort_unsent','dispatch','validate_dispatch','unknown','result','snapshot','closing','closed','retire_observer','observer_closed') then raise exception 'pk_invalid';end if;
  if p_body->>'operation' in('authorize_source','prepare','dispatch','validate_dispatch') and p_body#>>'{payload,kind}' is distinct from 'REMOVE'
    and (r.room_state<>'READY' or not famo_private.pk_shared_allowed(s.invited_by,e.id)) then raise exception 'pk_source_changed';end if;
  answer=famo_private.pk_shared_preparation_base(p_body->>'operation',coalesce(p_body->'payload','{}')||scope);
  if p_body->>'operation'='closed' then
   update famo_private.live_pk_team_runtime set room_state='CLOSED',verified_at=null,gathering=false where pk_id=p;
   delete from famo_private.live_pk_reservations where pk_id=p and s.result is not null;
   perform famo_private.live_pk_lobby_release_preparation(p);
  end if;
  return answer;
 elsif p_action='verify' then
  stamp=(p_body->>'at')::timestamptz;
  -- A normal departure may commit after the worker captured the provider roster.
  -- This proof cannot renew any media lease or start a round. Re-observe the
  -- current roster without treating its legitimate shrink as an invalid room.
  if jsonb_typeof(p_body->'sources')='array' and exists(
   select 1 from famo_private.pk_shared_sources src
   join famo_private.live_pk_team_departures d on d.pk_id=p and d.actor_id=src.host_id
   join jsonb_array_elements(p_body->'sources') x on x->>'broadcastId'=src.broadcast_id::text
    and x->>'identity'=src.host_identity and x->>'hostSid'=src.host_sid
   where src.export_id=e.id) then
   if r.room_state<>'READY' or stamp is null or stamp>clock_timestamp()+interval '1 second'
    or not famo_private.pk_shared_team_allowed(e.id,s.invited_by,true) then raise exception 'pk_export_unverified';end if;
   if stamp<clock_timestamp()-interval '5 seconds' then raise exception 'pk_observation_expired';end if;
   raise exception 'pk_roster_changed';
  end if;
  if r.room_state<>'READY' or stamp is null or stamp>clock_timestamp()+interval '1 second'
    or not famo_private.pk_shared_team_allowed(e.id,s.invited_by,true)
    or jsonb_typeof(p_body->'sources') is distinct from 'array' or jsonb_array_length(p_body->'sources')<>(select count(*) from famo_private.pk_shared_sources src where src.export_id=e.id and not exists(select 1 from famo_private.live_pk_team_departures where pk_id=p and actor_id=src.host_id))
    or (select count(distinct x->>'broadcastId') from jsonb_array_elements(p_body->'sources') x)<>jsonb_array_length(p_body->'sources')
    or exists(select 1 from famo_private.pk_shared_sources src where src.export_id=e.id and not exists(select 1 from famo_private.live_pk_team_departures where pk_id=p and actor_id=src.host_id) and
      (src.state<>'READY' or src.operation_id is not null
       or not exists(select 1 from jsonb_array_elements(p_body->'sources') x where x->>'broadcastId'=src.broadcast_id::text
        and x->>'identity'=src.host_identity and x->>'hostSid'=src.host_sid and jsonb_typeof(x->'publications')='array')))
    then raise exception 'pk_export_unverified';end if;
  if stamp<clock_timestamp()-interval '5 seconds' then raise exception 'pk_observation_expired';end if;
  update famo_private.live_pk_team_runtime set verified_at=stamp where pk_id=p;
  update famo_private.pk_shared_sources src set publications=x.value->'publications'
   from jsonb_array_elements(p_body->'sources') x where src.export_id=e.id and src.broadcast_id=(x.value->>'broadcastId')::uuid;
  if s.state='media_pending' and (select count(*)=4 from famo_private.pk_shared_observers o where o.export_id=e.id
     and o.role='HOST' and o.state='ACTIVE' and o.team_valid_until>clock_timestamp()
     and (p_body->'connectedObservers') ? o.identity) then
   starts=clock_timestamp();
   update famo_private.live_pk_sessions set state='battle',starts_at=starts,ends_at=starts+make_interval(secs=>duration_seconds) where id=p;
   insert into famo_private.live_pk_team_battles(pk_id,battle_id,battle_revision,roster_revision,config_revision,roster,starts_at,ends_at,state)
   values(p,gen_random_uuid(),1,s.revision,s.team_config_revision,famo_private.live_pk_team_competitive_roster(p),starts,starts+make_interval(secs=>s.duration_seconds),'active');
   v_started=true;
  end if;
  if s.state='result' and r.gathering then
   perform famo_private.live_pk_team_replay_tick(p);
   if exists(select 1 from famo_private.live_pk_team_replays rr where rr.pk_id=p and rr.state='countdown' and rr.countdown_until<=clock_timestamp()
    and rr.config_revision=s.team_config_revision and rr.roster=famo_private.live_pk_team_competitive_roster(p)
    and not exists(select 1 from famo_private.live_pk_team_departures where pk_id=p)
    and (select count(*)=4 and bool_and(coalesce(rr.consents->q.host_id::text=jsonb_build_object('identity',q.host_identity,'hostSid',q.host_sid,'generation',q.context_generation),false)) from famo_private.live_pk_team_slots q where q.pk_id=p and q.status='accepted')
    and (select count(*)=4 from famo_private.pk_shared_observers o where o.export_id=e.id and o.role='HOST' and o.state='ACTIVE' and o.team_valid_until>clock_timestamp() and (p_body->'connectedObservers')?o.identity)) then
    starts=clock_timestamp();
    update famo_private.live_pk_team_replays set battle_id=gen_random_uuid(),starts_at=starts,ends_at=starts+make_interval(secs=>duration_seconds) where pk_id=p;
    insert into famo_private.live_pk_team_battles(pk_id,battle_id,battle_revision,roster_revision,config_revision,roster,starts_at,ends_at,state)
    select p,rr.battle_id,rr.round_revision,s.revision,s.team_config_revision,rr.roster,rr.starts_at,rr.ends_at,'active' from famo_private.live_pk_team_replays rr where rr.pk_id=p;
    update famo_private.live_pk_team_replays set state='active',battle_id=(select battle_id from famo_private.live_pk_team_battles where pk_id=p and state='active') where pk_id=p;
    v_started=true;
   end if;
  end if;
  if exists(select 1 from famo_private.live_pk_sessions where id=p and state='battle' and result is null) then
   update famo_private.live_pk_team_runtime old set gathering=false
    from famo_private.live_pk_team_successors link where link.successor_id=p and old.pk_id=link.pk_id;
  end if;
  return jsonb_build_object(
   'verified',true,
   'state',(select state from famo_private.live_pk_sessions where id=p),
   'started',v_started
  );
 elsif p_action='invalidate' then
  if s.state='result' and exists(select 1 from famo_private.live_pk_team_replays rr where rr.pk_id=p and rr.state='active') then
   perform famo_private.live_pk_team_score_finish(p,b.battle_id,b.battle_revision,'cancelled','media_unavailable') from famo_private.live_pk_team_battles b where b.pk_id=p and b.state='active';
   update famo_private.live_pk_team_replays set state='complete',consents='{}',countdown_until=null where pk_id=p;
  end if;
  update famo_private.live_pk_team_runtime set verified_at=null,gathering=false where pk_id=p;
  if s.result is not null then delete from famo_private.live_pk_reservations where pk_id=p;end if;
  if s.unified_lobby and s.starts_at is null and s.result is null and s.state in('assembling','assembled','team_countdown') then
   perform famo_private.live_pk_media_preparation_retire(p,'lobby_departure');
  else perform famo_private.live_pk_team_cancel(p,'media_unavailable');end if;return '{}';
 end if;
 raise exception 'pk_invalid';
end$function$;
