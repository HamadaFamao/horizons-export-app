-- Fix Ready infinite loop (PL/pgSQL g vs table alias g collision),
-- enable PK on Unlisted broadcasts, widen observed_at grace to 60s,
-- and support 3-invite concurrent Team 2v2 invitations cleanly.

CREATE OR REPLACE FUNCTION famo_private.live_pk_onstage_command(a uuid, action text, body jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p uuid=(body->>'pkId')::uuid;bid uuid=(body->>'broadcastId')::uuid;req uuid=(body->>'requestId')::uuid;
 s famo_private.live_pk_sessions;q famo_private.live_pk_team_slots;prior famo_private.live_pk_commands;v_grp famo_private.live_pk_gatherings;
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
  select grp.* into v_grp from famo_private.live_pk_gathering_sessions m join famo_private.live_pk_gatherings grp on grp.id=m.gathering_id where m.pk_id=p and not grp.closed limit 1;
  if found and v_grp.desired_mode<>'team2v2' then
   if v_grp.origin<>'invited' then raise exception 'pk_settings_required';end if;
   if not famo_private.live_pk_gathering_manager(a,p) then raise exception 'pk_manager_required';end if;
   update famo_private.live_pk_gatherings set desired_mode='team2v2',revision=revision+1 where id=v_grp.id returning * into v_grp;
   insert into famo_private.live_pk_gathering_events(gathering_id,revision,kind,payload) values(v_grp.id,v_grp.revision,'settings_changed',jsonb_build_object('mode','team2v2','duration',v_grp.duration_seconds));
  end if;
  if (select count(*) from famo_private.live_pk_team_slots where pk_id=p and status='accepted')>=4 then raise exception 'pk_slot_occupied';end if;
  update famo_private.live_pk_sessions set mode='team2v2',state='assembling',lobby_expanded=true,lobby_phase='forming',team_config_revision=team_config_revision+1 where id=p;
  update famo_private.live_pk_sides set ready=false where pk_id=p;
  perform famo_private.live_pk_team_revise(p);
  answer=famo_private.live_pk_team_snapshot(a,bid);
 elsif action='lobby_ready' then
  if s.state not in('assembling','assembled','setup') then raise exception 'pk_changed';end if;
  select count(*) into cnt from famo_private.live_pk_team_slots where pk_id=p and status='accepted';
  if exists(select 1 from famo_private.live_pk_gathering_sessions m join famo_private.live_pk_gatherings grp on grp.id=m.gathering_id where m.pk_id=p and
   (grp.current_pk<>p or grp.closed or (grp.desired_mode='team2v2' and cnt<>4) or (grp.desired_mode='1v1' and cnt<>2))) then raise exception 'pk_lineup_incomplete';end if;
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

CREATE OR REPLACE FUNCTION famo_private.live_pk_eligible(a uuid, b famo_private.broadcasts, require_connected boolean DEFAULT true)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(famo_private.live_pk_enabled(a) and famo_private.live_pk_enabled(b.host_id) and b.visibility in ('public','unlisted') and b.state in('live','reconnecting')
 and famo_private.broadcast_allowed(a,b) and famo_private.broadcast_allowed(b.host_id,b)
 and (not require_connected or (b.state='live' and b.host_connected and not b.host_away and b.observed_at>clock_timestamp()-interval '60 seconds')),false);
$function$;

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
      and b.observed_at>clock_timestamp()-interval '30 seconds'
      and c.phase='active' and m.role='host' and m.admitted and not m.media_suspended
      and famo_private.live_pk_enabled(gm.actor_id)
      and not exists(select 1 from famo_private.live_pk_gathering_members other
       join famo_private.broadcasts ob on ob.id=other.broadcast_id
       where other.gathering_id=g.id and other.present and not famo_private.broadcast_allowed(gm.actor_id,ob)),false)));

 perform famo_private.live_pk_topology_base_advance(p);
