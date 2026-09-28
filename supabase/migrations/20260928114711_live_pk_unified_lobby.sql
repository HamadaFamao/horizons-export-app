-- Flexible pre-media lobby. Existing 1v1 authority remains the handoff target.
begin;
set local lock_timeout='5s';
alter table famo_private.live_pk_sessions add column unified_lobby boolean not null default false,
 add column lobby_expanded boolean not null default false,
 add column lobby_phase text not null default 'forming' check(lobby_phase in('forming','arranging','ready'));
alter table famo_private.live_pk_team_slots add column team_side text check(team_side in('A','B'));
-- Historical Stage A/B assignments are retained; new flexible memberships start unassigned.
update famo_private.live_pk_team_slots set team_side=left(slot,1);

create function famo_private.live_pk_lobby_controller(a uuid,p uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_private.live_pk_team_slots q join famo_private.live_pk_sessions s on s.id=q.pk_id
 join famo_private.live_pk_sides initial on initial.pk_id=s.id and initial.host_id=a
 where s.id=p and s.unified_lobby and s.mode='team2v2' and s.result is null and q.host_id=a and q.status='accepted');
$$;

alter function public.live_pk_gateway(uuid,text,jsonb) rename to live_pk_lobby_base_gateway;
alter function public.live_pk_lobby_base_gateway(uuid,text,jsonb) set schema famo_private;
create function public.live_pk_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare bid uuid=(p_body->>'broadcastId')::uuid;p uuid=(p_body->>'pkId')::uuid;req uuid=(p_body->>'requestId')::uuid;
 s famo_private.live_pk_sessions;prior famo_private.live_pk_commands;answer jsonb;pool jsonb;target jsonb;x record;y record;assignment jsonb;
