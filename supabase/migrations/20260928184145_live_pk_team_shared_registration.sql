-- Bounded QA Team registration only. No Team media activation or new grants.
begin;
set local lock_timeout='5s';
alter table famo_private.pk_shared_exports add column team_authority jsonb;
comment on column famo_private.pk_shared_exports.team_authority is
 'Server-derived registration snapshot: Team roster/config revisions, countdown and accepted source/context identities. Not client authority.';

create function famo_private.pk_shared_team_registration_authority(body jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s famo_private.live_pk_sessions;x record;roster jsonb;bids jsonb;expected_ready_revision bigint;
begin
 perform pg_advisory_xact_lock(7220922,1);
 if body ? 'mode' or body ? 'teamAuthority' or body ? 'hosts' or body ? 'slots' or body ? 'teamA' or body ? 'actorId' then raise exception 'shared_invalid';end if;
 select * into s from famo_private.live_pk_sessions where id=(body->>'pkId')::uuid;
 if not found then raise exception 'shared_team_required';end if;
 if s.mode is distinct from 'team2v2' then raise exception 'shared_existing_1v1';end if;
 -- Registration does not advance lifecycle or repair expired/stale Ready state.
 if s.state is distinct from 'media_pending' or s.result is not null or s.closed_at is not null
  or s.starts_at is not null or s.ends_at is not null or s.setup_until is null or s.setup_until<=clock_timestamp()
  or s.team_countdown_id is null or s.team_countdown_until is null or s.team_countdown_until>clock_timestamp()
  or s.unified_lobby and s.lobby_phase is distinct from 'ready'
  or not coalesce(famo_private.live_pk_team_enabled(s.invited_by),false) then raise exception 'shared_team_unavailable';end if;
 if jsonb_typeof(body->'rosterRevision') is distinct from 'number' or jsonb_typeof(body->'configRevision') is distinct from 'number'
  or (body->>'rosterRevision')::bigint is distinct from s.revision
  or (body->>'configRevision')::bigint is distinct from s.team_config_revision then raise exception 'shared_team_changed';end if;
 -- Same authority-row ordering as existing Team readiness validation.
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_team_slots where pk_id=s.id) order by id for update;
 perform 1 from famo_private.broadcast_members where (broadcast_id,user_id) in(select broadcast_id,host_id from famo_private.live_pk_team_slots where pk_id=s.id) order by broadcast_id,user_id for update;
 perform 1 from famo_private.broadcast_contexts where actor_id in(select host_id from famo_private.live_pk_team_slots where pk_id=s.id) order by actor_id for update;
 perform 1 from famo_private.live_pk_sessions where id=s.id for update;
 perform 1 from famo_private.live_pk_team_slots where pk_id=s.id order by slot for update;
 if (select count(*)=4 and count(distinct host_id)=4 and count(distinct broadcast_id)=4
  and bool_and(status='accepted' and slot in('A1','A2','B1','B2'))
  and count(*) filter(where team_side='A')=2 and count(*) filter(where team_side='B')=2
  from famo_private.live_pk_team_slots where pk_id=s.id) is distinct from true then raise exception 'shared_team_roster';end if;
 -- Stage B increments session revision once on countdown -> media_pending.
 expected_ready_revision=s.revision-1;
 for x in select q.*,b.host_id current_host,m.identity current_identity,c.generation current_generation,
  m.role current_role,m.admitted current_admitted,m.media_suspended current_suspended,c.phase current_phase
  from famo_private.live_pk_team_slots q join famo_private.broadcasts b on b.id=q.broadcast_id
  left join famo_private.broadcast_members m on m.broadcast_id=q.broadcast_id and m.user_id=q.host_id
  left join famo_private.broadcast_contexts c on c.actor_id=q.host_id and c.broadcast_id=q.broadcast_id
  where q.pk_id=s.id order by q.slot loop
  if x.current_host is distinct from x.host_id or not coalesce(famo_private.live_pk_team_eligible(x.host_id,x.broadcast_id),false)
   or x.current_role is distinct from 'host' or x.current_admitted is distinct from true or x.current_suspended is distinct from false
   or x.current_phase is distinct from 'active' or x.host_identity is null or x.host_identity is distinct from x.current_identity
   or x.context_generation is null or x.context_generation is distinct from x.current_generation
   or x.host_sid is null or x.host_sid !~ '^PA_[A-Za-z0-9_-]{1,128}$'
   or x.source_observed_at is null or x.source_observed_at<clock_timestamp()-interval '5 seconds' or x.source_observed_at>clock_timestamp()+interval '1 second'
   or x.waiting_reason is not null or x.ready_at is null
   or x.ready_contract is distinct from jsonb_build_object('revision',expected_ready_revision,'configRevision',s.team_config_revision,
    'hostSid',x.host_sid,'identity',x.host_identity,'contextGeneration',x.context_generation)
   or not exists(select 1 from famo_private.live_pk_reservations where pk_id=s.id and broadcast_id=x.broadcast_id)
   or exists(select 1 from famo_private.live_pk_reservations where pk_id<>s.id and broadcast_id=x.broadcast_id)
   or exists(select 1 from famo_private.pk_shared_sources z join famo_private.pk_shared_exports e on e.id=z.export_id where e.state<>'CLOSED' and (z.host_id=x.host_id or z.broadcast_id=x.broadcast_id))
  then raise exception 'shared_team_source_changed';end if;
  if exists(select 1 from famo_private.live_pk_team_slots q where q.pk_id=s.id and not coalesce(famo_private.live_pk_team_eligible(x.host_id,q.broadcast_id),false)) then raise exception 'shared_access_denied';end if;
 end loop;
 select jsonb_agg(q.broadcast_id order by q.slot),jsonb_agg(jsonb_build_object('slot',q.slot,'side',q.team_side,'hostId',q.host_id,
  'broadcastId',q.broadcast_id,'hostSid',q.host_sid,'identity',q.host_identity,'contextGeneration',q.context_generation) order by q.slot)
 into bids,roster from famo_private.live_pk_team_slots q where q.pk_id=s.id;
 if jsonb_typeof(body->'broadcasts') is distinct from 'array' or body->'broadcasts' is distinct from bids then raise exception 'shared_team_roster';end if;
 return body||jsonb_build_object('broadcasts',bids,'rosterRevision',s.revision,'teamAuthority',jsonb_build_object(
  'pkId',s.id,'mode',s.mode,'revision',s.revision,'configRevision',s.team_config_revision,
  'readyRevision',expected_ready_revision,'countdownId',s.team_countdown_id,'roster',roster));
