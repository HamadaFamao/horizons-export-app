-- Older provider observations cannot overwrite current epochs. Ready still binds the current contract.
begin;
set local lock_timeout='5s';
create or replace function famo_private.live_pk_team_command(a uuid,action text,body jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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

commit;