begin
 if not famo_private.live_pk_team_enabled(p_actor) then return famo_private.live_pk_lobby_base_gateway(p_actor,p_action,p_body);end if;
 perform pg_advisory_xact_lock(7220922,1);
 if p_action='accept' and exists(select 1 from famo_private.live_pk_sessions where id=p and unified_lobby and mode='1v1' and state='invited') then
  -- Normal invitation acceptance/authorization, followed by an atomic non-media lobby transition.
  answer=famo_private.live_pk_lobby_base_gateway(p_actor,p_action,p_body);
  select * into s from famo_private.live_pk_sessions where id=p for update;
  if s.state='setup' and s.result is null then
   perform famo_private.broadcast_require_solo(broadcast_id) from famo_private.live_pk_sides where pk_id=p;
   if exists(select 1 from famo_private.live_pk_sides where pk_id=p and not coalesce(famo_private.live_pk_team_eligible(p_actor,broadcast_id),false)) then raise exception 'pk_rival_unavailable';end if;
   update famo_private.live_pk_sessions set mode='team2v2',state='assembling',setup_until=clock_timestamp()+interval '5 minutes',revision=revision+1 where id=p;
   insert into famo_private.live_pk_team_slots(pk_id,slot) values(p,'A1'),(p,'A2'),(p,'B1'),(p,'B2');
   update famo_private.live_pk_team_slots q set host_id=t.host_id,broadcast_id=t.broadcast_id,status='accepted',accepted_at=clock_timestamp()
    from famo_private.live_pk_sides t where q.pk_id=p and t.pk_id=p and q.slot=t.side||'1';
   answer=famo_private.live_pk_snapshot(p_actor,bid);
   update famo_private.live_pk_commands set response=answer where actor_id=p_actor and request_id=req;
  end if;
  return answer;
 end if;
 if p_action not like 'lobby_%' then return famo_private.live_pk_lobby_base_gateway(p_actor,p_action,p_body);end if;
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
  update famo_private.live_pk_sessions set unified_lobby=true where id=p;
  answer=famo_private.live_pk_snapshot(p_actor,bid);
  update famo_private.live_pk_commands set command=p_action,payload=p_body,response=answer where actor_id=p_actor and request_id=req;
  return answer;
 end if;
 select * into s from famo_private.live_pk_sessions where id=p and unified_lobby and mode='team2v2' for update;
 if not found or s.result is not null then raise exception 'pk_closed';end if;
 if s.revision is distinct from (p_body->>'revision')::bigint then raise exception 'pk_changed';end if;
 if not exists(select 1 from famo_private.live_pk_team_slots where pk_id=p and host_id=p_actor and broadcast_id=bid and status='accepted') then raise exception 'pk_host_required';end if;
 if p_action='lobby_leave' then
  if s.state not in('assembling','assembled') then raise exception 'pk_changed';end if;
  if famo_private.live_pk_lobby_controller(p_actor,p) then perform famo_private.live_pk_team_cancel(p,'participant_left');
  else
   delete from famo_private.live_pk_reservations where pk_id=p and broadcast_id=bid;
   update famo_private.live_pk_team_slots set host_id=null,broadcast_id=null,status='empty',invitation_id=null,invitation_revision=null,expires_at=null,accepted_at=null,host_sid=null,host_identity=null,context_generation=null,source_observed_at=null,waiting_reason=null where pk_id=p and host_id=p_actor;
   update famo_private.live_pk_sessions set state='assembling',lobby_phase='forming',team_config_revision=team_config_revision+1 where id=p;
   update famo_private.live_pk_team_slots set team_side=null where pk_id=p;
   perform famo_private.live_pk_team_revise(p);
  end if;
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
   -- Same PK, original two reservations/sides. Existing 1v1 Ready/media engine takes over.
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
end$$;
revoke all on function famo_private.live_pk_lobby_controller(uuid,uuid),famo_private.live_pk_lobby_base_gateway(uuid,text,jsonb),public.live_pk_gateway(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.live_pk_gateway(uuid,text,jsonb) to service_role;

-- Legacy Stage A/B rows retain their existing controller/slot semantics.
create or replace function famo_private.live_pk_team_stage_a_command(a uuid,action text,body jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare bid uuid=(body->>'broadcastId')::uuid;p uuid=(body->>'pkId')::uuid;req uuid=(body->>'requestId')::uuid;
 b famo_private.broadcasts;s famo_private.live_pk_sessions;q famo_private.live_pk_team_slots;prior famo_private.live_pk_commands;
 target uuid;slotname text=body->>'slot';x record;y record;answer jsonb;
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
  return jsonb_build_object('candidates',coalesce((select jsonb_agg(to_jsonb(z)) from (select r.id broadcast_id,r.host_id,h.name,h.avatar_url,coalesce(w.level,0) level,
   (select count(*) from famo_private.broadcast_members m where m.broadcast_id=r.id and m.admitted and m.role='viewer') viewer_count
   from famo_private.broadcasts r join public.profiles h on h.id=r.host_id left join public.wallets w on w.user_id=r.host_id
   where r.host_id<>a and famo_private.live_pk_team_eligible(a,r.id) and famo_private.live_pk_team_eligible(r.host_id,bid)
   and not exists(select 1 from famo_private.live_pk_reservations rr join famo_private.broadcasts rb on rb.id=rr.broadcast_id where rb.host_id=r.host_id)
   and not exists(select 1 from famo_private.live_pk_team_slots t where t.pk_id=p and t.host_id=r.host_id and t.status in('pending','accepted'))
   and not exists(select 1 from famo_private.live_pk_team_slots t where t.pk_id=p and t.status in('pending','accepted') and
    (not coalesce(famo_private.live_pk_team_eligible(t.host_id,r.id),false) or not coalesce(famo_private.live_pk_team_eligible(r.host_id,t.broadcast_id),false)))
   order by r.started_at desc limit 30)z),'[]'::jsonb));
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
  if (body->>'revision')::bigint is distinct from s.revision then raise exception 'pk_changed';end if;
  if action='team_cancel' then
   if not exists(select 1 from famo_private.live_pk_team_slots where pk_id=p and broadcast_id=bid and host_id=a and status='accepted') then raise exception 'pk_unavailable';end if;
   perform famo_private.live_pk_team_cancel(p,'cancel');
  elsif action='team_invite' then
   if s.state<>'assembling' or (s.invited_by<>a and not famo_private.live_pk_lobby_controller(a,p)) or s.unified_lobby and not s.lobby_expanded or slotname not in('A2','B1','B2') then raise exception 'pk_invalid';end if;
   select * into q from famo_private.live_pk_team_slots where pk_id=p and slot=slotname;
   if q.status not in('empty','declined','expired') then raise exception 'pk_slot_occupied';end if;
   target=(body->>'rivalId')::uuid;
   if target=bid or not coalesce(famo_private.live_pk_team_eligible(a,target),false) then raise exception 'pk_rival_unavailable';end if;
   for x in select host_id,broadcast_id from famo_private.live_pk_team_slots where pk_id=p and status in('accepted','pending') loop
    if x.broadcast_id=target or x.host_id=(select host_id from famo_private.broadcasts where id=target) or not coalesce(famo_private.live_pk_team_eligible(x.host_id,target),false)
    or not coalesce(famo_private.live_pk_team_eligible((select host_id from famo_private.broadcasts where id=target),x.broadcast_id),false) then raise exception 'pk_rival_unavailable';end if;
   end loop;
   if exists(select 1 from famo_private.live_pk_reservations rr join famo_private.broadcasts rb on rb.id=rr.broadcast_id where rb.host_id=(select host_id from famo_private.broadcasts where id=target)) then raise exception 'pk_reserved';end if;
   update famo_private.live_pk_team_slots set host_id=(select host_id from famo_private.broadcasts where id=target),broadcast_id=target,status='pending',expires_at=clock_timestamp()+interval '60 seconds',accepted_at=null where pk_id=p and slot=slotname;
   perform famo_private.live_pk_team_revise(p);
  elsif action in('team_accept','team_decline') then
   select * into q from famo_private.live_pk_team_slots where pk_id=p and slot=slotname and invitation_id=(body->>'invitationId')::uuid;
   if s.state<>'assembling' or q.host_id is distinct from a or q.broadcast_id is distinct from bid or q.status<>'pending' or q.invitation_revision<>s.revision or q.expires_at<=clock_timestamp() then raise exception 'pk_invitation_changed';end if;
   if action='team_accept' then
    for x in select * from famo_private.live_pk_team_slots where pk_id=p and status in('pending','accepted') loop
     perform famo_private.broadcast_require_solo(x.broadcast_id);
     for y in select host_id from famo_private.live_pk_team_slots where pk_id=p and status in('pending','accepted') loop
      if not coalesce(famo_private.live_pk_team_eligible(y.host_id,x.broadcast_id),false) then raise exception 'pk_rival_unavailable';end if;
     end loop;
    end loop;
    insert into famo_private.live_pk_reservations values(bid,p);
    update famo_private.live_pk_team_slots set status='accepted',accepted_at=clock_timestamp() where pk_id=p and slot=slotname;
   else update famo_private.live_pk_team_slots set status='declined' where pk_id=p and slot=slotname;end if;
   perform famo_private.live_pk_team_revise(p);
   if not s.unified_lobby and (select count(*) from famo_private.live_pk_team_slots where pk_id=p and status='accepted')=4 then update famo_private.live_pk_sessions set state='assembled' where id=p;end if;
  else raise exception 'pk_invalid';end if;
 end if;
 answer=famo_private.live_pk_team_snapshot(a,bid);
 insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response) values(a,req,action,body,answer);
 return answer;
end$$;

create or replace function famo_private.live_pk_team_snapshot(a uuid,bid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare ids uuid[];begin
 select array_agg(distinct q.pk_id) into ids from famo_private.live_pk_team_slots q join famo_private.live_pk_sessions s on s.id=q.pk_id
 where q.host_id=a and q.broadcast_id=bid and q.status in('pending','accepted') and s.mode='team2v2' and s.result is null;
 return jsonb_build_object('server_time',clock_timestamp(),'enabled',famo_private.live_pk_team_enabled(a),'assemblies',coalesce((select jsonb_agg(to_jsonb(s)||jsonb_build_object('slots',
 (select jsonb_agg(to_jsonb(q)||jsonb_build_object('name',h.name,'avatar_url',h.avatar_url,'level',coalesce(w.level,0),
 'viewer_count',(select count(*) from famo_private.broadcast_members m where m.broadcast_id=q.broadcast_id and m.admitted and m.role='viewer')) order by q.slot)
 from famo_private.live_pk_team_slots q left join public.profiles h on h.id=q.host_id left join public.wallets w on w.user_id=q.host_id where q.pk_id=s.id)) order by s.created_at)
 from famo_private.live_pk_sessions s where s.id=any(ids)),'[]'::jsonb));
end$$;

alter function famo_private.live_pk_snapshot(uuid,uuid) rename to live_pk_lobby_base_snapshot;
create function famo_private.live_pk_snapshot(a uuid,bid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare value jsonb;begin
 value=famo_private.live_pk_lobby_base_snapshot(a,bid);
 if value#>>'{session,mode}'='team2v2' then value=value||jsonb_build_object('session',null,'sides','[]'::jsonb,'recent_gifts','[]'::jsonb);end if;
 return value;
end$$;
revoke all on function famo_private.live_pk_snapshot(uuid,uuid),famo_private.live_pk_lobby_base_snapshot(uuid,uuid) from public,anon,authenticated,service_role;

commit;