end$$;
revoke all on function famo_private.pk_shared_team_registration_authority(jsonb) from public,anon,authenticated,service_role;

-- Replace only registration fragments in the installed Stage 1A gateway.
-- Recognize the accepted primitive and its later QA-three-source extension.
-- All non-registration provider ownership/capacity/quarantine branches remain exact.
do $$declare definition text;original text;guard text;insert_original text;insert_new text;begin
 select pg_get_functiondef('public.pk_shared_control(text,jsonb)'::regprocedure) into definition;
 original=definition;
 guard=$g$  if exists(select 1 from famo_private.live_pk_sessions where id=(p_body->>'pkId')::uuid) then raise exception 'shared_existing_1v1';end if;$g$;
 if position(guard in definition)=0 or position('perform pg_advisory_xact_lock(7270927,1);' in definition)=0 then raise exception 'shared_migration_source_changed';end if;
 definition=replace(definition,'perform pg_advisory_xact_lock(7270927,1);',
  'if p_action=''register'' then perform pg_advisory_xact_lock(7220922,1);end if; perform pg_advisory_xact_lock(7270927,1);');
 if position('expected_count int' in definition)>0 then
  definition=replace(definition,guard,$g$  if expected_count=4 then p_body=famo_private.pk_shared_team_registration_authority(p_body);
  elsif exists(select 1 from famo_private.live_pk_sessions where id=(p_body->>'pkId')::uuid) then raise exception 'shared_existing_1v1';end if;$g$);
  insert_original=$g$insert into famo_private.pk_shared_exports(id,pk_id,roster_revision,room_name,expected_source_count,diagnostic_authority_id) values(eid,(p_body->>'pkId')::uuid,(p_body->>'rosterRevision')::bigint,room,expected_count,diagnostic)$g$;
  insert_new=$g$insert into famo_private.pk_shared_exports(id,pk_id,roster_revision,room_name,expected_source_count,diagnostic_authority_id,team_authority) values(eid,(p_body->>'pkId')::uuid,(p_body->>'rosterRevision')::bigint,room,expected_count,diagnostic,p_body->'teamAuthority')$g$;
 else
  definition=replace(definition,guard,'  p_body=famo_private.pk_shared_team_registration_authority(p_body);');
  insert_original=$g$insert into famo_private.pk_shared_exports(id,pk_id,roster_revision,room_name) values(eid,(p_body->>'pkId')::uuid,(p_body->>'rosterRevision')::bigint,room)$g$;
  insert_new=$g$insert into famo_private.pk_shared_exports(id,pk_id,roster_revision,room_name,team_authority) values(eid,(p_body->>'pkId')::uuid,(p_body->>'rosterRevision')::bigint,room,p_body->'teamAuthority')$g$;
 end if;
 if position(insert_original in definition)=0 then raise exception 'shared_migration_source_changed';end if;
 definition=replace(definition,insert_original,insert_new);
 if split_part(definition,' select * into e from famo_private.pk_shared_exports where id=eid for update;',2)
  is distinct from split_part(original,' select * into e from famo_private.pk_shared_exports where id=eid for update;',2)
 then raise exception 'shared_migration_nonregistration_changed';end if;
 execute definition;
end$$;
commit;
