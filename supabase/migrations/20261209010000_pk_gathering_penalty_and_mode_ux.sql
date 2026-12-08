-- PK Gathering Continuity (viewer retention), Synchronized Penalty Negotiation,
-- Pre-start 1v1/Team2v2 Mode, and Direct +Add Players Upgrade

CREATE OR REPLACE FUNCTION public.live_pk_poll(p_actor uuid, p_body jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare bid uuid=(p_body->>'broadcastId')::uuid;b famo_private.broadcasts;answer jsonb;lobby jsonb;teams jsonb;
begin
 if p_actor is null or bid is null or not famo_private.live_pk_enabled(p_actor) then raise exception 'pk_unavailable';end if;
 select * into b from famo_private.broadcasts where id=bid;
 if b.id is null or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'pk_unavailable';end if;
 answer=famo_private.live_pk_snapshot(p_actor,bid);
 lobby=famo_private.live_pk_lobby_snapshot(p_actor,jsonb_build_object('primaryId',bid));
 if b.host_id=p_actor and famo_private.live_pk_team_enabled(p_actor) then teams=famo_private.live_pk_team_snapshot(p_actor,bid);end if;
 return answer||jsonb_build_object(
  'gathering',case when b.host_id=p_actor then famo_private.live_pk_gathering_view(p_actor,bid) end,
  'duelRetained',(case when answer#>>'{session,mode}'='1v1' and answer#>>'{session,state}'='result' and (answer#>>'{session,id}') is not null then famo_private.live_pk_gathering_media_retained((answer#>>'{session,id}')::uuid) else false end),
  'lobby',case when lobby->>'session' is not null then lobby else null end,
  'teamSnapshot',teams,
  'arena',famo_private.live_pk_arena_snapshot(p_actor,bid)
 );
end $function$;

DROP FUNCTION IF EXISTS famo_private.live_pk_gathering_register(uuid, uuid, boolean);

CREATE OR REPLACE FUNCTION famo_private.live_pk_gathering_register(p uuid, a uuid, random_origin boolean, p_desired_mode text DEFAULT '1v1')
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s famo_private.live_pk_sessions;
begin
 perform pg_advisory_xact_lock(7220922,1);
 select * into s from famo_private.live_pk_sessions where id=p;
 if s.id is null or s.invited_by is distinct from a or s.state<>'invited' then raise exception 'pk_changed';end if;
 insert into famo_private.live_pk_gatherings(id,origin,manager_id,current_pk,duration_seconds,desired_mode)
 values(p,case when random_origin then 'random' else 'invited' end,case when not random_origin then a end,p,s.duration_seconds,case when p_desired_mode='team2v2' and not random_origin then 'team2v2' else '1v1' end) on conflict do nothing;
 insert into famo_private.live_pk_gathering_sessions values(p,p) on conflict do nothing;
 insert into famo_private.live_pk_gathering_members(gathering_id,actor_id,broadcast_id)
 select p,a,broadcast_id from famo_private.live_pk_sides where pk_id=p and host_id=a on conflict do nothing;
end $function$;

CREATE OR REPLACE FUNCTION public.live_pk_gateway(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare bid uuid=(p_body->>'broadcastId')::uuid;p uuid=(p_body->>'pkId')::uuid;req uuid=(p_body->>'requestId')::uuid;
 s famo_private.live_pk_sessions;prior famo_private.live_pk_commands;answer jsonb;pool jsonb;target jsonb;x record;y record;assignment jsonb;v_mode text;
begin
 if p_action like 'gather_%' then
  perform pg_advisory_xact_lock(7220922,1);
  if p_actor is null or req is null then raise exception 'pk_request_required';end if;
  select * into prior from famo_private.live_pk_commands where actor_id=p_actor and request_id=req;
  if found then if prior.command<>p_action or prior.payload<>p_body then raise exception 'pk_request_conflict';end if;return prior.response;end if;
  answer=famo_private.live_pk_gathering_command(p_actor,p_action,p_body);
  insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response) values(p_actor,req,p_action,p_body,answer);
  return answer;
 end if;
 if p_action in('team_invite','team_random') and exists(select 1 from famo_private.live_pk_gathering_sessions m join famo_private.live_pk_gatherings g on g.id=m.gathering_id where m.pk_id=p and (g.closed or g.current_pk<>p or g.desired_mode='1v1' and (select count(*) from famo_private.live_pk_team_slots where pk_id=p and status in('accepted','pending'))>=2)) then raise exception 'pk_lineup_incomplete';end if;
 if p_action in('team_duration','duration','lobby_expand') and exists(select 1 from famo_private.live_pk_gathering_sessions where pk_id=p) then raise exception 'pk_settings_required';end if;
 if p_action in('lobby_assign','lobby_start_team','lobby_start_1v1','team_cancel') and exists(select 1 from famo_private.live_pk_gathering_sessions where pk_id=p)
 and not famo_private.live_pk_gathering_manager(p_actor,p) then raise exception 'pk_manager_required';end if;
 if p_action in('lobby_ready','lobby_add_players') then return famo_private.live_pk_onstage_command(p_actor,p_action,p_body);end if;
 if not famo_private.live_pk_team_enabled(p_actor) then return famo_private.live_pk_lobby_base_gateway(p_actor,p_action,p_body);end if;
 perform pg_advisory_xact_lock(7220922,1);
 if p_action='accept' and exists(select 1 from famo_private.live_pk_sessions where id=p and unified_lobby and mode='1v1' and state='invited') then
  answer=famo_private.live_pk_lobby_base_gateway(p_actor,p_action,p_body);
  select * into s from famo_private.live_pk_sessions where id=p for update;
  if s.state='setup' and s.result is null then
   perform famo_private.broadcast_require_solo(broadcast_id) from famo_private.live_pk_sides where pk_id=p;
   if exists(select 1 from famo_private.live_pk_sides where pk_id=p and not coalesce(famo_private.live_pk_team_eligible(p_actor,broadcast_id),false)) then raise exception 'pk_rival_unavailable';end if;
   update famo_private.live_pk_sessions set mode='team2v2',state='assembling',setup_until=clock_timestamp()+interval '5 minutes',revision=revision+1 where id=p;
   insert into famo_private.live_pk_team_slots(pk_id,slot) values(p,'A1'),(p,'A2'),(p,'B1'),(p,'B2');
   update famo_private.live_pk_team_slots q set host_id=t.host_id,broadcast_id=t.broadcast_id,status='accepted',accepted_at=clock_timestamp()
    from famo_private.live_pk_sides t where q.pk_id=p and t.pk_id=p and q.slot=t.side||'1';
   perform famo_private.live_pk_gathering_sync(p);
   answer=famo_private.live_pk_snapshot(p_actor,bid);
   update famo_private.live_pk_commands set response=answer where actor_id=p_actor and request_id=req;
  end if;
  return answer;
 end if;
 if p_action not like 'lobby_%' then
  answer=famo_private.live_pk_lobby_base_gateway(p_actor,p_action,p_body);
  if p_action='team_accept' then perform famo_private.live_pk_gathering_sync(p);end if;
  return answer;
 end if;
 if jsonb_typeof(p_body)<>'object' or length(p_body::text)>4096 then raise exception 'pk_invalid';end if;
 if not exists(select 1 from famo_private.broadcasts where id=bid and host_id=p_actor and famo_private.broadcast_allowed(p_actor,broadcasts)) then raise exception 'pk_host_required';end if;
 perform famo_private.live_pk_expire();
 if p_action='lobby_discover' then
  return famo_private.live_pk_lobby_base_gateway(p_actor,'team_discover',p_body);
 end if;
 if req is null then raise exception 'pk_request_required';end if;
 select * into prior from famo_private.live_pk_commands where actor_id=p_actor and request_id=req;
 if found then if prior.command<>p_action or prior.payload<>p_body then raise exception 'pk_request_conflict';end if;return prior.response;end if;
 if p_action in('lobby_invite','lobby_random') then
  if not coalesce(famo_private.live_pk_team_eligible(p_actor,bid),false) then raise exception 'pk_host_unavailable';end if;
  if p_action='lobby_random' then
   pool=famo_private.live_pk_lobby_base_gateway(p_actor,'team_discover',jsonb_build_object('broadcastId',bid))->'candidates';
   select v into target from jsonb_array_elements(pool) v order by random() limit 1;
   if target is null then raise exception 'pk_rival_unavailable';end if;
  else target=jsonb_build_object('broadcast_id',p_body->>'rivalId');end if;
  if not coalesce(famo_private.live_pk_team_eligible(p_actor,(target->>'broadcast_id')::uuid),false) then raise exception 'pk_rival_unavailable';end if;
  answer=famo_private.live_pk_lobby_base_gateway(p_actor,'invite',jsonb_build_object('broadcastId',bid,'requestId',req,'rivalId',target->>'broadcast_id','duration',p_body->'duration'));
  p=(answer#>>'{session,id}')::uuid;
  if answer#>>'{session,state}' is distinct from 'invited' then raise exception 'pk_reserved';end if;
  v_mode=case when p_action='lobby_invite' and p_body->>'mode'='team2v2' then 'team2v2' else '1v1' end;
  update famo_private.live_pk_sessions set unified_lobby=true,lobby_expanded=(v_mode='team2v2') where id=p;
  perform famo_private.live_pk_gathering_register(p,p_actor,p_action='lobby_random',v_mode);
  answer=famo_private.live_pk_snapshot(p_actor,bid);
  update famo_private.live_pk_commands set command=p_action,payload=p_body,response=answer where actor_id=p_actor and request_id=req;
  return answer;
 end if;
 select * into s from famo_private.live_pk_sessions where id=p and unified_lobby and mode='team2v2' for update;
 if not found or s.result is not null then raise exception 'pk_closed';end if;
 if s.revision is distinct from (p_body->>'revision')::bigint then raise exception 'pk_changed';end if;
 if not exists(select 1 from famo_private.live_pk_team_slots where pk_id=p and host_id=p_actor and broadcast_id=bid and status='accepted') then raise exception 'pk_host_required';end if;
 if p_action='lobby_leave' then
  if s.state not in('assembling','assembled','team_countdown','media_pending') then raise exception 'pk_changed';end if;
  perform famo_private.live_pk_lobby_vacate(p,bid);
 else
  if not famo_private.live_pk_lobby_controller(p_actor,p) then raise exception 'pk_host_required';end if;
  if s.state<>'assembling' then raise exception 'pk_changed';end if;
  if p_action='lobby_expand' then
   update famo_private.live_pk_sessions set lobby_expanded=true where id=p;
   perform famo_private.live_pk_team_revise(p);
  elsif p_action='lobby_start_1v1' then
   if s.lobby_expanded or (select count(*) from famo_private.live_pk_team_slots where pk_id=p and status='accepted')<>2 or exists(select 1 from famo_private.live_pk_team_slots where pk_id=p and status='pending') then raise exception 'pk_changed';end if;
   for x in select * from famo_private.live_pk_sides where pk_id=p loop
    perform famo_private.broadcast_require_solo(x.broadcast_id);
    for y in select host_id from famo_private.live_pk_sides where pk_id=p loop
     if not coalesce(famo_private.live_pk_team_eligible(y.host_id,x.broadcast_id),false) then raise exception 'pk_rival_unavailable';end if;
    end loop;
   end loop;
   update famo_private.live_pk_sessions set mode='1v1',state='setup',setup_until=clock_timestamp()+interval '120 seconds',revision=revision+1 where id=p;
   update famo_private.live_pk_sides set ready=false,unavailable_since=null where pk_id=p;
  elsif p_action='lobby_assign' then
   assignment=p_body->'teamA';
   if not s.lobby_expanded or s.lobby_phase='ready' or (select count(*) from famo_private.live_pk_team_slots where pk_id=p and status='accepted')<>4
    or jsonb_typeof(assignment) is distinct from 'array' or jsonb_array_length(assignment)<>2
    or (select count(distinct v::uuid) from jsonb_array_elements_text(assignment) v)<>2
    or exists(select 1 from jsonb_array_elements_text(assignment) v where not exists(select 1 from famo_private.live_pk_team_slots where pk_id=p and host_id=v::uuid and status='accepted')) then raise exception 'pk_invalid';end if;
   update famo_private.live_pk_team_slots set team_side=case when host_id in(select v::uuid from jsonb_array_elements_text(assignment) v) then 'A' else 'B' end where pk_id=p and status='accepted';
   update famo_private.live_pk_sessions set lobby_phase='arranging',team_config_revision=team_config_revision+1 where id=p;
   perform famo_private.live_pk_team_revise(p);
  elsif p_action='lobby_start_team' then
   if s.lobby_phase<>'arranging' or (select count(*)=4 and count(distinct host_id)=4 and count(distinct broadcast_id)=4 and count(*) filter(where team_side='A')=2 and count(*) filter(where team_side='B')=2 from famo_private.live_pk_team_slots where pk_id=p and status='accepted') is distinct from true then raise exception 'pk_changed';end if;
   for x in select broadcast_id from famo_private.live_pk_team_slots where pk_id=p and status='accepted' loop
    perform famo_private.broadcast_require_solo(x.broadcast_id);
    for y in select host_id from famo_private.live_pk_team_slots where pk_id=p and status='accepted' loop
     if not coalesce(famo_private.live_pk_team_eligible(y.host_id,x.broadcast_id),false) then raise exception 'pk_rival_unavailable';end if;
    end loop;
   end loop;
   perform famo_private.live_pk_team_revise(p);
   update famo_private.live_pk_sessions set state='assembled',lobby_phase='ready' where id=p;
  else raise exception 'pk_invalid';end if;
 end if;
 answer=famo_private.live_pk_team_snapshot(p_actor,bid);
 insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response) values(p_actor,req,p_action,p_body,answer);
 return answer;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_onstage_command(a uuid, action text, body jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p uuid=(body->>'pkId')::uuid;bid uuid=(body->>'broadcastId')::uuid;req uuid=(body->>'requestId')::uuid;
 s famo_private.live_pk_sessions;q famo_private.live_pk_team_slots;prior famo_private.live_pk_commands;g famo_private.live_pk_gatherings;
 clean jsonb=body-'authority';answer jsonb;child uuid;cnt int;x record;y record;observed jsonb;
begin
 perform pg_advisory_xact_lock(7220922,1);
 if req is null then raise exception 'pk_request_required';end if;
 if not famo_private.live_pk_team_enabled(a) then raise exception 'pk_unavailable';end if;
 select * into prior from famo_private.live_pk_commands where actor_id=a and request_id=req;
 if found then if prior.command<>action or prior.payload<>clean then raise exception 'pk_request_conflict';end if;return prior.response;end if;
 perform famo_private.live_pk_advance(p);
 select * into s from famo_private.live_pk_sessions where id=p and unified_lobby for update;
 if not found or s.result is not null then raise exception 'pk_closed';end if;
 if s.revision is distinct from (body->>'revision')::bigint then raise exception 'pk_changed';end if;
 if not famo_private.broadcast_context_pk_allowed(a,p,bid) or not famo_private.live_pk_transport_access(a,p) then raise exception 'pk_unavailable';end if;
 select * into q from famo_private.live_pk_team_slots where pk_id=p and host_id=a and broadcast_id=bid and status='accepted';
 if not found then raise exception 'pk_host_required';end if;
 if action='lobby_add_players' then
  if not famo_private.live_pk_lobby_controller(a,p) or s.state not in('assembling','assembled','setup') then raise exception 'pk_changed';end if;
  select grp.* into g from famo_private.live_pk_gathering_sessions m join famo_private.live_pk_gatherings grp on grp.id=m.gathering_id where m.pk_id=p and not grp.closed limit 1;
  if found and g.desired_mode<>'team2v2' then
   if g.origin<>'invited' then raise exception 'pk_settings_required';end if;
   if not famo_private.live_pk_gathering_manager(a,p) then raise exception 'pk_manager_required';end if;
   update famo_private.live_pk_gatherings set desired_mode='team2v2',revision=revision+1 where id=g.id returning * into g;
   insert into famo_private.live_pk_gathering_events(gathering_id,revision,kind,payload) values(g.id,g.revision,'settings_changed',jsonb_build_object('mode','team2v2','duration',g.duration_seconds));
  end if;
  if (select count(*) from famo_private.live_pk_team_slots where pk_id=p and status='accepted')>=4 then raise exception 'pk_slot_occupied';end if;
  update famo_private.live_pk_sessions set mode='team2v2',state='assembling',lobby_expanded=true,lobby_phase='forming',team_config_revision=team_config_revision+1 where id=p;
  update famo_private.live_pk_sides set ready=false where pk_id=p;
  perform famo_private.live_pk_team_revise(p);
  answer=famo_private.live_pk_team_snapshot(a,bid);
 elsif action='lobby_ready' then
  if s.state not in('assembling','assembled','setup') then raise exception 'pk_changed';end if;
  select count(*) into cnt from famo_private.live_pk_team_slots where pk_id=p and status='accepted';
  if exists(select 1 from famo_private.live_pk_gathering_sessions m join famo_private.live_pk_gatherings g on g.id=m.gathering_id where m.pk_id=p and
   (g.current_pk<>p or g.closed or (g.desired_mode='team2v2' and cnt<>4) or (g.desired_mode='1v1' and cnt<>2))) then raise exception 'pk_lineup_incomplete';end if;
  if cnt not in(2,4) or exists(select 1 from famo_private.live_pk_team_slots where pk_id=p and status='pending') then raise exception 'pk_lineup_incomplete';end if;
  if cnt=2 and (select count(distinct o.target_id) from famo_private.live_pk_observers o join famo_private.live_pk_exports e on e.id=o.export_id
      join famo_private.live_pk_transport_roster(p) r on r.broadcast_id=o.target_id
      where o.pk_id=p and o.actor_id=a and o.primary_id=bid and o.state='ACTIVE' and o.expires_at>clock_timestamp() and e.state='READY' and e.observed_at>clock_timestamp()-interval '20 seconds')<>cnt-1 then raise exception 'pk_media_pending';end if;
  for x in select * from famo_private.live_pk_team_slots where pk_id=p and status='accepted' loop
   perform famo_private.broadcast_require_solo(x.broadcast_id);
   for y in select host_id from famo_private.live_pk_team_slots where pk_id=p and status='accepted' loop
    if not coalesce(famo_private.live_pk_team_eligible(y.host_id,x.broadcast_id),false) then raise exception 'pk_rival_unavailable';end if;
   end loop;
  end loop;
  if cnt=2 then
   if s.state='assembling' then
    update famo_private.live_pk_sessions set mode='1v1',state='setup',setup_until=clock_timestamp()+interval '120 seconds',revision=revision+1 where id=p;
    update famo_private.live_pk_sides set ready=false,unavailable_since=null where pk_id=p;
   end if;
   select * into s from famo_private.live_pk_sessions where id=p;
   child=gen_random_uuid();
   answer=famo_private.live_pk_lobby_base_gateway(a,'ready',jsonb_build_object('broadcastId',bid,'pkId',p,'requestId',child,'revision',s.revision));
  else
   observed=body->'authority';
   if observed is null then raise exception 'pk_source_unverified';end if;
   if s.state='assembling' then
    if exists(select 1 from famo_private.live_pk_team_slots where pk_id=p and status='accepted' and team_side is null) then
     update famo_private.live_pk_team_slots set team_side=left(slot,1) where pk_id=p and status='accepted';
     update famo_private.live_pk_sessions set team_config_revision=team_config_revision+1 where id=p;
    end if;
    perform famo_private.live_pk_team_revise(p);
    update famo_private.live_pk_sessions set state='assembled',lobby_phase='ready' where id=p;
   end if;
   perform famo_private.live_pk_team_command(a,'team_read',jsonb_build_object('broadcastId',bid,'pkId',p,'authority',observed));
   select * into s from famo_private.live_pk_sessions where id=p;
   select * into q from famo_private.live_pk_team_slots where pk_id=p and host_id=a and status='accepted';
   child=gen_random_uuid();
   answer=famo_private.live_pk_team_command(a,'team_ready',jsonb_build_object('broadcastId',bid,'pkId',p,'requestId',child,'revision',s.revision,'configRevision',s.team_config_revision,'slot',q.slot,'hostSid',q.host_sid,'contextGeneration',q.context_generation,'authority',observed));
  end if;
 else raise exception 'pk_invalid';end if;
 insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response) values(a,req,action,clean,answer);
 return answer;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_penalty_sync(p_actor uuid, p_broadcast_id uuid, p_body jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 b famo_private.broadcasts;
 v_pk_raw text;
 v_pk_id uuid;
 v_targets uuid[];
 v_action text;
 v_pen_title text;
 v_next_title text;
 v_prev_title text;
 v_pen_dur int;
 v_losers jsonb := '[]'::jsonb;
 v_rejected jsonb := '[]'::jsonb;
 v_next jsonb;
begin
 select * into b from famo_private.broadcasts where id=p_broadcast_id for update;
 if b.id is null or b.host_id<>p_actor then raise exception 'broadcast_host_required';end if;

 v_pk_raw=nullif(left(btrim(coalesce(p_body->>'pkId',coalesce(b.pk_penalty->>'pk_id',''),'')),64),'');
 if v_pk_raw is not null and v_pk_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
  v_pk_id=v_pk_raw::uuid;
 end if;

 select coalesce(array_agg(distinct bid),array[b.id]) into v_targets
 from (
  select b.id as bid
  union all
  select broadcast_id from famo_private.live_pk_sides where v_pk_id is not null and pk_id=v_pk_id
  union all
  select broadcast_id from famo_private.live_pk_team_slots where v_pk_id is not null and pk_id=v_pk_id and status='accepted' and broadcast_id is not null
 ) t;

 if coalesce((p_body->>'clear')::boolean,false) then
  update famo_private.broadcasts set pk_penalty=null where id=any(v_targets);
  return;
 end if;

 v_action=coalesce(nullif(btrim(p_body->>'penaltyAction'),''),'propose');

 if v_action='accept' then
  if b.pk_penalty is null then raise exception 'broadcast_invalid';end if;
  v_pen_dur=greatest(30,least(600,coalesce((b.pk_penalty->>'duration_seconds')::int,120)));
  v_next=b.pk_penalty||jsonb_build_object(
   'status','accepted',
   'accepted_by',p_actor,
   'started_at',clock_timestamp(),
   'ends_at',clock_timestamp()+make_interval(secs=>v_pen_dur)
  );
  update famo_private.broadcasts set pk_penalty=v_next where id=any(v_targets);
 elsif v_action='reject' then
  if b.pk_penalty is null then raise exception 'broadcast_invalid';end if;
  v_next_title=left(btrim(coalesce(p_body->>'nextTitle',p_body->>'title','')),100);
  if char_length(v_next_title)<1 then raise exception 'broadcast_invalid';end if;
  v_prev_title=coalesce(b.pk_penalty->>'title','');
  v_rejected=coalesce(b.pk_penalty->'rejected_titles','[]'::jsonb)||case when v_prev_title<>'' then jsonb_build_array(v_prev_title) else '[]'::jsonb end;
  if jsonb_array_length(v_rejected)>10 then
   select coalesce(jsonb_agg(val),'[]'::jsonb) into v_rejected
   from (select val from jsonb_array_elements(v_rejected) with ordinality t(val,ord) order by ord desc limit 10) sub;
  end if;
  v_next=b.pk_penalty||jsonb_build_object(
   'status','proposed',
   'title',v_next_title,
   'preset_index',coalesce((p_body->>'nextPresetIndex')::int,-1),
   'rejected_titles',v_rejected,
   'rejected_count',coalesce((b.pk_penalty->>'rejected_count')::int,0)+1,
   'proposal_expires_at',clock_timestamp()+interval '3 minutes',
   'started_at',null,
   'ends_at',null
  );
  update famo_private.broadcasts set pk_penalty=v_next where id=any(v_targets);
 else
  v_pen_title=left(btrim(coalesce(p_body->>'title','')),100);
  if char_length(v_pen_title)<1 then raise exception 'broadcast_invalid';end if;
  v_pen_dur=greatest(30,least(600,coalesce((p_body->>'durationSeconds')::int,120)));
  if jsonb_typeof(p_body->'loserHostIds')='array' then
   select coalesce(jsonb_agg(val),'[]'::jsonb) into v_losers
   from (
    select distinct v as val
    from jsonb_array_elements_text(p_body->'loserHostIds') v
    where v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    limit 4
   ) l;
  end if;
  v_next=jsonb_build_object(
   'pk_id',coalesce(v_pk_id::text,''),
   'status','proposed',
   'title',v_pen_title,
   'duration_seconds',v_pen_dur,
   'winner_name',left(btrim(coalesce(p_body->>'winnerName','')),60),
   'loser_name',left(btrim(coalesce(p_body->>'loserName','')),60),
   'proposed_by',p_actor,
   'loser_host_ids',v_losers,
   'preset_index',coalesce((p_body->>'presetIndex')::int,-1),
   'rejected_titles','[]'::jsonb,
   'rejected_count',0,
   'proposal_expires_at',clock_timestamp()+interval '3 minutes',
   'started_at',null,
   'ends_at',null
  );
  update famo_private.broadcasts set pk_penalty=v_next where id=any(v_targets);
 end if;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.broadcast_session_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  b famo_private.broadcasts;
  m famo_private.broadcast_members;
  t famo_private.broadcast_members;
  r famo_private.broadcast_guest_requests;
  target uuid;
  is_mod boolean;
  seat_no int;
  max_seats int;
  locked_arr smallint[];
  join_mode text;
  turn_secs int;
  guests_on boolean;
  result jsonb;
  msg famo_private.broadcast_chat;
  like_delta int;
  v_slow int;
  v_goal_title text;
  v_goal_target bigint;
  v_goal_cur bigint;
  v_poll_q text;
  v_poll_opts jsonb;
  v_poll_dur int;
  v_opt_val text;
  v_opt_idx int;
  v_poll_id uuid;
  v_qa_row famo_private.broadcast_qa_questions;
  v_qa_action text;
  v_qa_text text;
  v_sched famo_private.broadcast_schedules;
  v_sched_id uuid;
  v_sched_at timestamptz;
  v_sched_title text;
  v_sched_desc text;
  v_sched_cat text;
  v_sched_cover text;
  v_sched_channel uuid;
  v_reminded boolean;
  v_rem_count int;
  v_rem_user uuid;
  v_host_name text;
  v_pen_title text;
  v_pen_dur int;
  v_vis text;
  v_goal_gifts jsonb;
  v_gift_elem jsonb;
  v_cat_gift record;
  v_gid bigint;
  v_g_target int;
  v_g_cur int;
  v_prev_gifts jsonb;
begin
 if p_actor is null or not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'broadcast_auth_required';end if;
 perform famo_private.broadcast_expire();

 -- Scheduled Lives actions (do not require an active broadcastId)
 if p_action='schedule_list' then
  return jsonb_build_object('schedules',coalesce((
   select jsonb_agg(to_jsonb(x))
   from (
    select s.id, s.host_id, s.channel_id, s.title, s.description, s.category, s.cover_url,
           s.scheduled_at, s.status, s.broadcast_id, s.created_at,
           p.name as host_name, p.avatar_url as host_avatar,
           (select count(*)::int from famo_private.broadcast_schedule_reminders sr where sr.schedule_id=s.id) as reminder_count,
           exists(select 1 from famo_private.broadcast_schedule_reminders sr where sr.schedule_id=s.id and sr.user_id=p_actor) as reminded,
           (s.host_id=p_actor) as is_host
      from famo_private.broadcast_schedules s
      join public.profiles p on p.id=s.host_id
     where s.status='scheduled'
       and s.scheduled_at>=clock_timestamp()-interval '30 minutes'
       and famo_private.collaboration_allowed(p_actor,s.host_id)
     order by s.scheduled_at asc
     limit 30
   ) x
  ),'[]'::jsonb));
 elsif p_action='schedule_create' then
  v_sched_title=left(btrim(coalesce(p_body->>'title','')),100);
  v_sched_desc=left(btrim(coalesce(p_body->>'description','')),300);
  v_sched_cat=left(btrim(coalesce(p_body->>'category','')),60);
  v_sched_cover=nullif(left(btrim(coalesce(p_body->>'coverUrl','')),500),'');
  if char_length(v_sched_title)<2 then raise exception 'broadcast_invalid';end if;
  begin
   v_sched_at=(p_body->>'scheduledAt')::timestamptz;
  exception when others then
   raise exception 'broadcast_invalid';
  end;
  if v_sched_at is null or v_sched_at<clock_timestamp()+interval '1 minute' or v_sched_at>clock_timestamp()+interval '30 days' then
   raise exception 'broadcast_invalid';
  end if;
  if (select count(*) from famo_private.broadcast_schedules where host_id=p_actor and status='scheduled' and scheduled_at>=clock_timestamp()-interval '30 minutes')>=5 then
   raise exception 'broadcast_rate_limit';
  end if;
  select id into v_sched_channel from famo_private.broadcast_channels where owner_id=p_actor limit 1;
  insert into famo_private.broadcast_schedules(host_id,channel_id,title,description,category,cover_url,scheduled_at)
   values(p_actor,v_sched_channel,v_sched_title,v_sched_desc,v_sched_cat,v_sched_cover,v_sched_at)
   returning * into v_sched;
  return jsonb_build_object('ok',true,'schedule',to_jsonb(v_sched));
 elsif p_action='schedule_cancel' then
  v_sched_id=nullif(p_body->>'scheduleId','')::uuid;
  if v_sched_id is null then raise exception 'broadcast_invalid';end if;
  select * into v_sched from famo_private.broadcast_schedules where id=v_sched_id for update;
  if not found or v_sched.host_id<>p_actor then raise exception 'broadcast_host_required';end if;
  update famo_private.broadcast_schedules set status='cancelled',updated_at=clock_timestamp() where id=v_sched.id;
  return jsonb_build_object('ok',true);
 elsif p_action='schedule_remind_toggle' then
  v_sched_id=nullif(p_body->>'scheduleId','')::uuid;
  if v_sched_id is null then raise exception 'broadcast_invalid';end if;
  select * into v_sched from famo_private.broadcast_schedules where id=v_sched_id and status='scheduled';
  if not found or not famo_private.collaboration_allowed(p_actor,v_sched.host_id) then raise exception 'broadcast_unavailable';end if;
  if exists(select 1 from famo_private.broadcast_schedule_reminders where schedule_id=v_sched.id and user_id=p_actor) then
   delete from famo_private.broadcast_schedule_reminders where schedule_id=v_sched.id and user_id=p_actor;
   v_reminded=false;
  else
   insert into famo_private.broadcast_schedule_reminders(schedule_id,user_id) values(v_sched.id,p_actor) on conflict do nothing;
   v_reminded=true;
  end if;
  select count(*)::int into v_rem_count from famo_private.broadcast_schedule_reminders where schedule_id=v_sched.id;
  return jsonb_build_object('ok',true,'reminded',v_reminded,'reminderCount',v_rem_count);
 elsif p_action='schedule_mark_started' then
  v_sched_id=nullif(p_body->>'scheduleId','')::uuid;
  if v_sched_id is null then raise exception 'broadcast_invalid';end if;
  select * into v_sched from famo_private.broadcast_schedules where id=v_sched_id for update;
  if not found or v_sched.host_id<>p_actor then raise exception 'broadcast_host_required';end if;
  update famo_private.broadcast_schedules
     set status='started',
         broadcast_id=coalesce(nullif(p_body->>'broadcastId','')::uuid, broadcast_id),
         updated_at=clock_timestamp()
   where id=v_sched.id;
  select name into v_host_name from public.profiles where id=p_actor;
  for v_rem_user in select user_id from famo_private.broadcast_schedule_reminders where schedule_id=v_sched.id and user_id<>p_actor loop
   begin
    insert into public.notifications(user_id,actor_id,type,entity_type,message,is_read)
    values(v_rem_user,p_actor,'live_schedule_started','broadcast',coalesce(v_host_name,'Host')||': '||v_sched.title,false);
   exception when others then null;
   end;
  end loop;
  return jsonb_build_object('ok',true);
 end if;

 if p_action='invitations' then
 return jsonb_build_object('invitations',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from (
 select ri.id,ri.broadcast_id as session_id,'live'::text kind,bi.title,bi.state live_state,bi.channel_id,bi.host_id,p.name,p.avatar_url,ri.created_at,ri.expires_at,ri.expires_at valid_until,
 case when ri.status='pending' and bi.state='ended' then 'cancelled' when ri.status='pending' and ri.expires_at<=clock_timestamp() then 'expired' else ri.status end status
 from famo_private.broadcast_guest_requests ri join famo_private.broadcasts bi on bi.id=ri.broadcast_id join public.profiles p on p.id=bi.host_id
 where ri.kind='invite' and ri.user_id=p_actor and famo_private.broadcast_allowed(p_actor,bi) order by ri.created_at desc limit 100)x));
 end if;
 if p_action='mine' then return jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x),'[]') from (select id,title,state,visibility,created_at,started_at,ended_at from famo_private.broadcasts d where host_id=p_actor and famo_private.broadcast_allowed(p_actor,d) order by created_at desc limit 20)x));end if;
 if p_action in ('discover','create') then return famo_private.broadcast_core_api(p_actor,p_action,p_body);end if;
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
 if not found or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
 if not famo_private.broadcast_classic_scope(b) then
 if p_action not in ('read','join','start','end','allow','revoke','leave') then raise exception 'broadcast_disabled';end if;
 return famo_private.broadcast_core_api(p_actor,p_action,p_body);
 end if;
 select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
 is_mod=coalesce(m.admitted and m.moderator and m.joined_at is not null,false);
 if p_action='read' then return famo_private.broadcast_state(p_actor,b.id);end if;
 if p_action='audience' then return jsonb_build_object('audience',famo_private.broadcast_audience(p_actor,b,coalesce((p_body->>'offset')::int,0)));end if;
 if p_action='chat_read' then
 return jsonb_build_object('messages',(select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') from (
 select c.id,c.sender_id,case when c.deleted_at is null then c.body else null end body,c.deleted_at,c.created_at,p.name,p.avatar_url
 from famo_private.broadcast_chat c join public.profiles p on p.id=c.sender_id
 where c.broadcast_id=b.id and famo_private.collaboration_allowed(p_actor,c.sender_id)
 and (p_body->>'before' is null or c.id<(p_body->>'before')::bigint) order by c.id desc limit 50)x));
 end if;
 if p_action='end' then
  update famo_private.broadcasts set pk_penalty=null where id=b.id and pk_penalty is not null;
  return famo_private.broadcast_core_api(p_actor,p_action,p_body);
 end if;
 if b.state='ended' then raise exception 'broadcast_ended';end if;
 if p_action='leave' and p_actor<>b.host_id then
 if p_body->>'identity' is null or p_body->>'identity' is distinct from m.identity then
 return famo_private.broadcast_state(p_actor,b.id);
 end if;
 update famo_private.broadcasts set lease_id=null,lease_until=null where id=b.id;
 end if;
 if p_action in ('start','allow','revoke','leave') then
 result=famo_private.broadcast_core_api(p_actor,p_action,p_body);
 if p_action in ('leave','revoke') then
 target=case when p_action='leave' then p_actor else (p_body->>'userId')::uuid end;
 if target<>b.host_id then
 update famo_private.broadcast_members set joined_at=null,moderator=false,role='viewer',seat=null,mic_blocked=false,camera_blocked=false,audio_only=false,seat_expires_at=null where broadcast_id=b.id and user_id=target;
 update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=target and status='pending';
 update famo_private.broadcasts set main_stage_user_id=null where id=b.id and main_stage_user_id=target;
 end if;
 end if;
 return famo_private.broadcast_state(p_actor,b.id);
 end if;
 if p_action='join' then
 if p_actor=b.host_id then return famo_private.broadcast_core_api(p_actor,'join',p_body);end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 if m.user_id is not null and m.admitted then
 perform famo_private.broadcast_change_media(b.id,p_actor,m.role,m.seat,m.mic_blocked);
 end if;
 update famo_private.broadcasts set lease_id=null,lease_until=null where id=b.id;
 insert into famo_private.broadcast_members(broadcast_id,user_id,role) values(b.id,p_actor,'viewer') on conflict(broadcast_id,user_id) do update set admitted=true,issued_at=clock_timestamp();
 elsif p_action='join_audience' then
 if not coalesce(m.admitted,false) then raise exception 'broadcast_join_required';end if;
 update famo_private.broadcast_members set joined_at=coalesce(joined_at,clock_timestamp()) where broadcast_id=b.id and user_id=p_actor;
 elsif p_action='leave_audience' then
 if m.role='guest' then
  perform famo_private.broadcast_change_media(b.id,p_actor,'viewer',null);
  update famo_private.broadcast_members set camera_blocked=false,audio_only=false,seat_expires_at=null where broadcast_id=b.id and user_id=p_actor;
 end if;
 if p_actor<>b.host_id then update famo_private.broadcast_members set joined_at=null,moderator=false where broadcast_id=b.id and user_id=p_actor;end if;
 elsif p_action='visibility_set' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 v_vis=lower(btrim(coalesce(p_body->>'visibility','')));
 if v_vis not in ('public','unlisted','private') then raise exception 'broadcast_invalid';end if;
 if v_vis is distinct from b.visibility then
  if exists(
   select 1 from famo_private.live_pk_reservations pk_res
   join famo_private.live_pk_sessions pk_sess on pk_sess.id=pk_res.pk_id
   where pk_res.broadcast_id=b.id and pk_sess.state in ('invited','setup','countdown','battle')
  ) then
   raise exception 'broadcast_pk_active';
  end if;
  update famo_private.broadcasts set visibility=v_vis where id=b.id;
 end if;
 if coalesce((p_body->>'syncChannel')::boolean,false) and b.channel_id is not null then
  update famo_private.broadcast_channels
     set visibility=v_vis, updated_at=clock_timestamp()
   where id=b.channel_id and owner_id=p_actor;
 end if;
 elsif p_action='pk_penalty_set' then
  perform famo_private.live_pk_penalty_sync(p_actor,b.id,p_body);
 
 elsif p_action='like_burst' then
 if p_actor<>b.host_id and not coalesce(m.admitted,false) then raise exception 'broadcast_join_required';end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 like_delta=greatest(1,least(25,coalesce((p_body->>'count')::int,1)));
 update famo_private.broadcasts set like_count=like_count+like_delta where id=b.id;
 return jsonb_build_object('ok',true,'likeCount',b.like_count+like_delta);
 elsif p_action='chat_send' then
 if p_actor<>b.host_id and (not coalesce(m.admitted,false) or m.joined_at is null) then raise exception 'broadcast_join_required';end if;
 if coalesce(m.chat_muted,false) then raise exception 'broadcast_chat_muted';end if;
 select * into msg from famo_private.broadcast_chat where broadcast_id=b.id and sender_id=p_actor and request_id=(p_body->>'requestId')::uuid;
 if found then return jsonb_build_object('messageId',msg.id);end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 if p_actor<>b.host_id and not is_mod and coalesce(b.slow_mode_seconds,0)>0 then
  if exists(select 1 from famo_private.broadcast_chat where broadcast_id=b.id and sender_id=p_actor and created_at>clock_timestamp()-make_interval(secs=>b.slow_mode_seconds)) then
   raise exception 'broadcast_slow_mode';
  end if;
 end if;
 if exists(select 1 from famo_private.broadcast_chat where broadcast_id=b.id and sender_id=p_actor and created_at>clock_timestamp()-interval '2 seconds') or (select count(*) from famo_private.broadcast_chat where broadcast_id=b.id and sender_id=p_actor and created_at>clock_timestamp()-interval '1 minute')>=15 then raise exception 'broadcast_rate_limit';end if;
 insert into famo_private.broadcast_chat(broadcast_id,sender_id,request_id,body) values(b.id,p_actor,(p_body->>'requestId')::uuid,btrim(p_body->>'text')) returning * into msg;
 return jsonb_build_object('messageId',msg.id);
 elsif p_action in ('moderator_set','chat_mute','audience_kick','audience_ban','chat_delete') then
 if p_actor<>b.host_id and (not is_mod or p_action='moderator_set') then raise exception 'broadcast_host_required';end if;
 if p_action='chat_delete' then
 select * into msg from famo_private.broadcast_chat where id=(p_body->>'messageId')::bigint and broadcast_id=b.id;
 if not found then raise exception 'broadcast_invalid';end if;
 target=msg.sender_id;
 else target=(p_body->>'userId')::uuid;end if;
 select * into t from famo_private.broadcast_members where broadcast_id=b.id and user_id=target;
 if target is null or (p_action<>'chat_delete' and (target=b.host_id or (p_actor<>b.host_id and coalesce(t.moderator,false)))) then raise exception 'broadcast_host_required';end if;
 if p_action='chat_delete' then
 if msg.deleted_at is not null then return famo_private.broadcast_state(p_actor,b.id);end if;
 update famo_private.broadcast_chat set deleted_at=clock_timestamp(),deleted_by=p_actor where id=msg.id;
 if b.pinned_message_id=msg.id then
  update famo_private.broadcasts set pinned_message_id=null where id=b.id;
 end if;
 elsif p_action in ('moderator_set','chat_mute') then
 if not coalesce(t.admitted,false) or (p_action='moderator_set' and t.joined_at is null) then raise exception 'broadcast_join_required';end if;
 if p_action='moderator_set' then
 update famo_private.broadcast_members set moderator=coalesce((p_body->>'enabled')::boolean,false) where broadcast_id=b.id and user_id=target;
 else update famo_private.broadcast_members set chat_muted=coalesce((p_body->>'enabled')::boolean,true) where broadcast_id=b.id and user_id=target;end if;
 else
 if t.user_id is null then raise exception 'broadcast_invalid';end if;
 if p_action='audience_ban' then insert into famo_private.broadcast_bans(broadcast_id,user_id,actor_id) values(b.id,target,p_actor) on conflict do nothing;end if;
 if t.admitted then perform famo_private.broadcast_change_media(b.id,target,'viewer',null);end if;
 update famo_private.broadcast_members set admitted=false,joined_at=null,moderator=false,camera_blocked=false,audio_only=false,seat_expires_at=null where broadcast_id=b.id and user_id=target;
 update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=target and status='pending';
 end if;
 elsif p_action='chat_pin' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 if nullif(p_body->>'messageId','') is null then
  update famo_private.broadcasts set pinned_message_id=null where id=b.id;
 else
  select * into msg from famo_private.broadcast_chat where id=(p_body->>'messageId')::bigint and broadcast_id=b.id and deleted_at is null;
  if not found then raise exception 'broadcast_invalid';end if;
  target=msg.sender_id;
  update famo_private.broadcasts set pinned_message_id=msg.id where id=b.id;
 end if;
 elsif p_action='chat_settings' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 v_slow=coalesce((p_body->>'slowModeSeconds')::int, b.slow_mode_seconds);
 if v_slow not in (0,5,10,15,30,60) then raise exception 'broadcast_invalid';end if;
 update famo_private.broadcasts
    set slow_mode_seconds=v_slow,
        chat_history_visible=coalesce((p_body->>'chatHistoryVisible')::boolean, b.chat_history_visible)
  where id=b.id;
 elsif p_action='gift_goal_set' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if coalesce((p_body->>'clear')::boolean,false) then
  update famo_private.broadcasts set gift_goal=null where id=b.id;
 else
  v_goal_title=left(btrim(coalesce(p_body->>'title','')),80);
  v_goal_target=coalesce((p_body->>'targetCoins')::bigint,0);
  v_goal_gifts='[]'::jsonb;
  if p_body ? 'targetGifts' and jsonb_typeof(p_body->'targetGifts')='array' then
   v_prev_gifts=coalesce(b.gift_goal->'target_gifts','[]'::jsonb);
   for v_gift_elem in select value from jsonb_array_elements(p_body->'targetGifts') loop
    v_gid=nullif(v_gift_elem->>'giftId','')::bigint;
    if v_gid is not null and not exists(select 1 from jsonb_array_elements(v_goal_gifts) x where (x->>'gift_id')::bigint=v_gid) then
     select id, name_en, name_ar, icon_url, cost into v_cat_gift from public.gift_catalog where id=v_gid and is_active=true and cost>0;
     if found then
      v_g_target=greatest(1,least(9999,coalesce((v_gift_elem->>'targetCount')::int,1)));
      if coalesce((p_body->>'preserveProgress')::boolean,false) then
       select coalesce((pg->>'current_count')::int,0) into v_g_cur from jsonb_array_elements(v_prev_gifts) pg where (pg->>'gift_id')::bigint=v_gid limit 1;
       v_g_cur=coalesce(v_g_cur,0);
      else
       v_g_cur=0;
      end if;
      v_goal_gifts=v_goal_gifts||jsonb_build_array(jsonb_build_object(
       'gift_id',v_cat_gift.id,
       'name_en',v_cat_gift.name_en,
       'name_ar',v_cat_gift.name_ar,
       'icon_url',v_cat_gift.icon_url,
       'cost',v_cat_gift.cost,
       'target_count',v_g_target,
       'current_count',v_g_cur
      ));
      exit when jsonb_array_length(v_goal_gifts)>=3;
     end if;
    end if;
   end loop;
  end if;
  if jsonb_array_length(v_goal_gifts)>0 and v_goal_target<1 then
   select coalesce(sum((x->>'cost')::bigint * (x->>'target_count')::bigint),10) into v_goal_target from jsonb_array_elements(v_goal_gifts) x;
  end if;
  if char_length(v_goal_title)<1 or (jsonb_array_length(v_goal_gifts)=0 and v_goal_target<10) or v_goal_target<1 or v_goal_target>10000000 then raise exception 'broadcast_invalid';end if;
  v_goal_cur=case when coalesce((p_body->>'preserveProgress')::boolean,false) and b.gift_goal is not null then coalesce((b.gift_goal->>'current_coins')::bigint,0) else 0 end;
  update famo_private.broadcasts set gift_goal=jsonb_build_object(
   'title',v_goal_title,
   'mode',case when jsonb_array_length(v_goal_gifts)>0 then 'gifts' else 'coins' end,
   'target_coins',v_goal_target,
   'current_coins',v_goal_cur,
   'target_gifts',v_goal_gifts,
   'gift_id',case when jsonb_array_length(v_goal_gifts)>0 then null else nullif(p_body->>'giftId','')::bigint end,
   'gift_name',coalesce(nullif(left(btrim(coalesce(p_body->>'giftName','')),60),''),nullif(coalesce(v_goal_gifts->0->>'name_ar',v_goal_gifts->0->>'name_en'),'')),
   'gift_icon',coalesce(nullif(left(btrim(coalesce(p_body->>'giftIcon','')),400),''),nullif(v_goal_gifts->0->>'icon_url','')),
   'completed_at',case when v_goal_cur>=v_goal_target and (jsonb_array_length(v_goal_gifts)=0 or not exists(select 1 from jsonb_array_elements(v_goal_gifts) x where coalesce((x->>'current_count')::int,0)<greatest(1,coalesce((x->>'target_count')::int,1)))) then to_jsonb(clock_timestamp()) else 'null'::jsonb end,
   'updated_at',clock_timestamp()
  ) where id=b.id;
 end if;
 elsif p_action='poll_create' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 v_poll_q=left(btrim(coalesce(p_body->>'question','')),140);
 if char_length(v_poll_q)<2 or jsonb_typeof(p_body->'options')<>'array' then raise exception 'broadcast_invalid';end if;
 v_poll_opts='[]'::jsonb;
 v_opt_idx=0;
 for v_opt_val in select btrim(value) from jsonb_array_elements_text(p_body->'options') loop
  if char_length(v_opt_val)>=1 then
   v_opt_idx=v_opt_idx+1;
   if v_opt_idx>4 then exit;end if;
   v_poll_opts=v_poll_opts||jsonb_build_array(jsonb_build_object('id','o'||v_opt_idx::text,'label',left(v_opt_val,60)));
  end if;
 end loop;
 if jsonb_array_length(v_poll_opts)<2 then raise exception 'broadcast_invalid';end if;
 v_poll_dur=greatest(30,least(600,coalesce((p_body->>'durationSeconds')::int,120)));
 update famo_private.broadcasts set active_poll=jsonb_build_object(
  'id',gen_random_uuid(),
  'question',v_poll_q,
  'options',v_poll_opts,
  'status','open',
  'created_at',clock_timestamp(),
  'closes_at',clock_timestamp()+make_interval(secs=>v_poll_dur)
 ) where id=b.id;
 elsif p_action='poll_vote' then
 if p_actor<>b.host_id and not coalesce(m.admitted,false) then raise exception 'broadcast_join_required';end if;
 if b.active_poll is null or b.active_poll->>'status'<>'open' or (b.active_poll->>'closes_at')::timestamptz<=clock_timestamp() then raise exception 'broadcast_invalid';end if;
 v_poll_id=nullif(p_body->>'pollId','')::uuid;
 v_opt_val=nullif(btrim(coalesce(p_body->>'optionId','')),'');
 if v_poll_id is distinct from (b.active_poll->>'id')::uuid or v_opt_val is null
    or not exists(select 1 from jsonb_array_elements(b.active_poll->'options') x where x->>'id'=v_opt_val) then
  raise exception 'broadcast_invalid';
 end if;
 insert into famo_private.broadcast_poll_votes(broadcast_id,poll_id,user_id,option_id)
  values(b.id,v_poll_id,p_actor,v_opt_val)
  on conflict(broadcast_id,poll_id,user_id) do update set option_id=excluded.option_id,created_at=clock_timestamp();
 elsif p_action='poll_close' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 if coalesce((p_body->>'clear')::boolean,false) then
  update famo_private.broadcasts set active_poll=null where id=b.id;
 elsif b.active_poll is not null then
  update famo_private.broadcasts set active_poll=jsonb_set(b.active_poll,'{status}','"closed"'::jsonb) where id=b.id;
 end if;
 elsif p_action='qa_toggle' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 update famo_private.broadcasts set qa_enabled=coalesce((p_body->>'enabled')::boolean,false) where id=b.id;
 elsif p_action='qa_ask' then
 if p_actor<>b.host_id and (not coalesce(m.admitted,false) or m.joined_at is null) then raise exception 'broadcast_join_required';end if;
 if coalesce(m.chat_muted,false) then raise exception 'broadcast_chat_muted';end if;
 if not b.qa_enabled then raise exception 'broadcast_invalid';end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 v_qa_text=left(btrim(coalesce(p_body->>'text','')),300);
 if char_length(v_qa_text)<2 then raise exception 'broadcast_invalid';end if;
 if p_actor<>b.host_id and not is_mod and exists(select 1 from famo_private.broadcast_qa_questions where broadcast_id=b.id and user_id=p_actor and created_at>clock_timestamp()-interval '15 seconds') then
  raise exception 'broadcast_rate_limit';
 end if;
 insert into famo_private.broadcast_qa_questions(broadcast_id,user_id,body) values(b.id,p_actor,v_qa_text);
 elsif p_action='qa_manage' then
 if p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 v_qa_action=lower(btrim(coalesce(p_body->>'qaAction','')));
 if v_qa_action='unfeature' then
  update famo_private.broadcasts set featured_qa_id=null where id=b.id;
 else
  select * into v_qa_row from famo_private.broadcast_qa_questions where id=(p_body->>'questionId')::bigint and broadcast_id=b.id for update;
  if not found then raise exception 'broadcast_invalid';end if;
  target=v_qa_row.user_id;
  if v_qa_action='feature' then
   update famo_private.broadcast_qa_questions set status='open' where id=v_qa_row.id and status='dismissed';
   update famo_private.broadcasts set featured_qa_id=v_qa_row.id where id=b.id;
  elsif v_qa_action='answer' then
   update famo_private.broadcast_qa_questions set status='answered' where id=v_qa_row.id;
   if b.featured_qa_id=v_qa_row.id then
    update famo_private.broadcasts set featured_qa_id=null where id=b.id;
   end if;
  elsif v_qa_action='dismiss' then
   update famo_private.broadcast_qa_questions set status='dismissed' where id=v_qa_row.id;
   if b.featured_qa_id=v_qa_row.id then
    update famo_private.broadcasts set featured_qa_id=null where id=b.id;
   end if;
  else raise exception 'broadcast_invalid';end if;
 end if;
 elsif p_action='guest_request' then
 if not coalesce(m.admitted,false) or m.joined_at is null or m.role<>'viewer' then raise exception 'broadcast_join_required';end if;
 if b.guest_join_mode='invite_only' then raise exception 'broadcast_guest_unavailable';end if;
 if not coalesce((select (settings->>'guests_enabled')::boolean from famo_private.broadcast_channels where id=b.channel_id),true) then raise exception 'broadcast_guest_unavailable';end if;
 if b.guest_join_mode='open' then
  if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
  if b.host_away or not b.host_connected or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
  select n into seat_no from generate_series(1,coalesce(b.max_guest_seats,4))n
   where not (n::smallint = any(coalesce(b.locked_seats,'{}'::smallint[])))
     and not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and seat=n and admitted)
   order by n limit 1;
  if seat_no is null then raise exception 'broadcast_full';end if;
  perform famo_private.broadcast_change_media(b.id,p_actor,'guest',seat_no);
  update famo_private.broadcast_members set camera_blocked=false,audio_only=false,seat_expires_at=case when b.guest_turn_seconds is not null then clock_timestamp()+make_interval(secs=>b.guest_turn_seconds) else null end where broadcast_id=b.id and user_id=p_actor;
  update famo_private.broadcast_guest_requests set status='accepted',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor and status='pending';
 else
  update famo_private.broadcast_guest_requests set status='expired',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor and status='pending' and expires_at<=clock_timestamp();
  if (select count(*) from famo_private.broadcast_guest_requests where broadcast_id=b.id and user_id=p_actor and created_at>clock_timestamp()-interval '1 minute')>=3 then raise exception 'broadcast_rate_limit';end if;
  insert into famo_private.broadcast_guest_requests(broadcast_id,user_id,kind) values(b.id,p_actor,'request') on conflict(broadcast_id,user_id) where status='pending' do nothing;
 end if;
 elsif p_action='guest_invite' then
 if p_actor<>b.host_id and not coalesce(is_mod,false) then raise exception 'broadcast_host_required';end if;
 if not coalesce((select (settings->>'guests_enabled')::boolean from famo_private.broadcast_channels where id=b.channel_id),true) then raise exception 'broadcast_guest_unavailable';end if;
 if not exists(select 1 from generate_series(1,coalesce(b.max_guest_seats,4))n where not (n::smallint = any(coalesce(b.locked_seats,'{}'::smallint[]))) and not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and admitted and seat=n)) then raise exception 'broadcast_full';end if;
 if b.host_away or not b.host_connected or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
 target=(p_body->>'userId')::uuid;
 if target=b.host_id or not famo_private.collaboration_allowed(p_actor,target) then raise exception 'broadcast_unavailable';end if;
 if b.visibility='private' then
  insert into famo_private.broadcast_access(broadcast_id,user_id) values(b.id,target)
   on conflict(broadcast_id,user_id) do update set revoked_at=null,granted_at=clock_timestamp();
 end if;
 if not famo_private.broadcast_allowed(target,b) then raise exception 'broadcast_unavailable';end if;
 update famo_private.broadcast_guest_requests set status='expired',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=target and status='pending' and expires_at<=clock_timestamp();
 if (select count(*) from famo_private.broadcast_guest_requests where broadcast_id=b.id and user_id=target and created_at>clock_timestamp()-interval '1 minute')>=3 then raise exception 'broadcast_rate_limit';end if;
 insert into famo_private.broadcast_guest_requests(broadcast_id,user_id,kind) values(b.id,target,'invite') on conflict(broadcast_id,user_id) where status='pending' do nothing;
 elsif p_action in ('guest_accept','guest_decline','guest_cancel') then
 select * into r from famo_private.broadcast_guest_requests where id=(p_body->>'invitationId')::uuid and broadcast_id=b.id for update;
 if not found then raise exception 'broadcast_invitation_changed';end if;
 if not ((r.kind='invite' and r.user_id=p_actor and p_action in ('guest_accept','guest_decline')) or (r.kind='request' and (p_actor=b.host_id or is_mod) and p_action in ('guest_accept','guest_decline')) or (p_action='guest_cancel' and (p_actor in (b.host_id,r.user_id) or is_mod))) then raise exception 'broadcast_host_required';end if;
 if r.status<>'pending' or r.expires_at<=clock_timestamp() then raise exception 'broadcast_invitation_changed';end if;
 if p_action='guest_accept' then
 if r.kind='request' and not exists(select 1 from famo_private.broadcast_members mm join famo_private.broadcast_presence pp using(broadcast_id,user_id) where mm.broadcast_id=b.id and mm.user_id=r.user_id and mm.admitted and mm.joined_at is not null and mm.role='viewer' and pp.connected and pp.last_seen_at>clock_timestamp()-interval '30 seconds') then raise exception 'broadcast_invitation_changed';end if;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 if not famo_private.broadcast_allowed(r.user_id,b) then raise exception 'broadcast_unavailable';end if;
 select n into seat_no from generate_series(1,coalesce(b.max_guest_seats,4))n
  where not (n::smallint = any(coalesce(b.locked_seats,'{}'::smallint[])))
    and not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and seat=n and admitted)
  order by n limit 1;
 if seat_no is null then raise exception 'broadcast_full';end if;
 insert into famo_private.broadcast_members(broadcast_id,user_id,role,joined_at) values(b.id,r.user_id,'viewer',clock_timestamp()) on conflict(broadcast_id,user_id) do update set admitted=true,joined_at=coalesce(broadcast_members.joined_at,clock_timestamp());
 perform famo_private.broadcast_change_media(b.id,r.user_id,'guest',seat_no);
 update famo_private.broadcast_members set camera_blocked=false,audio_only=false,seat_expires_at=case when b.guest_turn_seconds is not null then clock_timestamp()+make_interval(secs=>b.guest_turn_seconds) else null end where broadcast_id=b.id and user_id=r.user_id;
 end if;
 update famo_private.broadcast_guest_requests set status=case p_action when 'guest_accept' then 'accepted' when 'guest_decline' then 'declined' else 'cancelled' end,answered_at=clock_timestamp() where id=r.id;
 elsif p_action in ('guest_leave','guest_remove','guest_mute','guest_allow_mic','guest_camera_block','guest_camera_allow','guest_audio_mode','guest_set_turn') then
 target=case when p_action='guest_leave' then p_actor else (p_body->>'userId')::uuid end;
 if p_action<>'guest_leave' and p_actor<>b.host_id and not is_mod then raise exception 'broadcast_host_required';end if;
 if p_action='guest_set_turn' and p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 select * into t from famo_private.broadcast_members where broadcast_id=b.id and user_id=target;
 if t.role is distinct from 'guest' then raise exception 'broadcast_invalid';end if;
 if p_action<>'guest_leave' and p_actor<>b.host_id and t.moderator then raise exception 'broadcast_host_required';end if;
 if p_action in ('guest_mute','guest_allow_mic') then
  if t.mic_blocked=(p_action='guest_mute') then return famo_private.broadcast_state(p_actor,b.id);end if;
  update famo_private.broadcast_members set mic_blocked=(p_action='guest_mute') where broadcast_id=b.id and user_id=target;
 elsif p_action in ('guest_camera_block','guest_camera_allow') then
  update famo_private.broadcast_members set camera_blocked=(p_action='guest_camera_block') where broadcast_id=b.id and user_id=target;
 elsif p_action='guest_audio_mode' then
  update famo_private.broadcast_members set audio_only=coalesce((p_body->>'enabled')::boolean,false) where broadcast_id=b.id and user_id=target;
 elsif p_action='guest_set_turn' then
  if p_body ? 'seconds' and p_body->>'seconds' is not null then
   turn_secs=greatest(30,least(3600,(p_body->>'seconds')::int));
   update famo_private.broadcast_members set seat_expires_at=clock_timestamp()+make_interval(secs=>turn_secs) where broadcast_id=b.id and user_id=target;
  else
   update famo_private.broadcast_members set seat_expires_at=null where broadcast_id=b.id and user_id=target;
  end if;
 else
  perform famo_private.broadcast_change_media(b.id,target,'viewer',null);
  update famo_private.broadcast_members set camera_blocked=false,audio_only=false,seat_expires_at=null where broadcast_id=b.id and user_id=target;
 end if;
 elsif p_action='guests_mute_all' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 update famo_private.broadcast_members set mic_blocked=true where broadcast_id=b.id and admitted and role='guest';
 elsif p_action='guests_clear_all' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 for t in select * from famo_private.broadcast_members where broadcast_id=b.id and admitted and role='guest' loop
  perform famo_private.broadcast_change_media(b.id,t.user_id,'viewer',null);
 end loop;
 update famo_private.broadcast_members set camera_blocked=false,audio_only=false,seat_expires_at=null where broadcast_id=b.id and role='viewer';
 update famo_private.broadcasts set main_stage_user_id=null where id=b.id and main_stage_user_id is not null;
 elsif p_action='stage_seats_configure' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if b.state='ended' then raise exception 'broadcast_ended';end if;
 max_seats=coalesce((p_body->>'maxGuestSeats')::int, b.max_guest_seats);
 if max_seats<1 or max_seats>8 then raise exception 'broadcast_invalid';end if;
 if p_body ? 'lockedSeats' then
  if jsonb_typeof(coalesce(p_body->'lockedSeats','null'))<>'array' then raise exception 'broadcast_invalid';end if;
  select coalesce(array_agg(distinct s::smallint order by s::smallint),'{}'::smallint[]) into locked_arr
   from jsonb_array_elements_text(p_body->'lockedSeats') x(v) cross join lateral (select (x.v)::int as s) sub
   where s between 1 and 8;
 else
  locked_arr=coalesce(b.locked_seats,'{}'::smallint[]);
 end if;
 join_mode=coalesce(nullif(p_body->>'guestJoinMode',''), b.guest_join_mode);
 if join_mode not in ('approval','open','invite_only') then raise exception 'broadcast_invalid';end if;
 if p_body ? 'guestTurnSeconds' then
  if p_body->>'guestTurnSeconds' is null then turn_secs=null;
  else
   turn_secs=(p_body->>'guestTurnSeconds')::int;
   if turn_secs<30 or turn_secs>3600 then raise exception 'broadcast_invalid';end if;
  end if;
 else
  turn_secs=b.guest_turn_seconds;
 end if;
 update famo_private.broadcasts set
  max_guest_seats=max_seats,
  locked_seats=locked_arr,
  guest_join_mode=join_mode,
  guest_turn_seconds=turn_secs
  where id=b.id;
 if p_body ? 'guestsEnabled' then
  guests_on=coalesce((p_body->>'guestsEnabled')::boolean,true);
  update famo_private.broadcast_channels
   set settings=jsonb_set(coalesce(settings,'{}'::jsonb),'{guests_enabled}',to_jsonb(guests_on))
   where id=b.channel_id;
 end if;
 elsif p_action='stage_layout' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if b.host_away or not b.host_connected or b.state<>'live' or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
 if coalesce(p_body->>'layout','') not in ('solo','fluid_panel','trio','grid','overlay','split','duo','roundtable_1','roundtable_2')
  or jsonb_typeof(coalesce(p_body->'order','null'))<>'array' then raise exception 'broadcast_invalid';end if;
 if jsonb_array_length(p_body->'order')>9 then raise exception 'broadcast_invalid';end if;
 if (select count(*)<>count(distinct value) from jsonb_array_elements_text(p_body->'order'))
  or exists(select 1 from jsonb_array_elements_text(p_body->'order') x where not exists(
   select 1 from famo_private.broadcast_members mm where mm.broadcast_id=b.id and mm.user_id=x.value::uuid and mm.admitted and mm.role in ('host','guest'))) then raise exception 'broadcast_invalid';end if;

 if p_body ? 'presentation' then
  if jsonb_typeof(p_body->'presentation')<>'object'
   or coalesce(p_body#>>'{presentation,mode}','') not in ('classic','podcast')
   or coalesce(p_body#>>'{presentation,preset}','') not in ('modern','minimal','night')
   or coalesce(p_body#>>'{presentation,shot}','') not in ('wide','host','guest','conversation')
   or coalesce(p_body#>>'{presentation,anchor}','') not in ('left','right')
   or (p_body->'presentation')-array['mode','preset','shot','anchor','focusUserId']<>'{}'::jsonb
   then raise exception 'broadcast_invalid';end if;
 end if;
 update famo_private.broadcasts set stage_layout=p_body->>'layout',
 stage_order=array(select value::uuid from jsonb_array_elements_text(p_body->'order')),
 stage_presentation=coalesce(p_body->'presentation',stage_presentation) where id=b.id;

 elsif p_action in ('stage_delegate','stage_reclaim') then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if b.host_away or not b.host_connected or b.state<>'live' or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
 target=case when p_action='stage_reclaim' then null else (p_body->>'userId')::uuid end;
 if target is not null and not exists(select 1 from famo_private.broadcast_members mm join famo_private.broadcast_presence pr using(broadcast_id,user_id) where mm.broadcast_id=b.id and mm.user_id=target and mm.role='guest' and mm.admitted and pr.connected) then raise exception 'broadcast_invalid';end if;
 update famo_private.broadcasts set main_stage_user_id=target where id=b.id;
 else raise exception 'broadcast_invalid';end if;
 insert into famo_private.broadcast_social_audit(broadcast_id,actor_id,target_id,action) values(b.id,p_actor,coalesce(target,r.user_id),p_action);
 return famo_private.broadcast_state(p_actor,b.id);
end$function$;