end $function$;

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
  -- All four previously consented to this unchanged contract; only fresh proof resumes countdown.
  update famo_private.live_pk_sessions set state='team_countdown',team_countdown_id=gen_random_uuid(),team_countdown_until=clock_timestamp() where id=p;
 elsif s.state='team_countdown' and s.team_countdown_until<=clock_timestamp() then
  if (select count(*)=4 and count(distinct host_id)=4 and count(distinct broadcast_id)=4 and bool_and(ready_contract is not null) from famo_private.live_pk_team_slots where pk_id=p and status='accepted') then
   update famo_private.live_pk_sessions set state='media_pending',revision=revision+1 where id=p;
  end if;
 end if;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.pk_shared_allowed(a uuid, e uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select case when (select expected_source_count from famo_private.pk_shared_exports where id=e)=4 then famo_private.pk_shared_team_allowed(e,a,false)
 else (coalesce(famo_private.broadcast_qa_allowed(a) and exists(select 1 from famo_private.pk_shared_exports where id=e and state='OPEN' and (expected_source_count=4 or exists(select 1 from famo_private.pk_shared_diagnostic_authority d where d.id=diagnostic_authority_id and d.pk_id=pk_shared_exports.pk_id and d.enabled and d.expires_at>clock_timestamp())))
 and (select count(*)=(select expected_source_count from famo_private.pk_shared_exports where id=e) and bool_and(coalesce(b.qa_test and b.visibility in ('public','unlisted') and b.state='live' and b.host_connected and not b.host_away
 and b.observed_at>clock_timestamp()-interval '60 seconds' and b.host_id=s.host_id
 and famo_private.broadcast_allowed(a,b) and famo_private.broadcast_allowed(s.host_id,b)
 and famo_private.broadcast_qa_allowed(s.host_id)
 and exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=b.id and m.user_id=s.host_id and m.role='host' and m.admitted and not m.media_suspended and m.identity=s.host_identity)
 and not exists(select 1 from famo_private.broadcast_members g where g.broadcast_id=b.id and g.admitted and g.role='guest'),false))
 from famo_private.pk_shared_sources s join famo_private.broadcasts b on b.id=s.broadcast_id where s.export_id=e),false)) end;
$function$;

