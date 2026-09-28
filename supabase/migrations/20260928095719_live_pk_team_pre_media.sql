-- Stage B: sealed Team discovery/Ready contract. No media or scoring entrypoint.
begin;
set local lock_timeout='5s';
alter table famo_private.live_pk_sessions drop constraint live_pk_mode_state;
alter table famo_private.live_pk_sessions add constraint live_pk_mode_state check(
 (mode='1v1' and state in('invited','setup','countdown','battle','result','cancelled')) or
 (mode='team2v2' and state in('assembling','assembled','team_countdown','media_pending','cancelled')));
alter table famo_private.live_pk_sessions add column team_config_revision bigint not null default 1,
 add column team_countdown_id uuid,add column team_countdown_until timestamptz;
alter table famo_private.live_pk_team_slots add column host_identity text,add column host_sid text,
 add column context_generation bigint,add column source_observed_at timestamptz,
 add column ready_contract jsonb,add column ready_at timestamptz,add column waiting_reason text;
create table famo_private.live_pk_team_random_history(pk_id uuid not null references famo_private.live_pk_sessions(id),host_id uuid not null references public.profiles(id),primary key(pk_id,host_id));
alter table famo_private.live_pk_team_random_history enable row level security;
revoke all on famo_private.live_pk_team_random_history from public,anon,authenticated,service_role;

-- A probe is never admission. Only the authenticated Edge service can call it.
create function famo_private.live_pk_team_probe(a uuid,bid uuid,p uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not famo_private.live_pk_team_enabled(a) or not exists(select 1 from famo_private.broadcasts b where b.id=bid and b.host_id=a and famo_private.broadcast_allowed(a,b)) then raise exception 'pk_host_required';end if;
 if p is not null and not exists(select 1 from famo_private.live_pk_team_slots q join famo_private.live_pk_sessions s on s.id=q.pk_id where q.pk_id=p and q.host_id=a and q.broadcast_id=bid and q.status in('accepted','pending') and s.result is null) then raise exception 'pk_unavailable';end if;
 return jsonb_build_object('sources',coalesce((select jsonb_agg(jsonb_build_object('broadcastId',b.id,'actorId',b.host_id,'identity',m.identity,'contextGeneration',c.generation))
 from famo_private.broadcasts b join famo_private.broadcast_members m on m.broadcast_id=b.id and m.user_id=b.host_id and m.role='host' and m.admitted
 join famo_private.broadcast_contexts c on c.actor_id=b.host_id and c.broadcast_id=b.id and c.phase='active'
 where b.id=bid or b.id in(select q.broadcast_id from famo_private.live_pk_team_slots q join famo_private.live_pk_sessions s on s.id=q.pk_id where q.status='accepted' and s.result is null and
 (q.pk_id=p or p is null and q.pk_id in(select pk_id from famo_private.live_pk_team_slots where host_id=a and broadcast_id=bid and status in('pending','accepted'))))),'[]'::jsonb));
end$$;

create or replace function famo_private.live_pk_team_revise(p uuid) returns void language plpgsql security definer set search_path='' as $$
declare v bigint;begin
 update famo_private.live_pk_sessions set revision=revision+1,team_countdown_id=null,team_countdown_until=null where id=p and mode='team2v2' and result is null returning revision into v;
 update famo_private.live_pk_team_slots set ready_contract=null,ready_at=null,invitation_id=case when status='pending' then gen_random_uuid() else invitation_id end,
 invitation_revision=case when status='pending' then v else invitation_revision end where pk_id=p;
end$$;

create or replace function famo_private.live_pk_team_advance(p uuid) returns void language plpgsql security definer set search_path='' as $$
declare s famo_private.live_pk_sessions;x record;y record;invalid boolean=false;begin
 perform pg_advisory_xact_lock(7220922,1);
 -- Lock original authority rows before final validation, without mutating them.
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_team_slots where pk_id=p) order by id for update;
 perform 1 from famo_private.broadcast_members where (broadcast_id,user_id) in(select broadcast_id,host_id from famo_private.live_pk_team_slots where pk_id=p) order by broadcast_id,user_id for update;
 perform 1 from famo_private.broadcast_contexts where actor_id in(select host_id from famo_private.live_pk_team_slots where pk_id=p) order by actor_id for update;
 select * into s from famo_private.live_pk_sessions where id=p and mode='team2v2' for update;
 if not found or s.result is not null then return;end if;
 if s.setup_until<=clock_timestamp() or not famo_private.live_pk_team_enabled(s.invited_by) then perform famo_private.live_pk_team_cancel(p,'setup_expired');return;end if;
 for x in select q.*,b.state,b.visibility,m.identity current_identity,c.generation current_generation from famo_private.live_pk_team_slots q join famo_private.broadcasts b on b.id=q.broadcast_id
 left join famo_private.broadcast_members m on m.broadcast_id=b.id and m.user_id=q.host_id
 left join famo_private.broadcast_contexts c on c.actor_id=q.host_id and c.broadcast_id=b.id and c.phase='active' where q.pk_id=p and q.status='accepted' loop
  if x.state='ended' or x.visibility<>'public' or not famo_private.live_pk_team_enabled(x.host_id) or not coalesce((select accept_challenges from famo_private.live_pk_preferences where host_id=x.host_id),false) then perform famo_private.live_pk_team_cancel(p,'participant_unavailable');return;end if;
  for y in select broadcast_id from famo_private.live_pk_team_slots where pk_id=p and status in('accepted','pending') loop
   if not coalesce(famo_private.broadcast_allowed(x.host_id,(select b from famo_private.broadcasts b where id=y.broadcast_id)),false) then perform famo_private.live_pk_team_cancel(p,'access_revoked');return;end if;
  end loop;
  if not exists(select 1 from famo_private.live_pk_reservations where pk_id=p and broadcast_id=x.broadcast_id) then perform famo_private.live_pk_team_cancel(p,'reservation_lost');return;end if;
  if not coalesce(famo_private.live_pk_team_eligible(x.host_id,x.broadcast_id),false) or x.host_identity is distinct from x.current_identity or x.context_generation is distinct from x.current_generation
   or x.host_sid is null or x.source_observed_at is null or x.source_observed_at<clock_timestamp()-interval '5 seconds' or s.state in('team_countdown','media_pending') and x.ready_contract is null then
   invalid=true;
   update famo_private.live_pk_team_slots set ready_contract=null,ready_at=null,waiting_reason='host_waiting' where pk_id=p and slot=x.slot;
  end if;
 end loop;
 update famo_private.live_pk_team_slots set status='expired' where pk_id=p and status='pending' and expires_at<=clock_timestamp();
 if found then perform famo_private.live_pk_team_revise(p);end if;
 if s.state in('team_countdown','media_pending') and invalid then
  update famo_private.live_pk_sessions set state='assembled',team_countdown_id=null,team_countdown_until=null,revision=revision+1 where id=p;
  update famo_private.live_pk_team_slots set ready_contract=null,ready_at=null where pk_id=p;
 elsif s.state='team_countdown' and s.team_countdown_until<=clock_timestamp() then
  if (select count(*)=4 and count(distinct host_id)=4 and count(distinct broadcast_id)=4 and bool_and(ready_contract is not null) from famo_private.live_pk_team_slots where pk_id=p and status='accepted') then
   update famo_private.live_pk_sessions set state='media_pending',revision=revision+1 where id=p;
  end if;
 end if;
end$$;

-- Source attestations are produced by a fresh provider read in the Edge service,
-- never by the client. They bind the provider SID to the locked Famo identity.
alter function famo_private.live_pk_team_command(uuid,text,jsonb) rename to live_pk_team_stage_a_command;
create function famo_private.live_pk_team_command(a uuid,action text,body jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
   if exists(select 1 from famo_private.live_pk_team_slots where broadcast_id=m.broadcast_id and host_id=m.user_id and status='accepted' and pk_id in(select pk_id from famo_private.live_pk_team_slots where host_id=a and broadcast_id=bid) and source_observed_at>at_time) then raise exception 'pk_source_changed';end if;
   update famo_private.live_pk_team_slots set ready_contract=case when host_sid is distinct from x->>'hostSid' or host_identity is distinct from m.identity or context_generation is distinct from c.generation then null else ready_contract end,
    ready_at=case when host_sid is distinct from x->>'hostSid' or host_identity is distinct from m.identity or context_generation is distinct from c.generation then null else ready_at end,
    host_sid=x->>'hostSid',host_identity=m.identity,context_generation=c.generation,source_observed_at=at_time,waiting_reason=case when x->>'hostSid' is null then 'host_waiting' else null end
   where host_id=m.user_id and broadcast_id=m.broadcast_id and status='accepted' and pk_id in(select pk_id from famo_private.live_pk_team_slots where host_id=a and broadcast_id=bid and status in('accepted','pending'));
  end loop;
 end if;
 perform famo_private.live_pk_expire();
 if action='team_discover' then
  answer=famo_private.live_pk_team_stage_a_command(a,action,clean);
  return jsonb_build_object('candidates',coalesce((select jsonb_agg(v||jsonb_build_object('friend',famo_private.connections_mutual(a,(v->>'host_id')::uuid))) from jsonb_array_elements(answer->'candidates') v),'[]'::jsonb));
 end if;
 if action='team_random' then
  if req is null then raise exception 'pk_request_required';end if;
  pool=famo_private.live_pk_team_stage_a_command(a,'team_discover',clean)->'candidates';
  select v into target from jsonb_array_elements(pool) v order by exists(select 1 from famo_private.live_pk_team_random_history h where h.pk_id=p and h.host_id=(v->>'host_id')::uuid),random() limit 1;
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
  if (select count(*)=4 and bool_and(ready_contract is not null and (ready_contract->>'revision')::bigint=s.revision and (ready_contract->>'configRevision')::bigint=s.team_config_revision) from famo_private.live_pk_team_slots where pk_id=p and status='accepted') then
   update famo_private.live_pk_sessions set state='team_countdown',team_countdown_id=gen_random_uuid(),team_countdown_until=clock_timestamp()+interval '3 seconds' where id=p and state='assembled' and revision=s.revision;
  end if;
 end if;
 answer=famo_private.live_pk_team_snapshot(a,bid);
 insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response) values(a,req,action,clean,answer);
 return answer;
end$$;

create or replace function famo_private.broadcast_pk_guests_restricted(bid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_private.live_pk_reservations r join famo_private.live_pk_sessions p on p.id=r.pk_id where r.broadcast_id=bid and p.result is null
 and (p.mode='1v1' and p.state in('setup','countdown','battle') or p.mode='team2v2' and p.state in('assembling','assembled','team_countdown','media_pending')));
$$;
create or replace function public.live_pk_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$begin
 if p_action in('team_probe','team_read','team_discover','team_create','team_invite','team_random','team_accept','team_decline','team_cancel','team_ready','team_duration') then
  if jsonb_typeof(p_body)<>'object' or length(p_body::text)>8192 then raise exception 'pk_invalid';end if;
  return famo_private.live_pk_team_command(p_actor,p_action,p_body);
 end if;
 return famo_private.live_pk_team_base_gateway(p_actor,p_action,p_body);
end$$;
do $$declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='famo_private' and p.proname like 'live_pk_team_%' loop
 execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);end loop;end$$;
commit;