CREATE OR REPLACE FUNCTION famo_private.pk_shared_team_allowed(e uuid, a uuid, include_hosts boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with sources as materialized (
  select s.*,b as broadcast,
   coalesce(famo_private.live_pk_enabled(s.host_id)
    and b.visibility in ('public','unlisted') and b.state='live' and b.host_connected and not b.host_away
    and b.observed_at>clock_timestamp()-interval '60 seconds' and b.host_id=s.host_id
    and exists(select 1 from famo_private.broadcast_members m where m.broadcast_id=b.id and m.user_id=s.host_id
      and m.role='host' and m.admitted and not m.media_suspended and m.identity=s.host_identity)
    and exists(select 1 from famo_private.broadcast_contexts c join famo_private.pk_shared_exports x on x.id=e
      cross join lateral jsonb_array_elements(x.team_authority->'roster') r
      where c.actor_id=s.host_id and c.broadcast_id=b.id and c.phase='active'
      and r->>'hostId'=s.host_id::text and r->>'broadcastId'=b.id::text and r->>'identity'=s.host_identity
      and (r->>'contextGeneration')::bigint=c.generation)
    and not exists(select 1 from famo_private.broadcast_members g where g.broadcast_id=b.id and g.admitted and (g.role='guest' or g.seat is not null))
    and b.main_stage_user_id is null,false) as valid
  from famo_private.pk_shared_sources s join famo_private.broadcasts b on b.id=s.broadcast_id where s.export_id=e and not exists(select 1 from famo_private.live_pk_team_departures d join famo_private.pk_shared_exports ex on ex.pk_id=d.pk_id where ex.id=e and d.actor_id=s.host_id)
 ), actors as materialized (
  select a as actor where a is not null
  union select host_id from sources where include_hosts
 )
 select coalesce(
  (include_hosts or a is not null)
  and exists(select 1 from famo_private.pk_shared_exports x join famo_private.live_pk_sessions p on p.id=x.pk_id
    where x.id=e and x.expected_source_count=4 and x.state='OPEN' and p.mode='team2v2'
    and ((p.state in('media_pending','battle') and p.result is null) or (p.state='result' and p.result is not null and exists(select 1 from famo_private.live_pk_team_runtime rt where rt.pk_id=p.id and rt.gathering)))
    and (p.state in('battle','result') or p.setup_until>clock_timestamp()) and x.roster_revision=p.revision
    and (x.team_authority->>'configRevision')::bigint=p.team_config_revision)
  and (select count(*) between 1 and 4 and count(distinct host_id)=count(*) and count(distinct broadcast_id)=count(*) and ((select state='result' and result is not null from famo_private.live_pk_sessions where id=(select pk_id from famo_private.pk_shared_exports where id=e)) or count(*)=4) and bool_and(valid) from sources)
  and not exists(select 1 from actors where not coalesce(famo_private.live_pk_enabled(actor),false))
  -- Self-access is required even for a viewer-only check.
  and not exists(select 1 from sources where not coalesce(famo_private.broadcast_allowed(host_id,broadcast),false))
  and not exists(select 1 from actors cross join sources where actor<>host_id
    and not coalesce(famo_private.broadcast_allowed(actor,broadcast),false)),false);
$function$;

CREATE OR REPLACE FUNCTION public.live_pk_gateway(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare bid uuid=(p_body->>'broadcastId')::uuid;p uuid=(p_body->>'pkId')::uuid;req uuid=(p_body->>'requestId')::uuid;
 s famo_private.live_pk_sessions;prior famo_private.live_pk_commands;answer jsonb;pool jsonb;target jsonb;x record;y record;assignment jsonb;v_mode text;v_dur int;v_target_bid uuid;v_target_host uuid;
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
  if p_action='lobby_invite' and p_body->>'mode'='team2v2' then
   v_dur=coalesce((p_body->'duration')::int,180);
   if v_dur not in(60,180,300) then raise exception 'pk_invalid';end if;
   v_target_bid=(p_body->>'rivalId')::uuid;
   select host_id into v_target_host from famo_private.broadcasts where id=v_target_bid;
   if v_target_host is null or v_target_bid=bid
    or not coalesce(famo_private.live_pk_team_eligible(p_actor,v_target_bid),false)
    or not coalesce(famo_private.live_pk_team_eligible(v_target_host,bid),false) then raise exception 'pk_rival_unavailable';end if;
   perform famo_private.broadcast_require_solo(bid);
   perform famo_private.broadcast_require_solo(v_target_bid);
   if exists(select 1 from famo_private.live_pk_reservations r join famo_private.broadcasts rb on rb.id=r.broadcast_id where rb.host_id in(p_actor,v_target_host)) then raise exception 'pk_reserved';end if;
   insert into famo_private.live_pk_sessions(state,mode,invited_by,duration_seconds,setup_until,unified_lobby,lobby_expanded,lobby_phase)
    values('assembling','team2v2',p_actor,v_dur,clock_timestamp()+interval '5 minutes',true,true,'forming') returning id into p;
   insert into famo_private.live_pk_team_slots(pk_id,slot) values(p,'A1'),(p,'B1'),(p,'A2'),(p,'B2');
   update famo_private.live_pk_team_slots set host_id=p_actor,broadcast_id=bid,status='accepted',accepted_at=clock_timestamp() where pk_id=p and slot='A1';
   update famo_private.live_pk_team_slots set host_id=v_target_host,broadcast_id=v_target_bid,status='pending',invitation_id=gen_random_uuid(),expires_at=clock_timestamp()+interval '60 seconds',accepted_at=null where pk_id=p and slot='B1';
   insert into famo_private.live_pk_sides(pk_id,side,broadcast_id,host_id,ready) values(p,'A',bid,p_actor,false);
   insert into famo_private.live_pk_reservations values(bid,p);
   insert into famo_private.live_pk_gatherings(id,origin,manager_id,current_pk,duration_seconds,desired_mode) values(p,'invited',p_actor,p,v_dur,'team2v2');
   insert into famo_private.live_pk_gathering_sessions values(p,p);
   insert into famo_private.live_pk_gathering_members(gathering_id,actor_id,broadcast_id) values(p,p_actor,bid);
   perform famo_private.live_pk_team_revise(p);
   answer=famo_private.live_pk_team_snapshot(p_actor,bid);
   insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response) values(p_actor,req,p_action,p_body,answer);
   return answer;
  end if;
  if p_action='lobby_random' then
   pool=famo_private.live_pk_lobby_base_gateway(p_actor,'team_discover',jsonb_build_object('broadcastId',bid))->'candidates';
   select v into target from jsonb_array_elements(pool) v order by random() limit 1;
   if target is null then raise exception 'pk_rival_unavailable';end if;
  else target=jsonb_build_object('broadcast_id',p_body->>'rivalId');end if;
  if not coalesce(famo_private.live_pk_team_eligible(p_actor,(target->>'broadcast_id')::uuid),false) then raise exception 'pk_rival_unavailable';end if;
  answer=famo_private.live_pk_lobby_base_gateway(p_actor,'invite',jsonb_build_object('broadcastId',bid,'requestId',req,'rivalId',target->>'broadcast_id','duration',p_body->'duration'));
  p=(answer#>>'{session,id}')::uuid;
  if answer#>>'{session,state}' is distinct from 'invited' then raise exception 'pk_reserved';end if;
  update famo_private.live_pk_sessions set unified_lobby=true,lobby_expanded=false where id=p;
  perform famo_private.live_pk_gathering_register(p,p_actor,p_action='lobby_random','1v1');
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

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_revise(p uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v bigint;begin
 update famo_private.live_pk_sessions set revision=revision+1,team_countdown_id=null,team_countdown_until=null where id=p and mode='team2v2' and result is null returning revision into v;
 update famo_private.live_pk_team_slots set ready_contract=null,ready_at=null,invitation_id=case when status='pending' then coalesce(invitation_id,gen_random_uuid()) else invitation_id end,
 invitation_revision=case when status='pending' then v else invitation_revision end where pk_id=p;
end$function$;

CREATE OR REPLACE FUNCTION famo_private.live_pk_team_stage_a_command(a uuid, action text, body jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
